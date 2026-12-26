'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { createUpkeep, restartDue, upkeepSettings } = require('../upkeep-service');

const at = (clock, day = 25) => new Date(2026, 11, day, ...clock.split(':').map(Number));

function setup(servers, extra = {}) {
    const calls = [];
    const running = new Set(servers.filter(server => server.running).map(server => server.id));
    let clock = at('04:00');
    const upkeep = createUpkeep({
        getServers: () => servers,
        backups: {
            create: async (server, options) => { calls.push(`backup ${server.id} ${options.reason}${options.live ? ' live' : ''}`); return { skipped: [] }; },
            restore: async (server, name) => { calls.push(`restore ${server.id} ${name}`); return {}; },
            list: () => [],
        },
        isRunning: id => running.has(id),
        startServer: async server => { calls.push(`start ${server.id}`); running.add(server.id); },
        stopServer: async server => { calls.push(`stop ${server.id}`); running.delete(server.id); },
        sendCommand: async (server, command) => { calls.push(`say ${server.id} ${command}`); },
        commandsFor: () => ({ save: ['save-all'], announce: text => `say ${text}` }),
        updatePlan: async server => ({ root: server.root }),
        updateGame: async root => { calls.push(`update ${root}`); },
        waitReady: async server => { calls.push(`ready ${server.id}`); },
        freeMemory: () => 8e9,
        log: () => {},
        pause: async () => {},
        now: () => clock,
        ...extra,
    });
    return { upkeep, calls, running, setClock: value => { clock = value; } };
}

test('settings are limited to sensible values', () => {
    assert.deepStrictEqual(upkeepSettings({ upkeep: { backupEveryHours: -3, keep: 9999, restartAt: '25:00', startAfterBoot: 'yes' } }),
        { backupEveryHours: 0, keep: 100, restartAt: '', startAfterBoot: false });
    assert.deepStrictEqual(upkeepSettings({}), { backupEveryHours: 0, keep: 10, restartAt: '', startAfterBoot: false });
});

test('a restart is due only in its own minutes, once a day', () => {
    assert.strictEqual(restartDue('05:00', at('05:00'), null), true);
    assert.strictEqual(restartDue('05:00', at('05:01'), null), true);
    assert.strictEqual(restartDue('05:00', at('04:59'), null), false);
    assert.strictEqual(restartDue('05:00', at('07:00'), null), false, 'a missed restart is skipped');
    assert.strictEqual(restartDue('05:00', at('05:01'), at('05:00').toDateString()), false);
});

test('a running server is asked to save before its backup', async () => {
    const { upkeep, calls } = setup([{ id: 'a', name: 'A', running: true }]);
    await upkeep.backup('a');
    assert.deepStrictEqual(calls, ['say a save-all', 'backup a manual live']);
});

test('a world cannot be restored while its server runs', async () => {
    const { upkeep, calls } = setup([{ id: 'a', name: 'A', running: true }]);
    await assert.rejects(upkeep.restore('a', 'x.zip'), /stop .*first/i);
    assert.deepStrictEqual(calls, []);
});

test('one job at a time on a server', async () => {
    let release;
    const { upkeep } = setup([{ id: 'a', name: 'A' }], { updateGame: () => new Promise(done => { release = done; }), updatePlan: async () => ({ root: 'R' }) });
    const updating = upkeep.update('a');
    await new Promise(done => setImmediate(done));
    await assert.rejects(upkeep.backup('a'), /busy .*updat/i);
    release();
    await updating;
    await upkeep.backup('a');
});

test('an update stops, backs up, updates and restarts every server sharing the install', async () => {
    const { upkeep, calls } = setup([{ id: 'a', name: 'A', root: 'R', running: true }, { id: 'b', name: 'B', root: 'R' }, { id: 'c', name: 'C', root: 'other', running: true }]);
    await upkeep.update('a');
    assert.deepStrictEqual(calls, ['say a say The server is going down for an update in a moment.', 'stop a', 'backup a before-update', 'backup b before-update', 'update R', 'start a']);
});

test('a failed update leaves the server stopped', async () => {
    const { upkeep, calls, running } = setup([{ id: 'a', name: 'A', root: 'R', running: true }], { updateGame: async () => { throw new Error('no disk'); } });
    await assert.rejects(upkeep.update('a'), /no disk/);
    assert.ok(!running.has('a') && !calls.includes('start a'));
});

test('a backup that fails stops an update before anything changes', async () => {
    const { upkeep, calls } = setup([{ id: 'a', name: 'A', root: 'R' }], { backups: { create: async () => { throw new Error('disk full'); }, list: () => [] } });
    await assert.rejects(upkeep.update('a'), /disk full/);
    assert.ok(!calls.includes('update R'));
});

test('the daily restart warns, stops, backs up and starts', async () => {
    const { upkeep, calls, setClock } = setup([{ id: 'a', name: 'A', running: true, upkeep: { restartAt: '05:00' } }]);
    for (const clock of ['04:50', '04:50', '04:59', '05:00', '05:01']) { setClock(at(clock)); await upkeep.tick(); }
    assert.deepStrictEqual(calls, [
        'say a say The server restarts in 10 minutes.',
        'say a say The server restarts in 1 minute.',
        'stop a', 'backup a before-restart', 'start a', 'ready a',
    ]);
});

