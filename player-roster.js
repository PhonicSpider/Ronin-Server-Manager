'use strict';
// Who is on a server, what is known about each player, and what can be done to
// them. The window and Citadel both use this. The game's `players` block in its
// config says what to ask and how to read it.

// Would end a quoted name, start a second command, or (@) pick everyone.
const UNSAFE = /["\\;\x00-\x1f\x7f]|^@/;
const MAX_PLAYERS = 200;
const MAX_ITEMS = 300;
const MAX_TEXT = 200;

const NO_NAMES = 'This game does not give player names to Server Manager.';

const short = value => String(value).slice(0, MAX_TEXT);
const duration = seconds => {
    const minutes = Math.floor(seconds / 60);
    return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
};
const inputsOf = command => (command.match(/<\w+>/g) || []).map(blank => blank.slice(1, -1));

function safe(value, what) {
    const text = String(value ?? '').trim();
    if (!text) throw new Error(`Fill in ${what}.`);
    if (text.length > MAX_TEXT || UNSAFE.test(text)) throw new Error(`That ${what} has characters that cannot be used in a command.`);
    return text;
}

// {name} and {id} come from the player list, <word> is typed by the person.
function fill(template, player, inputs = {}) {
    return template
        .replace(/<(\w+)>|\{(name|id)\}/g, (match, typed, known) => (typed ? safe(inputs[typed], typed) : safe(player[known], known)));
}

function createPlayerRoster({ findServer, getSpec, getNobody, countOnline, isRunning, ask, now = Date.now, getConsoleCount }) {
    const firstSeen = new Map(); // server id -> Map(player id -> time)

    async function read(serverId) {
        const server = findServer(serverId);
        if (!server) throw new Error('Server not found.');
        const spec = await getSpec(server);
        const note = !spec ? NO_NAMES
            : !isRunning(serverId) ? 'The server is not running.'
                : spec.problem?.(server) || null;
        if (note) {
            firstSeen.delete(serverId);
            return { server, spec, note, players: [] };
        }
        const reply = await ask(server, spec, spec.command);
        const players = spec.parse(reply).slice(0, MAX_PLAYERS);
        const before = firstSeen.get(serverId);
        firstSeen.set(serverId, new Map(players.map(player => [player.id, before?.get(player.id) ?? now()])));
        return { server, spec, note, players };
    }

    async function find(serverId, playerId) {
        const found = await read(serverId);
        if (found.note) throw new Error(found.note);
        const player = found.players.find(candidate => candidate.id === playerId);
        if (!player) throw new Error('That player is no longer on the server.');
        return { ...found, player };
    }

    async function list(serverId) {
        const { note, players } = await read(serverId);
        return { supported: !note, note, players: players.map(({ id, name }) => ({ id: short(id), name: short(name) })) };
    }

    // One value the game may not answer must not lose the rest of the window.
    async function optional(server, spec, question, player) {
        try {
            return question.parse(await ask(server, spec, fill(question.command, player)));
        } catch {
            return null; // left out of the window
        }
    }

    async function detail(serverId, playerId) {
        const { server, spec, player } = await find(serverId, playerId);
        const time = player.connectedSeconds !== undefined
            ? ['Connected', duration(player.connectedSeconds)]
            : ['Seen for', duration((now() - firstSeen.get(serverId).get(player.id)) / 1000)];
        const extra = [];
        for (const question of spec.extra || []) {
            const value = await optional(server, spec, question, player);
            if (value !== null) extra.push([question.label, value]);
        }
        const inventory = spec.inventory ? await optional(server, spec, spec.inventory, player) : null;
        return {
            player: { id: player.id, name: player.name },
            info: [time, ...player.info, ...extra].map(([label, value]) => ({ label: short(label), value: short(value) })),
            inventory: inventory && inventory.slice(0, MAX_ITEMS).map(({ item, count }) => ({ item: short(item), count })),
            actions: (spec.actions || []).map((action, id) => ({ id, label: action.label, inputs: inputsOf(action.command), danger: action.confirm === true })),
        };
    }

    async function act(serverId, playerId, actionId, inputs) {
        const { server, spec, player } = await find(serverId, playerId);
        const action = (spec.actions || [])[actionId];
        if (!action) throw new Error('That action is not available for this game.');
        const command = fill(action.command, player, inputs);
        const output = await ask(server, spec, command, { show: true });
        return { done: true, command, output: String(output ?? '').slice(0, 2000) };
    }

    // Who is on, for the history. Unknown is null: an empty list alone is not proof.
    // quiet: never ask anything that prints into the server's console.
    async function sample(serverId, { quiet = false } = {}) {
        const server = findServer(serverId);
        const unknown = { players: null, names: [], console: false };
        if (!server || !isRunning(serverId)) return unknown;
        const spec = await getSpec(server);
        const usable = spec && !spec.problem?.(server);
        // A game whose list needs something that is off may still say how many
        // are on when asked in its console.
        const fallback = usable ? null : await getConsoleCount?.(server);
        const inConsole = Boolean(fallback) || Boolean(usable && spec.via === 'console');
        if (quiet && inConsole) return { ...unknown, console: true };
        try {
            if (fallback) {
                const reply = await ask(server, { via: 'console' }, fallback.command);
                const count = parseInt(fallback.read(reply), 10);
                if (Number.isNaN(count)) return { ...unknown, console: true };
                const names = count && spec ? spec.parse(reply).slice(0, MAX_PLAYERS).map(player => short(player.name)) : [];
                return { players: count, names, console: true };
            }
            const reply = usable ? await ask(server, spec, spec.command) : null;
            const names = usable ? spec.parse(reply).slice(0, MAX_PLAYERS).map(player => short(player.name)) : [];
            if (names.length) return { players: names.length, names, console: inConsole };
            const says = await getNobody?.(server);
            const count = typeof says === 'function' && usable ? (says(reply) === true ? 0 : null) : await countOnline?.(server);
            return { players: count ?? null, names, console: inConsole };
        } catch {
            return { ...unknown, console: inConsole }; // no answer is not the same as no one
        }
    }

    // True only when the game states that no one is on.
    async function nobody(serverId) {
        try {
            const server = findServer(serverId);
            if (!server || !isRunning(serverId)) return false;
            const says = await getNobody(server);
            if (says === 'count') return await countOnline(server) === 0;
            if (typeof says !== 'function') return false;
            const spec = await getSpec(server);
            if (!spec || spec.problem?.(server)) return false;
            return says(await ask(server, spec, spec.command)) === true;
        } catch {
            return false; // no answer is not the same as no one
        }
    }

    // The portal's messages.
    async function handle(type, message = {}) {
        const need = key => {
            const value = message[key];
            if (typeof value !== 'string' || !value) throw new Error(`${key} is required`);
            return value;
        };
        if (type === 'player-list') return list(need('serverId'));
        if (type === 'player-detail') return detail(need('serverId'), need('playerId'));
        if (type === 'player-action') {
            if (!Number.isInteger(message.actionId)) throw new Error('actionId is required');
            return act(need('serverId'), need('playerId'), message.actionId, message.inputs || {});
        }
        throw new Error('Unknown player message');
    }

    return { list, detail, act, handle, nobody, sample };
}

module.exports = { createPlayerRoster };
