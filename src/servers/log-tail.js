'use strict';

// Follows a game server's log. `logPath` may be the log file itself or the
// folder the server writes log files into; neither has to exist yet.

const fs = require('fs');
const path = require('path');

const BACKFILL_BYTES = 50000;
const MAXIMUM_PARTIAL_LINE = 64 * 1024;

function fileStats(filePath) {
    try { return fs.statSync(filePath); } catch { return null; }
}

// The log to follow right now: { filePath, stats } or null.
function findCurrentLog(logPath) {
    const stats = fileStats(logPath);
    if (!stats) return null;
    if (!stats.isDirectory()) return { filePath: logPath, stats };

    let newest = null;
    let names;
    try { names = fs.readdirSync(logPath); } catch { return null; }
    for (const name of names) {
        if (!/\.log$|^output_log.*\.txt$/i.test(name)) continue;
        const filePath = path.join(logPath, name);
        const candidateStats = fileStats(filePath);
        if (!candidateStats || !candidateStats.isFile()) continue;
        if (!newest || candidateStats.mtimeMs > newest.stats.mtimeMs) newest = { filePath, stats: candidateStats };
    }
    return newest || findRunFolderLog(logPath, names);
}

// Some servers start a new folder for every run, each with its own console.log
// beside files that hold only part of the output.
function findRunFolderLog(logPath, names) {
    let newest = null;
    for (const name of names) {
        const filePath = path.join(logPath, name, 'console.log');
        const stats = fileStats(filePath);
        if (stats?.isFile() && (!newest || stats.mtimeMs > newest.stats.mtimeMs)) newest = { filePath, stats };
    }
    return newest;
}

function readRange(filePath, start, length) {
    const buffer = Buffer.alloc(length);
    const descriptor = fs.openSync(filePath, 'r');
    try {
        const bytesRead = fs.readSync(descriptor, buffer, 0, length, start);
        return buffer.subarray(0, bytesRead);
    } finally {
        fs.closeSync(descriptor);
    }
}

// Calls onText with whole lines as they appear; onFile when a file is picked up.
// `since` (epoch ms) marks a fresh launch: a file last written before then holds
// an earlier run, so only what is added to it afterwards is shown.
// Returns { stop, hasFile }.
function tailLog({ logPath, onText, onFile = () => {}, intervalMilliseconds = 1000, since = 0 }) {
    let currentPath = null;
    let position = 0;
    let partialLine = Buffer.alloc(0);
    // Where reading stopped in files followed before, so going back does not replay them.
    const positions = new Map();

    function poll() {
        const found = findCurrentLog(logPath);
        if (!found) return;
        const { filePath, stats } = found;

        if (filePath !== currentPath) {
            if (currentPath !== null) positions.set(currentPath, position - partialLine.length);
            currentPath = filePath;
            position = positions.get(filePath) ?? (stats.mtimeMs < since ? stats.size : Math.max(0, stats.size - BACKFILL_BYTES));
            partialLine = Buffer.alloc(0);
            onFile(filePath);
        }
        if (stats.size < position) position = 0; // truncated: a new run reused the name
        if (stats.size === position) return;

        // Cap one read so a runaway log cannot allocate gigabytes.
        const start = Math.max(position, stats.size - 4 * BACKFILL_BYTES);
        const chunk = readRange(filePath, start, stats.size - start);
        position = start + chunk.length;

        const combined = Buffer.concat([partialLine, chunk]);
        const lastNewline = combined.lastIndexOf(0x0a);
        if (lastNewline === -1 && combined.length < MAXIMUM_PARTIAL_LINE) {
            partialLine = combined;
            return;
        }
        const cut = lastNewline === -1 ? combined.length : lastNewline + 1;
        partialLine = combined.subarray(cut);
        onText(combined.subarray(0, cut).toString('utf8').replace(/\0/g, ''));
    }

    function safePoll() {
        try { poll(); } catch (error) {
            if (error.code !== 'EBUSY') console.warn(`[RSM] log tail for ${logPath}: ${error.message}`);
        }
    }

    safePoll();
    const timer = setInterval(safePoll, intervalMilliseconds);
    return { stop: () => clearInterval(timer), hasFile: () => currentPath !== null };
}

// Drops blank lines and the game's console noise. The server keeps the filters
// it was saved with; the game's current ones are added so later fixes reach it.
function keepLines(text, server, game) {
    const patterns = [...(server.logNoisePatterns || []), ...(game?.backend?.logNoisePatterns || [])];
    return text.split(/\r?\n/)
        .filter(line => line.trim() !== '' && !patterns.some(pattern => line.toLowerCase().includes(pattern)))
        .join('\n');
}

module.exports = { tailLog, findCurrentLog, keepLines };
