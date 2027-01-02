'use strict';

const test = require('node:test');
const assert = require('node:assert');
const net = require('node:net');
const { createPlayerChannel } = require('../src/servers/player-channel');
const { sendLongRconCommand } = require('../src/servers/server-protocols');

function setup({ stdin = true } = {}) {
    const calls = [];
    const listeners = new Set();
    const console_ = [];
    const ask = createPlayerChannel({
        protocols: {
            sendNetworkCommand: async (server, command) => { calls.push(['network', command]); return 'net'; },
            sendLongRconCommand: async (server, command) => { calls.push(['rcon', command]); return 'rcon'; },
            readPlayerRecords: async (server) => { calls.push(['records', server.type]); return [{ name: 'Ada' }]; },
        },
        getStdin: () => (stdin ? { writable: true, write: text => { calls.push(['stdin', text]); listeners.forEach(listener => listener('s1', 'Ada (1.2.3.4:5)\n')); } } : null),
        listen: listener => { listeners.add(listener); return () => listeners.delete(listener); },
        show: (id, text) => console_.push(text),
        wait: async () => {},
    });
    return { ask, calls, listeners, console_ };
}
const server = { id: 's1', type: 'game' };

test('asks each game the way its players block says', async () => {
    const { ask, calls, listeners } = setup();
    assert.strictEqual(await ask(server, {}, 'status'), 'net');
    assert.strictEqual(await ask(server, { via: 'rcon' }, 'list'), 'rcon');
    assert.deepStrictEqual(await ask(server, { via: 'palworld' }, undefined), [{ name: 'Ada' }]);
    assert.strictEqual(await ask(server, { via: 'vrage' }, 'kick 1'), 'net');
    assert.strictEqual(await ask(server, { via: 'console' }, 'playing'), 'Ada (1.2.3.4:5)\n');
    assert.deepStrictEqual(calls.map(call => call[0]), ['network', 'rcon', 'records', 'network', 'stdin']);
    assert.strictEqual(listeners.size, 0);
});

test('shows an action in the console, but not a question', async () => {
    const { ask, console_ } = setup();
    await ask(server, {}, 'status');
    assert.deepStrictEqual(console_, []);
    await ask(server, {}, 'kick Ada', { show: true });
    assert.deepStrictEqual(console_, ['> kick Ada\nnet\n']);
});

test('explains a server re-linked after a restart', async () => {
    await assert.rejects(setup({ stdin: false }).ask(server, { via: 'console' }, 'playing'), /restart it/i);
});

test('joins a reply that RCON splits into several packets', async () => {
    const packet = (id, body) => {
        const data = Buffer.from(body);
        const buffer = Buffer.alloc(14 + data.length);
        buffer.writeInt32LE(10 + data.length, 0);
        buffer.writeInt32LE(id, 4);
        data.copy(buffer, 12);
        return buffer;
    };
    const fake = net.createServer(socket => {
        let requests = 0;
        socket.on('data', () => {
            if (requests++ === 0) return socket.write(packet(0, ''));
            socket.write(packet(0, 'first half, '));
            setTimeout(() => socket.write(packet(0, 'second half')), 20);
        });
        socket.on('error', () => {});
    });
    await new Promise(resolve => fake.listen(0, '127.0.0.1', resolve));
    try {
        assert.strictEqual(await sendLongRconCommand({ apiPort: fake.address().port, apiPass: 'x' }, 'data get'), 'first half, second half');
    } finally {
        fake.close();
    }
});
