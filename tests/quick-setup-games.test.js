'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');

const load = async (file) => import(pathToFileURL(path.join(__dirname, '..', 'public', 'configs', file)).href);
const setup = async () => ({ ...(await load('quick-setup.js')), games: (await load('index.js')).ServerTypeRegistry });

const DIR = 'C:\\S\\g';
// Every port moved by 100, as for a second server.
const context = (game, extra = {}) => ({
    installDir: DIR, ports: Object.fromEntries(game.firewallPorts.map(def => [def.id, def.default + 100])),
    files: {}, lists: {}, fresh: true, memoryGB: 32, newPassword: () => 'Gen1234567890abc', ...extra,
});
const build = async (slug, answers = {}, extra) => {
    const { buildSetup, validate, games } = await setup();
    assert.deepStrictEqual(validate(games[slug], answers), [], slug);
    return buildSetup(games[slug], answers, context(games[slug], extra));
};

for (const [slug, cfg, map] of [
    ['counter-strike-2', 'game\\csgo\\cfg\\server.cfg', 'de_dust2'],
    ['team-fortress-2', 'tf\\cfg\\server.cfg', 'ctf_2fort'],
    ['garrys-mod', 'garrysmod\\cfg\\server.cfg', 'gm_construct'],
]) {
    test(`${slug}: settings go to server.cfg, the map and ports to the start line`, async () => {
        const built = await build(slug, { name: 'Friday $& Night', password: 'pw1', players: '12' });
        assert.strictEqual(built.writes[0].relPath, cfg);
        assert.strictEqual(built.writes[0].content, 'hostname "Friday $& Night"\nsv_password "pw1"\nrcon_password "Gen1234567890abc"\n');
        assert.match(built.args, /-port 27115 /);
        assert.match(built.args, /maxplayers 12 /);
        assert.match(built.args, new RegExp(`\\+map ${map}$`));
        assert.strictEqual(built.apiPort, '27115');
        assert.strictEqual(built.apiPass, 'Gen1234567890abc');
        assert.ok(!built.args.includes('sv_setsteamaccount'));
    });

    test(`${slug}: an existing server.cfg keeps its other lines and its RCON password`, async () => {
        const before = '// mine\r\nsv_cheats 0\r\nhostname "Old"\r\nrcon_password "keepme"\r\n';
        const built = await build(slug, { name: 'New', token: 'ABC123' }, { files: { [cfg]: before } });
        assert.strictEqual(built.writes[0].content, '// mine\r\nsv_cheats 0\r\nhostname "New"\r\nrcon_password "keepme"\r\nsv_password ""\r\n');
        assert.strictEqual(built.apiPass, 'keepme');
        assert.match(built.args, /\+sv_setsteamaccount ABC123 /);
    });
}

test('soulmask: a complete start line, with its own ports for a second server', async () => {
    const built = await build('soulmask', { name: 'Tribe Night', password: 'pw1', players: '10' });
    assert.strictEqual(built.args, 'Level01_Main -server -log -UTF8Output -SteamServerName="Tribe Night" -MaxPlayers=10 -PSW="pw1" -Port=8877 -QueryPort=27115 -EchoPort=18988 -adminpsw="Gen1234567890abc" -rconpsw="Gen1234567890abc" -rconaddr=127.0.0.1 -rconport=19100');
    assert.strictEqual(built.apiPort, '19100');
    assert.strictEqual(built.apiPass, 'Gen1234567890abc');
    assert.ok(!(await build('soulmask')).args.includes('-PSW'));
});

test('abiotic factor: a complete start line, keeping an existing world', async () => {
    const built = await build('abiotic-factor', { name: 'Lab Night', password: 'pw1' });
    assert.strictEqual(built.args, '-log -useperfthreads -MaxServerPlayers=6 -PORT=7877 -QueryPort=27115 -SteamServerName="Lab Night" -ServerPassword=pw1 -WorldSaveName=Cascade -AdminPassword=Gen1234567890abc');
    const old = await build('abiotic-factor', {}, { lists: { 'AbioticFactor\\Saved\\SaveGames\\Server\\Worlds': ['OurLab'] } });
    assert.match(old.args, /-WorldSaveName="OurLab" |-WorldSaveName=OurLab /);
    const { validate, games } = await setup();
    assert.match(validate(games['abiotic-factor'], { password: 'two words' }).join(), /cannot contain a space/);
});

const ARK_INI = 'ShooterGame\\Saved\\Config\\WindowsServer\\GameUserSettings.ini';
for (const [slug, map, players] of [['ark', 'TheIsland', '?MaxPlayers=20 '], ['ark-survival-ascended', 'TheIsland_WP', '-WinLiveMaxPlayers=20 ']]) {
    test(`${slug}: the name and join password go in the settings file, the rest on the start line`, async () => {
        const built = await build(slug, { name: 'Dino? Night', password: 'pw1', players: '20' });
        assert.strictEqual(built.writes[0].relPath, ARK_INI);
        assert.strictEqual(built.writes[0].content, '[SessionSettings]\nSessionName=Dino? Night\n[ServerSettings]\nServerPassword=pw1\n');
        assert.ok(built.args.startsWith(`${map}?listen?RCONEnabled=True?RCONPort=27120?ServerAdminPassword=Gen1234567890abc`), built.args);
        assert.ok(built.args.includes(players), built.args);
        assert.ok(built.args.includes('7877'), built.args);
        assert.ok(built.args.includes('27115'), built.args);
        assert.ok(!built.args.includes('pw1'));
        assert.match(built.args, /-server -log -forcelogflush/);
    });

    test(`${slug}: an existing server keeps its admin password and other settings`, async () => {
        const before = '[ServerSettings]\r\nServerAdminPassword=keepme\r\nXPMultiplier=2.0\r\nServerPassword=old\r\n[SessionSettings]\r\nSessionName=Old\r\n';
        const built = await build(slug, { name: 'New' }, { files: { [ARK_INI]: before } });
        assert.strictEqual(built.apiPass, 'keepme');
        assert.strictEqual(built.writes[0].content, before.replace('ServerPassword=old', 'ServerPassword=').replace('SessionName=Old', 'SessionName=New'));
    });
}

test('ARK: an existing server starts on the map it has a save for', async () => {
    const { currentValues, games } = await setup();
    const lists = { 'ShooterGame\\Saved\\SavedArks': ['Ragnarok.ark', 'Ragnarok_AntiCorruptionBackup.bak'] };
    assert.strictEqual(currentValues(games.ark, context(games.ark, { lists, fresh: false })).map, 'Ragnarok');
    assert.strictEqual(currentValues(games['ark-survival-ascended'], context(games['ark-survival-ascended'],
        { lists: { 'ShooterGame\\Saved\\SavedArks': ['Aberration_WP'] }, fresh: false })).map, 'Aberration_WP');
});
