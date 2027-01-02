'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readServers, writeServers, normalizeServer, newServer } = require('../src/servers/server-store');

function temporaryFile() {
    return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-store-')), 'servers.json');
}

test('writes and reads back the list without leaving temp files', () => {
    const file = temporaryFile();
    writeServers(file, [{ id: '1', name: 'a' }]);
    writeServers(file, [{ id: '2', name: 'b' }]);
    assert.deepStrictEqual(readServers(file).servers, [{ id: '2', name: 'b' }]);
    assert.deepStrictEqual(fs.readdirSync(path.dirname(file)), ['servers.json']);
});

test('a missing file is an empty list, not a problem', () => {
    assert.deepStrictEqual(readServers(temporaryFile()), { servers: [], problem: null });
});

test('a corrupt file is copied aside before anything can overwrite it', () => {
    const file = temporaryFile();
    fs.writeFileSync(file, '[{"id":"1", truncated');
    const outcome = readServers(file);
    assert.deepStrictEqual(outcome.servers, []);
    assert.match(outcome.problem, /corrupt/);
    const backups = fs.readdirSync(path.dirname(file)).filter(name => name.includes('.corrupt-'));
    assert.strictEqual(backups.length, 1);
    assert.strictEqual(fs.readFileSync(path.join(path.dirname(file), backups[0]), 'utf8'), '[{"id":"1", truncated');
});

test('converts the array form of firewall ports the install wizard used to save', () => {
    const server = normalizeServer({ type: 'rust', firewallPorts: [{ id: 'game', label: 'Game Port', default: 30000 }] });
    assert.deepStrictEqual(server.firewallPorts, { game: { port: 30000 } });
});

test('moves existing 7 Days to Die entries onto the telnet console', () => {
    const server = normalizeServer({ type: '7-days-to-die', category: 'DIRECT_CONSOLE', apiPort: '8080' });
    assert.strictEqual(server.category, 'POWERSHELL_BRIDGE');
    assert.strictEqual(server.apiPort, '8081');
});

test('a list found corrupt stays unconfirmed after it is saved over', () => {
    const fs = require('fs');
    const path = require('path');
    const store = require('../src/servers/server-store');
    const directory = fs.mkdtempSync(path.join(require('os').tmpdir(), 'rsm-store-'));
    const filePath = path.join(directory, 'servers.json');
    fs.writeFileSync(filePath, '{broken');
    assert.ok(store.readServers(filePath).problem);
    store.writeServers(filePath, [{ id: 'new' }]);
    assert.strictEqual(store.readServers(filePath).problem, null);
    assert.strictEqual(store.isIncomplete(filePath), true);
    store.clearIncomplete(filePath);
    assert.strictEqual(store.isIncomplete(filePath), false);
    fs.rmSync(directory, { recursive: true, force: true });
});

test('a server that is being added starts with auto-restart on', () => {
    assert.strictEqual(newServer({ name: 'A' }).autoRestart, true);
    assert.strictEqual(newServer({ name: 'A', autoRestart: undefined }).autoRestart, true);
    assert.strictEqual(newServer({ name: 'A', autoRestart: false }).autoRestart, false);
    // Servers already on the list keep what they had, including nothing.
    assert.strictEqual(normalizeServer({ name: 'A' }).autoRestart, undefined);
});
