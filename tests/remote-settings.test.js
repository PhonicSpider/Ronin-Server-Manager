'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createRemoteSettings } = require('../src/citadel/remote-settings');

const OFF = 'Settings editing from Citadel is turned off on this computer.';
const INI = 'ServerName=Cold Camp\r\nJoinPassword=hunter22\r\nAdminPassword=s3cret-admin\r\nMaxPlayers=8\r\n';

function setup({ content = INI, allowed = true, backup, running = false, secrets = [], name = 'ServerSettings.ini' } = {}) {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-remote-'));
    const file = path.join(folder, name);
    if (content !== null) fs.writeFileSync(file, content);
    const backups = [];
    const settings = createRemoteSettings({
        isAllowed: async () => allowed,
        findServer: id => id === 'a' ? { id: 'a', name: 'A' } : undefined,
        listFiles: async () => [{ label: 'Settings', path: file }],
        authorize: filePath => filePath,
        backup: backup || ((filePath) => backups.push(fs.readFileSync(filePath, 'utf8'))),
        isRunning: () => running,
        secretsFor: () => secrets,
    });
    const ask = (type, more = {}) => settings.handle(type, { serverId: 'a', index: 0, ...more });
    return { ask, file, backups, onDisk: () => fs.readFileSync(file, 'utf8') };
}

test('every message is refused while the switch is off', async () => {
    const { ask } = setup({ allowed: false });
    for (const type of ['config-list', 'config-read', 'config-save']) {
        await assert.rejects(ask(type, { content: 'x', version: 'y' }), { message: OFF });
    }
});

test('lists the game\'s files and reads one with passwords hidden', async () => {
    const { ask } = setup({ running: true });
    assert.deepStrictEqual(await ask('config-list'), { files: [{ index: 0, label: 'Settings', exists: true }], running: true });
    const read = await ask('config-read');
    assert.match(read.version, /^[0-9a-f]{64}$/);
    assert.ok(!/hunter22|s3cret-admin/.test(read.content));
    assert.match(read.content, /JoinPassword=\[hidden\]/);
});

test('refuses a file the game does not list, or an unknown server', async () => {
    const { ask } = setup();
    await assert.rejects(ask('config-read', { index: 1 }), /not one of/);
    await assert.rejects(ask('config-read', { index: '0' }), /not one of/);
    await assert.rejects(ask('config-read', { serverId: 'b' }), /Server not found/);
});

test('saving keeps untouched passwords, line endings, and makes a backup first', async () => {
    const { ask, onDisk, backups } = setup();
    const { content, version } = await ask('config-read');
    // A browser sends plain line feeds.
    const edited = content.replace(/\r\n/g, '\n').replace('MaxPlayers=8', 'MaxPlayers=4');
    assert.deepStrictEqual(await ask('config-save', { content: edited, version }), { backedUp: true, running: false });
    assert.strictEqual(onDisk(), INI.replace('MaxPlayers=8', 'MaxPlayers=4'));
    assert.deepStrictEqual(backups, [INI]);
});

test('a password typed over the hidden one is saved', async () => {
    const { ask, onDisk } = setup();
    const { content, version } = await ask('config-read');
    await ask('config-save', { content: content.replace('JoinPassword=[hidden]', 'JoinPassword=new-one'), version });
    assert.strictEqual(onDisk(), INI.replace('hunter22', 'new-one'));
});

test('hidden values survive an edit elsewhere on the same line', async () => {
    const line = 'OptionSettings=(DayTimeSpeedRate=1.0,AdminPassword="admin-pw",ServerPassword="join-pw",PublicPort=8211)\n';
    const { ask, onDisk } = setup({ content: line });
    const { content, version } = await ask('config-read');
    await ask('config-save', { content: content.replace('Rate=1.0', 'Rate=2.0'), version });
    assert.strictEqual(onDisk(), line.replace('Rate=1.0', 'Rate=2.0'));
});

test('a password RSM knows is hidden wherever it appears, and put back', async () => {
    const text = 'motd=ask for s3cret-admin in chat\nx=1\n';
    const { ask, onDisk } = setup({ content: text, secrets: ['s3cret-admin'] });
    const { content, version } = await ask('config-read');
    assert.strictEqual(content, 'motd=ask for [hidden] in chat\nx=1\n');
    await ask('config-save', { content: content.replace('x=1', 'x=2'), version });
    assert.strictEqual(onDisk(), text.replace('x=1', 'x=2'));
});

test('a token file is hidden whole', async () => {
    const { ask, onDisk } = setup({ content: 'pds-g^KU_abc123\n', name: 'cluster_token.txt' });
    const { content, version } = await ask('config-read');
    assert.strictEqual(content, '[hidden]');
    await ask('config-save', { content, version });
    assert.strictEqual(onDisk(), 'pds-g^KU_abc123\n');
});

test('refuses when it cannot tell which hidden value is which', async () => {
    const two = '<Password>first-one</Password>\n<Password>second-one</Password>\n';
    const { ask, onDisk } = setup({ content: two });
    const { version } = await ask('config-read');
    await assert.rejects(ask('config-save', { content: '<Password>[hidden]</Password>\n', version }), /hidden/);
    await assert.rejects(ask('config-save', { content: 'note=[hidden]\n', version }), /hidden/);
    assert.strictEqual(onDisk(), two);
});

test('refuses a file that changed, a failed backup, and too much text', async () => {
    const changed = setup();
    const { content, version } = await changed.ask('config-read');
    fs.appendFileSync(changed.file, 'new=1\r\n');
    await assert.rejects(changed.ask('config-save', { content, version }), /changed/);

    const noBackup = setup({ backup: () => { throw new Error('disk full'); } });
    const read = await noBackup.ask('config-read');
    await assert.rejects(noBackup.ask('config-save', { content: read.content, version: read.version }), /backup/i);
    assert.strictEqual(noBackup.onDisk(), INI);
    await assert.rejects(noBackup.ask('config-save', { content: 'x'.repeat(256 * 1024 + 1), version: read.version }), /256 KB/);
});

test('a two-byte file is read and written back as it was', async () => {
    const original = Buffer.from('\uFEFF[S]\r\nServerPassword=abcd\r\nx=1\r\n', 'utf16le');
    const { ask, file } = setup({ content: original });
    const { content, version } = await ask('config-read');
    assert.strictEqual(content, '[S]\r\nServerPassword=[hidden]\r\nx=1\r\n');
    await ask('config-save', { content, version });
    assert.deepStrictEqual(fs.readFileSync(file), original);
});

test('a missing file is listed as missing and cannot be read', async () => {
    const { ask } = setup({ content: null });
    assert.strictEqual((await ask('config-list')).files[0].exists, false);
    await assert.rejects(ask('config-read'), /does not exist/);
});
