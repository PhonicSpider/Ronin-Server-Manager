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
    assert.strictEqual(built.apiPass, 'Gen1234567890abc'); // shown on the server card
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

const SHIPPED_7DTD = '<ServerSettings>\r\n\t<property name="ServerName" value="My Game Host"/>\r\n\t<!-- <property name="UserDataFolder" value="absolute_path"/> -->\r\n\t<property name="ServerAllowCrossplay" value="false"/>\r\n\t<property name="GameWorld" value="Navezgane"/>\r\n\t<property name="EACEnabled" value="true"/>\r\n</ServerSettings>\r\n';

test('7 days to die: a new server saves inside its folder, with telnet on', async () => {
    const { readXmlProperty } = await load('config-writers.js');
    const built = await build('7-days-to-die', { name: 'Horde & Co', password: 'pw1' }, { files: { 'serverconfig.xml': SHIPPED_7DTD } });
    const xml = built.writes[0].content;
    assert.strictEqual(built.writes[0].relPath, 'serverconfig.xml');
    for (const [key, value] of Object.entries({
        ServerName: 'Horde & Co', ServerPassword: 'pw1', ServerMaxPlayerCount: '8', ServerPort: '27000', ServerVisibility: '2',
        TelnetEnabled: 'true', TelnetPort: '8181', TelnetPassword: 'Gen1234567890abc', WebDashboardEnabled: 'false',
        ServerAllowCrossplay: 'false', UserDataFolder: `${DIR}\\UserData`, GameWorld: 'Navezgane', EACEnabled: 'true',
    })) assert.strictEqual(readXmlProperty(xml, key), value, key);
    assert.ok(xml.includes('<!-- <property name="UserDataFolder" value="absolute_path"/> -->'));
    assert.strictEqual(built.apiPort, '8181');
    assert.strictEqual(built.apiPass, 'Gen1234567890abc');
    assert.ok(built.args.startsWith(`-configfile="${DIR}\\serverconfig.xml" `), built.args);
});

test('7 days to die: an existing server keeps its saves, crossplay and its own world', async () => {
    const { readXmlProperty } = await load('config-writers.js');
    const { currentValues, games } = await setup();
    const before = SHIPPED_7DTD.replace('value="Navezgane"', 'value="Our Valley"').replace('Crossplay" value="false"', 'Crossplay" value="true"');
    const extra = { files: { 'serverconfig.xml': before }, fresh: false };
    const game = games['7-days-to-die'];
    const values = currentValues(game, context(game, extra));
    assert.strictEqual(values.world, 'keep');
    const xml = (await build('7-days-to-die', values, extra)).writes[0].content;
    assert.strictEqual(readXmlProperty(xml, 'GameWorld'), 'Our Valley');
    assert.strictEqual(readXmlProperty(xml, 'ServerAllowCrossplay'), 'true');
    assert.strictEqual(readXmlProperty(xml, 'UserDataFolder'), null);
});

test('conan exiles: name, passwords, players and RCON land in their own files', async () => {
    const { readIni } = await load('config-writers.js');
    const built = await build('conan-exiles', { name: 'Exiles Night', password: 'pw1', players: '20' });
    const written = Object.fromEntries(built.writes.map(write => [write.relPath.split('\\').pop(), write.content]));
    assert.strictEqual(readIni(written['Engine.ini'], 'OnlineSubsystem', 'ServerName'), 'Exiles Night');
    assert.strictEqual(readIni(written['ServerSettings.ini'], 'ServerSettings', 'ServerPassword'), 'pw1');
    assert.strictEqual(readIni(written['ServerSettings.ini'], 'ServerSettings', 'AdminPassword'), 'Gen1234567890abc');
    assert.strictEqual(readIni(written['Game.ini'], '/Script/Engine.GameSession', 'MaxPlayers'), '20');
    assert.strictEqual(readIni(written['Game.ini'], 'RconPlugin', 'RconEnabled'), '1');
    assert.strictEqual(readIni(written['Game.ini'], 'RconPlugin', 'RconPort'), '25675');
    assert.strictEqual(readIni(written['Game.ini'], 'RconPlugin', 'RconPassword'), 'Gen1234567890abc');
    assert.strictEqual(built.args, '/Game/Maps/ConanSandbox/ConanSandbox -log -Port=7877 -QueryPort=27115');
    assert.strictEqual(built.apiPort, '25675');
});

test('conan exiles: a Siptah server stays on Siptah', async () => {
    const { currentValues, games } = await setup();
    const game = games['conan-exiles'];
    const values = currentValues(game, context(game, { lists: { 'ConanSandbox\\Saved': ['dlc_siptah.db'] }, fresh: false }));
    assert.strictEqual(values.map, 'siptah');
    const both = context(game, { lists: { 'ConanSandbox\\Saved': ['dlc_siptah.db', 'game_0.db'] }, fresh: false });
    assert.strictEqual(currentValues(game, both).map, 'exiled');
    assert.match((await build('conan-exiles', values)).args, /^\/Game\/DLC_EXT\/DLC_Siptah\/Maps\/DLC_Isle_of_Siptah /);
});

const V_SHIPPED = 'VRisingServer_Data\\StreamingAssets\\Settings\\ServerHostSettings.json';
const V_SAMPLE = '\uFEFF{\r\n  "Name": "V Rising Server",\r\n  "Port": 9876,\r\n  "SaveName": "world1",\r\n  "Rcon": {\r\n    "Enabled": false\r\n  }\r\n}';

