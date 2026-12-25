'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');

const load = async (file) => import(pathToFileURL(path.join(__dirname, '..', 'public', 'configs', file)).href);
const setup = async () => ({ ...(await load('quick-setup.js')), games: (await load('index.js')).ServerTypeRegistry });

const INI = 'Pal\\Saved\\Config\\WindowsServer\\PalWorldSettings.ini';
const SAMPLE = 'DefaultPalWorldSettings.ini';
const sample = '; copy this file\r\n[/Script/Pal.PalGameWorldSettings]\r\nOptionSettings=(ExpRate=1.000000,ServerPlayerMaxNum=32,ServerName="Default Palworld Server",AdminPassword="",ServerPassword="",PublicPort=8211,CrossplayPlatforms=(Steam,Xbox),RESTAPIEnabled=False,RESTAPIPort=8212)\r\n';
const PORTS = {
    valheim: { game: 2466, gamea: 2467, gameb: 2468 },
    rust: { game: 28025, query: 28027, rcon: 28026 },
    palworld: { game: 8221, query: 27025, restapi: 8222 },
};
const context = (slug, extra = {}) => ({
    installDir: `C:\\S\\${slug}`, ports: PORTS[slug], files: slug === 'palworld' ? { [SAMPLE]: sample } : {},
    lists: {}, newPassword: () => 'Gen1234567890abc', ...extra,
});

test('each of the three games builds a complete start-up from defaults only', async () => {
    const { validate, buildSetup, games } = await setup();
    const built = {};
    for (const slug of ['valheim', 'rust', 'palworld']) {
        assert.deepStrictEqual(validate(games[slug], {}), [], slug);
        built[slug] = buildSetup(games[slug], {}, context(slug));
        assert.ok(!built[slug].args.includes('changeme'), slug);
    }
    assert.strictEqual(built.valheim.args, '-nographics -batchmode -name "My Valheim Server" -port 2466 -world "Dedicated" -password "Gen1234567890abc" -public 1 -logFile "logs\\valheim_server.log"');
    assert.strictEqual(built.valheim.logPath, 'C:\\S\\valheim\\logs\\valheim_server.log');
    assert.match(built.rust.args, /\+server\.hostname "My Rust Server" \+server\.identity "server1" \+server\.port 28025 \+server\.queryport 28027 \+server\.maxplayers 50 \+server\.worldsize 3500 \+server\.seed \d+ \+rcon\.port 28026 \+rcon\.password "Gen1234567890abc" \+rcon\.web 1 -logfile "C:\\S\\rust\\rust-console\.log"/);
    assert.strictEqual(built.rust.apiPort, '28026');
    assert.strictEqual(built.rust.apiPass, 'Gen1234567890abc');
    assert.strictEqual(built.palworld.args, 'EpicApp=PalServer -port=8221 -queryport=27025 -RCONPort=25575');
    assert.strictEqual(built.palworld.apiPort, '8222');
    assert.strictEqual(built.palworld.writes[0].relPath, INI);
    const ini = built.palworld.writes[0].content;
    for (const part of ['ServerName="My Palworld Server"', 'ServerPassword=""', 'ServerPlayerMaxNum=32,', 'AdminPassword="Gen1234567890abc"', 'PublicPort=8221', 'RESTAPIEnabled=True', 'RESTAPIPort=8222', 'ExpRate=1.000000']) {
        assert.ok(ini.includes(part), part);
    }
    assert.ok(!ini.includes('; copy'));
});

test('bad answers are refused in plain words', async () => {
    const { validate, games } = await setup();
    assert.match(validate(games.valheim, { password: 'abc' }).join(), /5 characters/);
    assert.match(validate(games.valheim, { name: 'My secret base', password: 'secret' }).join(), /part of the server name/);
    assert.match(validate(games.valheim, { name: 'a"b' }).join(), /quote/);
    assert.match(validate(games.rust, { players: '0' }).join(), /between 1 and 500/);
    assert.match(validate(games.palworld, { players: '33' }).join(), /between 1 and 32/);
    assert.match(validate(games.palworld, { players: 'lots' }).join(), /between 1 and 32/);
});

test('an existing admin password is kept', async () => {
    const { buildSetup, games } = await setup();
    const rust = buildSetup(games.rust, {}, context('rust', { files: { 'server\\server1\\cfg\\server.cfg': 'rcon.password "keepme"' } }));
    assert.strictEqual(rust.apiPass, 'keepme');
    const pal = buildSetup(games.palworld, {}, context('palworld', { files: { [INI]: sample.replace('AdminPassword=""', 'AdminPassword="keepme"') } }));
    assert.strictEqual(pal.apiPass, 'keepme');
});

test('an existing Rust world is reused instead of starting a new map', async () => {
    const { buildSetup, games } = await setup();
    const built = buildSetup(games.rust, {}, context('rust', { lists: { 'server\\server1': ['cfg', 'proceduralmap.4000.12345.270.map'] } }));
    assert.match(built.args, /\+server\.worldsize 4000 \+server\.seed 12345 /);
});

