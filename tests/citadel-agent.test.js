'use strict';
// Runs the real agent against a stand-in portal gateway on localhost.
const test = require('node:test');
const assert = require('node:assert');
const { WebSocketServer } = require('ws');
const agent = require('../src/citadel/ronin-agent');

const servers = [{ id: 'a', name: 'One', type: 'minecraft', status: 'Online', logs: 'x'.repeat(400_000) }];
const running = {};
const emitted = [];

let listState = 'ok';

agent.init({
    getManagedServers: () => servers,
    getServerListState: () => listState,
    getActiveProcesses: () => running,
    getServerStats: () => ({}),
    getMainWindow: () => null,
    ipcMain: { emit: (...args) => emitted.push(args[0]) },
    getAppVersion: () => 'test',
});

function gateway(onConnection) {
    return new Promise((resolve) => {
        const socketServer = new WebSocketServer({ port: 0, host: '127.0.0.1' }, () => resolve(socketServer));
        socketServer.on('connection', onConnection);
    });
}
const connect = (socketServer) => {
    const url = `http://127.0.0.1:${socketServer.address().port}`;
    agent.start(url, 'token', url, 'org', 'machine');
};
const nextMessage = (socket, wanted) => new Promise((resolve) => {
    socket.on('message', (data) => {
        const message = JSON.parse(data.toString());
        if (wanted(message)) resolve({ message, bytes: data.length });
    });
});
const close = (socketServer) => { agent.stop(); for (const socket of socketServer.clients) socket.terminate(); socketServer.close(); };

test('announces on request, refuses commands for stopped servers, caps large replies', async () => {
    let socket;
    const connected = new Promise((resolve) => gateway((ws) => { socket = ws; resolve(); }).then((s) => { gatewayServer = s; connect(s); }));
    let gatewayServer;
    await connected;
    const ask = (message) => {
        const reply = nextMessage(socket, (m) => m.type === 'response' && m.msgId === message.msgId);
        socket.send(JSON.stringify(message));
        return reply;
    };

    const again = nextMessage(socket, (m) => m.type === 'announce' && m.servers.length === 0);
    const saved = servers.splice(0);
    agent.announce();
    await again;
    servers.push(...saved);

    const refused = await ask({ type: 'command', msgId: '1', serverId: 'a', command: 'say hi' });
    assert.strictEqual(refused.message.success, false);
    assert.strictEqual((await ask({ type: 'stop', msgId: '2', serverId: 'a' })).message.success, false);
    assert.strictEqual((await ask({ type: 'restart', msgId: '3', serverId: 'a' })).message.success, false);
    assert.deepStrictEqual(emitted, []);

    const logs = await ask({ type: 'logs', msgId: '4', serverId: 'a' });
    assert.ok(logs.bytes < 64 * 1024);

    const line = nextMessage(socket, (m) => m.type === 'console_output');
    agent.notifyConsoleOutput('a', 'y'.repeat(2_000_000));
    assert.ok((await line).bytes < 64 * 1024);
    close(gatewayServer);
});

test('only a confirmed server list lets the portal delete records', async () => {
    let socket;
    const received = [];
    const socketServer = await gateway((ws) => { socket = ws; ws.on('message', (data) => received.push(JSON.parse(data.toString()))); });
    listState = 'error';
    connect(socketServer);
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.ok(socket);
    assert.strictEqual(received[0].type, 'announce');
    assert.strictEqual(received[0].servers, undefined);
    assert.strictEqual(received[0].listOk, undefined);
    assert.ok(received[0].listError);

    for (const [state, listOk] of [['unconfirmed', undefined], ['ok', true]]) {
        received.length = 0;
        listState = state;
        agent.announce();
        await new Promise((resolve) => setTimeout(resolve, 200));
        assert.strictEqual(received[0].listOk, listOk);
        assert.strictEqual(received[0].listError, undefined);
        assert.strictEqual(received[0].servers.length, 1);
    }
    close(socketServer);
});

test('stops retrying when the portal rejects the token', async () => {
    let connections = 0;
    const socketServer = await gateway((ws) => { connections++; ws.close(4001, 'Invalid or revoked token'); });
    connect(socketServer);
    await new Promise((resolve) => setTimeout(resolve, 2500));
    assert.strictEqual(connections, 1);
    assert.strictEqual(agent.getStatus(), 'rejected');
    close(socketServer);
});

