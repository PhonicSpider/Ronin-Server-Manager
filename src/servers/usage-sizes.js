'use strict';
// How much disk a server takes: its world, logs, backups and folder, and the
// space left on that drive. Read only, one file at a time so the app stays smooth.

const fs = require('fs');
const path = require('path');

const LOG_FOLDERS = ['logs', 'Logs', path.join('Saved', 'Logs'), path.join('ShooterGame', 'Saved', 'Logs')];

async function folderBytes(target) {
    let total = 0;
    const pending = [target];
    while (pending.length) {
        const current = pending.pop();
        let info;
        // Gone, locked or not allowed: that part is left out of the total.
        try { info = await fs.promises.lstat(current); } catch { continue; }
        if (info.isFile()) total += info.size;
        if (!info.isDirectory()) continue; // links are not followed
        try {
            for (const name of await fs.promises.readdir(current)) pending.push(path.join(current, name));
        } catch { continue; }
    }
    return total;
}

async function measureServer({ root, worlds = [], logPath, backups = [] }) {
    const own = [...new Set([logPath, ...LOG_FOLDERS.map(folder => root && path.join(root, folder))].filter(Boolean).map(one => path.resolve(one)))];
    // Windows names are not case sensitive: "logs" and "Logs" are one folder.
    const logs = [...new Map(own.map(one => [one.toLowerCase(), one])).values()];
    const sum = async list => {
        let total = 0;
        for (const one of list) total += await folderBytes(one);
        return total;
    };
    let free = null;
    let drive = null;
    if (root) {
        drive = path.parse(path.resolve(root)).root.slice(0, 2);
        try {
            const space = await fs.promises.statfs(root);
            free = space.bavail * space.bsize;
        } catch { /* shown as unknown */ }
    }
    return {
        world: await sum(worlds),
        logs: await sum(logs),
        backups: backups.reduce((total, one) => total + (one.bytes || 0), 0),
        backupCount: backups.length,
        folder: root ? await folderBytes(root) : null,
        free,
        drive,
    };
}

module.exports = { folderBytes, measureServer };
