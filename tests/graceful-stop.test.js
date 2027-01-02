'use strict';

const test = require('node:test');
const assert = require('node:assert');
const net = require('node:net');
const { requestGracefulStop } = require('../src/servers/server-protocols');

const AUTHENTICATION_REQUEST = 3;
const AUTHENTICATION_RESPONSE = 2;
const COMMAND_RESPONSE = 0;
const SLOW_LOGIN_MILLISECONDS = 4000;

function rconPacket(id, type, body) {
    const data = Buffer.from(body);
    const packet = Buffer.alloc(14 + data.length);
    packet.writeInt32LE(10 + data.length, 0);
    packet.writeInt32LE(id, 4);
    packet.writeInt32LE(type, 8);
    data.copy(packet, 12);
    return packet;
}

// ARK: Survival Ascended took 2.9 s to answer its first login after a start.
test('a server that is slow to answer its RCON login is still asked to save before it exits', async (t) => {
    const receivedCommands = [];
    const openSockets = new Set();
    const fakeServer = net.createServer((socket) => {
        openSockets.add(socket);
        socket.on('data', (data) => {
            const id = data.readInt32LE(4);
            if (data.readInt32LE(8) === AUTHENTICATION_REQUEST) {
                setTimeout(() => socket.write(rconPacket(id, AUTHENTICATION_RESPONSE, '')), SLOW_LOGIN_MILLISECONDS);
                return;
            }
            receivedCommands.push(data.subarray(12, data.length - 2).toString());
            socket.write(rconPacket(id, COMMAND_RESPONSE, ''));
        });
    });
    await new Promise((resolve) => fakeServer.listen(0, '127.0.0.1', resolve));
    t.after(() => {
        for (const socket of openSockets) socket.destroy();
        fakeServer.close();
    });

    const server = { type: 'ark-survival-ascended', apiPort: String(fakeServer.address().port), apiPass: 'secret' };
    await requestGracefulStop(server, { transport: 'rcon', commands: ['SaveWorld', 'DoExit'] });

    assert.deepStrictEqual(receivedCommands, ['SaveWorld', 'DoExit']);
});
