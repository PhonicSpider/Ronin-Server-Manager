'use strict';
// Runs the real agent against a stand-in portal gateway on localhost.
const test = require('node:test');
const assert = require('node:assert');
const { WebSocketServer } = require('ws');
const agent = require('../ronin-agent');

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
