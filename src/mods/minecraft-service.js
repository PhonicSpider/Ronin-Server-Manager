'use strict';

// Main-process half of the Minecraft screens: checks what the window asked for,
// then hands it to the installer or the mod list. Every answer has `success`.

const fs = require('fs');

const LICENCE_NEEDED = 'Tick the box to accept the Minecraft licence (EULA) to continue.';
const LOADERS = new Set(['fabric', 'neoforge']);

function checkedChoice(choice) {
    const version = /^[\w.-]{1,30}$/.test(choice?.gameVersion || '');
    if (choice?.kind === 'plain' && version) return choice;
    if (choice?.kind === 'own' && version && LOADERS.has(choice.loader)) return choice;
    if (choice?.kind === 'pack' && /^[\w-]{1,64}$/.test(choice.projectId || '')) return choice;
    if (choice?.kind === 'file') {
        if (!/\.(mrpack|zip)$/i.test(choice.file || '') || !fs.existsSync(choice.file)) throw new Error('Choose a .mrpack or .zip file.');
        return choice;
    }
    throw new Error('Choose what the server should run.');
}

function createMinecraftService({ memoryGB = 0, findServer, isRunning, catalog, installer, mods, installFolder, checkFolder, createServer }) {
    let installing = false;

    async function answer(work) {
        try {
            return { success: true, ...(await work()) };
        } catch (error) {
            return { success: false, error: error.message };
        }
    }

    const withPictures = found => Promise.all(found.map(async entry => ({ ...entry, icon: await catalog.picture(entry.icon) })));

    function serverFolder(serverId) {
        const server = findServer(serverId);
        if (!server || server.type !== 'minecraft') throw new Error('That server no longer exists.');
        if (!server.workingDir) throw new Error('Set the server folder in Launch Settings first.');
        return { server, folder: server.workingDir };
    }

    // A change to the mods of a stopped server, answered with the new list.
    function change(serverId, work) {
        return answer(async () => {
            const { server, folder } = serverFolder(serverId);
            if (isRunning(server)) throw new Error('Stop the server first. Mods are read when it starts.');
            const extra = await work(folder);
            return { ...(await mods.list(folder)), ...extra };
        });
    }

    async function create({ choice, serverName, answers } = {}, onProgress = () => {}) {
        if (installing) return { success: false, error: 'Another server is being set up. Try again when it has finished.' };
        installing = true;
        try {
            const wanted = checkedChoice(choice);
            const name = String(serverName || '').trim();
            if (!name) throw new Error('The server needs a name.');
            if (answers?.eula !== 'yes') throw new Error(LICENCE_NEEDED);
            const folder = installFolder(name);
            const refusal = checkFolder(name, folder);
            if (refusal) throw new Error(refusal);
            const { javaPath } = await installer.install(wanted, folder, onProgress);
            onProgress({ text: 'Writing the settings and opening the firewall.' });
            const created = await createServer({ gameSlug: 'minecraft', installDir: folder, serverName: name, answers, mode: 'install', exePath: javaPath });
            return created.success ? { ...created, installDir: folder } : created;
        } catch (error) {
            return { success: false, error: error.message };
        } finally {
            installing = false;
        }
    }

    return {
        create,
        versions: () => answer(async () => ({ versions: await catalog.releases() })),
        searchPacks: ({ query } = {}) => answer(async () => ({ packs: await withPictures(await catalog.searchPacks({ query })) })),
        describe: ({ choice } = {}) => answer(async () => ({ ...(await installer.describe(checkedChoice(choice))), pcMemoryGB: memoryGB })),
        list: ({ serverId, updates } = {}) => answer(async () => mods.list(serverFolder(serverId).folder, { updates: Boolean(updates) })),
        searchMods: ({ serverId, query } = {}) => answer(async () => {
            const { loader, gameVersion } = mods.kind(serverFolder(serverId).folder);
            if (!loader || !gameVersion) throw new Error('This server takes no mods Server Manager knows how to add.');
            return { mods: await withPictures(await catalog.searchMods({ query, loader, gameVersion })) };
        }),
        plan: ({ serverId, projectId } = {}) => answer(async () => mods.plan(serverFolder(serverId).folder, String(projectId))),
        addMod: ({ serverId, projectId } = {}) => change(serverId, async folder => mods.add(folder, String(projectId)).then(() => ({}))),
        removeMod: ({ serverId, file, anyway } = {}) => change(serverId, folder => mods.remove(folder, String(file), { anyway: Boolean(anyway) })),
        updateMod: ({ serverId, file } = {}) => change(serverId, async folder => mods.update(folder, String(file)).then(() => ({}))),
    };
}

module.exports = { createMinecraftService };
