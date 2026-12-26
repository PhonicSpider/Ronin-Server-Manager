'use strict';

const test = require('node:test');
const assert = require('node:assert');

const DIRS = {
    documents: 'C:\\U\\Documents', appData: 'C:\\U\\AppData\\Roaming', localAppData: 'C:\\U\\AppData\\Local',
    localLow: 'C:\\U\\AppData\\LocalLow', home: 'C:\\U',
};

async function details(type, server = {}, files = {}) {
    const { connectionDetails } = await import('../public/configs/connection-details.js');
    return connectionDetails({ type, workingDir: 'D:\\S', args: '', ...server }, {
        dirs: DIRS,
        readText: file => files[file] || '',
        exists: () => false,
    });
}

test('minecraft: world, players and game port from server.properties, never RCON', async () => {
    const found = await details('minecraft', { firewallPorts: { game: { port: 25565 }, rcon: { port: 25575 } } },
        { 'D:\\S\\server.properties': 'level-name=My World\nmax-players=30\nserver-port=25570\nrcon.port=25575\n' });
    assert.deepStrictEqual(found, { ports: [{ port: 25570, protocol: 'TCP' }], world: 'My World', maxPlayers: 30 });
});

test('nothing is guessed when there are no settings and no saved ports', async () => {
    assert.deepStrictEqual(await details('minecraft'), { ports: [], world: null, maxPlayers: null });
    assert.deepStrictEqual(await details('unturned'), { ports: [], world: null, maxPlayers: null });
    assert.deepStrictEqual(await details('no-such-game'), { ports: [], world: null, maxPlayers: null });
});

test('saved ports are shown without admin ports, TCP and UDP on one port merged', async () => {
    const found = await details('satisfactory', { firewallPorts: { game: { port: 7777 }, api: { port: 7777 }, reliable: { port: 8888 } } });
    assert.deepStrictEqual(found.ports, [{ port: 7777, protocol: 'TCP/UDP' }, { port: 8888, protocol: 'TCP' }]);
    const palworld = await details('palworld', { firewallPorts: { game: { port: 8211 }, rcon: { port: 25575 }, restapi: { port: 8212 } } });
    assert.deepStrictEqual(palworld.ports, [{ port: 8211, protocol: 'UDP' }]);
});

test('space engineers: the loaded world and its player limit, without the remote API port', async () => {
    const found = await details('space-engineers', { args: '-console -path "C:\\SE\\Test"' }, {
        'C:\\SE\\Test\\SpaceEngineers-Dedicated.cfg': '<ServerPort>27017</ServerPort><SteamPort>8767</SteamPort><RemoteApiPort>8081</RemoteApiPort>'
            + '<WorldName>Fallback</WorldName><MaxPlayers>4</MaxPlayers><LoadWorld>C:\\SE\\Test\\Saves\\Red Planet\\Sandbox.sbc</LoadWorld>',
        'C:\\SE\\Test\\Saves\\Red Planet\\Sandbox_config.sbc': '<MaxPlayers>16</MaxPlayers>',
    });
    assert.deepStrictEqual(found, { ports: [{ port: 8767, protocol: 'UDP' }, { port: 27017, protocol: 'UDP' }], world: 'Red Planet', maxPlayers: 16 });
});

test('valheim: world and the three ports from the start line', async () => {
    const found = await details('valheim', { args: '-name "x" -port 2460 -world "Episode 1" -password "secret1"' });
    assert.deepStrictEqual(found, { ports: [2460, 2461, 2462].map(port => ({ port, protocol: 'UDP' })), world: 'Episode 1', maxPlayers: null });
});

test('terraria: the start line wins over serverconfig, and a world path is cut to its name', async () => {
    const found = await details('terraria', { args: '-config serverconfig.txt -port 7778 -players 8' },
        { 'D:\\S\\serverconfig.txt': 'world=C:\\U\\Worlds\\Castle.wld\nmaxplayers=16\nport=7777\n' });
    assert.deepStrictEqual(found, { ports: [{ port: 7778, protocol: 'TCP' }], world: 'Castle', maxPlayers: 8 });
});