test('a schedule never starts a server the owner stopped', async () => {
    const { upkeep, calls, setClock } = setup([{ id: 'a', name: 'A', upkeep: { restartAt: '05:00', backupEveryHours: 1 } }]);
    setClock(at('05:00'));
    await upkeep.tick();
    assert.deepStrictEqual(calls, []);
});

test('a timed backup waits its full interval', async () => {
    const { upkeep, calls, setClock } = setup([{ id: 'a', name: 'A', running: true, upkeep: { backupEveryHours: 2 } }]);
    for (const clock of ['04:00', '05:00', '06:00', '06:30']) { setClock(at(clock)); await upkeep.tick(); }
    assert.strictEqual(calls.filter(call => call.startsWith('backup')).length, 1);
});

test('after a reboot ticked servers start one at a time', async () => {
    const boot = { upkeep: { startAfterBoot: true } };
    const { upkeep, calls } = setup([{ id: 'a', name: 'A', ...boot }, { id: 'b', name: 'B' }, { id: 'c', name: 'C', ...boot }]);
    await upkeep.startAfterBoot();
    assert.deepStrictEqual(calls, ['start a', 'ready a', 'start c', 'ready c']);
});

test('the queue stops when memory is short and says who is waiting', async () => {
    const boot = { upkeep: { startAfterBoot: true }, lastMemoryMB: 16000 };
    const { upkeep, calls } = setup([{ id: 'a', name: 'A', ...boot }, { id: 'c', name: 'C', ...boot }]);
    const result = await upkeep.startAfterBoot();
    assert.deepStrictEqual(calls, []);
    assert.deepStrictEqual(result.waiting, ['A', 'C']);
});

test('servers due at the same time restart one behind another', async () => {
    const daily = { running: true, upkeep: { restartAt: '05:00' } };
    const { upkeep, calls, setClock } = setup([{ id: 'a', name: 'A', ...daily }, { id: 'b', name: 'B', ...daily }]);
    setClock(at('05:00'));
    await upkeep.tick();
    assert.deepStrictEqual(calls.filter(call => !call.startsWith('say')),
        ['stop a', 'backup a before-restart', 'start a', 'ready a', 'stop b', 'backup b before-restart', 'start b', 'ready b']);
});

test('the next scheduled backup is the soonest of the timers and daily restarts', async () => {
    const { upkeep, setClock } = setup([
        { id: 'a', name: 'A', running: true, upkeep: { restartAt: '05:00' } },
        { id: 'b', name: 'B', running: true, upkeep: { backupEveryHours: 6 } },
        { id: 'c', name: 'C', upkeep: { backupEveryHours: 1, restartAt: '04:30' } },
    ]);
    setClock(at('04:00'));
    await upkeep.tick();
    assert.deepStrictEqual(upkeep.nextBackup(), { id: 'a', at: at('05:00').toISOString() });
    setClock(at('05:30'));
    assert.deepStrictEqual(upkeep.nextBackup(), { id: 'b', at: at('10:00').toISOString() }, 'today\'s restart has passed');
});

test('nothing is scheduled when no running server has a schedule', () => {
    assert.strictEqual(setup([{ id: 'a', name: 'A', running: true }]).upkeep.nextBackup(), null);
});

test('a backup that fails during an update leaves running servers running', async () => {
    const { upkeep, calls, running } = setup([{ id: 'a', name: 'A', root: 'R', running: true }],
        { backups: { create: async () => { throw new Error('disk full'); }, list: () => [] } });
    await assert.rejects(upkeep.update('a'), /disk full/);
    assert.ok(running.has('a'));
    assert.ok(!calls.includes('update R'));
});

test('one server failing to start after an update does not keep the others down', async () => {
    const started = [];
    const { upkeep } = setup([{ id: 'a', name: 'A', root: 'R', running: true }, { id: 'b', name: 'B', root: 'R', running: true }], {
        startServer: async server => { if (server.id === 'a') throw new Error('port taken'); started.push(server.id); },
    });
    await assert.rejects(upkeep.update('a'), /"A".*port taken/);
    assert.deepStrictEqual(started, ['b']);
});

test('a later tick waits for the restart already under way', async () => {
    let release;
    const { upkeep, calls, setClock } = setup([
        { id: 'a', name: 'A', running: true, upkeep: { restartAt: '05:00' } },
        { id: 'b', name: 'B', running: true, upkeep: { restartAt: '05:01' } },
    ], { waitReady: server => (server.id === 'a' ? new Promise(done => { release = done; }) : Promise.resolve()) });
    const settle = () => new Promise(done => setImmediate(done));
    setClock(at('05:00'));
    const first = upkeep.tick();
    await settle();
    setClock(at('05:01'));
    const second = upkeep.tick();
    await settle();
    assert.ok(!calls.includes('stop b'), 'b must wait for a');
    release();
    await Promise.all([first, second]);
    assert.ok(calls.includes('start b'));
});

test('asking a game to save waits for it to finish writing', async () => {
    const waited = [];
    const { upkeep, calls } = setup([{ id: 'a', name: 'A', running: true }], { pause: async milliseconds => { waited.push(milliseconds); } });
    await upkeep.askToSave({ id: 'a', name: 'A' });
    assert.deepStrictEqual(calls, ['say a save-all']);
    assert.strictEqual(waited.length, 1);
});
