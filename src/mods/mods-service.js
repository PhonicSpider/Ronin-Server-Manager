'use strict';
// Main-process half of the Mods tab: reads and writes through the same guarded,
// backed-up path as the settings editor. What to change is in public/configs/mods.js.

const { hasSourcePlugins } = require('./source-plugins');

function createModsService({ findServer, isRunning, readFile, writeFile, saveArgs, dirs }) {
    const io = () => ({ read: readFile, dirs: dirs() });

    async function answer(id, work) {
        try {
            const server = findServer(id);
            if (!server) throw new Error('That server no longer exists.');
            const rules = await import('../../public/configs/mods.js');
            const extra = work(server, rules);
            const sources = rules.modSources(server.type);
            return { success: true, sources, plugins: server.type === 'rust' || hasSourcePlugins(server.type), ...(sources ? rules.listMods(server, io()) : { mods: [] }), ...extra };
        } catch (error) {
            return { success: false, error: error.message };
        }
    }

    return {
        list: ({ id } = {}) => answer(id, () => {}),
        // `mod` is the typed ID; `id` is the server.
        change: ({ id, action, source, mod, modId } = {}) => answer(id, (server, rules) => {
            if (action !== 'add' && action !== 'remove') throw new Error('Unknown change.');
            if (isRunning(server)) throw new Error('Stop the server first. A running server can write its old settings back.');
            const { writes, args } = rules.changeMods(server, { action, source, id: mod, modId }, io());
            for (const { path, content } of writes) {
                const written = writeFile(path, content, server);
                if (!written.success) throw new Error(`The mod list was not saved: ${written.error}`);
            }
            if (args === undefined) return {};
            saveArgs(server, args);
            return { args };
        }),
    };
}

module.exports = { createModsService };
