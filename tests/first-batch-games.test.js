'use strict';

// Icarus, Arma Reforger, Squad and tModLoader, each pinned to what its real
// server did here.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');

const load = async (file) => import(pathToFileURL(path.join(__dirname, '..', 'public', 'configs', file)).href);
const setup = async () => ({ ...(await load('quick-setup.js')), games: (await load('index.js')).ServerTypeRegistry });

const DIR = 'C:\\S\\g';
const context = (game, extra = {}) => ({
    installDir: DIR, ports: Object.fromEntries(game.firewallPorts.map(def => [def.id, def.default + 100])),
    files: {}, lists: {}, fresh: true, memoryGB: 32, newPassword: () => 'Gen1234567890abc', ...extra,
});
const build = async (slug, answers = {}, extra) => {
    const { buildSetup, validate, games } = await setup();
    assert.deepStrictEqual(validate(games[slug], answers), [], slug);
    return buildSetup(games[slug], answers, context(games[slug], extra));
};
const written = built => Object.fromEntries(built.writes.map(write => [write.relPath, write.content]));

test('icarus: keeps its data in the server folder and stays up when empty', async () => {
    const built = await build('icarus', { name: 'Cold Camp', password: 'pw1', players: '4' });
    assert.strictEqual(built.args, `-SteamServerName="Cold Camp" -PORT=17877 -QueryPort=27115 -UserDir="${DIR}\\data" -log`);
    assert.strictEqual(built.logPath, `${DIR}\\data\\Saved\\Logs\\Icarus.log`);
    assert.strictEqual(built.apiPass, 'Gen1234567890abc');
    const settings = written(built)['data\\Saved\\Config\\WindowsServer\\ServerSettings.ini'];
    assert.match(settings, /^\[\/Script\/Icarus\.DedicatedServerSettings\]/);
    for (const line of ['JoinPassword=pw1', 'MaxPlayers=4', 'AdminPassword=Gen1234567890abc', 'ShutdownIfNotJoinedFor=-1', 'ShutdownIfEmptyFor=-1']) {
        assert.ok(settings.split(/\r?\n/).includes(line), line);
    }
});

test('arma reforger: a config.json with full paths on the start line, keeping what was there', async () => {
    const before = JSON.stringify({ operating: { playerSaveTime: 60 }, game: { mods: [{ modId: 'A' }], passwordAdmin: 'keepme' } });
    const built = await build('arma-reforger', { name: 'Front Line', password: 'pw1', players: '32' }, { files: { 'server.json': before } });
    assert.strictEqual(built.args, `-config "${DIR}\\server.json" -profile "${DIR}\\profile" -maxFPS 60`);
    assert.strictEqual(built.logPath, `${DIR}\\profile\\logs`);
    assert.strictEqual(built.apiPass, 'keepme');
    const config = JSON.parse(written(built)['server.json']);
    assert.strictEqual(config.bindPort, 2101);
    assert.strictEqual(config.publicPort, 2101);
    assert.strictEqual(config.a2s.port, 17877);
    assert.strictEqual(config.game.name, 'Front Line');
    assert.strictEqual(config.game.password, 'pw1');
    assert.strictEqual(config.game.maxPlayers, 32);
    assert.strictEqual(config.game.scenarioId, '{ECC61978EDCC2B5A}Missions/23_Campaign.conf');
    assert.deepStrictEqual(config.game.mods, [{ modId: 'A' }]);
    assert.strictEqual(config.operating.playerSaveTime, 60);
});

test('squad: name and player limit in Server.cfg, remote console in Rcon.cfg, all three ports moved', async () => {
    const built = await build('squad', { name: 'Alpha', password: 'testpw', players: '40' }, {
        files: { 'SquadGame\\ServerConfig\\Server.cfg': 'ServerName="Old"\r\nTags=\r\n', 'SquadGame\\ServerConfig\\Rcon.cfg': 'IP=0.0.0.0\r\nPort=21114\r\nPassword=\r\n' },
    });
    assert.strictEqual(built.args, '-log -Port=7887 -QueryPort=27265 -beaconport=15100');
    // Without its log RSM cannot show the console or tell that it is ready.
    assert.strictEqual(built.logPath, `${DIR}\\SquadGame\\Saved\\Logs\\SquadGame.log`);
    // Checked on a real server: its ShowServerInfo reports a password only when this is set.
    const server = built.writes.find(write => write.relPath.endsWith('Server.cfg')).content;
    assert.match(server, /^ServerPassword=testpw$/m);
    assert.strictEqual(built.apiPort, '21214');
    assert.strictEqual(built.apiPass, 'Gen1234567890abc');
    assert.strictEqual(written(built)['SquadGame\\ServerConfig\\Server.cfg'], 'ServerName="Alpha"\r\nTags=\r\nMaxPlayers=40\r\nServerPassword=testpw\r\n');
    assert.strictEqual(written(built)['SquadGame\\ServerConfig\\Rcon.cfg'], 'IP=0.0.0.0\r\nPort=21214\r\nPassword=Gen1234567890abc\r\n');
});

test('tmodloader: the official start script, a world in the server folder and two-byte console input', async () => {
    const built = await build('tmodloader', { name: 'Mod Night', password: 'pw1', players: '6', size: '2' });
    assert.strictEqual(built.args, 'bash ./start-tModLoaderServer.sh -nosteam -tmlsavedirectory tml-save -config serverconfig.txt');
    const settings = written(built)['serverconfig.txt'];
    for (const line of [`world=${DIR}\\Worlds\\RSMWorld.wld`, 'autocreate=2', 'worldname=Mod Night', 'password=pw1', 'maxplayers=6', 'port=7877', 'upnp=0']) {
        assert.ok(settings.split(/\r?\n/).includes(line), line);
    }
    const { games } = await setup();
    assert.strictEqual(games.tmodloader.backend.consoleEncoding, 'utf16le');
    assert.deepStrictEqual(games.tmodloader.backend.gracefulStop.commands, ['save', 'exit']);
});

test('player counts are read by each game from its own console answer', async () => {
    const { games } = await setup();
    assert.strictEqual(games.minecraft.backend.playersFromConsole('There are 2 of a max of 20 players online:'), '2 / 20');
    for (const slug of ['terraria', 'tmodloader']) {
        const read = games[slug].backend.playersFromConsole;
        assert.strictEqual(read(': No players connected.'), '0 connected');
        assert.strictEqual(read('3 players connected.'), '3 connected');
        assert.strictEqual(read('Saving world data'), null);
    }
});

test('each new game says where its saves are, inside its own server folder', async () => {
    const { games } = await setup();
    const toolkit = slug => ({ root: DIR, rootWith: () => DIR, dirs: { documents: 'C:\\D' }, arg: () => '', read: () => '', resolve: value => `${DIR}\\${value}`, slug });
    for (const slug of ['icarus', 'arma-reforger', 'squad', 'tmodloader']) {
        const places = games[slug].saveLocations(toolkit(slug));
        assert.ok(places.length >= 1, slug);
        for (const [, place] of places) assert.ok(place.startsWith(DIR), `${slug}: ${place}`);
    }
});
