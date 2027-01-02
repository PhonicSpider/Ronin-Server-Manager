'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('node:events');
const api = require('../src/citadel/api-server');

const KEY = 'secret-key';
const LAN = '192.168.1.20';
const LOCAL = '127.0.0.1';

// Runs one request through the real handler, as if it came from `from`.
function call(from, method, url, { body, type = 'application/json', key = KEY } = {}) {
    return new Promise((resolve) => {
        const req = new EventEmitter();
        const headers = { 'x-api-key': key };
        if (body !== undefined && type) headers['content-type'] = type;
        Object.assign(req, { method, url, headers, socket: { remoteAddress: from }, resume() {} });
        let status; let sent;
        api.onRequest(req, {
            writeHead(code, head) { status = code; sent = head; },
            end(buffer) { const text = String(buffer || ''); resolve({ status, headers: sent, body: text ? JSON.parse(text) : null }); },
        });
        if (body !== undefined) req.emit('data', Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)));
        req.emit('end');
    });
}

const servers = [
    { id: 'a', name: 'One', type: 'rust', status: 'Online' },
    { id: 'b', name: 'Two', type: 'rust', status: 'Starting' },
];
const written = [];
const emitted = [];
function setup(extra = {}) {
    written.length = 0;
    emitted.length = 0;
    api.init({
        getManagedServers: () => servers,
        getActiveProcesses: () => ({ a: {} }),
        getServerStats: () => ({}),
        getAppVersion: () => 'test',
        ipcMain: { emit: (name) => emitted.push(name) },
        findServType: () => 'RCON',
        readConfigFile: async (file) => file === 'outside'
            ? { success: false, error: 'Access denied: that location is not part of a managed server.' }
            : { success: true, content: 'x=1' },
        writeConfigFile: async (request) => { written.push(request); return { success: true }; },
        sendNetworkCommand: async () => { throw new Error('connection refused'); },
        updateServer: () => { throw new Error('EPERM C:\\Users\\someone\\servers.json'); },
        ...extra,
    });
    // Sets the key; the requests below go straight to the handler.
    api.start(45000 + (process.pid % 2000), KEY, null, '127.0.0.1');
}
test.after(() => api.stop());

test('only this computer can write config files', async () => {
    setup();
    const write = { filePath: 'a.lua', content: 'x' };
    const restore = { backupPath: 'a.bak', targetPath: 'a.lua' };
    for (const [url, body] of [['/api/servers/a/config', write], ['/api/servers/a/backups/restore', restore]]) {
        assert.strictEqual((await call(LAN, 'POST', url, { body })).status, 403, url);
        assert.strictEqual(written.length, 0);
    }
    assert.strictEqual((await call(LAN, 'GET', '/api/servers/a/config?filePath=a.cfg')).status, 200);
    assert.strictEqual((await call(LOCAL, 'POST', '/api/servers/a/config', { body: write })).status, 200);
    assert.strictEqual(written.length, 1);
});

test('every reply carries the protective headers', async () => {
    setup();
    const { headers } = await call(LOCAL, 'GET', '/api/servers');
    assert.strictEqual(headers['Cache-Control'], 'no-store');
    assert.strictEqual(headers['X-Content-Type-Options'], 'nosniff');
    assert.strictEqual(headers['Content-Security-Policy'], "frame-ancestors 'none'");
    assert.strictEqual(headers['X-Frame-Options'], 'DENY');
});

test('a body that does not say it is JSON is refused', async () => {
    setup();
    for (const type of ['text/plain', 'application/x-www-form-urlencoded', '']) {
        assert.strictEqual((await call(LOCAL, 'POST', '/api/servers/a/command', { body: { command: 'say hi' }, type })).status, 415, type);
    }
    assert.strictEqual((await call(LOCAL, 'POST', '/api/servers/a/stop')).status, 200);
    assert.strictEqual((await call(LOCAL, 'PATCH', '/api/servers/a', { body: { name: 'x' }, type: 'application/json; charset=utf-8' })).status, 500);
});

test('the wrong method is answered with the ones that work', async () => {
    setup();
    for (const [method, url, allow] of [['GET', '/api/servers/a/start', 'POST'], ['DELETE', '/api/system/status', 'GET'], ['PUT', '/api/servers', 'GET, POST']]) {
        const reply = await call(LOCAL, method, url);
        assert.strictEqual(reply.status, 405, `${method} ${url}`);
        assert.strictEqual(reply.headers.Allow, allow);
    }
    assert.strictEqual((await call(LOCAL, 'GET', '/api/nothing')).status, 404);
});

test('internal error text stays inside RSM', async () => {
    setup();
    const reply = await call(LOCAL, 'PATCH', '/api/servers/a', { body: { name: 'x' } });
    assert.strictEqual(reply.status, 500);
    assert.deepStrictEqual(reply.body, { error: 'Internal error' });
});

test('refusals and game failures use the matching status', async () => {
    setup();
    assert.strictEqual((await call(LOCAL, 'GET', '/api/servers/a/config?filePath=outside')).status, 403);
    assert.strictEqual((await call(LOCAL, 'POST', '/api/servers/a/command', { body: { command: 'say hi' } })).status, 502);
    assert.strictEqual((await call(LOCAL, 'POST', '/api/servers/b/restart')).status, 409);
    assert.deepStrictEqual(emitted, []);
});

test('oversized and multi line input is refused', async () => {
    setup();
    for (const command of ['say a\nquit', 'say a\rquit', 'x'.repeat(2001)]) {
        assert.strictEqual((await call(LOCAL, 'POST', '/api/servers/a/command', { body: { command } })).status, 400);
    }
    for (const body of [{ filePath: 5, content: 'x' }, { filePath: 'a', content: 5 }, { filePath: 'a', content: 'x', backupDir: 5 }]) {
        assert.strictEqual((await call(LOCAL, 'POST', '/api/servers/a/config', { body })).status, 400, JSON.stringify(body));
    }
});

test('a LAN caller is slowed down, this computer is not', async () => {
    setup();
    for (let i = 0; i < 300; i++) await call('192.168.1.30', 'GET', '/api/servers');
    const reply = await call('192.168.1.30', 'GET', '/api/servers');
    assert.strictEqual(reply.status, 429);
    assert.ok(Number(reply.headers['Retry-After']) > 0);
    for (let i = 0; i < 301; i++) assert.strictEqual((await call(LOCAL, 'GET', '/api/servers')).status, 200);
});

test('a blocked caller is told when to try again', async () => {
    setup();
    for (let i = 0; i < 5; i++) await call('192.168.1.40', 'GET', '/api/servers', { key: 'wrong' });
    const reply = await call('192.168.1.40', 'GET', '/api/servers');
    assert.strictEqual(reply.status, 429);
    assert.strictEqual(reply.headers['Retry-After'], '60');
});
