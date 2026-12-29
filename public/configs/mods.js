// The Mods tab's rules. What each game takes, and where it keeps the list, is in
// that game's own config (`mods`, built with mod-stores.js).
import { ServerTypeRegistry } from './index.js';
import { plain } from './mod-stores.js';

const same = (mod, entry) => mod.source === entry.source && mod.id === entry.id;

// The ID sources a game accepts, or null when mods cannot be added by ID.
export function modSources(type) {
    return ServerTypeRegistry[type]?.mods?.sources.map(({ id, label, hint, extra }) => ({ id, label, hint, extra })) || null;
}

export function listMods(server, io) {
    const game = ServerTypeRegistry[server.type]?.mods;
    if (!game || !server.workingDir) return { mods: [], problem: 'Set the server folder in Launch Settings first.' };
    const { mods, problem } = game.list(server, io);
    return { mods: mods.map(({ source, id, name }) => ({ source, id, name })), problem };
}

// `entry` is { action: 'add' | 'remove', source, id, modId? }. Answers the files
// to write and, for a game that lists mods on the start line, the new line.
export function changeMods(server, entry, io) {
    const game = ServerTypeRegistry[server.type]?.mods;
    if (!game || !server.workingDir) throw new Error('Mods cannot be added to this server here.');
    const source = game.sources.find(candidate => candidate.id === entry.source);
    if (!source) throw new Error('That kind of ID is not used by this game.');

    const adding = entry.action === 'add';
    const id = adding ? source.parse(String(entry.id || '').trim()) : String(entry.id);
    if (!id) throw new Error(`That is not a ${source.label.replace(' only', '')} ID. ${source.hint}`);
    const wanted = { ...entry, id };
    const added = [plain(wanted.source, id)];
    if (adding && source.extra) {
        const other = game.sources.find(candidate => candidate.id === source.extra.savedAs);
        const parts = String(entry.modId || '').split(';').map(part => part.trim()).filter(Boolean);
        const ids = parts.map(part => other.parse(part));
        if (!ids.length || !ids.every(Boolean)) throw new Error(`Fill in the ${source.extra.label} too. ${source.extra.hint}`);
        added.push(...ids.map(part => plain(other.id, part)));
    }
    const refusal = adding && game.refuse?.(server, io, wanted);
    if (refusal) throw new Error(refusal);

    return game.change(server, io, current => {
        if (!adding) {
            if (!current.some(mod => same(mod, wanted))) throw new Error('That mod is not in the list.');
            return current.filter(mod => !same(mod, wanted));
        }
        if (current.some(mod => same(mod, wanted))) throw new Error('That mod is already added.');
        return [...current, ...added.filter(mod => !current.some(other => same(other, mod)))];
    }, wanted);
}
