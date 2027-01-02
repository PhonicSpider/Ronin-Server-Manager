'use strict';
// Server passwords must never reach the portal in console or log text.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WebSocketServer } = require('ws');
const secretMask = require('../src/system/secret-mask');
const agent = require('../src/citadel/ronin-agent');

const values = (text, options) => secretMask.findSecrets(text, options).map(found => found.value).sort();

test('finds passwords in start arguments', () => {
    const ark = 'TheIsland?listen?ServerPassword=joinPass1?ServerAdminPassword=adminPass1?Port=7777 -server';
    assert.deepStrictEqual(values(ark), ['adminPass1', 'joinPass1']);
    const flags = '-name "My Server" -password "two words" -adminpassword plain99 +rcon.password r4con! +sv_setsteamaccount ABCDEF123456';
    assert.deepStrictEqual(values(flags), ['ABCDEF123456', 'plain99', 'r4con!', 'two words']);
    // Soulmask's own spellings.
    assert.deepStrictEqual(values('-PSW="joinSoul" -adminpsw=adminSoul -rconpsw rconSoul -port=8777'), ['adminSoul', 'joinSoul', 'rconSoul']);
});

test('finds passwords in settings files', () => {
    const file = (text) => values(text, { file: true });
    assert.deepStrictEqual(file('rcon.password=pa ss word\r\nmotd=Hi\r\n'), ['pa ss word']);
    assert.deepStrictEqual(file('rcon_password "cfgSecret"\nsv_password ""\n'), ['cfgSecret']);
    assert.deepStrictEqual(file('{ "userGroups": [ { "name": "Friend", "password": "jsonSecret" } ] }'), ['jsonSecret']);
    assert.deepStrictEqual(file('<property name="TelnetPassword" value="xmlSecret"/>'), ['xmlSecret']);
    assert.deepStrictEqual(file('<RemoteSecurityKey>a2V5U2VjcmV0==</RemoteSecurityKey>'), ['a2V5U2VjcmV0==']);
    assert.deepStrictEqual(file('OptionSettings=(AdminPassword="palAdmin",ServerPassword="",PublicPort=8211)'), ['palAdmin']);
    assert.deepStrictEqual(file('Password unturnedSecret\nName Test'), ['unturnedSecret']);
});

test('settings that only mention passwords are not secrets', () => {
    assert.deepStrictEqual(values('PasswordProtected=true\nMaxTokens=4000\n', { file: true }), []);
});

test('masks exact values and names the ones too short to mask', () => {
    const { secrets, skipped } = secretMask.chooseSecrets([
        { name: 'ServerPassword', value: 'abc' }, { name: 'AdminPassword', value: 'longer1' }, { name: 'RCON', value: 'longer1more' },
    ]);
    assert.deepStrictEqual(skipped, ['ServerPassword']);
    assert.strictEqual(secretMask.mask('a longer1more b?X=longer1 abc', secrets), 'a [hidden] b?X=[hidden] abc');
});