for (const [code, reason] of [[4001, 'refused'], [4004, 'unknown-machine'], [4000, 'replaced']]) {
    test(`says why the link is down after close code ${code}`, async () => {
        const socketServer = await gateway((ws) => ws.close(code));
        try {
            connect(socketServer);
            await new Promise((resolve) => setTimeout(resolve, 300));
            assert.strictEqual(agent.getStatusReason(), reason);
        } finally {
            close(socketServer);
        }
        assert.strictEqual(agent.getStatusReason(), '');
    });
}

// A second copy of the agent's deps that records what the user is told.
function withWindow(extra = {}) {
    const told = [];
    agent.init({
        getManagedServers: () => servers,
        getActiveProcesses: () => ({ a: {} }),
        getServerStats: () => ({}),
        getMainWindow: () => ({ isDestroyed: () => false, webContents: { send: (channel, text) => told.push([channel, text]) } }),
        ipcMain: { emit: () => {} },
        ...extra,
    });
    return told;
}

test('answers the dashboard overview and starts a backup when asked', async () => {
    let socket;
    const connected = new Promise((resolve) => { gateway((ws) => { socket = ws; resolve(); }).then((s) => { dashboard = s; connect(s); }); });
    let dashboard;
    const asked = [];
    withWindow({
        getOverview: async () => ({ cpu: 7 }),
        startBackup: (id) => { if (id !== 'a') throw new Error('That server no longer exists.'); asked.push(id); },
    });
    try {
        await connected;
        const ask = async (message) => {
            const reply = nextMessage(socket, (m) => m.type === 'response' && m.msgId === message.msgId);
            socket.send(JSON.stringify(message));
            return (await reply).message;
        };
        assert.deepStrictEqual((await ask({ type: 'system', msgId: '1', system: { op: 'overview' } })).data, { cpu: 7 });
        const started = await ask({ type: 'backup', msgId: '2', serverId: 'a' });
        assert.strictEqual(started.success, true);
        assert.match(started.data.message, /Backup of One started/);
        assert.deepStrictEqual(asked, ['a']);
        assert.strictEqual((await ask({ type: 'backup', msgId: '3', serverId: 'nope' })).error, 'Server not found');
    } finally {
        close(dashboard);
    }
});

test('force kills a running server and reports when it could not', async () => {
    let socket;
    let dashboard;
    const connected = new Promise((resolve) => { gateway((ws) => { socket = ws; resolve(); }).then((s) => { dashboard = s; connect(s); }); });
    const killed = [];
    const set = [];
    withWindow({
        killServer: (id, done) => { killed.push(id); done(killed.length > 1 ? 'Force kill failed' : undefined); },
        setAutoRestart: (id, enabled) => { set.push([id, enabled]); },
        getManagedServers: () => [...servers, { id: 'b', name: 'Stopped' }],
    });
    try {
        await connected;
        const ask = async (message) => {
            const reply = nextMessage(socket, (m) => m.type === 'response' && m.msgId === message.msgId);
            socket.send(JSON.stringify(message));
            return (await reply).message;
        };
        assert.match((await ask({ type: 'kill', msgId: '1', serverId: 'a' })).data.message, /One was force killed/);
        assert.strictEqual((await ask({ type: 'kill', msgId: '2', serverId: 'a' })).error, 'Force kill failed');
        assert.strictEqual((await ask({ type: 'kill', msgId: '3', serverId: 'b' })).error, 'Server is not running');
        assert.strictEqual((await ask({ type: 'kill', msgId: '4', serverId: 'nope' })).error, 'Server not found');
        assert.deepStrictEqual(killed, ['a', 'a']);
        assert.strictEqual((await ask({ type: 'autorestart', msgId: '5', serverId: 'b', enabled: true })).success, true);
        assert.match((await ask({ type: 'autorestart', msgId: '6', serverId: 'b', enabled: 'yes' })).error, /true or false/);
        assert.strictEqual((await ask({ type: 'autorestart', msgId: '7', serverId: 'nope', enabled: false })).error, 'Server not found');
        assert.deepStrictEqual(set, [['b', true]]);
    } finally {
        close(dashboard);
    }
});

