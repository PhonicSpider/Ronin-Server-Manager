'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');

const load = () => import(pathToFileURL(path.join(__dirname, '..', 'public', 'configs', 'port-check.js')).href);
const disk = files => ({ dirs: {}, readText: file => files[file] || '', exists: file => file in files });

const seConfig = api => `<ServerPort>27016</ServerPort><SteamPort>8766</SteamPort><RemoteApiPort>${api}</RemoteApiPort>`;
const se = (name, folder, apiPort, extra) => ({ id: name, name, type: 'space-engineers', workingDir: folder, apiPort, ...extra });

test('warns when the admin port typed here is not the one in the game\'s settings', async () => {
    const { portWarnings } = await load();
    const io = disk({ 'C:\\A\\SpaceEngineers-Dedicated.cfg': seConfig(8081) });
    const warnings = portWarnings(se('Test', 'C:\\A', '8080'), [], io);
    assert.strictEqual(warnings.length, 1);
    assert.match(warnings[0], /API Port is 8080 here, but the game's settings say 8081/);
    assert.deepStrictEqual(portWarnings(se('Test', 'C:\\A', '8081'), [], io), []);
});

test('warns when a player port for the firewall is not the one the server uses', async () => {
    const { portWarnings } = await load();
    const server = { id: '1', name: 'R', type: 'rust', workingDir: 'C:\\R', apiPort: '28016',
        args: '+server.port 28100 +rcon.port 28016', firewallPorts: { game: { port: 28015 } } };
    const warnings = portWarnings(server, [], disk({}));
    assert.strictEqual(warnings.length, 1);
    assert.match(warnings[0], /Game Port is 28015 here, but the server is set to use 28100/);
});

test('warns when another saved server uses the same port, even one kept closed', async () => {
    const { portWarnings } = await load();
    const io = disk({
        'C:\\A\\SpaceEngineers-Dedicated.cfg': seConfig(8080),
        'C:\\B\\SpaceEngineers-Dedicated.cfg': seConfig(8080).replace('27016', '27026').replace('8766', '8776'),
    });
    const first = se('Test', 'C:\\A', '8080');
    const second = se('Test 2', 'C:\\B', '8080');
    const warnings = portWarnings(first, [first, second], io);
    assert.strictEqual(warnings.length, 1);
    assert.match(warnings[0], /"Test 2" also uses port 8080/);
});

test('says nothing about ports nothing states', async () => {
    const { portWarnings } = await load();
    const blank = { id: '1', name: 'V', type: 'valheim', workingDir: 'C:\\V', args: '' };
    assert.deepStrictEqual(portWarnings(blank, [{ ...blank, id: '2', name: 'W' }], disk({})), []);
    assert.deepStrictEqual(portWarnings({ id: '3', name: 'C', type: 'custom', workingDir: 'C:\\C' }, [], disk({})), []);
});

test('each game that takes a remote console port names which of its ports that is, and reads it', async () => {
    const { ServerTypeRegistry: games } = await import(pathToFileURL(path.join(__dirname, '..', 'public', 'configs', 'index.js')).href);
    const { statedPorts } = await load();
    for (const [slug, game] of Object.entries(games)) {
        if (game.blocks?.port !== 'block') continue;
        assert.ok(game.firewallPorts.some(port => port.id === game.adminPort), `${slug} has no adminPort`);
    }
    const stated = (type, files, args = '') => statedPorts({ type, workingDir: 'C:\\S', args }, disk(files));
    assert.strictEqual(stated('squad', { 'C:\\S\\SquadGame\\ServerConfig\\Rcon.cfg': 'Port=21999\r\n' }).rcon, 21999);
    assert.strictEqual(stated('project-zomboid', {}, '').rcon, undefined);
    assert.strictEqual(stated('soulmask', {}, '-rconport=19005').rcon, 19005);
    assert.strictEqual(stated('satisfactory', {}, '-Port=7800').api, 7800);
    assert.strictEqual(stated('counter-strike-2', {}, '-port 27030').rcon, 27030);
});

test('server checks get each port once, with whether players use it', async () => {
    const { serverPorts } = await import('../public/configs/port-check.js');
    const io = { dirs: {}, readText: () => '', exists: () => false };
    const ports = serverPorts({ type: 'minecraft', path: 'D:\\mc\\server.jar', firewallPorts: { game: { port: 25565 }, rcon: { port: 25590 } } }, io);
    assert.deepStrictEqual(ports, [{ port: 25565, protocols: ['TCP'], players: true }, { port: 25590, protocols: ['TCP'], players: false }]);
});
