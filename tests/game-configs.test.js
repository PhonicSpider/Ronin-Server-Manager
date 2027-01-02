'use strict';

// Checks on the per-game configs, each pinned to something seen on a real server.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const load = async (file) => Object.values(await import(pathToFileURL(path.join(__dirname, '..', 'public', 'configs', file)).href))[0];

test('V Rising: launch arguments and RCON password from a BOM-prefixed settings file', async () => {
    const game = await load('v-rising.js');
    const settings = '\uFEFF' + JSON.stringify({ Port: 9900, Rcon: { Port: 25600, Password: 'secret' } });
    const parsed = game.parseForRsm({ 'ServerHostSettings.json': settings }, { installDir: 'C:\\vr' });

    assert.strictEqual(parsed.apiPass, 'secret');
    assert.strictEqual(parsed.apiPort, '25600');
    assert.match(parsed.args, /-gamePort 9900 /);
    assert.match(parsed.args, /-rconEnabled true /);
    assert.match(game.defaults.customArgs, /-rconEnabled true /);
});

test('Abiotic Factor: follows the game log and stops with Ctrl+C', async () => {
    const game = await load('abiotic-factor.js');
    const parsed = game.parseForRsm({}, { installDir: 'C:\\af' });

    assert.strictEqual(parsed.logPath, 'C:\\af\\AbioticFactor\\Saved\\Logs\\AbioticFactor.log');
    assert.strictEqual(game.blocks.log, 'block');
    assert.strictEqual(game.backend.gracefulStop.transport, 'ctrl-c');
});

test('Valheim: follows the log named in its arguments and stops with Ctrl+C', async () => {
    const game = await load('valheim.js');
    const parsed = game.parseForRsm({}, { installDir: 'C:\\vh' });

    assert.strictEqual(parsed.logPath, 'C:\\vh\\logs\\valheim_server.log');
    assert.strictEqual(game.backend.gracefulStop.transport, 'ctrl-c');
});

test('Project Zomboid: starts Java directly so every argument reaches the server', async () => {
    const game = await load('project-zomboid.js');

    assert.strictEqual(game.forge.relExe, 'jre64\\bin\\java.exe');
    assert.match(game.defaults.customArgs, /zombie\.network\.GameServer .*-adminpassword /);
    assert.doesNotMatch(game.defaults.customArgs, /-rcon\.|-statistic/);
});

test('Space Engineers: follows the logs in its data folder', async () => {
    const game = await load('space-engineers.js');

    assert.strictEqual(game.parseForRsm({}, { installDir: 'C:\\se' }).logPath, 'C:\\se');
});

test('Space Engineers: a refused Remote API connection says what to do', async () => {
    const { getServerStatus } = require('../src/servers/vrage-remote-client');

    // Port 9 (discard) has no listener on a normal Windows machine.
    await assert.rejects(getServerStatus({ port: 9, securityKey: 'a2V5' }), /administrator/);
});

test('Enshrouded: current settings keys, game log folder and Ctrl+C', async () => {
    const game = await load('enshrouded.js');
    const settings = JSON.stringify({ queryPort: 15700, logDirectory: './my-logs' });
    const parsed = game.parseForRsm({ 'enshrouded_server.json': settings }, { installDir: 'C:\\en' });

    assert.strictEqual(parsed.apiPort, '15700');
    assert.strictEqual(parsed.logPath, 'C:\\en\\my-logs');
    assert.deepStrictEqual(game.firewallPorts.map((port) => port.default), [15637]);
    assert.strictEqual(game.backend.gracefulStop.transport, 'ctrl-c');
});

test('Sons of the Forest: writes a log RSM can follow and stops with Ctrl+C', async () => {
    const game = await load('sons-of-the-forest.js');

    assert.match(game.defaults.customArgs, /-logFile "logs\\sons_of_the_forest\.log"/);
    assert.strictEqual(game.parseForRsm({}, { installDir: 'C:\\sf' }).logPath, 'C:\\sf\\logs\\sons_of_the_forest.log');
    assert.strictEqual(game.backend.gracefulStop.transport, 'ctrl-c');
});

test('Source engine "status" output gives a player count', () => {
    const { parsePlayerListOutput } = require('../src/servers/player-list-parser');
    const status = 'hostname: RSM Test\nmap     : gm_construct at: 0 x, 0 y, 0 z\nplayers : 2 humans, 1 bots (16 max)\n# userid name';

    assert.deepStrictEqual(parsePlayerListOutput(status), { online: 2, max: 16, players: [] });
});

test("Garry's Mod: RCON details from server.cfg, log file and clean quit", async () => {
    const game = await load('garrys-mod.js');
    const parsed = game.parseForRsm({ 'server.cfg': 'hostname "x"\nrcon_password "secret"\n' }, { installDir: 'C:\\gm' });

    assert.strictEqual(parsed.apiPass, 'secret');
    assert.strictEqual(parsed.apiPort, '27015');
    assert.strictEqual(parsed.logPath, 'C:\\gm\\garrysmod\\console.log');
    assert.match(game.defaults.customArgs, /-condebug .*-usercon -ip 0\.0\.0\.0 /);
    assert.deepStrictEqual(game.backend.gracefulStop.commands, ['quit']);
});

