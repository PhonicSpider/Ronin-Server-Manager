'use strict';
const test = require('node:test');
const assert = require('node:assert');
const api = require('../src/citadel/api-server');

test('a remote client cannot choose what runs', () => {
    const body = { name: 'New', path: 'C:/x.exe', args: '-a', logPath: 'C:/secret', status: 'Online', extra: 1 };
    const remote = api.filterServerFields(body, api.isLoopbackAddress('192.168.1.20'));
    assert.deepStrictEqual(remote.fields, { name: 'New' });
    assert.deepStrictEqual(remote.refused, ['path', 'args', 'logPath']);
    const local = api.filterServerFields(body, api.isLoopbackAddress('::ffff:127.0.0.1'));
    assert.deepStrictEqual(local.fields, { name: 'New', path: 'C:/x.exe', args: '-a', logPath: 'C:/secret' });
});

test('live API: key required, fields filtered, no wildcard CORS', async () => {
    const stored = [{ id: 'a', name: 'One', status: 'Offline' }];
    let received = null;
    api.init({
        getManagedServers: () => stored,
        getActiveProcesses: () => ({}),
        getServerStats: () => ({}),
        updateServer: (id, fields) => { received = fields; return { ...stored[0], ...fields }; },
        getAppVersion: () => 'test',
    });
    const port = 41000 + (process.pid % 2000);
    api.start(port, 'secret-key', null, '127.0.0.1');
    await new Promise((resolve) => setTimeout(resolve, 200));
    const url = `http://127.0.0.1:${port}/api/servers/a`;
    try {
        assert.strictEqual((await fetch(url)).status, 401);
        const response = await fetch(url, {
            method: 'PATCH',
            headers: { 'x-api-key': 'secret-key', 'content-type': 'application/json' },
            body: JSON.stringify({ name: 'Two', status: 'Online', injected: true }),
        });
        assert.strictEqual(response.status, 200);
        assert.deepStrictEqual(received, { name: 'Two' });
        assert.strictEqual(response.headers.get('access-control-allow-origin'), 'http://localhost');
    } finally {
        api.stop();
    }
});

test('badly typed requests are refused without harming RSM', async () => {
    const stored = [{ id: 'a', name: 'One', status: 'Online' }];
    let received = null;
    api.init({
        getManagedServers: () => stored,
        getActiveProcesses: () => ({ a: {} }),
        getServerStats: () => ({}),
        updateServer: (id, fields) => { received = fields; return { ...stored[0], ...fields }; },
        getAppVersion: () => 'test',
    });
    const port = 43000 + (process.pid % 2000);
    api.start(port, 'secret-key', null, '127.0.0.1');
    await new Promise((resolve) => setTimeout(resolve, 200));
    const send = (path, method, body) => fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { 'x-api-key': 'secret-key', 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(2000) });
    try {
        assert.strictEqual((await send('/api/servers/a/command', 'POST', { command: 5 })).status, 400);
        for (const body of [{ name: 5 }, { name: '' }, { logNoisePatterns: 'x' }, { firewallPorts: 'x' }, { apiPass: {} }]) {
            assert.strictEqual((await send('/api/servers/a', 'PATCH', body)).status, 400, JSON.stringify(body));
        }
        assert.strictEqual(received, null);
        assert.strictEqual((await send('/api/servers/a', 'PATCH', { apiPort: 25575, apiPass: '', playerListCommand: null, logNoisePatterns: ['tick'] })).status, 200);
    } finally {
        api.stop();
    }
});
