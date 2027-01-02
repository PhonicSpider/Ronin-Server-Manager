'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createMinecraftService } = require('../src/mods/minecraft-service');

function setup({ running = false, clash = null } = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-mcs-'));
    const calls = [];
    const server = { id: '1', type: 'minecraft', workingDir: root };
    const service = createMinecraftService({
        findServer: id => (id === '1' ? server : null),
        isRunning: () => running,
        catalog: {
            releases: async () => ['1.21.1'],
            searchPacks: async () => [{ projectId: 'p', title: 'Sky', icon: 'url' }],
            searchMods: async (query) => { calls.push(['search', query]); return []; },
            picture: async () => 'data:x',
        },
        installer: {
            describe: async () => ({ name: 'Sky' }),
            install: async (choice, folder, progress) => { progress({ text: 'x' }); calls.push(['install', folder]); return { javaPath: 'java.exe' }; },
        },
        mods: {
            kind: () => ({ loader: 'fabric', gameVersion: '1.21.1' }),
            list: async () => ({ loader: 'fabric', gameVersion: '1.21.1', mods: [], problem: null }),
            add: async () => calls.push(['add']),
            plan: async () => ({ titles: ['A'] }),
        },
        installFolder: name => path.join(root, name),
        checkFolder: () => clash,
        createServer: async request => ({ success: true, entry: request }),
    });
    return { service, calls, root };
}

test('searches with pictures the page can show', async () => {
    const { service } = setup();
    assert.deepStrictEqual(await service.searchPacks({ query: 'sky' }), { success: true, packs: [{ projectId: 'p', title: 'Sky', icon: 'data:x' }] });
});

test('installs into a new folder and then registers the server', async () => {
    const { service, calls, root } = setup();
    const progress = [];
    const result = await service.create({ choice: { kind: 'plain', gameVersion: '1.21.1' }, serverName: 'My', answers: { eula: 'yes' } }, step => progress.push(step));
    assert.deepStrictEqual(calls, [['install', path.join(root, 'My')]]);
    assert.strictEqual(result.entry.exePath, 'java.exe');
    assert.strictEqual(result.entry.mode, 'install');
    assert.deepStrictEqual(progress.map(step => step.text), ['x', 'Writing the settings and opening the firewall.']);
});

test('refuses before downloading: no licence tick, a name in use, an unknown choice', async () => {
    const plain = { choice: { kind: 'plain', gameVersion: '1.21.1' }, serverName: 'My', answers: { eula: 'yes' } };
    const first = setup();
    assert.match((await first.service.create({ ...plain, answers: {} })).error, /licence/);
    assert.match((await first.service.create({ ...plain, serverName: ' ' })).error, /needs a name/);
    assert.match((await first.service.create({ ...plain, choice: { kind: 'x' } })).error, /what the server should run/);
    assert.match((await first.service.create({ ...plain, choice: { kind: 'file', file: 'C:\\a.exe' } })).error, /\.mrpack or \.zip/);
    assert.deepStrictEqual(first.calls, []);
    const second = setup({ clash: 'A server named "My" already exists.' });
    assert.match((await second.service.create(plain)).error, /already exists/);
    assert.deepStrictEqual(second.calls, []);
});

test('changes mods only on a stopped server, and searches for its loader', async () => {
    const stopped = setup();
    assert.strictEqual((await stopped.service.addMod({ serverId: '1', projectId: 'p' })).success, true);
    await stopped.service.searchMods({ serverId: '1', query: 'map' });
    assert.deepStrictEqual(stopped.calls.at(-1), ['search', { query: 'map', loader: 'fabric', gameVersion: '1.21.1' }]);
    const running = setup({ running: true });
    assert.match((await running.service.addMod({ serverId: '1', projectId: 'p' })).error, /Stop the server first/);
    assert.match((await running.service.addMod({ serverId: '2', projectId: 'p' })).error, /no longer exists/);
});
