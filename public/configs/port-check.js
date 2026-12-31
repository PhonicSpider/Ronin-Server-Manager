// Warnings for Launch Settings: ports typed there that do not match what the game
// itself is set to, and ports two saved servers would both use. This file only
// reads; port-write.js changes a port, and only when the button is pressed.

import { statedConnection } from './connection-details.js';
import { ServerTypeRegistry } from './index.js';

const validPort = value => {
    const port = Number(value);
    return Number.isInteger(port) && port > 0 && port <= 65535 ? port : null;
};

// Port ids the server's own start line or settings files name. The same io as saveLocations.
export function statedPorts(server, io) {
    const found = statedConnection(server, io).ports || {};
    return Object.fromEntries(Object.entries(found).map(([id, value]) => [id, validPort(value)]).filter(([, port]) => port));
}

// Every port a server would listen on: what the game states, else what is saved here.
function usedPorts(server, stated) {
    const game = ServerTypeRegistry[server.type];
    const used = new Map(); // "port/protocol" -> port
    for (const definition of game?.firewallPorts || []) {
        const isAdmin = definition.id === game.adminPort;
        const saved = (isAdmin && server.apiPort) || server.firewallPorts?.[definition.id]?.port;
        const port = stated[definition.id] ?? validPort(saved);
        if (!port) continue;
        // A port kept closed is a remote console or web API, which are TCP.
        const protocols = [definition.tcp && 'TCP', definition.udp && 'UDP'].filter(Boolean);
        for (const protocol of protocols.length ? protocols : ['TCP']) used.set(`${port}/${protocol}`, port);
    }
    return used;
}

// The ports one server uses, for server-checks.js. A port kept closed is not for players.
export function serverPorts(server, io) {
    const open = new Set((ServerTypeRegistry[server.type]?.firewallPorts || []).filter(each => each.tcp || each.udp).map(each => each.id));
    const stated = statedPorts(server, io);
    const ports = new Map(); // port -> { protocols, players }
    for (const definition of ServerTypeRegistry[server.type]?.firewallPorts || []) {
        const isAdmin = definition.id === ServerTypeRegistry[server.type].adminPort;
        const port = stated[definition.id] ?? validPort((isAdmin && server.apiPort) || server.firewallPorts?.[definition.id]?.port);
        if (!port) continue;
        const entry = ports.get(port) || { protocols: new Set(), players: false };
        const protocols = [definition.tcp && 'TCP', definition.udp && 'UDP'].filter(Boolean);
        for (const protocol of protocols.length ? protocols : ['TCP']) entry.protocols.add(protocol);
        entry.players ||= open.has(definition.id);
        ports.set(port, entry);
    }
    return [...ports].map(([port, { protocols, players }]) => ({ port, protocols: [...protocols].sort(), players }));
}

// Ports typed in Launch Settings that the game's own settings disagree with.
export function portMismatches(server, stated) {
    const game = ServerTypeRegistry[server.type];
    return (game?.firewallPorts || []).flatMap(({ id, label, tcp, udp }) => {
        const admin = id === game.adminPort;
        if (!stated[id] || (!admin && !tcp && !udp)) return [];
        const typed = validPort(admin ? server.apiPort : server.firewallPorts?.[id]?.port);
        return typed && typed !== stated[id] ? [{ id, label, admin, typed, stated: stated[id] }] : [];
    });
}

export function portWarnings(server, others, io) {
    const game = ServerTypeRegistry[server.type];
    if (!game) return [];
    const stated = statedPorts(server, io);
    const warnings = portMismatches(server, stated).map(({ label, admin, typed, stated: real }) => (admin
        ? `${game.defaults?.portId || label} is ${typed} here, but the game's settings say ${real}. Server Manager cannot send commands until the two match.`
        : `${label} is ${typed} here, but the server is set to use ${real}. The firewall would open the wrong port.`));

    const mine = usedPorts(server, stated);
    for (const other of others) {
        if (String(other.id) === String(server.id)) continue;
        const theirs = usedPorts(other, statedPorts(other, io));
        const shared = new Set([...mine].filter(([key]) => theirs.has(key)).map(([, port]) => port));
        for (const port of shared) {
            warnings.push(`"${other.name}" also uses port ${port}. Both cannot run at the same time until one of them is changed in the game's settings.`);
        }
    }
    return warnings;
}
