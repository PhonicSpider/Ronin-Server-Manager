'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { createPlayerRoster } = require('../src/servers/player-roster');
const { readOnline } = require('../src/servers/server-protocols');

// For each game, the reply that states nobody is on, one with someone on, and
// none that could be a failure may pass for empty.
const TEXT = {
    '7-days-to-die': ['Total of 0 in the game', '1. id=171, Ada, pos=(1,2,3)\nTotal of 1 in the game'],
    ark: ['No Players Connected', '0. Ada, 765'],
    'ark-survival-ascended': ['No Players Connected ', '0. Ada, 0002abc'],
    'team-fortress-2': ['players : 0 humans, 1 bots (24 max)', 'players : 2 humans, 0 bots (24 max)'],
    'garrys-mod': ['players : 0 humans, 0 bots (16 max)', 'players : 10 humans, 0 bots (16 max)'],
    'left-4-dead-2': ['players : 0 humans, 0 bots (4 max)', 'players : 1 humans, 3 bots (4 max)'],
    'counter-strike-2': ['players  : 0 humans, 2 bots (0 max) (hibernating)', 'players  : 1 humans, 2 bots (10 max)'],
    'project-zomboid': ['Players connected (0): ', 'Players connected (1): \n-Ada'],
    'conan-exiles': ['Idx | Char name | Player name | User ID | Platform ID | Platform Name', 'Idx | Char name | Player name | User ID | Platform ID | Platform Name\n  0 | Ada | ada | ABC | 765 | Steam'],
    squad: ['----- Active Players -----\n----- Recently Disconnected Players [Max of 15] -----\nID: 3 | Name: Old', '----- Active Players -----\nID: 3 | Online IDs: EOS: 1 | Name: Ada | Team ID: 1'],
    tmodloader: [': No players connected.', ': Ada (127.0.0.1:5000)\n1 player connected.'],
};
const BY_COUNT = ['palworld', 'rust', 'satisfactory', 'space-engineers'];

test('only these games offer updating when no one is on', async () => {
    const { ServerTypeRegistry } = await import('../public/configs/index.js');
    const offered = Object.keys(ServerTypeRegistry).filter(slug => ServerTypeRegistry[slug].nobodyOn).sort();
    assert.deepStrictEqual(offered, [...Object.keys(TEXT), ...BY_COUNT].sort());
});

test('each game says nobody is on only when the reply states it', async () => {
    const { ServerTypeRegistry } = await import('../public/configs/index.js');
    for (const [slug, [empty, taken]] of Object.entries(TEXT)) {
        const nobody = ServerTypeRegistry[slug].nobodyOn;
        assert.strictEqual(nobody(empty), true, `${slug}: empty`);
        for (const reply of [taken, '', 'Unknown command', '[12:00] Ada: hello', undefined]) {
            assert.strictEqual(nobody(reply), false, `${slug}: ${reply}`);
        }
    }
    for (const slug of BY_COUNT) assert.strictEqual(ServerTypeRegistry[slug].nobodyOn, 'count', slug);
});

test('a count is read only from a reply that holds one', () => {
    assert.strictEqual(readOnline('space-engineers', { Players: 0 }), 0);
    assert.strictEqual(readOnline('space-engineers', {}), null);
    assert.strictEqual(readOnline('satisfactory', { numConnectedPlayers: 2 }), 2);
    assert.strictEqual(readOnline('satisfactory', {}), null);
    assert.strictEqual(readOnline('palworld', { players: [] }), 0);
    assert.strictEqual(readOnline('palworld', 'error'), null);
    assert.strictEqual(readOnline('rust', '[]'), 0);
    assert.strictEqual(readOnline('rust', ''), null);
    assert.strictEqual(readOnline('rust', 'not json'), null);
    assert.strictEqual(readOnline('minecraft', []), null);
});

test('the roster only says nobody when it can be sure', async () => {
    let running = true;
    let reply = 'No Players Connected';
    let count = 0;
    let problem = null;
    const roster = createPlayerRoster({
        findServer: id => ({ id, type: id }),
        getSpec: async () => ({ command: 'ListPlayers', problem: () => problem }),
        getNobody: async server => (server.type === 'counted' ? 'count' : server.type === 'silent' ? undefined : text => text === 'No Players Connected'),
        isRunning: () => running,
        ask: async () => { if (reply instanceof Error) throw reply; return reply; },
        countOnline: async () => count,
    });
    assert.strictEqual(await roster.nobody('text'), true);
    assert.strictEqual(await roster.nobody('counted'), true);
    assert.strictEqual(await roster.nobody('silent'), false);
    count = null;
    assert.strictEqual(await roster.nobody('counted'), false);
    reply = new Error('timed out');
    assert.strictEqual(await roster.nobody('text'), false);
    reply = 'No Players Connected';
    problem = 'Turn on RCON.';
    assert.strictEqual(await roster.nobody('text'), false);
    problem = null;
    running = false;
    assert.strictEqual(await roster.nobody('text'), false);
});

test('Project Zomboid answers behind its log prefix', async () => {
    const { zomboidNobody } = await import('../public/configs/player-parsers.js');
    const typed = 'LOG  : General      f:0 st:281,829,615> command entered via server console (System.in): "players"\r\n';
    assert.strictEqual(zomboidNobody(`${typed}LOG  : General      f:0 st:281,829,645> Players connected (0): \n\r\n`), true);
    assert.strictEqual(zomboidNobody(`${typed}LOG  : General      f:0 st:281,829,645> Players connected (1): \n-Ada\r\n`), false);
    // Something a player wrote is not the server's answer.
    assert.strictEqual(zomboidNobody('LOG  : Chat         f:0> Ada said > Players connected (0): '), false);
});
