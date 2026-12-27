'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { createPortalOverview, parseByteTotals, parseDrives } = require('../portal-overview');
const { mask } = require('../secret-mask');

const MB = 1024 * 1024;

function setup(changes = {}) {
    let step = 0;
    // Each reading: the processor was busy 30 of 40 ticks, 4000 bytes in, 2000 out.
    const os = {
        cpus: () => [{ times: { user: 30 * step, nice: 0, sys: 0, irq: 0, idle: 10 * step } }],
        totalmem: () => 16000 * MB,
        freemem: () => 6000 * MB,
    };
    let clock = 1_000_000;
    const overview = createPortalOverview({
        os,
        readBytes: async () => ({ rx: 4000 * step, tx: 2000 * step }),
        readDrives: async () => [],
        getStartedAt: () => null,
        getQuickActions: async () => [],
        getSchedule: () => ({ next: null, totalBytes: 0, drive: null }),
        now: () => clock,
        pause: async () => { step++; clock += 2000; },
        getServers: () => [{ id: 'a', name: 'One', status: 'Online' }, { id: 'b', name: 'Two', status: 'Offline' }],
        getStats: () => ({ a: { cpu: 12, ramMB: 2048 } }),
        countPlayers: async () => ({ online: 3 }),
        getBackups: () => [{ id: 'a', lastBackup: '2026-12-26T06:00:00.000Z', failure: null }, { id: 'b', lastBackup: null, failure: null }],
        readActivity: async () => ['[1] INFO: started', '[2] ERROR: password is hunter22', '[3] INFO: [RSM-WARN] low disk'],
        secretsFor: () => ['hunter22'],
        mask,
        ...changes,
    });
    return overview;
}

test('reports the whole machine, not just the game servers', async () => {
    const overview = setup();
    const data = await overview.read();
    overview.stop();
    assert.strictEqual(data.cpu, 75);
    assert.deepStrictEqual(data.ram, { usedMB: 10000, totalMB: 16000 });
    assert.deepStrictEqual(data.net, { rxSec: 2000, txSec: 1000 });
});

test('lists each server with its load, players and last backup', async () => {
    const overview = setup();
    await overview.read();
    await new Promise(resolve => setImmediate(resolve)); // players are counted in the background
    const data = await overview.read();
    overview.stop();
    assert.deepStrictEqual(data.servers, [
        { id: 'a', cpu: 12, ramMB: 2048, players: 3, lastBackup: '2026-12-26T06:00:00.000Z', upSeconds: null, backupFailed: null, quickActions: [], autoRestart: false },
        { id: 'b', cpu: 0, ramMB: 0, players: null, lastBackup: null, upSeconds: null, backupFailed: null, quickActions: [], autoRestart: false },
    ]);
});

test('warnings and activity never carry a password', async () => {
    const overview = setup();
    const data = await overview.read();
    overview.stop();
    assert.ok(!JSON.stringify(data).includes('hunter22'));
    assert.strictEqual(data.activity.length, 3);
    assert.ok(data.warnings.some(line => line.includes('low disk')));
    assert.ok(data.warnings.includes('"Two" has never been backed up.'));
});

test('long logs are cut to the agreed sizes', async () => {
    const lines = Array.from({ length: 300 }, (_, index) => `ERROR: ${index} ${'x'.repeat(900)}`);
    const overview = setup({ readActivity: async () => lines });
    const data = await overview.read();
    overview.stop();
    assert.strictEqual(data.activity.length, 100);
    assert.ok(data.activity.at(-1).startsWith('ERROR: 299'));
    assert.strictEqual(data.warnings.length, 20);
    assert.ok([...data.activity, ...data.warnings].every(line => line.length <= 500));
});

test('a reading that fails leaves the rest of the answer', async () => {
    const overview = setup({ readBytes: async () => { throw new Error('no'); }, readActivity: async () => { throw new Error('no'); } });
    const data = await overview.read();
    overview.stop();
    assert.deepStrictEqual(data.net, { rxSec: 0, txSec: 0 });
    assert.deepStrictEqual(data.activity, []);
});

test('reads the byte totals Windows prints, whatever its language', () => {
    const output = '\r\nSchnittstellenstatistik\r\n\r\n   Empfangen   Gesendet\r\n\r\nBytes                    1261740471      3514083632\r\nUnicastpakete  7  2\r\n';
    assert.deepStrictEqual(parseByteTotals(output), { rx: 1261740471, tx: 3514083632 });
    assert.throws(() => parseByteTotals('nothing here'));
});

