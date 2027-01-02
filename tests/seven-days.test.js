'use strict';

const test = require('node:test');
const assert = require('node:assert');
const net = require('node:net');
const { sendNetworkCommand } = require('../src/servers/server-protocols');

// What a real 7 Days to Die console sent back: the rest of the greeting and the
// server's own log lines, which the log tail already shows, around the answer.
test('a 7 Days to Die reply keeps the answer and drops the console chatter', async (t) => {
    const server = net.createServer((socket) => {
        socket.on('error', () => {});
        socket.write("*** Connected with 7DTD server.\r\nPress 'help' to get a list of all commands. Press 'exit' to end ");
        socket.once('data', () => socket.write([
            'session.', '',
            '2026-12-24T18:45:41 92.487 INF Telnet connection from: 127.0.0.1:49185',
            '2026-12-24T18:45:41 92.510 WRN Connection closed by host in TelnetClient_127.0.0.1:49167',
            "2026-12-24T18:45:41 92.523 INF Executing command 'gettime' by Telnet from 127.0.0.1:49185",
            'Day 1, 07:00', '',
        ].join('\r\n')));
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());

    const reply = await sendNetworkCommand({ type: '7-days-to-die', apiPort: String(server.address().port), apiPass: '' }, 'gettime');

    assert.strictEqual(reply, 'Day 1, 07:00');
});

test('7 Days to Die hides its telnet connection lines from the console', async () => {
    const { pathToFileURL } = require('node:url');
    const path = require('node:path');
    const { sevenDaysToDie } = await import(pathToFileURL(path.join(__dirname, '..', 'public', 'configs', '7-days-to-die.js')));
    const patterns = sevenDaysToDie.backend.logNoisePatterns;
    const hidden = (line) => patterns.some((pattern) => line.toLowerCase().includes(pattern));

    for (const line of [
        'INF Telnet connection from: 127.0.0.1:49185', 'INF Telnet connection closed: 127.0.0.1:49167',
        'INF Started thread TelnetClient_127.0.0.1:49185', 'INF Exited thread TelnetClient_127.0.0.1:49167',
        'WRN Connection closed by host in TelnetClient_127.0.0.1:49167', "INF Executing command 'listplayers' by Telnet from 127.0.0.1:1",
    ]) assert.ok(hidden(line), line);
    assert.ok(!hidden("INF Executing command 'shutdown' by Telnet from 127.0.0.1:1"), 'other commands stay visible');
    assert.ok(!hidden('INF Telnet password incorrect'), 'failed logins stay visible');
});
