'use strict';

// "Write this port into the game's settings" in Launch Settings.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');

const config = name => import(pathToFileURL(path.join(__dirname, '..', 'public', 'configs', name)).href);
// Settings files are looked up by name, wherever the game keeps them.
const disk = files => ({ dirs: {}, readText: file => files[file.split('\\').pop()] ?? '', exists: () => true });
const server = (type, args = '') => ({ id: '1', name: 'S', type, path: 'C:\\S\\server.exe', workingDir: 'C:\\S', args });

const xmlProperties = 'ServerPort TelnetPort'.split(' ').map((name, i) => `<property name="${name}" value="${1000 + i}"/>`).join('\n');
const ini = keys => keys.split(' ').map((key, i) => `${key}=${1000 + i}`).join('\n');

// game: [start line, settings files, port ids that can be written]
const GAMES = {
    '7-days-to-die': ['', { 'serverconfig.xml': xmlProperties }, ['game', 'telnet']],
    'abiotic-factor': ['-PORT=1000 -QueryPort=1001', {}, ['game', 'query']],
    'ark-survival-ascended': ['Map?listen', { 'GameUserSettings.ini': ini('Port QueryPort RCONPort') }, ['game', 'query', 'rcon']],
    'ark': ['Map?listen?Port=1000?QueryPort=1001?RCONPort=1002', {}, ['game', 'query', 'rcon']],
    'arma-reforger': ['', { 'server.json': '{"bindPort":1000,"publicPort":1000,"a2s":{"port":1001}}' }, ['game', 'query']],
    'conan-exiles': ['', { 'Game.ini': '[RconPlugin]\nRconPort=1000' }, ['rcon']],
    'core-keeper': ['-port 1000', {}, ['game']],
    'counter-strike-2': ['-port 1000 +map de_dust2', {}, ['game', 'rcon']],
    'enshrouded': ['', { 'enshrouded_server.json': '{"queryPort":1000}' }, ['query']],
    'garrys-mod': ['-port 1000', {}, ['game', 'rcon']],
    'icarus': ['-PORT=1000 -QueryPort=1001', {}, ['game', 'query']],
    'left-4-dead-2': ['-port 1000', {}, ['game', 'rcon']],
    'minecraft': ['', { 'server.properties': 'server-port=1000' }, ['game']],
    'palworld': ['', { 'PalWorldSettings.ini': 'OptionSettings=(PublicPort=1000,RESTAPIPort=1001)' }, ['game', 'restapi']],
    'project-zomboid': ['', { 'servertest.ini': ini('DefaultPort UDPPort RCONPort') }, ['game', 'second', 'rcon']],
    'rust': ['+server.port 1000 +server.queryport 1001 +rcon.port 1002', {}, ['game', 'query', 'rcon']],
    'satisfactory': ['-Port=1000', {}, ['game', 'api']],
    'sons-of-the-forest': ['-port 1000 -queryport 1001 -blobsyncport 1002', {}, ['game', 'query', 'blob']],
    'soulmask': ['-Port=1000 -QueryPort=1001 -rconport=1002', {}, ['game', 'query', 'rcon']],
    'space-engineers': ['', { 'SpaceEngineers-Dedicated.cfg': '<ServerPort>1000</ServerPort><SteamPort>1001</SteamPort><RemoteApiPort>1002</RemoteApiPort>' }, ['game', 'steam', 'api']],
    'squad': ['Port=1000 QueryPort=1001', { 'Rcon.cfg': 'Port=1002' }, ['game', 'query', 'rcon']],
    'team-fortress-2': ['-port 1000', {}, ['game', 'rcon']],
    'terraria': ['-config serverconfig.txt', { 'serverconfig.txt': 'port=1000' }, ['game']],
    'tmodloader': ['', { 'serverconfig.txt': 'port=1000' }, ['game']],
    'v-rising': ['', { 'ServerHostSettings.json': '\uFEFF{"Port":1000,"QueryPort":1001,"Rcon":{"Port":1002}}' }, ['game', 'query', 'rcon']],
    'valheim': ['-port 1000', {}, ['game']],
};

test('every game that states a port can have it written, and then states the new one', async () => {
    const { portFix } = await config('port-write.js');
    const { statedPorts } = await config('port-check.js');
    for (const [type, [args, files, ids]] of Object.entries(GAMES)) {
        for (const id of ids) {
            const target = server(type, args);
            const fix = portFix(target, id, 4321, disk(files));
            assert.ok(fix, `${type} ${id}: no fix`);
            const after = fix.file
                ? statedPorts(target, disk({ ...files, [fix.file.split('\\').pop()]: fix.content }))
                : statedPorts({ ...target, args: fix.args }, disk(files));
            assert.strictEqual(after[id], 4321, `${type} ${id}`);
        }
    }
});

test('a start line change touches only that port', async () => {
    const { portFix } = await config('port-write.js');
    const fix = portFix(server('rust', '+server.port 28015 +rcon.port 28016 +server.level "My Map"'), 'game', 28100, disk({}));
    assert.strictEqual(fix.args, '+server.port 28100 +rcon.port 28016 +server.level "My Map"');
});

test('a port nothing states is never added', async () => {
    const { portFix } = await config('port-write.js');
    assert.strictEqual(portFix(server('minecraft'), 'game', 4321, disk({})), null, 'no file');
    assert.strictEqual(portFix(server('minecraft'), 'game', 4321, disk({ 'server.properties': 'motd=Hi' })), null, 'no line');
    assert.strictEqual(portFix(server('rust', '+server.level x'), 'game', 4321, disk({})), null, 'not on the start line');
    assert.strictEqual(portFix(server('rust', '+server.port 1'), 'game', 99999, disk({})), null, 'not a port');
});

test('offers a fix for each mismatch and names anything else that moves with it', async () => {
    const { portFixes } = await config('port-write.js');
    const target = { ...server('counter-strike-2', '-port 27015'), apiPort: '27020' };
    const [fix, ...rest] = portFixes(target, disk({}));

    assert.deepStrictEqual(rest, []);
    assert.deepStrictEqual({ id: fix.id, from: fix.from, port: fix.port, where: fix.where }, { id: 'rcon', from: 27015, port: 27020, where: 'the start line' });
    assert.deepStrictEqual(fix.also, ['Game Port']);
});