async function askAgent(message, deps) {
    withWindow(deps);
    let socket;
    const socketServer = await gateway((ws) => { socket = ws; });
    connect(socketServer);
    await new Promise((resolve) => setTimeout(resolve, 300));
    const reply = nextMessage(socket, (m) => m.type === 'response' && m.msgId === message.msgId);
    socket.send(JSON.stringify(message));
    const { message: answer } = await reply;
    close(socketServer);
    return answer;
}

test('a command that is not text is refused, not thrown', async () => {
    const answer = await askAgent({ type: 'command', msgId: 'n', serverId: 'a', command: 5 });
    assert.strictEqual(answer.success, false);
});

test('a command cannot smuggle in a second line', async () => {
    for (const command of ['say a\nquit', 'x'.repeat(2001)]) {
        const sent = [];
        const answer = await askAgent({ type: 'command', msgId: 'm', serverId: 'a', command },
            { ipcMain: { emit: (...args) => sent.push(args) } });
        assert.strictEqual(answer.success, false);
        assert.strictEqual(sent.length, 0);
    }
});

test('the portal hears why a console command failed', async () => {
    const answer = await askAgent({ type: 'command', msgId: 'f', serverId: 'a', command: 'status' },
        { ipcMain: { emit: (_channel, _event, request) => setTimeout(() => request.done('RCON refused the password'), 20) } });
    assert.strictEqual(answer.success, false);
    assert.match(answer.error, /RCON refused/);
});

test('settings that cannot connect are explained to the user', () => {
    const cases = [
        [['https://portal.invalid', 'bad\ntoken', '', 'org', 'machine'], /token/i],
        [['http://portal.example.com', 'token', '', 'org', 'machine'], /https/],
        [['https://exa mple', 'token', '', 'org', 'machine'], /address/i],
        [['https://portal.invalid', 'token', '', '', 'machine'], /organisation/i],
    ];
    for (const [settings, wanted] of cases) {
        const told = withWindow();
        assert.doesNotThrow(() => agent.start(...settings));
        assert.ok(told.some(([channel, text]) => channel === 'system-info' && wanted.test(text)), `${settings[0]} -> ${JSON.stringify(told)}`);
        agent.stop();
    }
});

test('an address typed without https:// still connects securely', () => {
    withWindow();
    const lines = [];
    const log = console.log;
    console.log = (text) => lines.push(String(text));
    try {
        agent.start('portal.invalid/', 'token', '', 'org', 'machine');
    } finally {
        console.log = log;
        agent.stop();
    }
    assert.ok(lines.some((line) => line.includes('wss://portal.invalid/org/machines/machine')), lines.join('|'));
});

test('reads when a running program really started', async () => {
    const { processStartTime } = require('../src/system/windows-processes');
    const started = await processStartTime(process.pid);
    assert.ok(Math.abs(started - (Date.now() - process.uptime() * 1000)) < 5000, String(started));
    assert.strictEqual(await processStartTime('nonsense'), null);
});

