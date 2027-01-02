'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const zipStore = require('../src/upkeep/zip-store');
const { createBackupService } = require('../src/upkeep/backup-service');

function setup(t, extra = {}) {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-backup-'));
    t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
    const write = (name, text) => {
        const file = path.join(folder, name);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, text);
    };
    write('server/world/level.dat', 'first');
    write("server/world/sub dir/it's [1].txt", 'odd name');
    write('server/world/Logs/big.log', 'noise');
    write('server/server.properties', 'motd=a');
    let clock = Date.parse('2026-12-25T10:00:00Z');
    const service = createBackupService({
        archive: zipStore,
        locate: async () => [
            { id: '0', label: 'World', path: path.join(folder, 'server', 'world'), exclude: ['Logs'] },
            { id: '1', label: 'Settings', path: path.join(folder, 'server', 'server.properties') },
            { id: '2', label: 'Missing', path: path.join(folder, 'server', 'nether') },
        ],
        destinationRoot: () => path.join(folder, 'backups'),
        now: () => new Date(clock += 1000),
        ...extra,
    });
    const read = name => fs.readFileSync(path.join(folder, name), 'utf8');
    return { folder, service, write, read, server: { id: 's1', name: 'My: Server?', type: 'minecraft' } };
}

test('a backup is one zip that restores the world as it was', async t => {
    const { folder, service, write, read, server } = setup(t);
    const made = await service.create(server, { reason: 'manual' });
    assert.ok(made.file.endsWith('.zip') && made.bytes > 0);
    assert.deepStrictEqual(made.skipped, []);

    write('server/world/level.dat', 'ruined');
    write('server/world/added-later.dat', 'x');
    write('server/server.properties', 'motd=b');
    await service.restore(server, made.name);

    assert.strictEqual(read('server/world/level.dat'), 'first');
    assert.strictEqual(read("server/world/sub dir/it's [1].txt"), 'odd name');
    assert.strictEqual(read('server/server.properties'), 'motd=a');
    assert.ok(!fs.existsSync(path.join(folder, 'server/world/added-later.dat')));
    assert.strictEqual(read('server/world/Logs/big.log'), 'noise', 'left-out folders stay where they were');
    assert.deepStrictEqual(service.list(server).map(entry => entry.reason), ['before-restore', 'manual']);
});

test('old backups go after a new one succeeds, but never the before-restore copy', async t => {
    const { service, server } = setup(t);
    const first = await service.create(server, { reason: 'manual', keep: 2 });
    await service.restore(server, first.name);
    for (let count = 0; count < 3; count++) await service.create(server, { reason: 'scheduled', keep: 2 });
    const kept = service.list(server);
    assert.deepStrictEqual(kept.map(entry => entry.reason), ['scheduled', 'scheduled', 'before-restore']);
});

test('only files RSM listed can be restored or removed', async t => {
    const { folder, service, server } = setup(t);
    const made = await service.create(server, { reason: 'manual', keep: 1 });
    const stranger = path.join(path.dirname(made.file), 'holiday-photos.zip');
    fs.writeFileSync(stranger, 'mine');
    await service.create(server, { reason: 'manual', keep: 1 });
    assert.ok(fs.existsSync(stranger));
    await assert.rejects(service.restore(server, '..\\..\\server\\server.properties'), /not one of this server/);
    await assert.rejects(service.restore(server, 'holiday-photos.zip'), /not one of this server/);
    assert.ok(fs.existsSync(path.join(folder, 'server/world/level.dat')));
});

test('with nothing to copy, the backup says so', async t => {
    const { service, server } = setup(t, { locate: async () => [{ id: '0', label: 'World', path: 'Z:\\nowhere' }] });
    await assert.rejects(service.create(server, { reason: 'manual' }), /nothing to back up/i);
});

test('a full disk is refused before anything is written', async t => {
    const { service, server } = setup(t, { freeBytes: async () => 1 });
    await assert.rejects(service.create(server, { reason: 'manual' }), /not enough free space/i);
});

test('a zip cannot write outside the folder it is restored into', async t => {
    const { folder, write } = setup(t);
    write('evil.txt', 'bad');
    const zip = path.join(folder, 'evil.zip');
    await zipStore.write(zip, [{ source: path.join(folder, 'evil.txt'), name: '0/../../escaped.txt' }]);
    await assert.rejects(zipStore.extract(zip, [{ prefix: '0/', destination: path.join(folder, 'out', 'deep') }]), /outside/i);
    assert.ok(!fs.existsSync(path.join(folder, 'escaped.txt')));
});

test('renaming a server keeps its backups', async t => {
    const { service, server } = setup(t);
    const made = await service.create(server, { reason: 'manual' });
    const renamed = { ...server, name: 'New name' };
    assert.deepStrictEqual(service.list(renamed).map(entry => entry.name), [made.name]);
    await service.create(renamed, { reason: 'manual' });
    assert.strictEqual(service.list(renamed).length, 2);
});

test('a save folder that holds the backups is refused, so a restore cannot move them', async t => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-holds-'));
    t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
    fs.writeFileSync(path.join(folder, 'world.dat'), 'x');
    const service = createBackupService({
        archive: zipStore,
        locate: async () => [{ id: '0', label: folder, path: folder }],
        destinationRoot: () => path.join(folder, 'RSM-Files', 'Backups'),
    });
    await assert.rejects(service.create({ id: 's', name: 'S' }), /holds the backup folder/i);
});
