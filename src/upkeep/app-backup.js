'use strict';

// "Back up everything": the server list, RSM's settings and, if wanted, every
// server's worlds, in one zip. Bringing it in only ever adds what is missing.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { filesUnder } = require('./backup-service');

const MANIFEST = 'rsm-app.json';

// Keys that only work on the PC that encrypted them.
const SECRET_KEYS = /^(apiKey|agentToken|.*Encrypted)$/i;
const withoutSecrets = value => JSON.parse(JSON.stringify(value || {}, (key, entry) => SECRET_KEYS.test(key) ? undefined : entry));

const portable = ({ status, pid, logs, ...server }) => server;

async function withTemporaryFolder(work) {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-app-backup-'));
    try { return await work(folder); }
    finally { fs.rmSync(folder, { recursive: true, force: true }); }
}

async function exportApp({ archive, file, servers, settings, locate, includeWorlds }) {
    const files = [];
    const worlds = [];
    if (includeWorlds) {
        for (const server of servers) {
            const entries = (await locate(server)).filter(entry => fs.existsSync(entry.path));
            for (const entry of entries) {
                const prefix = `w${worlds.length}/`;
                const isFile = !fs.statSync(entry.path).isDirectory();
                worlds.push({ serverId: server.id, label: entry.label, isFile, prefix });
                for (const { file: source } of filesUnder(entry.path, entry.exclude)) {
                    const inside = isFile ? path.basename(source) : path.relative(entry.path, source).split(path.sep).join('/');
                    files.push({ source, name: prefix + inside });
                }
            }
        }
    }
    return withTemporaryFolder(async folder => {
        const manifestFile = path.join(folder, MANIFEST);
        fs.writeFileSync(manifestFile, JSON.stringify({ version: 1, servers: servers.map(portable), settings: withoutSecrets(settings), worlds }));
        const partial = `${file}.part`;
        fs.rmSync(partial, { force: true });
        try {
            const { skipped } = await archive.write(partial, [{ source: manifestFile, name: MANIFEST }, ...files]);
            fs.renameSync(partial, file);
            return { file, servers: servers.length, skipped };
        } finally {
            fs.rmSync(partial, { force: true });
        }
    });
}

// The server entries, and so the folders, come from the file: confirmFolders
// shows the owner where worlds would go before anything is unpacked.
async function importApp({ archive, file, servers, locate, confirmFolders = async () => true }) {
    const manifest = await withTemporaryFolder(async folder => {
        const target = path.join(folder, MANIFEST);
        await archive.extract(file, [{ prefix: MANIFEST, destination: target, isFile: true }]);
        if (!fs.existsSync(target)) throw new Error('That file is not a Ronin Server Manager backup.');
        return JSON.parse(fs.readFileSync(target, 'utf8'));
    });
    if (manifest.version !== 1 || !Array.isArray(manifest.servers)) throw new Error('That file is not a Ronin Server Manager backup.');

    const known = new Set(servers.map(server => server.id));
    const added = [];
    const skipped = [];
    const targets = [];
    const keptFiles = [];
    for (const saved of manifest.servers) {
        if (known.has(saved.id)) { skipped.push(saved.name); continue; }
        const server = { ...saved, status: 'Offline', pid: null, logs: '' };
        added.push(server);
        const places = await locate(server);
        for (const world of (manifest.worlds || []).filter(entry => entry.serverId === server.id)) {
            const place = places.find(entry => entry.label === world.label);
            if (!place || fs.existsSync(place.path)) keptFiles.push(`${server.name}: ${world.label}`);
            else targets.push({ prefix: world.prefix, destination: place.path, isFile: world.isFile, name: `${server.name}: ${world.label}` });
        }
    }
    if (targets.length) {
        if (await confirmFolders(targets.map(target => target.destination))) await archive.extract(file, targets);
        else keptFiles.push(...targets.map(target => target.name));
    }
    return { added, skipped, keptFiles, settings: manifest.settings || {} };
}

module.exports = { exportApp, importApp };
