'use strict';

// The mods in one Minecraft server's folder. A mod Server Manager did not add is
// listed and never removed or written over. Replaced and removed files are kept
// in rsm-mods-backup.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { MARKER } = require('./minecraft-install');

const LOADER_NAMES = { fabric: 'Fabric', neoforge: 'NeoForge' };

function readMarker(folder) {
    const file = path.join(folder, MARKER);
    if (!fs.existsSync(file)) return null;
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch { throw new Error(`${MARKER} in the server folder is damaged.`); }
}

const folderNames = folder => (fs.existsSync(folder) ? fs.readdirSync(folder) : []);

// What a server runs: what Server Manager wrote down, or what its files show.
function serverKind(folder) {
    const marker = readMarker(folder);
    if (marker) return { marker, loader: marker.loader === 'vanilla' ? null : marker.loader, gameVersion: marker.gameVersion };
    const neoforge = folderNames(path.join(folder, 'libraries', 'net', 'neoforged', 'neoforge'))[0];
    const fabric = folderNames(folder).some(name => /^fabric-server.*\.jar$/i.test(name));
    const versions = folderNames(path.join(folder, 'versions'));
    let gameVersion = versions.length === 1 ? versions[0] : null;
    if (neoforge) {
        const [major, minor, patch] = neoforge.split('.').map(Number);
        const parts = major >= 26 ? [major, minor, patch] : [1, major, minor];
        gameVersion = parts.filter((part, index) => index < 2 || part).join('.');
    }
    return { marker: null, loader: neoforge ? 'neoforge' : fabric ? 'fabric' : null, gameVersion };
}

const modsFolder = folder => path.join(folder, 'mods');
// Read in pieces, so the window keeps answering while large jars are checked.
async function hashOf(file) {
    const hash = crypto.createHash('sha512');
    for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
    return hash.digest('hex');
}

const jarNames = folder => folderNames(modsFolder(folder)).filter(name => /\.jar$/i.test(name)).sort();

// One at a time: a large pack has hundreds.
async function jars(folder) {
    const found = [];
    for (const name of jarNames(folder)) found.push({ file: name, sha512: await hashOf(path.join(modsFolder(folder), name)) });
    return found;
}

