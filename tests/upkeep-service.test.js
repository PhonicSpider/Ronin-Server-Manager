'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { createUpkeep, upkeepSettings } = require('../src/upkeep/upkeep-service');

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

test('a restart stops, backs up and starts, and only a scheduled one is recorded', async () => {
    const recorded = [];
    const { upkeep, calls } = setup([{ id: 'a', name: 'A', running: true }], { record: (id, kind) => recorded.push(kind) });
    await upkeep.restart('a');
    assert.deepStrictEqual(calls, ['stop a', 'backup a before-restart', 'start a', 'ready a']);
    assert.ok(!recorded.includes('scheduled-restart'));
    await upkeep.restart('a', { scheduled: true });
    assert.ok(recorded.includes('scheduled-restart'));
});

test('a scheduled backup runs once at its time, on a stopped server too', async () => {
    const schedules = [{ id: 's', what: 'backup', repeat: 'daily', time: '05:00' }];
    const { upkeep, calls, setClock } = setup([{ id: 'a', name: 'A', schedules }]);
    for (const clock of ['04:59', '05:00', '05:01', '08:00']) { setClock(at(clock)); await upkeep.tick(); }
    assert.deepStrictEqual(calls, ['backup a scheduled']);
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

test('the next scheduled backup is the soonest of the timers and daily restarts', async () => {
    const { upkeep, setClock } = setup([
        { id: 'a', name: 'A', running: true, upkeep: { restartAt: '05:00' } },
        { id: 'b', name: 'B', running: true, upkeep: { backupEveryHours: 6 } },
        { id: 'c', name: 'C', upkeep: { backupEveryHours: 1, restartAt: '04:30' } },
        { id: 'd', name: 'D', schedules: [{ id: 's', what: 'backup', repeat: 'once', date: '2026-12-25', time: '12:00' }] },
    ]);
    setClock(at('04:00'));
    await upkeep.tick();
    assert.deepStrictEqual(upkeep.nextBackup(), { id: 'a', at: at('05:00').toISOString() });
    setClock(at('05:30'));
    assert.deepStrictEqual(upkeep.nextBackup(), { id: 'b', at: at('10:00').toISOString() }, 'today\'s restart has passed');
    setClock(at('11:00'));
    assert.deepStrictEqual(upkeep.nextBackup(), { id: 'b', at: at('10:00').toISOString() }, 'the overdue timer is still first');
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

test('asking a game to save waits for it to finish writing', async () => {
    const waited = [];
    const { upkeep, calls } = setup([{ id: 'a', name: 'A', running: true }], { pause: async milliseconds => { waited.push(milliseconds); } });
    await upkeep.askToSave({ id: 'a', name: 'A' });
    assert.deepStrictEqual(calls, ['say a save-all']);
    assert.strictEqual(waited.length, 1);
});

test('a server waiting to start after a reboot is not started while it is being updated', async () => {
    let finish;
    const { upkeep, calls } = setup([{ id: 'a', name: 'A', root: 'R', upkeep: { startAfterBoot: true } }], {
        updateGame: () => new Promise(done => setTimeout(() => { calls.push('update R'); done(); }, 30)),
        pause: () => new Promise(done => setTimeout(done, 5)),
    });
    const updating = upkeep.update('a');
    await new Promise(done => setImmediate(done));
    await upkeep.startAfterBoot();
    await updating;
    assert.deepStrictEqual(calls.filter(call => /^(update|start)/.test(call)), ['update R', 'start a']);
});

test('nothing is stopped while another game is being installed', async () => {
    const taken = () => { throw Object.assign(new Error('Another game is being installed.'), { reason: 'busy' }); };
    const { upkeep, calls, running } = setup([{ id: 'a', name: 'A', root: 'R', running: true }], { claimInstaller: taken });
    await assert.rejects(upkeep.update('a'), error => error.reason === 'busy');
    assert.ok(running.has('a'));
    assert.deepStrictEqual(calls, []);
});

test('the installer is held for the whole update and given back', async () => {
    const held = [];
    const { upkeep, calls } = setup([{ id: 'a', name: 'A', root: 'R', running: true }], {
        claimInstaller: () => { held.push('claim'); calls.push('claim'); return () => calls.push('release'); },
        updateGame: async () => { throw new Error('no disk'); },
    });
    await assert.rejects(upkeep.update('a'), /no disk/);
    assert.strictEqual(calls[0], 'claim');
    assert.strictEqual(calls.at(-1), 'release');
});

test('a server whose update failed part way is not started after a reboot', async () => {
    const { upkeep, calls } = setup([{ id: 'a', name: 'A', root: 'R', upkeep: { startAfterBoot: true } }], {
        updateGame: () => new Promise((done, fail) => setTimeout(() => fail(new Error('disk full')), 30)),
        pause: () => new Promise(done => setTimeout(done, 5)),
    });
    const updating = assert.rejects(upkeep.update('a'), /disk full/);
    await new Promise(done => setImmediate(done));
    await upkeep.startAfterBoot();
    await updating;
    assert.ok(!calls.includes('start a'));
});

const typedServer = (schedules, running = true) => ({ id: 'a', name: 'A', running, schedules });

test('a scheduled message and command run at their time, once, only while running', async () => {
    const server = typedServer([
        { id: 'm', what: 'message', repeat: 'daily', time: '05:00', text: 'Hello all' },
        { id: 'c', what: 'command', repeat: 'daily', time: '05:00', text: 'weather clear' },
    ]);
    const context = setup([server]);
    context.setClock(at('05:00'));
    await context.upkeep.tick();
    await context.upkeep.tick();
    assert.deepStrictEqual(context.calls, ['say a say Hello all', 'say a weather clear']);

    context.calls.length = 0;
    context.running.clear();
    context.setClock(at('05:00', 26));
    await context.upkeep.tick();
    assert.deepStrictEqual(context.calls, []);
});

test('every few hours counts from when the server was seen running', async () => {
    const context = setup([typedServer([{ id: 'm', what: 'message', repeat: 'hours', every: 2, text: 'Hi' }])]);
    for (const [clock, expected] of [['04:00', 0], ['05:59', 0], ['06:00', 1], ['07:00', 1], ['08:00', 2]]) {
        context.setClock(at(clock));
        await context.upkeep.tick();
        assert.strictEqual(context.calls.length, expected, clock);
    }
    context.running.clear();
    await context.upkeep.tick();
    context.running.add('a');
    context.setClock(at('11:00'));
    await context.upkeep.tick();
    assert.strictEqual(context.calls.length, 2, 'the wait starts again after a stop');
});

test('a one-time command is removed after its time, sent or not', async () => {
    let saved = 0;
    const server = typedServer([{ id: 'c', what: 'command', repeat: 'once', date: '2026-12-25', time: '05:00', text: 'weather clear' }]);
    const context = setup([server], { persist: () => { saved += 1; } });
    context.setClock(at('05:00'));
    await context.upkeep.tick();
    assert.deepStrictEqual([context.calls, server.schedules, saved], [['say a weather clear'], [], 1]);
});

test('a message in a game without one is logged, not sent', async () => {
    const lines = [];
    const context = setup([typedServer([{ id: 'm', what: 'message', repeat: 'daily', time: '05:00', text: 'Hi' }])],
        { commandsFor: () => ({}), log: (id, line) => lines.push(line) });
    context.setClock(at('05:00'));
    await context.upkeep.tick();
    assert.deepStrictEqual(context.calls, []);
    assert.match(lines.join(' '), /cannot show messages/);
});

test('a schedule saved while a one-time command is being sent is not lost', async () => {
    const once = { id: 'c', what: 'command', repeat: 'once', date: '2026-12-25', time: '05:00', text: 'weather clear' };
    const added = { id: 'n', what: 'restart', repeat: 'daily', time: '09:00', warnings: [5] };
    const server = typedServer([once]);
    const context = setup([server], { sendCommand: async () => { server.schedules = [once, added]; } });
    context.setClock(at('05:00'));
    await context.upkeep.tick();
    assert.deepStrictEqual(server.schedules.map(one => one.id), ['n']);
});

test('what an update was asked to do reaches the step that changes the files', async () => {
    const seen = [];
    const { upkeep } = setup([{ id: 'a', name: 'A', root: 'R' }], { updatePlan: async () => ({ root: 'R' }), updateGame: async (root, server, options) => { seen.push([root, options.restore, options.sharing.map(one => one.id)]); } });
    await upkeep.update('a', { restore: true });
    assert.deepStrictEqual(seen, [['R', true, ['a']]]);
});

test('work that changes a server\'s files holds it against starts and updates', async () => {
    const server = { id: 'a', name: 'A', root: 'R' };
    const { upkeep } = setup([server], { updatePlan: async () => ({ root: 'R' }) });
    await upkeep.hold([server], async () => {
        assert.strictEqual(upkeep.busy('a'), 'being updated');
        await assert.rejects(upkeep.update('a'), /busy/);
    });
    assert.strictEqual(upkeep.busy('a'), null);
});

test('a scheduled message or command that fails is recorded with the reason', async () => {
    const recorded = [];
    const server = typedServer([
        { id: 'm', what: 'message', repeat: 'daily', time: '05:00', text: 'Hi' },
        { id: 'c', what: 'command', repeat: 'daily', time: '05:00', text: 'weather clear' },
    ]);
    const context = setup([server], {
        record: (id, kind, message) => recorded.push([kind, message]),
        sendCommand: async () => { throw new Error('RCON port is missing or invalid.'); },
    });
    context.setClock(at('05:00'));
    await context.upkeep.tick();
    assert.deepStrictEqual(recorded, [
        ['schedule-failed', 'The scheduled message was not sent: RCON port is missing or invalid.'],
        ['schedule-failed', 'The scheduled command was not sent: RCON port is missing or invalid.'],
    ]);
});
