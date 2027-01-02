'use strict';

// Sends Ctrl+C to a server running in its own console, which is how many
// dedicated servers expect to be told to save and quit. Windows only delivers it
// from a process attached to that console, so a short-lived helper does it.

const { execFile } = require('child_process');

const HELPER_TIMEOUT_MILLISECONDS = 30000;

// Windows lets a process be started with Ctrl+C switched off, and everything it
// starts inherits that. A launcher runs this first so the game can receive it.
const ALLOW_CTRL_C_SCRIPT = "Add-Type -Namespace Rsm -Name ConsoleLaunch -MemberDefinition '[DllImport(\"kernel32.dll\")] public static extern bool SetConsoleCtrlHandler(IntPtr handler, bool add);'; [void][Rsm.ConsoleLaunch]::SetConsoleCtrlHandler([IntPtr]::Zero, $false)";

function helperScript(pid) {
    return `
$ErrorActionPreference = 'Stop'
Add-Type -Namespace Rsm -Name ConsoleSignal -MemberDefinition @'
[DllImport("kernel32.dll")] public static extern bool FreeConsole();
[DllImport("kernel32.dll", SetLastError = true)] public static extern bool AttachConsole(uint processId);
[DllImport("kernel32.dll")] public static extern bool SetConsoleCtrlHandler(IntPtr handler, bool add);
[DllImport("kernel32.dll", SetLastError = true)] public static extern bool GenerateConsoleCtrlEvent(uint ctrlEvent, uint groupId);
'@
[void][Rsm.ConsoleSignal]::FreeConsole()
if (-not [Rsm.ConsoleSignal]::AttachConsole(${pid})) { exit 2 }
[void][Rsm.ConsoleSignal]::SetConsoleCtrlHandler([IntPtr]::Zero, $true)
if (-not [Rsm.ConsoleSignal]::GenerateConsoleCtrlEvent(0, 0)) { exit 3 }
Start-Sleep -Milliseconds 500
`;
}

function sendCtrlC(pid) {
    if (!Number.isInteger(pid) || pid <= 0) return Promise.reject(new Error('A process id is required.'));
    const encoded = Buffer.from(helperScript(pid), 'utf16le').toString('base64');
    return new Promise((resolve, reject) => {
        execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
            { windowsHide: true, timeout: HELPER_TIMEOUT_MILLISECONDS },
            (error) => {
                if (error) reject(new Error(`Could not send Ctrl+C to process ${pid} (code ${error.code}).`));
                else resolve(true);
            });
    });
}

module.exports = { sendCtrlC, ALLOW_CTRL_C_SCRIPT };
