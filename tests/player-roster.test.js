'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { createPlayerRoster } = require('../src/servers/player-roster');

function setup({ players = [{ id: 'Ada', name: 'Ada', info: [['Level', '7']] }], spec = {}, running = true } = {}) {
    const sent = [];
    const state = { players, running, time: 0, replies: {} };
    const full = {
        command: 'list',
        parse: () => state.players,
        actions: [{ label: 'Kick', command: 'kick {name}' }, { label: 'Warn', command: 'warn "{name}" <reason>' }, { label: 'Ban', command: 'ban {id}', confirm: true }],
        ...spec,
    };
    const roster = createPlayerRoster({
        findServer: id => (id === 's1' ? { id: 's1', type: 'game' } : null),
        getSpec: async () => (spec === null ? null : full),
        isRunning: () => state.running,
        ask: async (server, used, command) => { sent.push(command); return state.replies[command] ?? ''; },
        now: () => state.time,
    });
    return { roster, sent, state };
}

test('lists players and counts how long each has been seen', async () => {
    const { roster, state } = setup();
    assert.deepStrictEqual(await roster.list('s1'), { supported: true, note: null, players: [{ id: 'Ada', name: 'Ada' }] });
    state.time = 90_000;
    const detail = await roster.detail('s1', 'Ada');
    assert.deepStrictEqual(detail.info, [{ label: 'Seen for', value: '1m' }, { label: 'Level', value: '7' }]);
    assert.strictEqual(detail.inventory, null);
});

test('uses the time the game reports when it has one, and starts again after a player leaves', async () => {
    const { roster, state } = setup({ players: [{ id: '1', name: 'Bo', info: [], connectedSeconds: 3725 }] });
    assert.deepStrictEqual((await roster.detail('s1', '1')).info, [{ label: 'Connected', value: '1h 2m' }]);
    state.players = [{ id: 'Ada', name: 'Ada', info: [] }];
    await roster.list('s1');
    state.time = 600_000;
    state.players = [];
    await roster.list('s1');
    state.players = [{ id: 'Ada', name: 'Ada', info: [] }];
    assert.deepStrictEqual((await roster.detail('s1', 'Ada')).info, [{ label: 'Seen for', value: '0m' }]);
});

test('says why there is no list', async () => {
    assert.match((await setup({ spec: null }).roster.list('s1')).note, /does not give player names/);
    assert.match((await setup({ running: false }).roster.list('s1')).note, /not running/);
    const blocked = await setup({ spec: { problem: () => 'Turn on RCON.' } }).roster.list('s1');
    assert.deepStrictEqual(blocked, { supported: false, note: 'Turn on RCON.', players: [] });
    await assert.rejects(setup().roster.list('nope'), /not found/);
});

test('builds an action from the player and what was typed', async () => {
    const { roster, sent } = setup();
    const { actions } = await roster.detail('s1', 'Ada');
    assert.deepStrictEqual(actions.map(a => [a.label, a.inputs, a.danger]), [['Kick', [], false], ['Warn', ['reason'], false], ['Ban', [], true]]);
    await roster.act('s1', 'Ada', actions[1].id, { reason: 'be nice' });
    assert.strictEqual(sent.at(-1), 'warn "Ada" be nice');
    await assert.rejects(roster.act('s1', 'Ada', actions[1].id, {}), /reason/);
});

test('refuses a name or typed text that would change the command', async () => {
    for (const name of ['Ada"; quit', 'Ada;quit', 'Ada\nstop', '@a']) {
        const { roster, sent } = setup({ players: [{ id: name, name, info: [] }] });
        await assert.rejects(roster.act('s1', name, 0, {}), /cannot be used/);
        assert.ok(!sent.some(command => command.startsWith('kick')));
    }
    const { roster } = setup();
    await assert.rejects(roster.act('s1', 'Ada', 1, { reason: 'x"; quit' }), /cannot be used/);
});

test('refuses an action on someone who has left', async () => {
    const { roster } = setup();
    await assert.rejects(roster.act('s1', 'Gone', 0, {}), /no longer on/);
    await assert.rejects(roster.act('s1', 'Ada', 9, {}), /not available/);
});

test('adds the inventory and extra values, and skips the ones the game does not answer', async () => {
    const { roster, state } = setup({
        spec: {
            extra: [{ label: 'Health', command: 'health {name}', parse: reply => reply || null }, { label: 'Mode', command: 'mode {name}', parse: () => { throw new Error('nope'); } }],
            inventory: { command: 'inv {name}', parse: reply => (reply ? [{ item: reply, count: 1 }] : null) },
        },
    });
    state.replies = { 'health Ada': '20', 'inv Ada': 'Torch' };
    const detail = await roster.detail('s1', 'Ada');
    assert.deepStrictEqual(detail.info.map(row => row.label), ['Seen for', 'Level', 'Health']);
    assert.deepStrictEqual(detail.inventory, [{ item: 'Torch', count: 1 }]);
});

test('answers the portal, and reports problems as errors', async () => {
    const { roster } = setup();
    assert.strictEqual((await roster.handle('player-list', { serverId: 's1' })).players.length, 1);
    assert.strictEqual((await roster.handle('player-detail', { serverId: 's1', playerId: 'Ada' })).player.name, 'Ada');
    assert.strictEqual((await roster.handle('player-action', { serverId: 's1', playerId: 'Ada', actionId: 0 })).done, true);
    await assert.rejects(roster.handle('player-detail', { serverId: 's1' }), /playerId/);
});

test('a history sample never counts an empty list as nobody unless the game says so', async () => {
    const unknown = setup({ players: [] });
    assert.deepStrictEqual(await unknown.roster.sample('s1'), { players: null, names: [], console: false });
    const listed = setup({ spec: { via: 'console' } });
    assert.deepStrictEqual(await listed.roster.sample('s1'), { players: 1, names: ['Ada'], console: true });
});

test('counts from the console when the player list needs something that is off', async () => {
    const url = require('url').pathToFileURL(require('path').join(__dirname, '..', 'public', 'configs', 'index.js'));
    const { ServerTypeRegistry } = await import(url);
    const { players, backend } = ServerTypeRegistry.minecraft;
    const sent = [];
    let reply = '[16:48:52] [Server thread/INFO]: There are 0 of a max of 20 players online: \n';
    const roster = createPlayerRoster({
        findServer: () => ({ id: 's1', type: 'minecraft' }),
        getSpec: async () => players,
        getConsoleCount: async () => ({ command: backend.playerListCommand, read: backend.playersFromConsole }),
        isRunning: () => true,
        ask: async (server, used, command) => { sent.push([used.via, command]); return reply; },
    });
    assert.deepStrictEqual(await roster.sample('s1'), { players: 0, names: [], console: true });
    reply = '[16:49:52] [Server thread/INFO]: There are 2 of a max of 20 players online: Ada, Bo\n';
    assert.deepStrictEqual(await roster.sample('s1'), { players: 2, names: ['Ada', 'Bo'], console: true });
    reply = 'Unknown command';
    assert.deepStrictEqual(await roster.sample('s1'), { players: null, names: [], console: true });
    assert.deepStrictEqual(sent[0], ['console', 'list']);
    // A quiet question never types into the console.
    assert.deepStrictEqual(await roster.sample('s1', { quiet: true }), { players: null, names: [], console: true });
    assert.strictEqual(sent.length, 3);
});
