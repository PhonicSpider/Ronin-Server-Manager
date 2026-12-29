// Where a game's mods come from and where its list is kept. A game config gets
// the Mods tab by adding a `mods` block built from these:
//
//   mods: startList(CURSEFORGE, { flag: 'mods' }),            -mods=1,2 on the start line
//   mods: startOne(STEAM, { flag: '+host_workshop_collection' }),   one value only
//   mods: jsonList(REFORGER, { file, at: 'game.mods' }),      a list inside a JSON file
//   mods: fileMods({ sources, file, read, write }),           any other settings file
//
// A source the list below lacks is made with modSource. The game's own settings
// stay the only record. Nothing here touches the disk: files come in through
// `io` ({ read, dirs }) and go out as `writes`.
import { win, argument, setArgument, json } from './server-files.js';

// `parse` takes what was typed and answers the clean ID, or nothing to refuse it.
// `extra` asks for a second value, saved as another kind of ID.
export const modSource = ({ id, label, hint, pattern, parse, extra = null }) =>
    ({ id, label, hint, extra, parse: parse || (value => value.match(pattern)?.[0]) });

export const STEAM = modSource({
    id: 'steam', label: 'Steam Workshop', hint: "Paste the mod's Workshop address or its number.",
    parse: value => value.match(/^https?:\/\/steamcommunity\.com\/(?:sharedfiles|workshop)\/filedetails\/?\?(?:[^\s#]*&)?id=(\d{6,12})(?:[&#]|$)/i)?.[1]
        || value.match(/^\d{6,12}$/)?.[0],
});
export const MODIO = modSource({ id: 'modio', label: 'mod.io', hint: 'Use the Resource ID shown on the mod.io page.', pattern: /^\d{1,12}$/ });
export const CURSEFORGE = modSource({ id: 'curseforge', label: 'CurseForge', hint: 'Use the Project ID shown on the CurseForge page.', pattern: /^\d{1,12}$/ });
export const REFORGER = modSource({
    id: 'reforger', label: 'Reforger Workshop', hint: 'Use the 16 character ID from the Reforger Workshop.',
    parse: value => value.match(/^[0-9a-f]{16}$/i)?.[0].toUpperCase(),
});

export const plain = (source, id, name = '') => ({ source, id: String(id), name });
export const absolute = (server, value) => (win.isAbsolute(value) ? win.join(value) : win.join(server.workingDir, value));

// One settings file holding the whole list. `missing` is said when the file is
// not there yet and must not be made by Server Manager.
export function fileMods({ sources, file, read, write, missing }) {
    const open = (server, io) => {
        const path = file(server, io);
        const text = path ? io.read(path) : null;
        if (path && (text !== null || !missing)) return { path, text: text ?? '' };
        return { problem: missing || 'Start the server once first, so its settings exist.' };
    };
    return {
        sources,
        list(server, io) {
            const { problem, text } = open(server, io);
            return problem ? { mods: [], problem } : { mods: read(text) };
        },
        change(server, io, change) {
            const { problem, path, text } = open(server, io);
            if (problem) throw new Error(problem);
            return { writes: [{ path, content: write(text, change(read(text)), server, io) }] };
        },
    };
}

// The list travels on the start line.
function argsMods({ sources, read, write }) {
    return {
        sources,
        list: server => ({ mods: read(server.args || '') }),
        change: (server, _io, change) => ({ writes: [], args: write(server.args || '', change(read(server.args || ''))) }),
    };
}

// `-flag="1,2"` or `-flag=1,2`, added at the end and removed when empty.
export const startList = (source, { flag, quote = '' }) => argsMods({
    sources: [source],
    read: args => argument(args, flag).split(',').filter(Boolean).map(id => plain(source.id, id)),
    write(args, mods) {
        const value = `${quote}${mods.map(mod => mod.id).join(',')}${quote}`;
        if (mods.length && argument(args, flag)) return setArgument(args, flag, value);
        const without = args.replace(new RegExp(`\\s*-${flag}=(?:"[^"]*"|\\S+)`, 'i'), '');
        return mods.length ? `${without} -${flag}=${value}`.trim() : without;
    },
});

// The game takes one value (a collection): the newest one wins.
export function startOne(source, { flag }) {
    const escaped = flag.replace(/\+/g, '\\+');
    return argsMods({
        sources: [source],
        read: args => [args.match(new RegExp(`${escaped}\\s+(\\S+)`, 'i'))?.[1]].filter(Boolean).map(id => plain(source.id, id)),
        write: (args, mods) => `${args.replace(new RegExp(`\\s*${escaped}\\s+\\S+`, 'i'), '')}${mods.length ? ` ${flag} ${mods.at(-1).id}` : ''}`,
    });
}

// A list at `at` ("File_IDs" or "game.mods") in a JSON file. `toEntry` and
// `fromEntry` say what one mod looks like there. Entries already in the file are
// written back as they were.
export function jsonList(source, { file, at, fromEntry = id => ({ id }), toEntry = id => id, missing }) {
    const keys = at.split('.');
    const parse = text => {
        if (!text.trim()) return {};
        const config = json(text);
        if (!Object.keys(config).length) throw new Error('The settings file could not be read. Fix or delete it first.');
        return config;
    };
    const listIn = config => keys.reduce((value, key) => value?.[key], config) || [];
    return fileMods({
        sources: [source],
        file,
        missing,
        read: text => listIn(parse(text)).map(entry => {
            const { id, name } = fromEntry(entry);
            return { ...plain(source.id, id, name), entry };
        }),
        write(text, mods) {
            const config = parse(text);
            const holder = keys.slice(0, -1).reduce((value, key) => value?.[key], config);
            if (!holder) throw new Error('The settings file is not in the expected form.');
            holder[keys.at(-1)] = mods.map(mod => mod.entry ?? toEntry(mod.id));
            return `${JSON.stringify(config, null, 2)}\n`;
        },
    });
}
