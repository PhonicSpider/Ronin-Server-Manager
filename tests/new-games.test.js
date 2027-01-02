'use strict';

// Unturned, Core Keeper, Don't Starve Together and Left 4 Dead 2, each pinned
// to what its real server did here.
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

test('unturned: its own server folder, with every setting in Commands.dat', async () => {
    const cfg = 'Servers\\RSM\\Server\\Commands.dat';
    const built = await build('unturned', { name: 'Zed Night', password: 'pw1', players: '12', map: 'Yukon' });
    assert.strictEqual(built.writes[0].relPath, cfg);
    assert.strictEqual(built.writes[0].content, 'Name Zed Night\nMap Yukon\nMaxPlayers 12\nPort 27115\nPassword pw1\n');
    assert.strictEqual(built.args, '-batchmode -nographics -logfile "logs\\unity.log" +InternetServer/RSM');
    assert.strictEqual(built.logPath, `${DIR}\\Logs\\Server_RSM.log`);
});

test('unturned: an existing Commands.dat keeps its other lines, and clearing the password removes it', async () => {
    const cfg = 'Servers\\RSM\\Server\\Commands.dat';
    const before = '// mine\r\nCheats\r\nName Old\r\nPassword old\r\n';
    const built = await build('unturned', { name: 'New', password: '' }, { files: { [cfg]: before } });
    assert.strictEqual(built.writes[0].content, '// mine\r\nCheats\r\nName New\r\nMap PEI\r\nMaxPlayers 16\r\nPort 27115\r\n');
});

test('core keeper: a complete start line that keeps the world inside the server folder', async () => {
    const built = await build('core-keeper', { name: 'Deep Dig', password: 'pw123', players: '6', mode: 'Hard' });
    assert.strictEqual(built.args, `-batchmode -logfile "CoreKeeperServerLog.txt" -datapath "${DIR}\\data" -worldname "Deep Dig" -worldmode Hard -maxplayers 6 -port 27200 -password "pw123"`);
    assert.strictEqual(built.logPath, `${DIR}\\CoreKeeperServerLog.txt`);
    assert.deepStrictEqual(built.writes, []);
    const { validate, games } = await setup();
    assert.match(validate(games['core-keeper'], { password: 'x'.repeat(29) }).join(), /28 characters/);
});

test("don't starve together: without a Klei token it is a home network server", async () => {
    const built = await build('dont-starve-together', { name: 'Camp', password: 'pw1', players: '8', mode: 'endless' });
    const files = Object.fromEntries(built.writes.map(write => [write.relPath, write.content]));
    const cluster = files['saves\\Cluster_1\\cluster.ini'];
    for (const line of ['cluster_name=Camp', 'cluster_password=pw1', 'offline_cluster=true', 'lan_only_cluster=true', 'game_mode=endless', 'max_players=8', 'console_enabled=true']) {
        assert.ok(cluster.split('\n').includes(line), line);
    }
    assert.match(files['saves\\Cluster_1\\Master\\server.ini'], /\[NETWORK\]\nserver_port=11099\n/);
    assert.strictEqual(files['saves\\Cluster_1\\cluster_token.txt'], undefined);
    assert.strictEqual(built.args, `-persistent_storage_root "${DIR}" -conf_dir saves -cluster Cluster_1 -shard Master`);
    assert.strictEqual(built.workingDir, `${DIR}\\bin64`);
});

test("don't starve together: a token puts it online and an existing token is kept", async () => {
    const tokenFile = 'saves\\Cluster_1\\cluster_token.txt';
    const online = await build('dont-starve-together', { token: 'pds-g^KU_ab^cd=' });
    const files = Object.fromEntries(online.writes.map(write => [write.relPath, write.content]));
    assert.strictEqual(files[tokenFile], 'pds-g^KU_ab^cd=');
    for (const line of ['offline_cluster=false', 'lan_only_cluster=false']) assert.ok(files['saves\\Cluster_1\\cluster.ini'].split('\n').includes(line), line);

    const { currentValues, games } = await setup();
    const values = currentValues(games['dont-starve-together'], context(games['dont-starve-together'], { files: { [tokenFile]: 'pds-keep\n' } }));
    assert.strictEqual(values.token, 'pds-keep');
});

test('left 4 dead 2: a source server with campaign maps and no player or token box', async () => {
    const built = await build('left-4-dead-2', { name: 'Horde', password: 'pw1', map: 'c2m1_highway' });
    assert.strictEqual(built.writes[0].relPath, 'left4dead2\\cfg\\server.cfg');
    assert.strictEqual(built.args, '-console -condebug -game left4dead2 -usercon -ip 0.0.0.0 -port 27115 +map c2m1_highway');
    const { games } = await setup();
    assert.deepStrictEqual(games['left-4-dead-2'].quickSetup.fields.map(field => field.id), ['name', 'password', 'map']);
});

test('the four new games stop the way their real servers allow', async () => {
    const { games } = await setup();
    assert.deepStrictEqual(games['dont-starve-together'].backend.gracefulStop, { transport: 'stdin', commands: ['c_shutdown(true)'], timeoutSeconds: 90 });
    assert.strictEqual(games['dont-starve-together'].backend.category, 'DIRECT_CONSOLE');
    assert.strictEqual(games['left-4-dead-2'].backend.gracefulStop.transport, 'rcon');
    assert.strictEqual(games.unturned.backend.gracefulStop.transport, 'ctrl-c');
    assert.strictEqual(games['core-keeper'].backend.gracefulStop.transport, 'close');
});

test('the close stop method says when a process cannot be asked to close', async () => {
    const { spawn } = require('child_process');
    const { requestGracefulStop } = require('../src/servers/server-protocols');
    await assert.rejects(requestGracefulStop({}, { transport: 'close' }, { pid: null }), /process id/);
    // No window of any kind, so Windows refuses a polite close.
    const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 20000)'], { stdio: 'ignore', windowsHide: true });
    try {
        await assert.rejects(requestGracefulStop({}, { transport: 'close' }, { pid: child.pid }), /Could not ask process/);
        assert.strictEqual(child.exitCode, null);
    } finally {
        child.kill();
    }
});
