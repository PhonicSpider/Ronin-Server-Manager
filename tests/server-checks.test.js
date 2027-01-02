'use strict';

// Why a server will not load: files, Java, ports and the firewall. Read-only,
// with the same answer shape as the PC health report.

const test = require('node:test');
const assert = require('node:assert');
const { createServerChecks, parseRule } = require('../src/system/server-checks');
const { listeningPorts } = require('../src/system/windows-native');

const NOW = Date.parse('2026-12-30T12:00:00Z');
const EXE = 'D:\\Games\\mc\\server.jar';
const rule = extra => `v2.33|Action=Allow|Active=TRUE|Dir=In|${extra}|Name=Secret rule|`;

function run({ server = {}, ports, running = false, loading = false, startedAt = NOW - 600_000, listening = { tcp: [], udp: [] }, rules = [rule('Protocol=6|LPort=25565')], there = () => true, java = 'C:\\java\\bin\\java.exe' } = {}) {
    const checks = createServerChecks({
        getServer: () => ({ id: 'a', path: EXE, workingDir: 'D:\\Games\\mc', ...server }),
        portsFor: async () => ports || [{ port: 25565, protocols: ['TCP'], players: true }, { port: 25575, protocols: ['TCP'], players: false }],
        isRunning: () => running,
        isLoading: () => loading,
        startedAt: () => startedAt,
        exists: there,
        findJava: () => java,
        read: {
            listeningPorts: () => ({ tcp: new Set(listening.tcp), udp: new Set(listening.udp) }),
            registryValues: key => (key.startsWith('SYSTEM') ? rules : []),
        },
        now: () => NOW,
    });
    return checks.run('a');
}
const find = async (id, options) => (await run(options)).checks.find(entry => entry.id === id);
const state = async (id, options) => (await find(id, options))?.state;

test('a stopped server with everything in place is all ok, in the health report shape', async () => {
    const report = await run();
    assert.strictEqual(report.version, 1);
    assert.strictEqual(report.checkedAt, '2026-12-30T12:00:00.000Z');
    assert.deepStrictEqual(report.checks.map(entry => [entry.id, entry.state]), [['files', 'ok'], ['java', 'ok'], ['port-taken', 'ok'], ['firewall-rule', 'ok']]);
});

test('missing program or folder, and missing Java, are problems; Java only counts for a .jar', async () => {
    assert.strictEqual(await state('files', { there: file => file !== EXE }), 'problem');
    assert.strictEqual(await state('files', { there: file => file === EXE }), 'problem');
    assert.strictEqual(await state('files', { server: { path: '' } }), 'problem');
    assert.strictEqual(await state('java', { java: null }), 'problem');
    assert.strictEqual(await state('java', { server: { path: 'D:\\x\\server.exe' }, java: null }), undefined);
});

test('a port another program holds is found while the server is stopped', async () => {
    const taken = await find('port-taken', { listening: { tcp: [25575], udp: [] } });
    assert.strictEqual(taken.state, 'problem');
    assert.match(taken.summary, /25575 \(TCP\)/);
    assert.strictEqual(await state('port-taken', { listening: { tcp: [], udp: [25565] } }), 'ok');
    assert.strictEqual(await state('port-listening'), undefined);
});

test('a running server is checked for listening on its player ports once it has had time to load', async () => {
    assert.strictEqual(await state('port-listening', { running: true, listening: { tcp: [25565], udp: [] } }), 'ok');
    assert.strictEqual(await state('port-listening', { running: true }), 'warn');
    assert.strictEqual(await state('port-listening', { running: true, loading: true }), 'unknown');
    assert.strictEqual(await state('port-listening', { running: true, startedAt: NOW - 60_000 }), 'unknown');
    assert.strictEqual(await state('port-taken', { running: true }), undefined);
    // A port opened for both is in use if either answers.
    const both = [{ port: 27015, protocols: ['TCP', 'UDP'], players: true }];
    assert.strictEqual(await state('port-listening', { running: true, ports: both, listening: { tcp: [], udp: [27015] } }), 'ok');
});

test('firewall: allowed by port, range or program; blocked and missing are told apart', async () => {
    const judge = rules => state('firewall-rule', { rules });
    assert.strictEqual(await judge([]), 'warn');
    assert.strictEqual(await judge([rule('Protocol=17|LPort=25565')]), 'warn');
    assert.strictEqual(await judge([rule('LPort=25565').replace('Active=TRUE', 'Active=FALSE')]), 'warn');
    assert.strictEqual(await judge([rule('Protocol=6|LPort=25565').replace('Dir=In', 'Dir=Out')]), 'warn');
    assert.strictEqual(await judge([rule('Protocol=6|LPort=25565|Svc=upnphost')]), 'warn');
    assert.strictEqual(await judge([rule('Protocol=6|LPort2_10=25000-26000')]), 'ok');
    assert.strictEqual(await judge([rule(`Protocol=6|App=${EXE}`)]), 'ok');
    assert.strictEqual(await judge([rule('Protocol=6|App=D:\\Games\\mc\\bin\\child.exe')]), 'ok');
    assert.strictEqual(await judge([rule('Protocol=6|App=C:\\java\\bin\\java.exe')]), 'ok');
    // Another program's own Java says nothing about the one this server starts with.
    assert.strictEqual(await judge([rule('Protocol=6|App=H:\\Hytale\\jre\\bin\\java.exe')]), 'warn');
    assert.strictEqual(await judge([rule('Protocol=6|App=D:\\other\\a.exe|LPort=25565')]), 'warn');
    assert.strictEqual(await judge([rule('Protocol=6|LPort=25565'), rule('Protocol=6|LPort=25565').replace('Allow', 'Block')]), 'problem');
    assert.strictEqual(parseRule('garbage'), null);
});

test('unknown when a reading fails, and no path or name is ever in the answer', async () => {
    const report = await run({ there: () => { throw new Error('D:\\Games\\mc denied'); } });
    assert.strictEqual(report.checks.find(entry => entry.id === 'files').state, 'unknown');
    for (const options of [{}, { there: () => false }, { rules: [] }, { listening: { tcp: [25565], udp: [] } }]) {
        const text = JSON.stringify(await run(options));
        assert.doesNotMatch(text, /Games|Secret|\.jar|\.exe/);
    }
});

test('a game whose ports are not known says so', async () => {
    assert.strictEqual(await state('port-taken', { ports: [] }), 'unknown');
});

test('on this PC, a port this test opens shows as listening', { skip: process.platform !== 'win32' }, async () => {
    const net = require('node:net');
    const dgram = require('node:dgram');
    const server = net.createServer();
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const socket = dgram.createSocket('udp4');
    await new Promise(resolve => socket.bind(0, '127.0.0.1', resolve));
    const found = listeningPorts();
    assert.ok(found.tcp.has(server.address().port));
    assert.ok(found.udp.has(socket.address().port));
    server.close();
    socket.close();
});

test('on this PC, the firewall rules can be read', { skip: process.platform !== 'win32' }, () => {
    const { registryValues } = require('../src/system/windows-native');
    const rules = registryValues('SYSTEM\\CurrentControlSet\\Services\\SharedAccess\\Parameters\\FirewallPolicy\\FirewallRules');
    assert.ok(rules.length > 10, `${rules.length} rules`);
    assert.ok(rules.some(value => parseRule(value)));
    assert.deepStrictEqual(registryValues('SOFTWARE\\No\\Such\\Key'), []);
});