test('reads the passwords of a saved server from its arguments and settings files', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-mask-'));
    const exeFolder = path.join(root, 'bin', 'win64');
    fs.mkdirSync(exeFolder, { recursive: true });
    fs.mkdirSync(path.join(root, 'saves'), { recursive: true });
    fs.writeFileSync(path.join(root, 'saves', 'server.cfg'), 'rcon_password "fromFile1"\n');
    fs.writeFileSync(path.join(root, 'saves', 'cluster_token.txt'), 'pds-g^tokenValue\n');
    const registry = { game: { quickSetup: { files: ['saves\\server.cfg', 'saves\\cluster_token.txt'] } } };
    const source = secretMask.createSecretSource({ getRegistry: () => registry });
    try {
        const { secrets } = source({ id: '1', type: 'game', path: path.join(exeFolder, 'srv.exe'), args: '-password fromArgs1', apiPass: 'fromApi1' });
        assert.deepStrictEqual([...secrets].sort(), ['fromApi1', 'fromArgs1', 'fromFile1', 'pds-g^tokenValue']);
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

test('nothing sent to the portal contains a password', async () => {
    const password = 'TestPassword42';
    const servers = [{ id: 'a', name: 'One', type: 'x', status: 'Online', logs: `Commandline: ?ServerAdminPassword=${password}?Port=1\nrcon ${password} ok\n` }];
    const reports = [];
    agent.init({
        getManagedServers: () => servers, getServerListState: () => 'ok', getActiveProcesses: () => ({}),
        getServerStats: () => ({}), getMainWindow: () => null, ipcMain: { emit() {} }, getAppVersion: () => 'test',
        getServerSecrets: () => ({ secrets: [password], skipped: ['ServerPassword'] }),
        report: (text) => reports.push(text),
    });
    const received = [];
    const socketServer = await new Promise((resolve) => {
        const created = new WebSocketServer({ port: 0, host: '127.0.0.1' }, () => resolve(created));
    });
    const connected = new Promise((resolve) => socketServer.on('connection', (socket) => {
        socket.on('message', (data) => received.push(data.toString()));
        resolve(socket);
    }));
    const url = `http://127.0.0.1:${socketServer.address().port}`;
    const wait = (milliseconds) => new Promise(resolve => setTimeout(resolve, milliseconds));
    try {
        agent.start(url, 'token', url, 'org', 'machine');
        const socket = await connected;
        await wait(200);
        agent.notifyConsoleOutput('a', `whole line ${password} end\n`);
        // Split across two chunks, as process output often is.
        agent.notifyConsoleOutput('a', `split ${password.slice(0, 6)}`);
        agent.notifyConsoleOutput('a', `${password.slice(6)} end\n`);
        // A tail that only looks like the start of a password still arrives.
        agent.notifyConsoleOutput('a', 'prompt Test');
        socket.send(JSON.stringify({ type: 'logs', msgId: '1', serverId: 'a' }));
        await wait(900);

        const everything = received.join('\n');
        assert.ok(!everything.includes(password), everything);
        const messages = received.map(text => JSON.parse(text));
        const streamed = messages.filter(message => message.type === 'console_output').map(message => message.line).join('');
        assert.strictEqual(streamed, 'whole line [hidden] end\nsplit [hidden] end\nprompt Test');
        assert.match(messages.find(message => message.type === 'response').data.log, /ServerAdminPassword=\[hidden\]\?Port=1\nrcon \[hidden\] ok/);
        assert.strictEqual(reports.length, 1);
        assert.match(reports[0], /ServerPassword.*too short/);
    } finally {
        agent.stop();
        for (const socket of socketServer.clients) socket.terminate();
        socketServer.close();
    }
});

// Whatever quick setup writes, for every game, masking has to find again.
test('every password quick setup sets is found again, in every game', async () => {
    const { pathToFileURL } = require('url');
    const load = (file) => import(pathToFileURL(path.join(__dirname, '..', 'public', 'configs', file)).href);
    const { buildSetup } = await load('quick-setup.js');
    const { ServerTypeRegistry: games } = await load('index.js');
    const { applyWrites } = require('../src/servers/quick-setup-service');
    const missed = [];
    // Palworld builds on the defaults file its download ships with.
    const PALWORLD_DEFAULTS = '[/Script/Pal.PalGameWorldSettings]\nOptionSettings=(ServerName="",AdminPassword="",ServerPassword="",RCONEnabled=False,RCONPort=25575,RESTAPIEnabled=False,RESTAPIPort=8212,PublicPort=8211,ServerPlayerMaxNum=32)\n';

    for (const [slug, game] of Object.entries(games)) {
        if (!game.quickSetup) continue;
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-mask-'));
        const set = new Set();
        const password = (tag) => { const value = `Zq7${tag}${set.size}xK`; set.add(value); return value; };
        // Every box that takes a password or token is filled with a known value.
        const answers = {};
        for (const field of game.quickSetup.fields) {
            if (field.secret || field.generate || /password|token/i.test(`${field.id} ${field.label}`)) {
                answers[field.id] = password('field');
            }
        }
        try {
            const built = buildSetup(game, answers, {
                installDir: root, ports: Object.fromEntries(game.firewallPorts.map(port => [port.id, port.default])),
                files: { 'DefaultPalWorldSettings.ini': PALWORLD_DEFAULTS }, lists: { '.': ['server.jar'] }, fresh: true, memoryGB: 32, newPassword: () => password('made'),
                newKey: () => password('key'), hashPassword: () => ({ hash: password('hash'), salt: password('salt') }),
            });
            applyWrites(root, built.writes);
            const { secrets } = secretMask.createSecretSource({ getRegistry: () => games })({
                id: slug, type: slug, path: path.join(root, 'server.exe'), workingDir: root, args: built.args, apiPass: built.apiPass,
            });
            const written = [built.args || '', ...built.writes.map(write => write.content)].join('\n');
            const visible = secretMask.mask(written, secrets);
            for (const value of set) if (visible.includes(value)) missed.push(`${slug}: ${visible.split('\n').find(line => line.includes(value)).slice(0, 160)}`);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    }
    assert.deepStrictEqual(missed, []);
});
