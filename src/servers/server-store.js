'use strict';

// Reading and writing servers.json, the one file that must never be lost.

const fs = require('fs');

// Upgrades entries saved by older versions.
function normalizeServer(server) {
    const upgraded = { ...server };

    // The install wizard saved ports as [{ id, default }]; everything that reads
    // them expects { [id]: { port } }, so custom ports were silently ignored.
    if (Array.isArray(upgraded.firewallPorts)) {
        upgraded.firewallPorts = Object.fromEntries(
            upgraded.firewallPorts
                .filter(entry => entry && entry.id && Number.isInteger(entry.default))
                .map(entry => [entry.id, { port: entry.default }])
        );
    }

    // 7 Days to Die never read commands from stdin; it is now driven over telnet.
    if (upgraded.type === '7-days-to-die') {
        upgraded.category = 'POWERSHELL_BRIDGE';
        upgraded.playerListCommand = 'listplayers';
        // 8080 is the web control panel, saved by an old form default.
        if (String(upgraded.apiPort) === '8080') upgraded.apiPort = '8081';
    }
    return upgraded;
}

// A server being added restarts after a crash unless told otherwise. Ones already
// on the list are left as they are.
function newServer(server) {
    return { ...server, autoRestart: server.autoRestart ?? true };
}

// A marker left beside the list after it was found corrupt. Anything saved from
// then on may be missing servers, even once the file parses again after a restart.
const incompleteMarker = filePath => `${filePath}.incomplete`;
const isIncomplete     = filePath => fs.existsSync(incompleteMarker(filePath));
const clearIncomplete  = filePath => fs.rmSync(incompleteMarker(filePath), { force: true });

// Returns { servers, problem }. A file that cannot be parsed is copied aside
// first, because the next save would otherwise replace it with an empty list.
function readServers(filePath) {
    if (!fs.existsSync(filePath)) return { servers: [], problem: null };
    try {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        if (!Array.isArray(parsed)) throw new Error('the file does not contain a list');
        return { servers: parsed, problem: null };
    } catch (error) {
        const backupPath = `${filePath}.corrupt-${new Date().toISOString().replace(/[:.]/g, '-')}.bak`;
        let copied = false;
        try { fs.copyFileSync(filePath, backupPath); copied = true; } catch { /* reported below */ }
        try { fs.writeFileSync(incompleteMarker(filePath), ''); } catch { /* the problem is still reported */ }
        return {
            servers: [],
            problem: `servers.json is corrupt (${error.message}). ${copied ? `A copy was kept at ${backupPath}.` : 'A backup copy could NOT be made.'}`,
        };
    }
}

// Write to a temp file, then rename over the original, so a crash or power cut
// cannot leave a half-written list behind.
function writeServers(filePath, servers) {
    const temporaryPath = `${filePath}.tmp`;
    fs.writeFileSync(temporaryPath, JSON.stringify(servers, null, 2));
    try {
        fs.renameSync(temporaryPath, filePath);
    } catch (error) {
        // Windows refuses the rename while a scanner holds the file open.
        if (error.code !== 'EPERM' && error.code !== 'EACCES' && error.code !== 'EBUSY') throw error;
        fs.copyFileSync(temporaryPath, filePath);
        fs.unlinkSync(temporaryPath);
    }
}

module.exports = { normalizeServer, newServer, readServers, writeServers, isIncomplete, clearIncomplete };