test('health-get, the two announce facts and a short code on each refusal', async () => {
    let allowed = false;
    const report = { version: 1, checkedAt: '2026-12-30T00:00:00.000Z', checks: [{ id: 'memory', state: 'ok', summary: 'fine' }] };
    agent.init({
        getManagedServers: () => servers, getServerListState: () => 'ok', getActiveProcesses: () => running, getServerStats: () => ({}),
        getMainWindow: () => null, ipcMain: { emit: () => {} }, getAppVersion: () => 'test',
        health: { isAllowed: async () => allowed, report: () => report },
        getAnnounceFacts: () => ({ windows: { build: 26300, release: '26H2' }, switches: { allowHealthReport: allowed } }),
        remoteSettings: { handle: async () => { throw Object.assign(new Error('Off.'), { reason: 'switch_off' }); } },
    });
    let socket;
    let first;
    const socketServer = await gateway((ws) => { socket = ws; first = nextMessage(ws, m => m.type === 'announce'); });
    connect(socketServer);
    await new Promise(resolve => setTimeout(resolve, 500));
    const announced = (await first).message;
    assert.deepStrictEqual(announced.windows, { build: 26300, release: '26H2' });
    assert.deepStrictEqual(announced.switches, { allowHealthReport: false });

    const ask = async (message) => {
        const reply = nextMessage(socket, m => m.type === 'response' && m.msgId === message.msgId);
        socket.send(JSON.stringify(message));
        return (await reply).message;
    };
    const off = await ask({ type: 'health-get', msgId: 'h1' });
    assert.strictEqual(off.success, false);
    assert.strictEqual(off.code, 'switch_off');
    assert.match(off.error, /turned off/);
    assert.strictEqual(off.data, null);

    allowed = true;
    const on = await ask({ type: 'health-get', msgId: 'h2' });
    assert.deepStrictEqual(on.data, report);
    assert.strictEqual(on.code, undefined);

    assert.strictEqual((await ask({ type: 'stop', msgId: 'c1', serverId: 'nope' })).code, 'not_found');
    assert.strictEqual((await ask({ type: 'command', msgId: 'c2', serverId: 'a', command: 'say hi' })).code, 'server_not_running');
    assert.strictEqual((await ask({ type: 'config-list', msgId: 'c3', serverId: 'a' })).code, 'switch_off');
    assert.strictEqual((await ask({ type: 'system', msgId: 'c4', system: { op: 'nonsense' } })).code, 'failed');
    close(socketServer);
});

test('support-logs sends a page of one server or of Server Manager itself', async () => {
    const asked = [];
    let lines = [{ at: '2026-12-30T10:00:00.000-05:00', text: 'hello' }];
    agent.init({
        getManagedServers: () => servers, getServerListState: () => 'ok', getActiveProcesses: () => ({ a: {} }), getServerStats: () => ({}),
        getMainWindow: () => null, ipcMain: { emit: () => {} }, getAppVersion: () => 'test',
        supportLog: { page: (source, before) => { asked.push([source, before]); return { version: 1, lines, next: null, from: null }; } },
    });
    let socket;
    const socketServer = await gateway((ws) => { socket = ws; });
    connect(socketServer);
    await new Promise(resolve => setTimeout(resolve, 500));
    const ask = async (message) => {
        const reply = nextMessage(socket, m => m.type === 'response' && m.msgId === message.msgId);
        socket.send(JSON.stringify(message));
        return (await reply).message;
    };

    const one = await ask({ type: 'support-logs', msgId: 's1', serverId: 'a', before: '123' });
    assert.deepStrictEqual(one.data, { version: 1, lines, next: null, from: null });
    await ask({ type: 'support-logs', msgId: 's2', serverId: null });
    assert.deepStrictEqual(asked, [['a', '123'], [null, undefined]]);

    assert.strictEqual((await ask({ type: 'support-logs', msgId: 's3', serverId: 'nope' })).code, 'not_found');
    assert.strictEqual((await ask({ type: 'support-logs', msgId: 's4' })).code, 'not_found');
    assert.strictEqual((await ask({ type: 'support-logs', msgId: 's5', serverId: 'a', before: { n: 1 } })).code, 'failed');

    lines = [];
    const empty = await ask({ type: 'support-logs', msgId: 's6', serverId: 'a' });
    assert.match(empty.data.note, /restart it/);
    assert.ok(empty.data.note.length <= 200);
    close(socketServer);
});

test('server-checks follows the PC health switch and knows which servers exist', async () => {
    let allowed = false;
    const report = { version: 1, checkedAt: '2026-12-30T00:00:00.000Z', checks: [] };
    agent.init({
        getManagedServers: () => servers, getServerListState: () => 'ok', getActiveProcesses: () => running, getServerStats: () => ({}),
        getMainWindow: () => null, ipcMain: { emit: () => {} }, getAppVersion: () => 'test',
        health: { isAllowed: async () => allowed, report: () => ({}) },
        serverChecks: { run: async id => (id === 'a' ? report : null) },
    });
    let socket;
    const socketServer = await gateway((ws) => { socket = ws; });
    connect(socketServer);
    await new Promise(resolve => setTimeout(resolve, 500));
    const ask = async (message) => {
        const reply = nextMessage(socket, m => m.type === 'response' && m.msgId === message.msgId);
        socket.send(JSON.stringify(message));
        return (await reply).message;
    };
    assert.strictEqual((await ask({ type: 'server-checks', msgId: 'k1', serverId: 'a' })).code, 'switch_off');
    allowed = true;
    assert.deepStrictEqual((await ask({ type: 'server-checks', msgId: 'k2', serverId: 'a' })).data, report);
    assert.strictEqual((await ask({ type: 'server-checks', msgId: 'k3', serverId: 'nope' })).code, 'not_found');
    close(socketServer);
});

