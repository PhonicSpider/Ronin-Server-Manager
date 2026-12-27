// "Write this port into the game's settings" for Launch Settings. Each game's
// portSettings says where a port lives: a start-line name (arg), or a file
// (path) and how to change it (set). Only a port the game already states is
// changed, and the result is re-read before it is offered.

import { connectionContext } from './connection-details.js';
import { portMismatches, statedPorts } from './port-check.js';
import { ServerTypeRegistry } from './index.js';
import { setArgument, baseName } from './server-files.js';

// Answers { args } or { file, content }, plus `also`: other ports that move with it.
export function portFix(server, id, port, io) {
    const game = ServerTypeRegistry[server.type];
    const entry = game?.portSettings?.[id];
    if (!entry || !Number.isInteger(port) || port < 1 || port > 65535) return null;

    const context = connectionContext(server, io);
    const before = statedPorts(server, io);
    if (!before[id]) return null;
    let change;
    let after;
    if (entry.arg && context.arg(entry.arg)) {
        change = { args: setArgument(server.args, entry.arg, port) };
        after = statedPorts({ ...server, args: change.args }, io);
    } else if (entry.path) {
        const file = entry.path(context);
        const text = file ? io.readText(file) : '';
        const content = text ? entry.set(text, port) : null;
        if (!content || content === text) return null;
        change = { file, content };
        after = statedPorts(server, { ...io, readText: name => (name === file ? content : io.readText(name)) });
    }
    if (after?.[id] !== port) return null;

    const also = (game.firewallPorts || [])
        .filter(other => other.id !== id && before[other.id] !== after[other.id])
        .map(other => other.label);
    return { ...change, also };
}

// One offer for each warning about a typed port that the game's settings disagree with.
export function portFixes(server, io) {
    return portMismatches(server, statedPorts(server, io)).flatMap(({ id, label, typed, stated }) => {
        const fix = portFix(server, id, typed, io);
        if (!fix) return [];
        return [{ id, label, from: stated, port: typed, where: fix.file ? baseName(fix.file) : 'the start line', also: fix.also }];
    });
}
