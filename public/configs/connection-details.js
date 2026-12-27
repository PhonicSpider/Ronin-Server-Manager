// How players reach a server and what it is running: player ports, world or map
// name and player limit, for the portal's server page. Each game's config says
// where to read them (connection), from the server's own start line and settings
// files; nothing is guessed. A port the config keeps closed (admin, RCON, remote
// API) is never listed.

import { argument, join, win } from './server-files.js';
import { saveLocations } from './save-locations.js';
import { ServerTypeRegistry } from './index.js';

const validPort = value => {
    const port = Number(value);
    return Number.isInteger(port) && port > 0 && port <= 65535 ? port : null;
};

// How a game's config reads its start line and settings files.
export function connectionContext(server, { dirs, readText, exists }) {
    const root = server.workingDir || win.dirname(server.path || '');
    const read = file => (file ? readText(file) || '' : '');
    // The settings files are the ones a backup copies, whatever folders were chosen for it.
    let places = null;
    const file = label => {
        places ??= saveLocations({ ...server, backupPaths: undefined }, { dirs, readText, exists });
        return places.find(entry => entry.label === label)?.path || '';
    };
    const at = name => join(root, name);
    return {
        root,
        args: server.args,
        arg: flag => argument(server.args, flag),
        file,
        at,
        resolve: value => (win.isAbsolute(value) ? value : at(value)),
        setting: name => read(at(name)),
        read,
    };
}

// What the game's own start line and settings files say, unchecked.
// The same dirs, readText and exists as saveLocations.
export function statedConnection(server, io) {
    const game = ServerTypeRegistry[server.type];
    const context = connectionContext(server, io);
    return game?.connection && context.root ? game.connection(context) : {};
}

export function connectionDetails(server, io) {
    const game = ServerTypeRegistry[server.type];
    const found = statedConnection(server, io);

    const ports = new Map(); // port -> protocols
    for (const definition of game?.firewallPorts || []) {
        const protocols = [definition.tcp && 'TCP', definition.udp && 'UDP'].filter(Boolean);
        const port = validPort(found.ports?.[definition.id]) ?? validPort(server.firewallPorts?.[definition.id]?.port);
        if (!port || !protocols.length) continue;
        ports.set(port, new Set([...(ports.get(port) || []), ...protocols]));
    }

    const players = Number(found.players);
    return {
        ports: [...ports].sort(([first], [second]) => first - second)
            .map(([port, protocols]) => ({ port, protocol: ['TCP', 'UDP'].filter(each => protocols.has(each)).join('/') })),
        world: String(found.world || '').trim() || null,
        maxPlayers: Number.isInteger(players) && players > 0 ? players : null,
    };
}