test('reports drives, time online, failed backups and the backup schedule', async () => {
    let driveReads = 0;
    const overview = setup({
        readDrives: async () => { driveReads++; return [{ name: 'C:', label: 'Windows', freeBytes: 5, totalBytes: 10 }]; },
        getStartedAt: id => (id === 'a' ? 1_000_000 - 90_000 : 1_000_000),
        getBackups: () => [{ id: 'a', lastBackup: null, failure: 'no room for hunter22 ' + 'y'.repeat(400) }, { id: 'b', lastBackup: null, failure: null }],
        getSchedule: () => ({ next: { id: 'a', at: '2026-12-27T10:00:00.000Z' }, totalBytes: 42, drive: 'D:' }),
    });
    const data = await overview.read();
    await overview.read();
    overview.stop();
    assert.deepStrictEqual(data.drives, [{ name: 'C:', label: 'Windows', freeBytes: 5, totalBytes: 10 }]);
    assert.strictEqual(driveReads, 1, 'drives are remembered between polls');
    assert.strictEqual(data.servers[0].upSeconds, 92, '90 s plus the 2 s the first reading takes');
    assert.strictEqual(data.servers[1].upSeconds, null, 'offline');
    assert.strictEqual(data.servers[0].backupFailed.length, 200);
    assert.ok(!data.servers[0].backupFailed.includes('hunter22'));
    assert.strictEqual(data.servers[1].backupFailed, null);
    assert.deepStrictEqual(data.backups, { next: { id: 'a', at: '2026-12-27T10:00:00.000Z' }, totalBytes: 42, drive: 'D:' });
});

test('reads the drive list Windows gives', () => {
    const json = JSON.stringify([{ DeviceID: 'C:', VolumeName: 'Windows', FreeSpace: 5, Size: 10 }, { DeviceID: 'E:', VolumeName: null, FreeSpace: null, Size: null }]);
    assert.deepStrictEqual(parseDrives(json), [{ name: 'C:', label: 'Windows', freeBytes: 5, totalBytes: 10 }]);
    assert.deepStrictEqual(parseDrives('{"DeviceID":"D:","VolumeName":"","FreeSpace":1,"Size":2}'), [{ name: 'D:', label: '', freeBytes: 1, totalBytes: 2 }]);
});

test('lists each server\'s quick actions and whether it restarts after a crash', async () => {
    const many = Array.from({ length: 80 }, (_, index) => ({ label: `L${index}`, command: `c${index}`, extra: 1 }));
    const overview = setup({
        getServers: () => [{ id: 'a', name: 'One', status: 'Online', autoRestart: true }, { id: 'b', name: 'Two', status: 'Offline' }],
        getQuickActions: async server => (server.id === 'a' ? many : undefined),
    });
    const data = await overview.read();
    overview.stop();
    assert.strictEqual(data.servers[0].autoRestart, true);
    assert.strictEqual(data.servers[1].autoRestart, false);
    assert.strictEqual(data.servers[0].quickActions.length, 50);
    assert.deepStrictEqual(data.servers[0].quickActions[0], { label: 'L0', command: 'c0' });
    assert.deepStrictEqual(data.servers[1].quickActions, []);
});

test('each server carries its schedule and how to join it, masked and capped', async () => {
    const schedule = { restartAt: '04:00', backupEveryHours: 6, keep: 10, backupCount: 2, backupBytes: 500, startAfterBoot: true };
    const overview = setup({
        getDetails: async server => {
            if (server.id === 'b') throw new Error('unreadable');
            return {
                schedule,
                connection: { ports: Array.from({ length: 12 }, (_, index) => ({ port: 7000 + index, protocol: 'UDP' })), world: `hunter22 ${'w'.repeat(200)}`, maxPlayers: 20 },
            };
        },
    });
    const data = await overview.read();
    overview.stop();
    const [one, two] = data.servers;
    assert.deepStrictEqual(one.schedule, schedule);
    assert.strictEqual(one.connection.ports.length, 8);
    assert.strictEqual(one.connection.world.length, 80);
    assert.ok(!one.connection.world.includes('hunter22'));
    assert.strictEqual(one.connection.maxPlayers, 20);
    assert.ok(!('schedule' in two) && !('connection' in two));
});

test('the portal is told which commands need a value or a second look', () => {
    const { portalAction } = require('../portal-overview');
    const send = (command, confirm) => portalAction({ label: 'L', command, confirm });
    assert.deepStrictEqual(send('list'), { label: 'L', command: 'list' });
    assert.deepStrictEqual(send('kick <player>', true), { label: 'L', command: 'kick', input: 'player', danger: true });
    assert.deepStrictEqual(send('settime <day> <hour>'), { label: 'L', command: 'settime', input: 'day hour' });
    // A blank in the middle stays visible: the portal shows the whole command to finish.
    assert.deepStrictEqual(send('TheNet:Kick("<userid>")'), { label: 'L', command: 'TheNet:Kick("<userid>")', input: 'userid' });
});