test('Satisfactory: follows the game log and stops with Ctrl+C', async () => {
    const game = await load('satisfactory.js');
    const parsed = game.parseForRsm({}, { installDir: 'C:\\sf' });

    assert.strictEqual(parsed.logPath, 'C:\\sf\\FactoryGame\\Saved\\Logs\\FactoryGame.log');
    assert.strictEqual(game.backend.gracefulStop.transport, 'ctrl-c');
});

test('Satisfactory: starts the console server itself, not the windowless launcher', async () => {
    const game = await load('satisfactory.js');

    assert.strictEqual(game.forge.relExe, 'Engine\\Binaries\\Win64\\FactoryServer-Win64-Shipping-Cmd.exe');
    assert.match(game.defaults.customArgs, /^FactoryGame /);
});

test('Conan Exiles: only commands the server lists, and a clean shutdown', async () => {
    const game = await load('conan-exiles.js');

    assert.ok(!game.quickActions.some((action) => /save/i.test(action.command)));
    assert.deepStrictEqual(game.backend.gracefulStop.commands, ['shutdown']);
});

test('Soulmask: saves and exits over RCON, follows its log, reads an empty player table', async () => {
    const game = await load('soulmask.js');
    const parsed = game.parseForRsm({}, { installDir: 'C:\\sm' });
    const { parsePlayerListOutput } = require('../src/servers/player-list-parser');

    assert.strictEqual(parsed.logPath, 'C:\\sm\\WS\\Saved\\Logs\\WS.log');
    assert.deepStrictEqual(game.backend.gracefulStop.commands, ['SaveAndExit 5']);
    assert.ok(game.quickActions.some((action) => action.command === 'SaveWorld 1'));
    assert.strictEqual(parsePlayerListOutput('|              Account |                       PlayerName |                    PawnID |                       Position |').online, 0);
});

test('Team Fortress 2: RCON reachable on loopback, password and log read from the tf folder', async () => {
    const game = await load('team-fortress-2.js');
    const parsed = game.parseForRsm({ 'server.cfg': 'rcon_password "s3cret"' }, { installDir: 'C:\\tf2' });

    assert.strictEqual(game.forge.appId, '232250');
    assert.match(game.defaults.customArgs, /-game tf .*-usercon .*-ip 0\.0\.0\.0/);
    assert.strictEqual(parsed.apiPass, 's3cret');
    assert.strictEqual(parsed.logPath, 'C:\\tf2\\tf\\console.log');
});

test('ARK (both): flush the log as it is written and follow ShooterGame.log, not side logs', async () => {
    for (const file of ['ark-survival.js', 'ark-survival-ascended.js']) {
        const game = await load(file);
        const parsed = game.parseForRsm({}, { installDir: 'C:\\ark' });

        assert.match(parsed.args, / -forcelogflush/, file);
        assert.match(game.defaults.customArgs, / -forcelogflush/, file);
        assert.strictEqual(parsed.logPath, 'C:\\ark\\ShooterGame\\Saved\\Logs\\ShooterGame.log', file);
    }
});

test('Counter-Strike 2: RCON reachable on loopback, password and log read from game\\csgo', async () => {
    const game = await load('counter-strike-2.js');
    const parsed = game.parseForRsm({ 'server.cfg': 'rcon_password "s3cret"' }, { installDir: 'C:\\cs2' });

    assert.strictEqual(game.forge.appId, '730');
    assert.strictEqual(game.forge.relExe, 'game\\bin\\win64\\cs2.exe');
    assert.match(game.defaults.customArgs, /^-dedicated .*-condebug .*-usercon .*\+ip 0\.0\.0\.0/);
    assert.strictEqual(parsed.apiPass, 's3cret');
    assert.strictEqual(parsed.logPath, 'C:\\cs2\\game\\csgo\\console.log');
});

test('Counter-Strike 2: an idle server reporting "0 max" shows no maximum, and map chunk lines stay out of the console', async () => {
    const game = await load('counter-strike-2.js');
    const { parsePlayerListOutput } = require('../src/servers/player-list-parser');
    const status = 'hostname : RSM Test\nplayers  : 0 humans, 2 bots (0 max) (hibernating) (unreserved)';

    assert.deepStrictEqual(parsePlayerListOutput(status), { online: 0, max: null, players: [] });
    assert.deepStrictEqual(game.backend.logNoisePatterns, ['loaded spawngroup(']);
});

test('every game says in its own config where its saves are', async () => {
    const { ServerTypeRegistry } = await import('../public/configs/index.js');
    for (const [type, game] of Object.entries(ServerTypeRegistry)) {
        assert.strictEqual(typeof game.saveLocations, 'function', `${type} has no saveLocations`);
    }
});