function createMods({ catalog, download }) {
    const pictures = new Map();

    async function picture(address) {
        if (!address) return null;
        if (!pictures.has(address)) pictures.set(address, await catalog.picture(address));
        return pictures.get(address);
    }

    // The installed files with what the store knows about each.
    async function known(folder) {
        const files = await jars(folder);
        const versions = await catalog.byHashes(files.map(file => file.sha512));
        const projects = await catalog.projects([...new Set(Object.values(versions).map(version => version.projectId))]);
        const byId = new Map(projects.map(project => [project.projectId, project]));
        return files.map(file => ({ ...file, version: versions[file.sha512] || null, project: byId.get(versions[file.sha512]?.projectId) || null }));
    }

    async function list(folder, { updates = false } = {}) {
        const { marker, loader, gameVersion } = serverKind(folder);
        let problem = null;
        let found;
        try { found = await known(folder); }
        catch (error) {
            problem = error.message;
            found = jarNames(folder).map(file => ({ file, version: null, project: null }));
        }
        const ours = new Set(marker?.added || []);
        const mods = await Promise.all(found.map(async ({ file, version, project }) => {
            const newest = updates && version && loader ? await catalog.latest(version.projectId, { loader, gameVersion }) : null;
            return {
                file, title: project?.title || file.replace(/\.jar$/i, ''), version: version?.version || null,
                icon: await picture(project?.icon), friends: version?.friends || 'unknown', ours: ours.has(file),
                projectId: version?.projectId || null,
                update: newest && newest.versionId !== version.versionId ? newest.version : null,
            };
        }));
        return { loader, gameVersion, mods, problem };
    }

    function moddable(folder) {
        const kind = serverKind(folder);
        if (!kind.loader || !kind.gameVersion) {
            throw new Error('Server Manager cannot tell which mod loader and Minecraft version this server runs, so it cannot add mods to it.');
        }
        return kind;
    }

    // The newest version of a mod and of everything it needs that is not installed yet.
    async function wanted(folder, projectId) {
        const { loader, gameVersion } = moddable(folder);
        const installed = new Set((await known(folder)).map(file => file.version?.projectId));
        const found = [];
        const queue = [projectId];
        while (queue.length) {
            const id = queue.shift();
            if (installed.has(id)) continue;
            installed.add(id);
            const version = await catalog.latest(id, { loader, gameVersion });
            if (!version) throw new Error(`A mod that is needed has no version for ${LOADER_NAMES[loader]}, Minecraft ${gameVersion}, so nothing was added.`);
            found.push(version);
            queue.push(...version.requires);
        }
        return found;
    }

    async function plan(folder, projectId) {
        const versions = await wanted(folder, projectId);
        const projects = await catalog.projects(versions.map(version => version.projectId));
        const titles = new Map(projects.map(project => [project.projectId, project.title]));
        return { titles: versions.map(version => titles.get(version.projectId) || version.file.name) };
    }

    function destinationFor(folder, version) {
        const name = path.basename(version.file.name);
        if (name !== version.file.name || !/\.jar$/i.test(name)) throw new Error('That mod\'s file name is not one Server Manager accepts.');
        const destination = path.join(modsFolder(folder), name);
        if (fs.existsSync(destination)) throw new Error(`There is already a file named ${name} in the mods folder. Move it out first.`);
        return destination;
    }

    function remember(folder, change) {
        const marker = readMarker(folder) || { ...serverKind(folder), added: [] };
        delete marker.marker;
        marker.added = change(marker.added || []);
        fs.writeFileSync(path.join(folder, MARKER), JSON.stringify(marker, null, 2));
    }

    function putAside(folder, file) {
        const backup = path.join(folder, 'rsm-mods-backup', new Date().toISOString().replace(/[:.]/g, '-'));
        fs.mkdirSync(backup, { recursive: true });
        fs.renameSync(path.join(modsFolder(folder), file), path.join(backup, file));
    }

    async function fetchVersion(folder, version) {
        const destination = destinationFor(folder, version);
        fs.mkdirSync(modsFolder(folder), { recursive: true });
        await download({ url: version.file.url, sha512: version.file.sha512, destination });
        return path.basename(destination);
    }

    async function add(folder, projectId) {
        for (const version of await wanted(folder, projectId)) {
            const name = await fetchVersion(folder, version);
            remember(folder, added => [...added, name]);
        }
    }

    // A file name from the window is only ever one that is really in the list.
    function ownFile(folder, file) {
        if (!jarNames(folder).includes(file)) throw new Error('That mod is not in the list.');
        if (!readMarker(folder)?.added?.includes(file)) throw new Error('Server Manager did not add that file, so it leaves it alone. Delete it yourself if you want it gone.');
        return file;
    }

    async function remove(folder, file, { anyway = false } = {}) {
        ownFile(folder, file);
        if (!anyway) {
            let installed = [];
            try { installed = await known(folder); }
            catch { /* the store cannot be reached: nothing to warn about, and a copy is kept */ }
            const projectId = installed.find(entry => entry.file === file)?.version?.projectId;
            const neededBy = installed.filter(entry => projectId && entry.version?.requires.includes(projectId))
                .map(entry => entry.project?.title || entry.file);
            if (neededBy.length) return { neededBy };
        }
        putAside(folder, file);
        remember(folder, added => added.filter(name => name !== file));
        return { neededBy: [] };
    }

    async function update(folder, file) {
        ownFile(folder, file);
        const { loader, gameVersion } = moddable(folder);
        const current = (await known(folder)).find(entry => entry.file === file)?.version;
        const newest = current && await catalog.latest(current.projectId, { loader, gameVersion });
        if (!newest || newest.versionId === current.versionId) throw new Error('That mod is already the newest for this server.');
        // The new file is in place before the old one is moved.
        const name = await fetchVersion(folder, newest);
        putAside(folder, file);
        remember(folder, added => [...added.filter(entry => entry !== file), name]);
        for (const needed of newest.requires) await add(folder, needed);
    }

    return { list, plan, add, remove, update, kind: serverKind };
}

module.exports = { createMods };
