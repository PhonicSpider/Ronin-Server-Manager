'use strict';

// Plugins for the Source games: SourceMod (Team Fortress 2, Left 4 Dead 2) and
// CounterStrikeSharp (Counter-Strike 2), both on Metamod:Source, from their
// makers' GitHub releases, and plugin files the owner picks.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { isNewer } = require('./loader-check');

const API = 'https://api.github.com/repos';
const METAMOD = 'alliedmodders/metamod-source';
const SOURCEMOD = 'alliedmodders/sourcemod';
const CSSHARP = 'roflmuffin/CounterStrikeSharp';
// Kept in the game folder: what the loader put there, so removal takes only that.
const LIST = path.join('addons', 'rsm-loader.json');
const LARGEST_PLUGIN = 5 * 1024 * 1024;
const LARGEST_UNPACKED = 200 * 1024 * 1024;
// The owner's to edit: never overwritten, never removed.
const SETTINGS = /^(cfg\/|addons\/sourcemod\/configs\/|addons\/counterstrikesharp\/configs\/)/;
const METAMOD_LINE = 'csgo/addons/metamod';

const sourceMod = {
    loader: 'SourceMod',
    parts: [
        { repo: METAMOD, series: '1.12.', asset: /^mmsource-.*-windows\.zip$/ },
        { repo: SOURCEMOD, series: '1.12.', asset: /^sourcemod-.*-windows\.zip$/ },
    ],
    marker: path.join('addons', 'sourcemod', 'bin'),
    detail: 'with Metamod:Source 1.12',
    addLabel: 'Add plugin file',
    extension: 'smx',
    hint: 'Downloads SourceMod and Metamod:Source, which it runs on, from their GitHub pages (about 70 MB). Stop the server first.',
    without: 'Plugins for this game need SourceMod.',
    loaded: 'SourceMod\'s own built-in plugins are not listed. A new plugin loads at the next map change.',
};

const GAMES = {
    'team-fortress-2': { ...sourceMod, folder: 'tf', info: 'gameinfo.txt' },
    'left-4-dead-2': { ...sourceMod, folder: 'left4dead2', info: 'gameinfo.txt' },
    'counter-strike-2': {
        loader: 'CounterStrikeSharp',
        parts: [
            // CounterStrikeSharp asks for Metamod 2, which GitHub marks as a pre-release.
            { repo: METAMOD, series: '2.', asset: /^mmsource-.*-windows\.zip$/, prerelease: true },
            { repo: CSSHARP, latest: true, asset: /^counterstrikesharp-with-runtime-windows-.*\.zip$/, into: '' },
        ],
        marker: path.join('addons', 'counterstrikesharp', 'api'),
        detail: 'with Metamod:Source 2.0 (a test build)',
        addLabel: 'Add plugin (zip)',
        extension: 'zip',
        folder: path.join('game', 'csgo'),
        info: 'gameinfo.gi',
        hint: 'Downloads CounterStrikeSharp and Metamod:Source from their GitHub pages (about 70 MB). Stop the server first. Server Manager sets it up again after updating the server. Windows also needs the Microsoft Visual C++ Redistributable.',
        without: 'Plugins for this game need CounterStrikeSharp. Valve bans hosts for plugins that fake skins, ranks or items.',
        loaded: 'A running server reloads a replaced plugin by itself.',
    },
};

// The names and unpacked sizes a zip says it holds.
function zipNames(file) {
    const data = fs.readFileSync(file);
    const end = data.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    if (end < 0) throw new Error(`${path.basename(file)} is not a zip file.`);
    const count = data.readUInt16LE(end + 10);
    let at = end - data.readUInt32LE(end + 12);
    const entries = [];
    for (let index = 0; index < count; index += 1) {
        if (at < 0 || at + 46 > end || data.readUInt32LE(at) !== 0x02014b50) throw new Error(`${path.basename(file)} is not a zip file.`);
        const length = data.readUInt16LE(at + 28);
        entries.push({ name: data.toString('utf8', at + 46, at + 46 + length), size: data.readUInt32LE(at + 24) });
        at += 46 + length + data.readUInt16LE(at + 30) + data.readUInt16LE(at + 32);
    }
    return entries;
}

const filesUnder = (folder, prefix = '') => fs.readdirSync(path.join(folder, prefix), { withFileTypes: true }).flatMap(entry => {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    return entry.isDirectory() ? filesUnder(folder, rel) : entry.isFile() ? [rel] : [];
});

