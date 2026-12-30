'use strict';

// This PC's network speed. One background PowerShell reads Windows' adapter
// counters every 2 seconds and prints "milliseconds received sent"; the app only
// keeps the latest difference, so nothing here can hold up the window.

const { spawn } = require('child_process');

const STALE_MILLISECONDS = 10_000;
const RETRY_MILLISECONDS = 30_000;
const SAMPLE_LINE = /^(\d+) (\d+) (\d+)\s*$/;

// Real adapters only: a VPN or virtual switch would count the same bytes again.
// The loop ends with Server Manager, so no reader is left behind.
const readerScript = parentId => `
$clock = [Diagnostics.Stopwatch]::StartNew()
while (Get-Process -Id ${Number(parentId)} -ErrorAction SilentlyContinue) {
    $adapters = Get-NetAdapter -Physical -ErrorAction SilentlyContinue
    if (-not $adapters) { $adapters = Get-NetAdapter -ErrorAction SilentlyContinue }
    $stats = @($adapters | Get-NetAdapterStatistics -ErrorAction SilentlyContinue)
    $received = [uint64]0; $sent = [uint64]0
    foreach ($one in $stats) { $received += $one.ReceivedBytes; $sent += $one.SentBytes }
    [Console]::Out.WriteLine("$($clock.ElapsedMilliseconds) $received $sent")
    Start-Sleep -Seconds 2
}`;

function startReader() {
    return spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(readerScript(process.pid), 'utf16le').toString('base64')],
        { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
}

function createNetworkSpeed({ start = startReader, now = Date.now } = {}) {
    let reader = null;
    let previous = null;
    let speed = { rxSec: 0, txSec: 0 };
    let readAt = 0;
    let endedAt = -Infinity;
    let stopped = false;

    function take(line) {
        const match = SAMPLE_LINE.exec(line);
        if (!match) return;
        const [milliseconds, received, sent] = match.slice(1).map(Number);
        const seconds = previous ? (milliseconds - previous.milliseconds) / 1000 : 0;
        const rate = (value, before) => (seconds > 0 ? Math.max(0, (value - before) / seconds) : 0);
        speed = previous ? { rxSec: rate(received, previous.received), txSec: rate(sent, previous.sent) } : speed;
        previous = { milliseconds, received, sent };
        readAt = now();
    }

    function open() {
        const child = start();
        let pending = '';
        const ended = () => {
            if (reader !== child) return;
            reader = null;
            previous = null;
            endedAt = now();
        };
        reader = child;
        child.on('error', error => { console.warn('[RSM] network-speed -- the reader did not start:', error.message); ended(); });
        child.on('exit', ended);
        child.stdout.on('data', data => {
            const lines = (pending + data).split('\n');
            pending = lines.pop();
            lines.forEach(take);
        });
    }

    // The newest speed in bytes per second. The first call starts the reader.
    function latest() {
        if (!reader && !stopped && now() - endedAt >= RETRY_MILLISECONDS) open();
        return now() - readAt < STALE_MILLISECONDS ? speed : { rxSec: 0, txSec: 0 };
    }

    function stop() {
        stopped = true;
        reader?.kill();
    }

    return { latest, stop };
}

module.exports = { createNetworkSpeed, readerScript };