test('v rising: a new server copies the shipped settings into its own save folder', async () => {
    const built = await build('v-rising', { name: 'Night Court', password: 'pw1' }, { files: { [V_SHIPPED]: V_SAMPLE } });
    assert.strictEqual(built.writes[0].relPath, 'save-data\\Settings\\ServerHostSettings.json');
    const json = JSON.parse(built.writes[0].content);
    assert.deepStrictEqual(
        [json.Name, json.Password, json.MaxConnectedUsers, json.Port, json.QueryPort, json.SaveName],
        ['Night Court', 'pw1', 40, 9976, 9977, 'world1']);
    assert.deepStrictEqual(json.Rcon, { Enabled: true, Port: 25675, Password: 'Gen1234567890abc' });
    assert.ok(built.args.includes(`-persistentDataPath "${DIR}\\save-data" `), built.args);
});

test('v rising: an existing server keeps the save folder it uses', async () => {
    const atRoot = await build('v-rising', {}, { fresh: false, lists: { Saves: ['v3'] }, files: { [V_SHIPPED]: V_SAMPLE } });
    assert.ok(atRoot.args.includes(`-persistentDataPath "${DIR}" `), atRoot.args);
    assert.strictEqual(atRoot.writes[0].relPath, 'Settings\\ServerHostSettings.json');
    // Nothing in the folder: its saves are in the Windows profile, so leave them there.
    const profile = await build('v-rising', {}, { fresh: false, files: { [V_SHIPPED]: V_SAMPLE } });
    assert.ok(!profile.args.includes('-persistentDataPath'), profile.args);
    assert.strictEqual(profile.writes[0].relPath, V_SHIPPED);
});

test('enshrouded: a new server gets an admin and a friend password', async () => {
    const built = await build('enshrouded', { name: 'Ember', password: 'friends1', players: '8' });
    const json = JSON.parse(built.writes[0].content);
    assert.deepStrictEqual([json.name, json.queryPort, json.slotCount], ['Ember', 15737, 8]);
    assert.deepStrictEqual(json.userGroups.map(group => [group.name, group.password, group.canKickBan]),
        [['Admin', 'Gen1234567890abc', true], ['Friend', 'friends1', false]]);
    assert.strictEqual(built.apiPass, 'Gen1234567890abc');
    assert.strictEqual(built.logPath, `${DIR}\\logs`);
});

test('enshrouded: existing roles and world settings stay', async () => {
    const before = JSON.stringify({ name: 'Old', gameSettings: { a: 1 }, userGroups: [
        { name: 'Admin', password: 'keepme', canKickBan: true }, { name: 'Friend', password: 'old' }, { name: 'Guest', password: 'g' }] });
    const built = await build('enshrouded', { name: 'New', password: 'friends1' }, { files: { 'enshrouded_server.json': before } });
    const json = JSON.parse(built.writes[0].content);
    assert.deepStrictEqual(json.userGroups.map(group => group.password), ['keepme', 'friends1', 'g']);
    assert.deepStrictEqual(json.gameSettings, { a: 1 });
    assert.strictEqual(built.apiPass, 'keepme');
});

test('project zomboid: a new server keeps everything inside its own folder', async () => {
    const { readLine } = await load('config-writers.js');
    const built = await build('project-zomboid', { name: 'Knox Night', password: 'pw1', players: '12' });
    assert.strictEqual(built.writes[0].relPath, 'Zomboid\\Server\\rsmserver.ini');
    const ini = built.writes[0].content;
    for (const [key, value] of Object.entries({
        PublicName: 'Knox Night', Password: 'pw1', MaxPlayers: '12', DefaultPort: '16361', UDPPort: '16362',
        RCONPort: '27115', RCONPassword: 'Gen1234567890abc', Open: 'true',
    })) assert.strictEqual(readLine(ini, key), value, key);
    const { splitArguments } = require('../launch-command.js');
    const args = splitArguments(built.args);
    assert.ok(args.includes(`-cachedir=${DIR}\\Zomboid`), built.args);
    assert.ok(args.includes('-Xmx8g'));
    assert.deepStrictEqual(args.slice(args.indexOf('-servername'), args.indexOf('-servername') + 4), ['-servername', 'rsmserver', '-adminpassword', 'Gen1234567890abc']);
    assert.strictEqual(built.apiPass, 'Gen1234567890abc');
    assert.ok((await build('project-zomboid', {}, { memoryGB: 8 })).args.includes('-Xmx3g'));
});

test('sons of the forest: a new server gets its own data folder and settings', async () => {
    const built = await build('sons-of-the-forest', { name: 'Island Night', password: 'pw1', players: '6' });
    assert.strictEqual(built.writes[0].relPath, 'userdata\\dedicatedserver.cfg');
    const json = JSON.parse(built.writes[0].content);
    assert.deepStrictEqual(
        [json.ServerName, json.Password, json.MaxPlayers, json.GamePort, json.QueryPort, json.BlobSyncPort, json.SkipNetworkAccessibilityTest],
        ['Island Night', 'pw1', 6, 8866, 27116, 9800, true]);
    assert.ok(built.args.includes(`-userdatapath "${DIR}\\userdata" `), built.args);
});

test('satisfactory: saves inside the server folder, the rest is done in the game', async () => {
    const built = await build('satisfactory');
    assert.strictEqual(built.args, `FactoryGame -log -unattended -Port=7877 -ReliablePort=8988 -UserDir="${DIR}\\userdata"`);
    assert.strictEqual(built.logPath, `${DIR}\\userdata\\Saved\\Logs\\FactoryGame.log`);
    assert.deepStrictEqual(built.writes, []);
});

test('games whose existing folders keep their saves elsewhere are set up on download only', async () => {
    const { games } = await setup();
    for (const slug of ['project-zomboid', 'sons-of-the-forest', 'satisfactory']) {
        assert.strictEqual(games[slug].quickSetup.installOnly, true, slug);
    }
});