// `sharing` answers every server that runs from the same files, this one included.
// `hold` keeps them from being started or updated while those files change.
function createSourcePlugins({ findServer, isRunning, sharing, hold, fetchJson, download, unzip, pickFiles, trash, record, tempDir, checkJson = fetchJson }) {
    function sourceServer(id) {
        const server = findServer(id);
        if (!server) throw new Error('That server no longer exists.');
        if (!GAMES[server.type]) throw new Error('That game has no plugins here.');
        return server;
    }

    // The folder that holds the game's own gameinfo file.
    function gameFolder(server) {
        const game = GAMES[server.type];
        const start = server.workingDir || (server.path ? path.dirname(server.path) : '');
        for (let folder = start; folder && folder !== path.dirname(folder); folder = path.dirname(folder)) {
            if (fs.existsSync(path.join(folder, game.folder, game.info))) return path.join(folder, game.folder);
        }
        throw new Error('The game\'s files were not found. Set the server folder in Launch Settings first.');
    }

    const listOf = folder => {
        try { return JSON.parse(fs.readFileSync(path.join(folder, LIST), 'utf8')); }
        catch (error) {
            if (error.code === 'ENOENT') return null;
            throw new Error(`${LIST} could not be read: ${error.message}`);
        }
    };
    const installed = (game, folder) => (fs.existsSync(path.join(folder, game.marker)) ? listOf(folder) : null);

    // Rewrites Counter-Strike 2's search paths, with or without Metamod's line.
    // `dryRun` only finds out whether that can be done.
    function setMetamodLine(folder, wanted, dryRun = false) {
        const file = path.join(folder, 'gameinfo.gi');
        const text = fs.readFileSync(file, 'utf8');
        let next = text.replace(new RegExp(`^[ \\t]*Game[ \\t]+${METAMOD_LINE}[ \\t]*\\r?\\n`, 'gm'), '');
        if (wanted) {
            const anchor = /^([ \t]*)Game_LowViolence[ \t]+csgo_lv[^\r\n]*(\r?\n)/m;
            if (!anchor.test(next)) throw new Error('gameinfo.gi is not laid out as expected, so Metamod could not be switched on.');
            next = next.replace(anchor, (line, indent, newline) => `${line}${indent}Game\t${METAMOD_LINE}${newline}`);
        }
        if (next !== text && !dryRun) fs.writeFileSync(file, next);
    }

    function pluginsIn(game, folder, list) {
        const where = path.join(folder, 'addons', game.extension === 'smx' ? 'sourcemod' : 'counterstrikesharp', 'plugins');
        if (!fs.existsSync(where)) return [];
        const shipped = new Set(list?.files || []);
        return fs.readdirSync(where, { withFileTypes: true }).flatMap(entry => {
            const { name } = entry;
            if (game.extension === 'smx') {
                return entry.isFile() && /\.smx$/i.test(name) && !shipped.has(`addons/sourcemod/plugins/${name}`)
                    ? [{ name, title: name.replace(/\.smx$/i, ''), detail: name }] : [];
            }
            return entry.isDirectory() ? [{ name, title: name, detail: `folder ${name}` }] : [];
        }).sort((a, b) => a.name.localeCompare(b.name));
    }

    async function state(id) {
        const server = sourceServer(id);
        const game = GAMES[server.type];
        const folder = gameFolder(server);
        const list = installed(game, folder);
        return {
            source: true,
            loader: list ? { title: `${game.loader} ${list.version}`, detail: game.detail } : null,
            loaderName: game.loader,
            hint: game.hint,
            note: list ? game.loaded : game.without,
            addLabel: game.addLabel,
            running: isRunning(server),
            plugins: list ? pluginsIn(game, folder, list) : [],
        };
    }

    async function newest(part, get) {
        const answer = await get(`${API}/${part.repo}/releases${part.latest ? '/latest' : '?per_page=100'}`);
        return part.latest ? answer : answer.find(one => one.tag_name.startsWith(part.series) && (part.prerelease || !one.prerelease));
    }
    const versionOf = release => String(release.tag_name).replace(/^v/, '');

    // Whether the installed loader has a newer release. The loader is the last part.
    async function check(id) {
        const server = sourceServer(id);
        const game = GAMES[server.type];
        const list = installed(game, gameFolder(server));
        if (!list) return { update: null, failed: false };
        try {
            const release = await newest(game.parts.at(-1), checkJson);
            if (!release) return { update: null, failed: true };
            const version = versionOf(release);
            return { update: isNewer(version, list.version) ? version : null, failed: false };
        } catch (error) {
            console.warn(`[RSM] Could not check for a newer ${game.loader}: ${error.message}`);
            return { update: null, failed: true };
        }
    }

    // The newest release of one part, checked against GitHub's digest and unpacked into `into`.
    async function fetchPart(part, work, into) {
        const release = await newest(part, fetchJson);
        const asset = release?.assets?.find(one => part.asset.test(one.name));
        const digest = /^sha256:([0-9a-f]{64})$/i.exec(asset?.digest || '')?.[1];
        if (!digest || !asset.browser_download_url?.startsWith(`https://github.com/${part.repo}/releases/download/`)) {
            throw new Error(`The newest download from ${part.repo} could not be checked, so it was not used.`);
        }
        const zip = path.join(work, asset.name);
        await download(asset.browser_download_url, zip);
        if (crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex') !== digest.toLowerCase()) {
            throw new Error(`The download of ${asset.name} did not match GitHub's record, so it was not used.`);
        }
        await unzip(zip, into);
        return versionOf(release);
    }

    const stopped = (servers) => {
        if (servers.some(isRunning)) throw new Error('Stop the server first.');
    };
    // Runs `work` with every server on these files stopped and held.
    async function holding(id, work) {
        const together = await sharing(sourceServer(id));
        stopped(together);
        await hold(together, async () => {
            stopped(together);
            await work(() => stopped(together));
        });
    }

    // Removes what an earlier list put there, except settings and anything in `keep`.
    function removeListed(folder, files, keep = new Set()) {
        for (const rel of files) {
            // The list is a file on disk: only what is plainly under addons goes.
            const clean = path.posix.normalize(String(rel));
            if (clean !== rel || !clean.startsWith('addons/') || clean.includes('\\') || SETTINGS.test(clean) || keep.has(clean)) continue;
            const target = path.join(folder, clean);
            fs.rmSync(target, { force: true });
            for (let up = path.dirname(target); up !== path.join(folder, 'addons') && fs.existsSync(up) && !fs.readdirSync(up).length; up = path.dirname(up)) {
                fs.rmdirSync(up);
            }
        }
    }

    async function addLoader(id) {
        const server = sourceServer(id);
        const game = GAMES[server.type];
        const folder = gameFolder(server);
        await holding(id, async (check) => {
            const work = fs.mkdtempSync(path.join(tempDir(), 'rsm-loader-'));
            try {
                const staged = path.join(work, 'files');
                let version = '';
                for (const part of game.parts) version = await fetchPart(part, work, staged);
                // Checked again before writing: a server can be adopted meanwhile.
                check();
                if (server.type === 'counter-strike-2') setMetamodLine(folder, true, true);
                const files = filesUnder(staged);
                const old = listOf(folder);
                if (old) removeListed(folder, old.files, new Set(files));
                for (const rel of files) {
                    const target = path.join(folder, rel);
                    if (SETTINGS.test(rel) && fs.existsSync(target)) continue;
                    fs.mkdirSync(path.dirname(target), { recursive: true });
                    fs.copyFileSync(path.join(staged, rel), target);
                }
                fs.writeFileSync(path.join(folder, LIST), JSON.stringify({ version, files }));
                if (server.type === 'counter-strike-2') setMetamodLine(folder, true);
                record(id, 'plugin-added', old ? `updated ${game.loader} to ${version}.` : `added ${game.loader} ${version}.`);
            } finally {
                fs.rmSync(work, { recursive: true, force: true });
            }
        });
        return state(id);
    }

    async function removeLoader(id) {
        const server = sourceServer(id);
        const game = GAMES[server.type];
        const folder = gameFolder(server);
        await holding(id, async () => {
            if (server.type === 'counter-strike-2') setMetamodLine(folder, false);
            removeListed(folder, listOf(folder)?.files || []);
            fs.rmSync(path.join(folder, LIST), { force: true });
            record(id, 'plugin-removed', `removed ${game.loader}.`);
        });
        return state(id);
    }

    // A SourceMod plugin is one file.
    function addFile(folder, file) {
        const name = path.basename(file);
        if (!/\.smx$/i.test(name)) throw new Error('A plugin is a .smx file.');
        if (fs.statSync(file).size > LARGEST_PLUGIN) throw new Error(`${name} is too large to be a plugin.`);
        const target = path.join(folder, 'addons', 'sourcemod', 'plugins', name);
        return async () => {
            if (path.resolve(file).toLowerCase() === path.resolve(target).toLowerCase()) return name;
            if (fs.existsSync(target)) await trash(target);
            fs.mkdirSync(path.dirname(target), { recursive: true });
            fs.copyFileSync(file, target);
            return name;
        };
    }

    // A CounterStrikeSharp plugin is a folder X holding X.dll, somewhere in a zip.
    function addZip(folder, file) {
        const name = path.basename(file);
        if (!/\.zip$/i.test(name)) throw new Error('A plugin comes as a .zip file.');
        const entries = zipNames(file);
        if (entries.some(entry => /(^|[\\/])\.\.([\\/]|$)|^[\\/]|:/.test(entry.name))) {
            throw new Error(`${name} has files that would land outside the plugin folder.`);
        }
        if (entries.reduce((sum, entry) => sum + entry.size, 0) > LARGEST_UNPACKED) throw new Error(`${name} is too large to be a plugin.`);
        return async () => {
            const work = fs.mkdtempSync(path.join(tempDir(), 'rsm-plugin-'));
            try {
                await unzip(file, work);
                const found = filesUnder(work).filter(rel => /\.dll$/i.test(rel)).flatMap(rel => {
                    const parts = rel.split('/');
                    // Shared libraries are laid out like plugins but are not.
                    if (parts.some(part => part.toLowerCase() === 'shared')) return [];
                    const plugin = parts.at(-1).slice(0, -4);
                    return parts.at(-2)?.toLowerCase() === plugin.toLowerCase() ? [{ plugin: parts.at(-2), from: parts.slice(0, -1).join('/') }] : [];
                });
                // Or the plugin's files sit loose at the top of the zip.
                if (!found.length) {
                    const loose = fs.readdirSync(work).filter(entry => /\.dll$/i.test(entry));
                    if (loose.length === 1) found.push({ plugin: loose[0].slice(0, -4), from: '' });
                }
                // A DLL called ".dll" or "..dll" would name the plugins folder itself, or above it.
                if (!found.length || found.some(one => /^\.*$/.test(one.plugin))) throw new Error(`${name} is not laid out as a plugin.`);
                for (const { plugin, from } of found) {
                    const target = path.join(folder, 'addons', 'counterstrikesharp', 'plugins', plugin);
                    if (fs.existsSync(target)) await trash(target);
                    fs.cpSync(path.join(work, from), target, { recursive: true });
                }
                return found.map(one => one.plugin).join(', ');
            } finally {
                fs.rmSync(work, { recursive: true, force: true });
            }
        };
    }

    async function addFiles(id) {
        const server = sourceServer(id);
        const game = GAMES[server.type];
        const folder = gameFolder(server);
        if (!installed(game, folder)) throw new Error(`Add ${game.loader} first.`);
        const picked = await pickFiles(game.extension);
        // All are checked before any is copied.
        const adds = picked.map(file => (game.extension === 'smx' ? addFile : addZip)(folder, file));
        for (const add of adds) record(id, 'plugin-added', `added the plugin ${await add()}.`);
        return state(id);
    }

    async function remove(id, name) {
        const server = sourceServer(id);
        const game = GAMES[server.type];
        const folder = gameFolder(server);
        const list = installed(game, folder);
        if (!pluginsIn(game, folder, list).some(one => one.name === name)) throw new Error('That is not one of this server\'s plugins.');
        await trash(path.join(folder, 'addons', game.extension === 'smx' ? 'sourcemod' : 'counterstrikesharp', 'plugins', name));
        record(id, 'plugin-removed', `removed the plugin ${name}.`);
        return state(id);
    }

    // A Counter-Strike 2 update puts gameinfo.gi back as Valve ships it. `ids` are
    // the servers on these files, for their history.
    async function afterUpdate(root, ids = []) {
        const folder = path.join(root, GAMES['counter-strike-2'].folder);
        if (!fs.existsSync(path.join(folder, 'gameinfo.gi')) || !installed(GAMES['counter-strike-2'], folder)) return;
        try {
            setMetamodLine(folder, true);
        } catch (error) {
            // The server still starts, without plugins; failing here would leave it stopped.
            for (const id of ids) record(id, 'plugin-removed', `the plugins are off after the update: ${error.message}`);
        }
    }

    return { state, check, addLoader, addFiles, remove, removeLoader, afterUpdate, gameFolder };
}

const hasSourcePlugins = type => Object.hasOwn(GAMES, type);

module.exports = { createSourcePlugins, hasSourcePlugins, zipNames };