test('the form is filled from settings that already exist', async () => {
    const { currentValues, games } = await setup();
    const existing = sample.replace('Default Palworld Server', 'Old name').replace('MaxNum=32', 'MaxNum=12');
    assert.deepStrictEqual(currentValues(games.palworld, context('palworld', { files: { [INI]: existing } })),
        { name: 'Old name', password: '', players: '12' });
    assert.deepStrictEqual(currentValues(games.valheim, context('valheim')),
        { name: 'My Valheim Server', password: 'Gen1234567890abc', world: 'Dedicated' });
});

test('palworld with neither file says to start the download again', async () => {
    const { buildSetup, games } = await setup();
    assert.throws(() => buildSetup(games.palworld, {}, context('palworld', { files: {} })), /DefaultPalWorldSettings/);
});

test('ports already in the settings files are reported, so they can be kept', async () => {
    const { games } = await setup();
    const found = games.palworld.quickSetup.ports({ files: { [INI]: sample.replace('PublicPort=8211', 'PublicPort=9000') } });
    assert.deepStrictEqual(found, { game: '9000', restapi: '8212' });
    const rust = games.rust.quickSetup.ports({ files: { 'server\\server1\\cfg\\server.cfg': 'server.port 29000\r\nrcon.port "29001"' } });
    assert.deepStrictEqual(rust, { game: '29000', query: null, rcon: '29001' });
});

test('a cleared Valheim password means no password', async () => {
    const { validate, buildSetup, games } = await setup();
    assert.deepStrictEqual(validate(games.valheim, { password: '' }), []);
    const built = buildSetup(games.valheim, { password: '' }, context('valheim'));
    assert.ok(built.args.includes('-password "" '));
    assert.strictEqual(built.values.password, '');
    assert.ok(!games.valheim.quickSetup.joinHelp('10.0.0.2', 2456, '').join(' ').includes('Password'));
});

test('the values actually used, generated ones included, are reported back', async () => {
    const { buildSetup, games } = await setup();
    const built = buildSetup(games.valheim, {}, context('valheim'));
    assert.deepStrictEqual(built.values, { name: 'My Valheim Server', password: 'Gen1234567890abc', world: 'Dedicated' });
});

test('every port a second server would clash on is its own', async () => {
    const { buildSetup, games } = await setup();
    const rust = buildSetup(games.rust, {}, context('rust', { ports: { game: 28025, query: 28027, rcon: 28026, app: 28092 } }));
    assert.match(rust.args, / \+app\.port 28092 /);
    const pal = buildSetup(games.palworld, {}, context('palworld', { ports: { game: 8221, query: 27025, restapi: 8222, rcon: 25585 } }));
    assert.strictEqual(pal.args, 'EpicApp=PalServer -port=8221 -queryport=27025 -RCONPort=25585');
});

test('a name ending in a backslash and odd player numbers are refused', async () => {
    const { validate, games } = await setup();
    assert.match(validate(games.valheim, { name: 'Base\\' }).join(' '), /backslash/);
    for (const players of ['1e1', '0x10', '8.0']) assert.match(validate(games.rust, { players }).join(' '), /whole number/, players);
});

test('an existing Rust server.cfg gets the chosen ports, so it cannot override them', async () => {
    const { buildSetup, games } = await setup();
    const cfg = 'server.\\cfg';
    const key = games.rust.quickSetup.files[0];
    const built = buildSetup(games.rust, {}, context('rust', { ports: { game: 28025, query: 28027, rcon: 28026, app: 28092 }, files: { [key]: 'server.port 28015\r\nserver.queryport 28017\r\nrcon.port 28016\r\ndecay.scale 0\r\n' } }));
    assert.strictEqual(built.writes[0].content, 'server.port 28025\r\nserver.queryport 28027\r\nrcon.port 28026\r\ndecay.scale 0\r\n');
});

test('lists, tick boxes and forbidden characters are checked in plain words', async () => {
    const { validate, buildSetup } = await load('quick-setup.js');
    const game = { quickSetup: { build: values => ({ args: JSON.stringify(values) }), fields: [
        { id: 'map', label: 'Map', type: 'select', default: 'a', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] },
        { id: 'eula', label: 'Licence', type: 'checkbox', required: 'Tick the licence box to continue.' },
        { id: 'name', label: 'Server name', default: 'x', forbid: /[?]/, forbidText: 'a question mark' },
    ] } };
    assert.deepStrictEqual(validate(game, { map: 'b', eula: 'yes' }), []);
    assert.match(validate(game, { map: 'z', eula: 'yes' }).join(), /Map/);
    assert.deepStrictEqual(validate(game, {}), ['Tick the licence box to continue.']);
    assert.match(validate(game, { eula: 'yes', name: 'why?' }).join(), /Server name cannot contain a question mark/);
    assert.match(buildSetup(game, { eula: 'yes' }, {}).args, /"map":"a","eula":"yes"/);
});

test('ready text is found even in the middle of a large burst of log', async () => {
    const { watchOutput } = await import('../public/configs/quick-setup.js');
    const pattern = /listening on port/;
    const burst = 'x\n'.repeat(5000) + 'listening on port 7777\n' + 'y\n'.repeat(5000);
    assert.equal(watchOutput('', burst, pattern).ready, true);
    const first = watchOutput('', 'z'.repeat(9000) + 'listening on', pattern);
    assert.equal(first.ready, false);
    assert.ok(first.output.length <= 4000);
    assert.equal(watchOutput(first.output, ' port 7777', pattern).ready, true);
    assert.equal(watchOutput('', burst, undefined).ready, false);
});
