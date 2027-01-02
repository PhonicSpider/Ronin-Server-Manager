'use strict';

const test = require('node:test');
const assert = require('node:assert');
const net = require('node:net');
const { sendSourceRconCommand, queryPlayerCount, sendNetworkCommand } = require('../src/servers/server-protocols');

const packet = (id, type, body) => {
    const data = Buffer.from(body);
    const buffer = Buffer.alloc(14 + data.length);
    buffer.writeInt32LE(10 + data.length, 0);
    buffer.writeInt32LE(id, 4);
    buffer.writeInt32LE(type, 8);
    data.copy(buffer, 12);
    return buffer;
};

// Answers the way a real Conan Exiles server did: every reply has id 0 and type 2.
async function fakeConan(t, replies) {
    const server = net.createServer((socket) => socket.on('data', (data) => {
        const type = data.readInt32LE(8);
        const body = data.subarray(12, data.length - 2).toString();
        if (type === 3) socket.write(body === 'secret' ? packet(0, 2, 'Authenticated.') : packet(-1, 2, 'Authentication failed.'));
        else socket.write(packet(0, 2, replies[body]));
    }));
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    return { type: 'conan-exiles', apiPort: String(server.address().port), apiPass: 'secret', playerListCommand: 'listplayers' };
}

test('Conan Exiles replies are read although they carry id 0', async (t) => {
    const server = await fakeConan(t, { listplayers: 'Idx | Char name | Player name | User ID | Platform ID | Platform Name\n' });

    assert.match(await sendSourceRconCommand(server, 'listplayers'), /^Idx \| Char name/);
    assert.strictEqual((await queryPlayerCount(server)).online, 0);
    await assert.rejects(sendSourceRconCommand({ ...server, apiPass: 'wrong' }, 'listplayers'), /password/i);
});

// Soulmask needs about 10 seconds to answer "SaveWorld 1".
test('a typed command waits longer than a player count query for its reply', async (t) => {
    const server = net.createServer((socket) => socket.on('data', (data) => {
        const type = data.readInt32LE(8);
        if (type === 3) socket.write(packet(data.readInt32LE(4), 2, ''));
        else setTimeout(() => socket.write(packet(data.readInt32LE(4), 0, 'World saved')), 4000);
    }));
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());

    const reply = await sendNetworkCommand({ type: 'soulmask', apiPort: String(server.address().port), apiPass: 'secret' }, 'SaveWorld 1');

    assert.strictEqual(reply, 'World saved');
});

test('a reply claiming an oversized length is refused instead of buffered', async (t) => {
    const server = net.createServer((socket) => socket.once('data', () => {
        const header = Buffer.alloc(4);
        header.writeInt32LE(0x7fffffff, 0);
        socket.write(header);
    }));
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());

    await assert.rejects(
        sendSourceRconCommand({ type: 'conan-exiles', apiPort: String(server.address().port), apiPass: 'secret' }, 'listplayers'),
        /malformed/i);
});
