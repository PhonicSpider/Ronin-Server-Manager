'use strict';

// Zip files through the .NET library Windows already has. It handles large
// archives, lets entries be named freely, and can read a world a running server
// still has open. The list of files is handed over in a job file, never on the
// command line, so no file name is ever treated as script.

const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const SCRIPT = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$job = Get-Content -LiteralPath $env:RSM_ZIP_JOB -Raw -Encoding UTF8 | ConvertFrom-Json
$skipped = New-Object System.Collections.ArrayList

if ($job.action -eq 'write') {
    $zip = [System.IO.Compression.ZipFile]::Open($job.zip, 'Create')
    try {
        foreach ($file in $job.files) {
            try { $source = New-Object System.IO.FileStream($file.source, 'Open', 'Read', 'ReadWrite, Delete') }
            catch { [void]$skipped.Add($file.source); continue }
            try {
                $entry = $zip.CreateEntry($file.name, 'Fastest')
                $target = $entry.Open()
                try { $source.CopyTo($target) } finally { $target.Dispose() }
            } finally { $source.Dispose() }
        }
    } finally { $zip.Dispose() }
} else {
    $zip = [System.IO.Compression.ZipFile]::OpenRead($job.zip)
    try {
        $planned = New-Object System.Collections.ArrayList
        foreach ($target in $job.targets) {
            foreach ($entry in $zip.Entries) {
                if (-not $entry.FullName.StartsWith($target.prefix, 'Ordinal')) { continue }
                $rest = $entry.FullName.Substring($target.prefix.Length)
                if ($target.isFile) { $full = $target.destination }
                else {
                    $root = [System.IO.Path]::GetFullPath($target.destination).TrimEnd('\\') + '\\'
                    $full = [System.IO.Path]::GetFullPath($root + $rest.Replace('/', '\\'))
                    if (-not $full.StartsWith($root, 'OrdinalIgnoreCase')) { throw "The zip tries to write outside its folder: $($entry.FullName)" }
                }
                [void]$planned.Add(@($entry, $full))
            }
        }
        foreach ($pair in $planned) {
            [void][System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($pair[1]))
            [System.IO.Compression.ZipFileExtensions]::ExtractToFile($pair[0], $pair[1], $true)
        }
    } finally { $zip.Dispose() }
}
ConvertTo-Json -Compress @{ skipped = @($skipped) }
`;

function run(job) {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-zip-'));
    const jobFile = path.join(folder, 'job.json');
    fs.writeFileSync(jobFile, JSON.stringify(job), 'utf8');
    return new Promise((resolve, reject) => {
        execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(SCRIPT, 'utf16le').toString('base64')], {
            windowsHide: true, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, RSM_ZIP_JOB: jobFile },
        }, (error, stdout, stderr) => {
            fs.rmSync(folder, { recursive: true, force: true });
            if (error) {
                const reason = /(outside its folder[^\r\n<]*)/.exec(stderr)?.[1] || stderr.trim().split(/\r?\n/)[0] || error.message;
                reject(new Error(`The zip file could not be ${job.action === 'write' ? 'made' : 'unpacked'}: ${reason}`));
                return;
            }
            try { resolve(JSON.parse(stdout.trim().split(/\r?\n/).pop())); }
            catch { reject(new Error('The zip tool gave no answer.')); }
        });
    });
}

// files: [{ source, name }]. Resolves { skipped: [paths that could not be read] }.
const write = (zip, files) => run({ action: 'write', zip, files });

// targets: [{ prefix, destination, isFile }]. Nothing is written if any entry
// would land outside its destination.
const extract = (zip, targets) => run({ action: 'extract', zip, targets });

module.exports = { write, extract };