test('passes on why a start, stop or restart cannot happen, and does not send it', async () => {
    let socket;
    let dashboard;
    const connected = new Promise((resolve) => { gateway((ws) => { socket = ws; resolve(); }).then((s) => { dashboard = s; connect(s); }); });
    const sent = [];
    const asked = [];
    withWindow({
        ipcMain: { emit: (name) => sent.push(name) },
        commandBlocked: async (op, id, options) => {
            asked.push([op, id, options.force]);
            return options.force ? null : { reason: 'needs_admin', message: 'Needs Administrator' };
        },
    });
    try {
        await connected;
        const ask = async (message) => {
            const reply = nextMessage(socket, (m) => m.type === 'response' && m.msgId === message.msgId);
            socket.send(JSON.stringify(message));
            return (await reply).message;
        };
        for (const [msgId, type] of [['1', 'stop'], ['2', 'restart']]) {
            const refused = await ask({ type, msgId, serverId: 'a' });
            assert.deepStrictEqual([refused.success, refused.code, refused.error], [false, 'needs_admin', 'Needs Administrator']);
        }
        assert.deepStrictEqual(sent, []);
        assert.strictEqual((await ask({ type: 'stop', msgId: '3', serverId: 'a', force: true })).success, true);
        assert.deepStrictEqual(sent, ['stop-server']);
        assert.deepStrictEqual(asked, [['stop', 'a', false], ['restart', 'a', false], ['stop', 'a', true]]);
    } finally {
        close(dashboard);
    }
});

test('answers events-since, then pushes what happens next', async () => {
    const { createServerEvents } = require('../src/servers/server-events');
    const fs = require('fs');
    const events = createServerEvents({ file: require('path').join(fs.mkdtempSync(require('path').join(require('os').tmpdir(), 'rsm-agent-')), 'e.json') });
    let socket;
    let dashboard;
    withWindow({ serverEvents: events });
    const connected = new Promise((resolve) => { gateway((ws) => { socket = ws; resolve(); }).then((s) => { dashboard = s; connect(s); }); });
    try {
        await connected;
        const reply = nextMessage(socket, (m) => m.type === 'response' && m.msgId === '1');
        socket.send(JSON.stringify({ type: 'events-since', msgId: '1' }));
        const { success, data } = (await reply).message;
        assert.deepStrictEqual([success, data.events, data.more], [true, [], false]);
        const pushed = nextMessage(socket, (m) => m.type === 'server_event');
        events.record('a', 'server-crashed');
        const { message } = await pushed;
        assert.deepStrictEqual([message.stream, message.serverId, message.code, message.seq], [data.stream, 'a', 'server-crashed', 1]);
    } finally {
        close(dashboard);
    }
});

test('passes the countdown requests to upkeep', async () => {
    let socket;
    let dashboard;
    const asked = [];
    withWindow({ portalUpkeep: { handle: async (type) => { asked.push(type); return { done: true }; } } });
    const connected = new Promise((resolve) => { gateway((ws) => { socket = ws; resolve(); }).then((s) => { dashboard = s; connect(s); }); });
    try {
        await connected;
        const types = ['countdown-start', 'countdown-delay', 'countdown-cancel'];
        for (const [index, type] of types.entries()) {
            const reply = nextMessage(socket, (m) => m.type === 'response' && m.msgId === String(index));
            socket.send(JSON.stringify({ type, msgId: String(index), serverId: 'a' }));
            assert.strictEqual((await reply).message.success, true);
        }
        assert.deepStrictEqual(asked, types);
    } finally {
        close(dashboard);
    }
});
