'use strict';

// Rust plugins: Oxide from its GitHub releases, and plugin files the owner picks.
// Nothing comes from the OxideMod marketplace, whose terms do not allow it.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { isNewer } = require('./loader-check');

const RELEASE = 'https://api.github.com/repos/OxideMod/Oxide.Rust/releases/latest';
const DOWNLOADS = 'https://github.com/OxideMod/Oxide.Rust/releases/download/';
const ASSET = 'Oxide.Rust.zip';
const DLL = path.join('RustDedicated_Data', 'Managed', 'Oxide.Rust.dll');
const LARGEST_PLUGIN = 2 * 1024 * 1024;
const PLUGIN_NAME = /^[^\\/:*?"<>|]+\.cs$/i;

// `sharing` answers every server that runs from the same files, this one included.
// `hold` keeps them from being started or updated while those files change.
function createRustPlugins({ findServer, isRunning, rootOf, sharing, hold, fetchJson, download, unzip, pickFiles, trash, persist, record, update, tempDir, checkJson = fetchJson }) {
    function rustServer(id) {
        const server = findServer(id);
        if (!server) throw new Error('That server no longer exists.');
        if (server.type !== 'rust') throw new Error('Plugins are only for Rust servers.');
        return server;
    }
    const stopped = (server) => {
        if (isRunning(server)) throw new Error('Stop the server first.');
        return server;
    };
    const folderOf = root => path.join(root, 'oxide', 'plugins');
    const names = folder => (fs.existsSync(folder) ? fs.readdirSync(folder).filter(name => PLUGIN_NAME.test(name)).sort() : []);

    async function state(id) {
        const server = rustServer(id);
        const root = await rootOf(server);
        const installed = Boolean(server.oxide) && fs.existsSync(path.join(root, DLL));
        return { oxide: installed ? server.oxide : null, running: isRunning(server), plugins: names(folderOf(root)) };
    }

    // Whether the installed Oxide has a newer release.
    async function check(id) {
        const { oxide } = await state(id);
        if (!oxide) return { update: null, failed: false };
        try {
            const version = String((await checkJson(RELEASE)).tag_name);
            return { update: isNewer(version, oxide) ? version : null, failed: false };
        } catch (error) {
            console.warn(`[RSM] Could not check for a newer Oxide: ${error.message}`);
            return { update: null, failed: true };
        }
    }

    // Downloads the newest release, checks it and unpacks it into the server folder.
    async function install(root, check = () => {}) {
        const release = await fetchJson(RELEASE);
        const asset = release.assets?.find(one => one.name === ASSET);
        const digest = /^sha256:([0-9a-f]{64})$/i.exec(asset?.digest || '')?.[1];
        if (!digest || !asset.browser_download_url?.startsWith(DOWNLOADS)) {
            throw new Error('Oxide\'s newest release could not be checked, so it was not downloaded.');
        }
        const folder = fs.mkdtempSync(path.join(tempDir(), 'rsm-oxide-'));
        try {
            const zip = path.join(folder, ASSET);
            await download(asset.browser_download_url, zip);
            const found = crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex');
            if (found !== digest.toLowerCase()) throw new Error('The Oxide download did not match GitHub\'s record, so it was not used.');
            check();
            await unzip(zip, root);
        } finally {
            fs.rmSync(folder, { recursive: true, force: true });
        }
        return String(release.tag_name);
    }

    async function addOxide(id) {
        const server = rustServer(id);
        const together = await sharing(server);
        const allStopped = () => together.forEach(stopped);
        await hold(together, async () => {
            allStopped();
            // Checked again before unpacking: a server can be adopted meanwhile.
            const had = server.oxide;
            const version = await install(await rootOf(server), allStopped);
            for (const one of together) one.oxide = version;
            persist();
            record(id, 'plugin-added', had ? `updated Oxide to ${version}.` : `added Oxide ${version}.`);
        });
        return state(id);
    }

    async function addFiles(id) {
        const server = rustServer(id);
        if (!(await state(id)).oxide) throw new Error('Add Oxide first.');
        const picked = await pickFiles();
        // All are checked before any is copied.
        for (const file of picked) {
            if (!PLUGIN_NAME.test(path.basename(file))) throw new Error('A plugin is a .cs file.');
            if (fs.statSync(file).size > LARGEST_PLUGIN) throw new Error(`${path.basename(file)} is too large to be a plugin.`);
        }
        const folder = folderOf(await rootOf(server));
        fs.mkdirSync(folder, { recursive: true });
        for (const file of picked) {
            const target = path.join(folder, path.basename(file));
            if (path.resolve(file).toLowerCase() === path.resolve(target).toLowerCase()) continue;
            if (fs.existsSync(target)) await trash(target);
            fs.copyFileSync(file, target);
            record(id, 'plugin-added', `added the plugin ${path.basename(file)}.`);
        }
        return state(id);
    }

    async function remove(id, name) {
        const server = rustServer(id);
        const folder = folderOf(await rootOf(server));
        if (!names(folder).includes(name)) throw new Error('That file is not one of this server\'s plugins.');
        await trash(path.join(folder, name));
        record(id, 'plugin-removed', `removed the plugin ${name}.`);
        return state(id);
    }

    // A Rust update overwrites Oxide. `servers` are all that run from this folder.
    async function afterUpdate(root, servers) {
        const using = servers.filter(server => server.type === 'rust' && server.oxide);
        if (!using.length) return;
        const version = await install(root);
        for (const server of using) server.oxide = version;
        persist();
    }

    // The update checks every game file, which takes Oxide's changes out.
    async function removeOxide(id) {
        const together = await sharing(stopped(rustServer(id)));
        const had = together.map(one => one.oxide);
        // Taken from all of them first, or the update would put it straight back.
        for (const one of together) delete one.oxide;
        persist();
        try {
            await update(id, { restore: true });
        } catch (error) {
            together.forEach((one, index) => { if (had[index]) one.oxide = had[index]; });
            persist();
            throw error;
        }
        record(id, 'plugin-removed', 'removed Oxide.');
        return state(id);
    }

    return { state, check, addOxide, addFiles, remove, removeOxide, afterUpdate };
}

module.exports = { createRustPlugins, DLL };
