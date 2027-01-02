'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const zipStore = require('../src/upkeep/zip-store');
const { exportApp, importApp } = require('../src/upkeep/app-backup');

const temporary = t => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-app-'));
    t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
    return folder;
};
const locate = async server => [{ id: '0', label: 'World', path: path.join(server.workingDir, 'world') }];

function oldPc(t) {
    const folder = temporary(t);
    fs.mkdirSync(path.join(folder, 'a', 'world'), { recursive: true });
    fs.writeFileSync(path.join(folder, 'a', 'world', 'level.dat'), 'my world');
    return {
        folder,
        servers: [{
            id: 's1', name: 'Alpha', type: 'minecraft', workingDir: path.join(folder, 'a'), apiPass: 'game-pass',
            firewallPorts: { game: { port: 25565 } }, upkeep: { restartAt: '05:00' }, status: 'Online', pid: 42, logs: 'noise',
        }],
    };
}

test('the whole app goes into one file and comes back on another PC', async t => {
    const { folder, servers } = oldPc(t);
    const file = path.join(temporary(t), 'all.zip');
    await exportApp({
        archive: zipStore, file, servers, locate, includeWorlds: true,
        settings: { api: { enabled: true, port: 3005, apiKey: 'SECRET' }, citadel: { orgSlug: 'o', agentToken: 'TOKEN' }, window: { 'auto-restart': 'true' } },
    });
    fs.rmSync(path.join(folder, 'a'), { recursive: true });

    const result = await importApp({ archive: zipStore, file, servers: [], locate });
    assert.strictEqual(result.added.length, 1);
    const [added] = result.added;
    assert.deepStrictEqual([added.name, added.apiPass, added.upkeep.restartAt, added.firewallPorts.game.port], ['Alpha', 'game-pass', '05:00', 25565]);
    assert.deepStrictEqual([added.status, added.pid, added.logs], ['Offline', null, '']);
    assert.strictEqual(fs.readFileSync(path.join(folder, 'a', 'world', 'level.dat'), 'utf8'), 'my world');
    assert.strictEqual(result.settings.api.port, 3005);
    assert.strictEqual(result.settings.window['auto-restart'], 'true');
    assert.ok(!JSON.stringify(result.settings).match(/SECRET|TOKEN/), 'Windows-protected secrets are left out');
});

test('importing never overwrites a world or a server that is already there', async t => {
    const { folder, servers } = oldPc(t);
    const file = path.join(temporary(t), 'all.zip');
    await exportApp({ archive: zipStore, file, servers, locate, includeWorlds: true, settings: {} });
    const world = path.join(folder, 'a', 'world', 'level.dat');
    fs.writeFileSync(world, 'newer');

    const same = await importApp({ archive: zipStore, file, servers, locate });
    assert.deepStrictEqual([same.added.length, same.skipped], [0, ['Alpha']]);

    const fresh = await importApp({ archive: zipStore, file, servers: [], locate });
    assert.deepStrictEqual(fresh.keptFiles, ['Alpha: World']);
    assert.strictEqual(fs.readFileSync(world, 'utf8'), 'newer');
});

test('worlds can be left out', async t => {
    const { folder, servers } = oldPc(t);
    const file = path.join(temporary(t), 'all.zip');
    await exportApp({ archive: zipStore, file, servers, locate, includeWorlds: false, settings: {} });
    fs.rmSync(path.join(folder, 'a'), { recursive: true });
    const result = await importApp({ archive: zipStore, file, servers: [], locate });
    assert.strictEqual(result.added.length, 1);
    assert.ok(!fs.existsSync(path.join(folder, 'a', 'world')));
});

test('a file that is not an app backup is refused', async t => {
    const folder = temporary(t);
    fs.writeFileSync(path.join(folder, 'x.txt'), 'x');
    const file = path.join(folder, 'x.zip');
    await zipStore.write(file, [{ source: path.join(folder, 'x.txt'), name: 'x.txt' }]);
    await assert.rejects(importApp({ archive: zipStore, file, servers: [], locate }), /not a Ronin Server Manager backup/i);
});

test('the owner is shown every folder before anything is unpacked into it', async t => {
    const { folder, servers } = oldPc(t);
    const file = path.join(temporary(t), 'all.zip');
    await exportApp({ archive: zipStore, file, servers, locate, includeWorlds: true, settings: {} });
    fs.rmSync(path.join(folder, 'a'), { recursive: true });

    let shown;
    const result = await importApp({ archive: zipStore, file, servers: [], locate, confirmFolders: async folders => { shown = folders; return false; } });
    assert.deepStrictEqual(shown, [path.join(folder, 'a', 'world')]);
    assert.ok(!fs.existsSync(path.join(folder, 'a', 'world')));
    assert.deepStrictEqual([result.added.length, result.keptFiles], [1, ['Alpha: World']]);
});
