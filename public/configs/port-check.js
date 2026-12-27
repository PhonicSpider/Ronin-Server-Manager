// Warnings for Launch Settings: ports typed there that do not match what the game
// itself is set to, and ports two saved servers would both use. It only reads;
// nothing is written back to a game's settings.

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

export function portWarnings(server, others, io) {
    const game = ServerTypeRegistry[server.type];
    if (!game) return [];
    const stated = statedPorts(server, io);
    const warnings = [];

    for (const { id, label, tcp, udp } of game.firewallPorts || []) {
        if (!stated[id]) continue;
        if (id === game.adminPort) {
            const typed = validPort(server.apiPort);
            if (typed && typed !== stated[id]) {
                warnings.push(`${game.defaults?.portId || label} is ${typed} here, but the game's settings say ${stated[id]}. Server Manager cannot send commands until the two match.`);
            }
        } else if (tcp || udp) {
            const typed = validPort(server.firewallPorts?.[id]?.port);
            if (typed && typed !== stated[id]) {
                warnings.push(`${label} is ${typed} here, but the server is set to use ${stated[id]}. The firewall would open the wrong port.`);
            }
        }
    }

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
