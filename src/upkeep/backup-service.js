'use strict';

// Makes, lists, trims and restores one server's backups. Which files matter is
// decided by locate() (public/configs/save-locations.js).

const fs = require('fs');
const path = require('path');

const INDEX = 'index.json';
const MANIFEST = 'rsm-backup.json';
const SPACE_MARGIN = 200 * 1024 * 1024;

const folderName = name => String(name || 'server').replace(/[\\/:*?"<>|\u0000-\u001F]/g, '-').replace(/^\.+|[. ]+$/g, '').slice(0, 80) || 'server';

// Every file under a path, leaving out excluded folder names and links.
function filesUnder(target, exclude = [], found = []) {
    const stats = fs.lstatSync(target);
    if (stats.isSymbolicLink()) return found;
    if (!stats.isDirectory()) {
        found.push({ file: target, bytes: stats.size });
        return found;
    }
    for (const name of fs.readdirSync(target)) {
        if (!exclude.includes(name)) filesUnder(path.join(target, name), exclude, found);
    }
    return found;
}

async function defaultFreeBytes(folder) {
    const stats = await fs.promises.statfs(folder);
    return stats.bavail * stats.bsize;
}

// True when `folder` is `other` or holds it.
function holds(folder, other) {
    const inside = path.relative(folder, other);
    return !inside.startsWith('..') && !path.isAbsolute(inside);
}

function createBackupService({ archive, locate, destinationRoot, now = () => new Date(), freeBytes = defaultFreeBytes }) {
    // A renamed server keeps using the folder that already holds its backups.
    function serverFolder(server) {
        const root = destinationRoot();
        const named = path.join(root, folderName(server.name));
        if (!fs.existsSync(root)) return named;
        const holds = folder => readIndex(folder).some(entry => entry.serverId === server.id);
        if (holds(named)) return named;
        return fs.readdirSync(root).map(name => path.join(root, name)).find(holds) || named;
    }

    function readIndex(folder) {
        try {
            const parsed = JSON.parse(fs.readFileSync(path.join(folder, INDEX), 'utf8'));
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }
    const writeIndex = (folder, entries) => {
        const file = path.join(folder, INDEX);
        fs.writeFileSync(`${file}.tmp`, JSON.stringify(entries, null, 2));
        fs.renameSync(`${file}.tmp`, file);
    };

    // Newest first.
    function list(server) {
        const folder = serverFolder(server);
        return readIndex(folder)
            .filter(entry => entry.serverId === server.id && fs.existsSync(path.join(folder, entry.name)))
            .sort((a, b) => b.created.localeCompare(a.created));
    }

    function prune(server, keep) {
        const folder = serverFolder(server);
        const old = list(server).filter(entry => entry.reason !== 'before-restore').slice(Math.max(1, keep));
        if (!old.length) return;
        for (const entry of old) fs.rmSync(path.join(folder, entry.name), { force: true });
        writeIndex(folder, readIndex(folder).filter(entry => !old.some(gone => gone.name === entry.name)));
    }

    // A restore moves a save folder aside, which must never take the backups with it.
    async function places(server) {
        const found = await locate(server);
        const bad = found.find(entry => holds(entry.path, destinationRoot()));
        if (bad) throw new Error(`"${bad.label}" holds the backup folder. Choose a different save folder or backup folder.`);
        return found;
    }

    // reason: manual | scheduled | before-update | before-restart | before-restore
    async function create(server, { reason = 'manual', keep = 0, live = false } = {}) {
        const present = (await places(server)).filter(entry => fs.existsSync(entry.path));
        const entries = [];
        const files = [];
        let size = 0;
        for (const [index, entry] of present.entries()) {
            const isFile = !fs.statSync(entry.path).isDirectory();
            entries.push({ index, label: entry.label, isFile });
            for (const { file, bytes } of filesUnder(entry.path, entry.exclude)) {
                const inside = isFile ? path.basename(file) : path.relative(entry.path, file).split(path.sep).join('/');
                files.push({ source: file, name: `${index}/${inside}` });
                size += bytes;
            }
        }
        if (!files.length) throw new Error('There is nothing to back up yet. Start the server once so it creates its world.');

        const folder = serverFolder(server);
        fs.mkdirSync(folder, { recursive: true });
        // Worlds usually shrink a lot, but a full disk would break a running server.
        if (await freeBytes(folder) < size / 2 + SPACE_MARGIN) {
            throw new Error(`There is not enough free space for a backup in ${folder}.`);
        }

        const created = now().toISOString();
        const name = `${created.replace(/[:.]/g, '-')}-${reason}.zip`;
        const file = path.join(folder, name);
        const manifestFile = `${file}.manifest`;
        fs.writeFileSync(manifestFile, JSON.stringify({ version: 1, serverName: server.name, type: server.type, created, reason, live, entries }));
        let skipped;
        try {
            ({ skipped } = await archive.write(`${file}.part`, [{ source: manifestFile, name: MANIFEST }, ...files]));
            fs.renameSync(`${file}.part`, file);
        } finally {
            fs.rmSync(manifestFile, { force: true });
            fs.rmSync(`${file}.part`, { force: true });
        }

        const record = { name, serverId: server.id, created, reason, live, entries, bytes: fs.statSync(file).size, skipped: skipped.length };
        writeIndex(folder, [...readIndex(folder), record]);
        // An incomplete copy never costs an older, complete one.
        if (keep > 0 && !skipped.length) prune(server, keep);
        return { ...record, file, skipped, files: files.map(one => one.name.replace(/^\d+/, index => entries[index].label)) };
    }

    // The server must be stopped. The current world is backed up first, then
    // swapped out, and put back if unpacking fails.
    async function restore(server, name) {
        const record = list(server).find(entry => entry.name === name);
        if (!record) throw new Error('That backup is not one of this server\'s backups.');
        const current = await places(server);
        const targets = record.entries.map(saved => {
            const match = current.find(entry => entry.label === saved.label);
            if (!match) throw new Error(`This server no longer has a place for "${saved.label}". Check its settings before restoring.`);
            return { prefix: `${saved.index}/`, destination: match.path, isFile: saved.isFile, exclude: match.exclude || [] };
        });

        let safety = null;
        if (current.some(entry => fs.existsSync(entry.path))) safety = await create(server, { reason: 'before-restore' });

        const moved = [];
        try {
            for (const target of targets) {
                if (!fs.existsSync(target.destination)) continue;
                const aside = `${target.destination}.rsm-old`;
                if (fs.existsSync(aside)) throw new Error(`A copy from an earlier restore is still at ${aside}. Move it away first.`);
                fs.renameSync(target.destination, aside);
                moved.push({ ...target, aside });
            }
            await archive.extract(path.join(serverFolder(server), name), targets.map(({ prefix, destination, isFile }) => ({ prefix, destination, isFile })));
        } catch (error) {
            for (const { destination, aside } of moved) {
                fs.rmSync(destination, { recursive: true, force: true });
                fs.renameSync(aside, destination);
            }
            throw error;
        }

        for (const { destination, aside, exclude } of moved) {
            for (const left of exclude) {
                const from = path.join(aside, left);
                if (fs.existsSync(from) && !fs.existsSync(path.join(destination, left))) fs.renameSync(from, path.join(destination, left));
            }
            // Keep the swapped-out copy if the safety backup missed anything.
            if (!safety?.skipped.length) fs.rmSync(aside, { recursive: true, force: true });
        }
        return { restored: name, safety: safety?.name || null };
    }

    return { create, list, restore };
}

module.exports = { createBackupService, filesUnder, holds };
