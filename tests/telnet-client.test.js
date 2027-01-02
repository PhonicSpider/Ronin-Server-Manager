'use strict';

const test = require('node:test');
const assert = require('node:assert');
const net = require('net');
const { sendTelnetCommand } = require('../src/servers/telnet-client');

// Imitates the 7 Days to Die console: banner, optional password, command reply.
function mockConsole(password) {
    const server = net.createServer((socket) => {
        let authenticated = !password;
        const banner = "*** Connected with 7DTD server.\r\nPress 'help' to get a list of all commands. Press 'exit' to end session.\r\n";
        socket.write(password ? 'Please enter password:\r\n' : banner);
        let buffer = '';
        socket.on('data', (data) => {
            buffer += data;
            let newline;
            while ((newline = buffer.indexOf('\n')) !== -1) {
                const line = buffer.slice(0, newline).trim();
                buffer = buffer.slice(newline + 1);
                if (!authenticated) {
                    if (line === password) { authenticated = true; socket.write(`Logon successful.\r\n${banner}`); }
                    else socket.write('Password incorrect, please enter password:\r\n');
                } else if (line === 'listplayers') {
                    socket.write('1. id=171, Alice\r\nTotal of 1 in the game\r\n');
                }
            }
        });
        socket.on('error', () => {});
    });
    return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

for (const password of ['', 'secret']) {
    test(`runs a command ${password ? 'with' : 'without'} a password`, async () => {
        const server = await mockConsole(password);
        try {
            const reply = await sendTelnetCommand({ port: server.address().port, password, command: 'listplayers', until: /in the game/ });
            assert.match(reply, /Total of 1 in the game/);
            assert.doesNotMatch(reply, /Logon|Connected with/);
        } finally {
            server.close();
        }
    });
}

test('reports a wrong password', async () => {
    const server = await mockConsole('secret');
    try {
        await assert.rejects(sendTelnetCommand({ port: server.address().port, password: 'nope', command: 'listplayers' }), /password/i);
    } finally {
        server.close();
    }
});

test('refuses a command containing a line break', async () => {
    await assert.rejects(sendTelnetCommand({ port: 1, password: '', command: 'say a\nshutdown' }), /single line/);
});

// Dropping the socket makes the game log a network exception.
test('says exit before hanging up', async (t) => {
    const net = require('node:net');
    let received = '';
    const server = net.createServer((socket) => {
        socket.on('error', () => {});
        socket.write("Press 'help' to get a list of all commands.\r\n");
        socket.on('data', (data) => { received += data; if (/gettime/.test(data)) socket.write('Day 1\r\n'); });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());

    await require('../src/servers/telnet-client').sendTelnetCommand({ port: server.address().port, password: '', command: 'gettime' });
    await new Promise((resolve) => setTimeout(resolve, 200));

    assert.strictEqual(received, 'gettime\r\nexit\r\n');
});
