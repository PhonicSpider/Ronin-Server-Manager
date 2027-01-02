'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');
const { unfilledBlank } = require('../src/servers/command-limits');
const { isExpectedStopCommand } = require('../src/servers/launch-command');
const { runPalworldCommand } = require('../src/servers/server-protocols');

const registry = () => import(pathToFileURL(path.join(__dirname, '..', 'public', 'configs', 'index.js')).href).then(m => m.ServerTypeRegistry);

// Games with no way for another program to send a command.
const NO_CONSOLE = ['abiotic-factor', 'arma-reforger', 'core-keeper', 'enshrouded', 'icarus', 'sons-of-the-forest', 'unturned', 'valheim'];

test('every game that takes commands lists them', async () => {
    for (const [slug, game] of Object.entries(await registry())) {
        const actions = game.quickActions || [];
        if (NO_CONSOLE.includes(slug)) assert.strictEqual(actions.length, 0, slug);
        else assert.ok(actions.length >= 2, `${slug} has no command list`);
        assert.ok(actions.length <= 60, slug);
        assert.strictEqual(new Set(actions.map(a => a.command)).size, actions.length, `${slug} repeats a command`);
        for (const { label, command, confirm } of actions) {
            assert.ok(label && command && !/[\r\n]/.test(command), `${slug}: ${label}`);
            // Anything that ends the server, removes someone or destroys something asks first.
            if (/\b(ban|stop|shut ?down|quit|exit|wipe|destroy|delete|roll back)\b/i.test(label) && !/unban|list|lift|cancel|shutdown notice/i.test(label)) {
                assert.ok(confirm, `${slug}: "${label}" must ask first`);
            }
        }
    }
});

test('a command with a blank still in it is not sent', () => {
    const actions = [{ command: 'kick <player>' }, { command: 'TheNet:Kick("<userid>")' }, { command: 'list' }];
    assert.strictEqual(unfilledBlank(actions, 'kick <player>'), '<player>');
    assert.strictEqual(unfilledBlank(actions, 'TheNet:Kick("<userid>")'), '<userid>');
    assert.strictEqual(unfilledBlank(actions, 'kick Bob'), null);
    assert.strictEqual(unfilledBlank(actions, 'say a < b > c'), null);
    assert.strictEqual(unfilledBlank(undefined, 'kick <player>'), null);
});

test('commands that end a server are not taken for a crash', () => {
    for (const command of ['c_shutdown()', 'exit-nosave', 'global.quit', 'AdminKillServer', 'shutdown 30 bye', 'SaveAndExit 60', 'DoExit', 'stop']) {
        assert.ok(isExpectedStopCommand(command), command);
    }
    for (const command of ['cancelshutdown', 'stop grid 5', 'StopCloseServer', 'say stop']) assert.ok(!isExpectedStopCommand(command), command);
});

test('Palworld commands go to the REST API', async () => {
    const calls = [];
    const request = async (server, method, endpoint, body) => {
        calls.push([method, endpoint, body]);
        return { data: endpoint === '/players' ? { players: [{ name: 'Ann', userId: 'steam_1', level: 4, ping: 30.4, ip: '10.0.0.9' }] } : endpoint === '/settings' ? { ExpRate: 1, AdminPassword: 'hunter2' } : {} };
    };
    const run = command => runPalworldCommand({}, command, request);

    const players = await run('players');
    assert.match(players, /Ann.*steam_1/);
    assert.ok(!players.includes('10.0.0.9'));
    assert.ok(!(await run('settings')).includes('hunter2'));
    await run('announce Back at 5');
    await run('kick steam_1 too loud');
    await run('unban steam_1');
    await run('shutdown 60 Restarting');
    await run('save');
    assert.deepStrictEqual(calls.slice(2), [
        ['post', '/announce', { message: 'Back at 5' }],
        ['post', '/kick', { userid: 'steam_1', message: 'too loud' }],
        ['post', '/unban', { userid: 'steam_1' }],
        ['post', '/shutdown', { waittime: 60, message: 'Restarting' }],
        ['post', '/save', undefined],
    ]);
    await assert.rejects(run('kick'), /Usage/);
    await assert.rejects(run('shutdown soon'), /Usage/);
    await assert.rejects(run('DoExit'), /Unknown/);
});

test('Palworld saves, warns players and no longer uses RCON', async () => {
    const { palworld } = await registry();
    assert.deepStrictEqual(palworld.upkeep.save, ['save']);
    assert.strictEqual(palworld.upkeep.announce('soon'), 'announce soon');
    assert.ok(!palworld.firewallPorts.some(port => port.id === 'rcon'));
    assert.doesNotMatch(palworld.defaults.customArgs, /rcon/i);
    assert.doesNotMatch(palworld.parseForRsm({}).args, /rcon/i);
});

test('a refused Palworld player command says what to check', async () => {
    const { runPalworldCommand } = require('../src/servers/server-protocols');
    const refused = async () => { throw Object.assign(new Error('Request failed with status code 400'), { response: { status: 400 } }); };
    await assert.rejects(runPalworldCommand({}, 'kick steam_1', refused), /could not kick steam_1.*"players"/);
    await assert.rejects(runPalworldCommand({}, 'save', refused), /status code 400/);
});