test('7 days to die: from serverconfig.xml, a random world is named by its game', async () => {
    const xml = (name, value) => `<property name="${name}" value="${value}"/>`;
    const found = await details('7-days-to-die', { args: '-configfile="serverconfig.xml"' }, {
        'D:\\S\\serverconfig.xml': xml('GameWorld', 'RWG') + xml('GameName', 'Zombies') + xml('ServerMaxPlayerCount', '12') + xml('ServerPort', '26900') + xml('TelnetPort', '8081'),
    });
    assert.strictEqual(found.world, 'Zombies');
    assert.strictEqual(found.maxPlayers, 12);
    assert.deepStrictEqual(found.ports, [{ port: 26900, protocol: 'TCP/UDP' }, ...[26901, 26902, 26903].map(port => ({ port, protocol: 'UDP' }))]);
});

test('project zomboid: from the server ini named on the start line', async () => {
    const found = await details('project-zomboid', { args: '-servername rsmserver -cachedir="D:\\S\\Zomboid"' },
        { 'D:\\S\\Zomboid\\Server\\rsmserver.ini': 'MaxPlayers=24\nDefaultPort=16261\nUDPPort=16262\nRCONPort=27015\nRCONPassword=abc\n' });
    assert.deepStrictEqual(found, { ports: [{ port: 16261, protocol: 'UDP' }, { port: 16262, protocol: 'UDP' }], world: 'rsmserver', maxPlayers: 24 });
});

test('ark: map and ports from the start line, players from either place', async () => {
    const line = await details('ark-survival-ascended', { args: 'TheIsland_WP?listen?RCONPort=27020?ServerAdminPassword=x -server -Port=7779 -QueryPort=27016 -WinLiveMaxPlayers=40' });
    assert.strictEqual(line.world, 'TheIsland_WP');
    assert.strictEqual(line.maxPlayers, 40);
    assert.deepStrictEqual(line.ports, [7779, 7780, 27016].map(port => ({ port, protocol: 'UDP' })));
    const ini = await details('ark', { args: 'Ragnarok?listen' },
        { 'D:\\S\\ShooterGame\\Saved\\Config\\WindowsServer\\GameUserSettings.ini': '[/Script/Engine.GameSession]\nMaxPlayers=20\n' });
    assert.deepStrictEqual([ini.world, ini.maxPlayers], ['Ragnarok', 20]);
});

test('games that say it on the start line', async () => {
    const source = await details('counter-strike-2', { args: '-dedicated -port 27015 -maxplayers 10 +map de_dust2' });
    assert.deepStrictEqual(source, { ports: [{ port: 27015, protocol: 'UDP' }], world: 'de_dust2', maxPlayers: 10 });
    const rust = await details('rust', { args: '+server.level "Procedural Map" +server.maxplayers 50 +server.port 28015 +rcon.port 28016' });
    assert.deepStrictEqual(rust, { ports: [{ port: 28015, protocol: 'UDP' }], world: 'Procedural Map', maxPlayers: 50 });
    const factor = await details('abiotic-factor', { args: '-MaxServerPlayers=6 -PORT=7777 -QueryPort=27015 -WorldSaveName=Cascade -AdminPassword=x' });
    assert.deepStrictEqual([factor.world, factor.maxPlayers, factor.ports.map(entry => entry.port)], ['Cascade', 6, [7777, 27015]]);
    const keeper = await details('core-keeper', { args: '-worldname "My World" -maxplayers 8 -port 27100' });
    assert.deepStrictEqual([keeper.world, keeper.maxPlayers], ['My World', 8]);
});

test('games that say it in their settings files', async () => {
    const enshrouded = await details('enshrouded', {}, { 'D:\\S\\enshrouded_server.json': '{"slotCount":8,"queryPort":15637,"userGroups":[{"password":"x"}]}' });
    assert.deepStrictEqual(enshrouded, { ports: [{ port: 15637, protocol: 'UDP' }], world: null, maxPlayers: 8 });
    const vrising = await details('v-rising', { args: '-persistentDataPath "D:\\S\\save-data" -gamePort 9878' },
        { 'D:\\S\\save-data\\Settings\\ServerHostSettings.json': '{"SaveName":"world1","MaxConnectedUsers":40,"Port":9876,"QueryPort":9877,"Rcon":{"Port":25575}}' });
    assert.deepStrictEqual(vrising, { ports: [9877, 9878].map(port => ({ port, protocol: 'UDP' })), world: 'world1', maxPlayers: 40 });
    const palworld = await details('palworld', { args: '-port=8211' },
        { 'D:\\S\\Pal\\Saved\\Config\\WindowsServer\\PalWorldSettings.ini': 'OptionSettings=(ServerPlayerMaxNum=32,AdminPassword="x")' });
    assert.strictEqual(palworld.maxPlayers, 32);
});
