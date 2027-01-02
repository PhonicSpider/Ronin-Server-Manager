'use strict';

// Reads a modpack (.mrpack) or a server file into a plan: what to download, what
// to copy out of it, and what it runs on. Everything in it is a stranger's, so
// every path and address is checked here before anything is written.

const { HOSTS } = require('./safe-download');

const DEVICE_NAMES = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
// A loader's version ends up on the server's start line.
const LOADER_VERSION = /^\d+(\.\d+)+([-+][\w.]+)?$/;
// Who may run commands is the new owner's to say, not the pack author's.
const NOT_COPIED = /^(ops\.json|whitelist\.json|neoforge-.*-installer\.jar)$/i;
// A listed download is written as it arrives, so settings cannot be cleaned of
// the author's password there, and Server Manager's own note is its own.
const NOT_DOWNLOADED = /^(server\.properties|rsm-minecraft\.json)$/i;

function checkedVersion(version) {
    if (version && !LOADER_VERSION.test(version)) throw new Error('The pack names a loader version that is not a version number, so nothing was installed.');
    return version || null;
}

// A path that stays inside the server folder on Windows, with forward slashes.
function safeRelative(name) {
    const parts = String(name || '').replace(/\\/g, '/').split('/');
    const bad = parts.some(part => !part || part === '.' || part === '..' || /[<>:"|?*\u0000-\u001F]/.test(part)
        || /[. ]$/.test(part) || DEVICE_NAMES.test(part));
    if (bad) throw new Error(`The file is not allowed in a server folder, so nothing was installed: ${String(name).slice(0, 120)}`);
    return parts.join('/');
}

const files = zip => zip.entries.filter(entry => !entry.isDirectory);

function checkedDownload(file) {
    const url = file.downloads?.[0];
    let parsed = null;
    try { parsed = new URL(url); } catch { /* refused below */ }
    if (parsed?.protocol !== 'https:' || !HOSTS.has(parsed.hostname)) {
        throw new Error(`The pack asks for a file from ${parsed?.hostname || 'an unknown address'}, which is not a place Server Manager downloads from.`);
    }
    if (!/^[0-9a-f]{128}$/i.test(file.hashes?.sha512 || '')) throw new Error(`The pack gives no checksum for ${file.path}, so nothing was installed.`);
    return { path: safeRelative(file.path), url, sha512: file.hashes.sha512, size: file.fileSize };
}

function planPack(zip) {
    const index = zip.read('modrinth.index.json');
    if (!index) throw new Error('That file is not a Modrinth pack.');
    let pack;
    try { pack = JSON.parse(index.toString('utf8')); }
    catch { throw new Error('The pack file is damaged. Download it again.'); }
    if (pack.formatVersion !== 1 || !Array.isArray(pack.files)) throw new Error('That pack is in a format Server Manager does not know. Update Server Manager.');

    const needs = pack.dependencies || {};
    if (needs.forge) throw new Error('This pack uses Forge, which Server Manager cannot set up yet.');
    if (needs['quilt-loader']) throw new Error('This pack uses Quilt, which Server Manager cannot set up yet.');
    const loader = needs.neoforge ? 'neoforge' : needs['fabric-loader'] ? 'fabric' : 'vanilla';

    const wanted = pack.files.filter(file => file.env?.server !== 'unsupported');
    // Later folders win: server-overrides after overrides.
    const copies = new Map();
    for (const folder of ['overrides/', 'server-overrides/']) {
        for (const entry of files(zip)) {
            if (!entry.name.startsWith(folder)) continue;
            const target = safeRelative(entry.name.slice(folder.length));
            if (!NOT_COPIED.test(target)) copies.set(target.toLowerCase(), { path: target, entry: entry.name });
        }
    }
    return {
        name: String(pack.name || 'Modpack').slice(0, 100),
        gameVersion: needs.minecraft, loader,
        loaderVersion: checkedVersion(needs.neoforge || needs['fabric-loader']),
        downloads: wanted.map(checkedDownload).filter(file => !NOT_COPIED.test(file.path) && !NOT_DOWNLOADED.test(file.path)),
        skipped: pack.files.length - wanted.length,
        copies: [...copies.values()],
    };
}

// A server file a pack's author publishes: already laid out as a server folder.
function planServerZip(zip) {
    const names = files(zip).map(entry => entry.name.replace(/\\/g, '/'));
    // Some put everything inside one folder.
    const top = names[0]?.split('/')[0];
    const prefix = names.every(name => name.startsWith(`${top}/`)) && !['mods', 'config', 'libraries', 'versions'].includes(top) ? `${top}/` : '';
    const copies = files(zip).map(entry => ({ path: safeRelative(entry.name.slice(prefix.length)), entry: entry.name }));
    const paths = copies.map(copy => copy.path);
    const find = pattern => paths.map(name => pattern.exec(name)).find(Boolean);

    const installed = find(/^libraries\/net\/neoforged\/neoforge\/([^/]+)\/win_args\.txt$/);
    const installer = find(/^neoforge-(.+)-installer\.jar$/i);
    const version = find(/^versions\/([^/]+)\//)?.[1] || null;
    const base = { name: null, downloads: [], skipped: 0, copies: copies.filter(copy => !NOT_COPIED.test(copy.path)) };

    if (installed || installer) {
        const loaderVersion = checkedVersion((installed || installer)[1]);
        const [major, minor, patch] = loaderVersion.split('.').map(Number);
        const gameVersion = major >= 26
            ? [major, minor, patch].filter((part, index) => index < 2 || part).join('.')
            : ['1', major, minor].filter((part, index) => index < 2 || part).join('.');
        return { ...base, loader: 'neoforge', loaderVersion, gameVersion };
    }
    if (find(/^forge-.*\.jar$/i) || find(/^libraries\/net\/minecraftforge\//)) {
        throw new Error('This server file uses Forge, which Server Manager cannot set up yet.');
    }
    if (paths.some(name => /^fabric-server.*\.jar$/i.test(name))) return { ...base, loader: 'fabric', loaderVersion: null, gameVersion: version };
    if (paths.includes('server.jar')) return { ...base, loader: 'vanilla', loaderVersion: null, gameVersion: version };
    throw new Error('That does not look like a server file. On the pack\'s page, download the file marked for servers.');
}

module.exports = { safeRelative, planPack, planServerZip };
