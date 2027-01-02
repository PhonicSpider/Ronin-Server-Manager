'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { createCountdowns } = require('../src/upkeep/countdowns');

const at = (clock, day = 30) => new Date(2026, 11, day, ...clock.split(':').map(Number));

function setup(servers = [{ id: 'a', name: 'A' }], extra = {}) {
    const calls = [];
    const events = [];
    const state = { clock: at('04:00'), running: new Set(servers.map(server => server.id)), loading: new Set(), busy: null, saved: {} };
    const countdowns = createCountdowns({
        getServers: () => servers,
        isRunning: id => state.running.has(id),
        isLoading: id => state.loading.has(id),
        busy: () => state.busy,
        needsAdmin: async () => false,
        tell: async (server, text) => { calls.push(`say ${server.id} ${text}`); },
        run: async (server, what, scheduled) => { calls.push(`${what} ${server.id}${scheduled ? ' scheduled' : ''}`); },
        raise: (id, code, ends) => events.push(ends ? [id, code, ends] : [id, code]),
        store: { read: () => state.saved, write: value => { state.saved = value; } },
        persist: () => calls.push('persist'),
        log: () => {},
        now: () => state.clock,
        ...extra,
    });
    const tickAt = async (clock, day) => { state.clock = at(clock, day); await countdowns.tick(); };
    return { countdowns, calls, events, state, tickAt, servers };
}

test('a countdown warns at the chosen times and then restarts', async () => {
    const { countdowns, calls, events, tickAt } = setup();
    await countdowns.start('a', { what: 'restart', minutes: 5, warnings: [5, 1], startedBy: 'pc' });
    assert.deepStrictEqual(countdowns.current('a'), { what: 'restart', ends: at('04:05').toISOString(), startedBy: 'pc' });
    await tickAt('04:02');
    await tickAt('04:04');
    await tickAt('04:05');
    assert.deepStrictEqual(calls, ['say a The server restarts in 5 minutes.', 'say a The server restarts in 1 minute.', 'restart a']);
    assert.deepStrictEqual(events, [['a', 'countdown-started', at('04:05').toISOString()]]);
    assert.strictEqual(countdowns.current('a'), null);
});

test('now runs at once, with no countdown', async () => {
    const { countdowns, calls, events } = setup();
    await countdowns.start('a', { what: 'restart', minutes: 0, warnings: [], startedBy: 'pc' });
    await countdowns.settled();
    assert.deepStrictEqual(calls, ['restart a']);
    assert.deepStrictEqual(events, []);
});

test('refusals say why', async () => {
    const { countdowns, state } = setup();
    const start = changes => countdowns.start('a', { what: 'restart', minutes: 5, warnings: [], startedBy: 'pc', ...changes });
    for (const bad of [{ what: 'backup' }, { minutes: -1 }, { minutes: 1441 }, { minutes: 1.5 }, { warnings: [0] },
        { minutes: undefined, at: at('03:00').toISOString() }, { minutes: undefined, at: at('05:00', 31).toISOString() }]) {
        await assert.rejects(start(bad), JSON.stringify(bad));
    }
    state.running.clear();
    await assert.rejects(start(), { reason: 'server_not_running' });
    state.running.add('a');
    await start();
    await assert.rejects(start(), { reason: 'busy' });
    const admin = setup(undefined, { needsAdmin: async () => true });
    await assert.rejects(admin.countdowns.start('a', { what: 'restart', minutes: 5, warnings: [] }), { reason: 'needs_admin' });
});

test('delaying moves the end and repeats the warnings; cancelling stops it', async () => {
    const { countdowns, calls, events, tickAt } = setup();
    await countdowns.start('a', { what: 'update', minutes: 5, warnings: [5, 1], startedBy: 'citadel' });
    await countdowns.delay('a', 10);
    await tickAt('04:10');
    await countdowns.cancel('a');
    await tickAt('04:15');
    assert.deepStrictEqual(calls, ['say a The server updates in 5 minutes.', 'say a The update was delayed by 10 minutes.',
        'say a The server updates in 5 minutes.', 'say a The update was cancelled.']);
    assert.deepStrictEqual(events.map(event => event[1]), ['countdown-started', 'countdown-delayed', 'countdown-cancelled']);
    assert.strictEqual(events[1][2], at('04:15').toISOString());
    await assert.rejects(countdowns.delay('a', 10), /no countdown/i);
});

test('a stop by hand or a crash cancels it', async () => {
    const { countdowns, calls, events, state, tickAt } = setup();
    await countdowns.start('a', { what: 'restart', minutes: 5, warnings: [], startedBy: 'pc' });
    state.running.delete('a');
    countdowns.serverExited('a');
    state.running.add('a');
    await tickAt('04:05');
    assert.deepStrictEqual(calls, []);
    assert.strictEqual(events.at(-1)[1], 'countdown-cancelled');
});

test('a server still loading is waited for', async () => {
    const { countdowns, calls, state, tickAt } = setup();
    await countdowns.start('a', { what: 'restart', minutes: 1, warnings: [] });
    state.loading.add('a');
    await tickAt('04:01');
    await tickAt('05:30');
    assert.deepStrictEqual(calls, []);
    state.loading.clear();
    await tickAt('05:31');
    assert.deepStrictEqual(calls, ['restart a']);
});

test('a busy server is waited for half an hour, then given up', async () => {
    const { countdowns, calls, events, state, tickAt } = setup();
    await countdowns.start('a', { what: 'restart', minutes: 1, warnings: [] });
    state.busy = 'being backed up';
    await tickAt('04:01');
    await tickAt('04:30');
    assert.strictEqual(events.length, 1);
    await tickAt('04:32');
    assert.strictEqual(events.at(-1)[1], 'countdown-failed');
    state.busy = null;
    await tickAt('04:33');
    assert.deepStrictEqual(calls, []);
});

test('an end slept through is skipped, not run late', async () => {
    const { countdowns, calls, events, tickAt } = setup();
    await countdowns.start('a', { what: 'restart', minutes: 5, warnings: [] });
    await tickAt('09:00');
    assert.deepStrictEqual(calls, []);
    assert.strictEqual(events.at(-1)[1], 'countdown-cancelled');
});

test('a countdown lost by closing Server Manager is reported as cancelled', async () => {
    const first = setup();
    await first.countdowns.start('a', { what: 'restart', minutes: 5, warnings: [] });
    const second = setup(undefined, { store: { read: () => first.state.saved, write: () => {} } });
    assert.deepStrictEqual(second.events, [['a', 'countdown-cancelled', at('04:05').toISOString()]]);
});

test('a scheduled restart starts its countdown at the largest warning', async () => {
    const schedules = [{ id: 's', what: 'restart', repeat: 'daily', time: '05:00', warnings: [30, 1] }];
    const { countdowns, calls, events, tickAt } = setup([{ id: 'a', name: 'A', schedules }]);
    await tickAt('04:29');
    assert.strictEqual(countdowns.current('a'), null);
    await tickAt('04:30');
    await tickAt('04:30');
    await tickAt('04:59');
    await tickAt('05:00');
    await tickAt('05:01');
    assert.deepStrictEqual(calls, ['say a The server restarts in 30 minutes.', 'say a The server restarts in 1 minute.', 'restart a scheduled']);
    assert.strictEqual(events.length, 1);
});

test('the old daily restart time still restarts, warning 10 and 1 minutes before', async () => {
    const { calls, tickAt } = setup([{ id: 'a', name: 'A', upkeep: { restartAt: '05:00' } }]);
    await tickAt('04:50');
    await tickAt('04:59');
    await tickAt('05:00');
    assert.deepStrictEqual(calls, ['say a The server restarts in 10 minutes.', 'say a The server restarts in 1 minute.', 'restart a scheduled']);
});

test('a schedule missed while off is skipped, and a one-time one is removed', async () => {
    const schedules = [{ id: 'o', what: 'update', repeat: 'once', date: '2026-12-30', time: '05:00', warnings: [] }];
    const { calls, servers, tickAt } = setup([{ id: 'a', name: 'A', schedules }]);
    await tickAt('08:00');
    assert.deepStrictEqual(servers[0].schedules, []);
    assert.deepStrictEqual(calls, ['persist']);
});

test('a scheduled restart leaves a stopped server alone; a scheduled update does not', async () => {
    const make = what => ({ id: what, what, repeat: 'daily', time: '05:00', warnings: [] });
    const { countdowns, calls, state, tickAt } = setup([{ id: 'a', name: 'A', schedules: [make('restart')] }, { id: 'b', name: 'B', schedules: [make('update')] }]);
    state.running.clear();
    await tickAt('05:00');
    await countdowns.settled();
    assert.deepStrictEqual(calls, ['update b scheduled']);
});

test('jobs due at the same time run one behind another', async () => {
    let release;
    const started = [];
    const restartAt = { restartAt: '05:00' };
    const { countdowns, tickAt } = setup([{ id: 'a', name: 'A', upkeep: restartAt }, { id: 'b', name: 'B', upkeep: restartAt }], {
        run: server => { started.push(server.id); return server.id === 'a' ? new Promise(done => { release = done; }) : Promise.resolve(); },
    });
    await tickAt('05:00');
    await new Promise(done => setImmediate(done));
    assert.deepStrictEqual(started, ['a']);
    release();
    await countdowns.settled();
    assert.deepStrictEqual(started, ['a', 'b']);
});

test('an update countdown waits while another game is being installed, a restart does not', async () => {
    let installing = true;
    const { countdowns, calls, tickAt } = setup([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], {
        busy: (id, what) => (what === 'update' && installing ? 'installing' : null),
    });
    await countdowns.start('a', { what: 'update', minutes: 1 });
    await countdowns.start('b', { what: 'restart', minutes: 1 });
    await tickAt('04:01');
    await countdowns.settled();
    assert.deepStrictEqual(calls.filter(call => !call.startsWith('say')), ['restart b']);
    installing = false;
    await tickAt('04:02');
    await countdowns.settled();
    assert.ok(calls.includes('update a'));
});

test('a scheduled message or command never starts a countdown', async () => {
    const schedules = [{ id: 'm', what: 'message', repeat: 'daily', time: '05:00', text: 'Hi' }, { id: 'c', what: 'command', repeat: 'once', date: '2026-12-30', time: '05:00', text: 'weather clear' }];
    const servers = [{ id: 'a', name: 'A', schedules: [...schedules] }];
    const { calls, events, tickAt, countdowns } = setup(servers);
    await tickAt('05:00');
    await countdowns.settled();
    assert.deepStrictEqual([calls, events, servers[0].schedules.length], [[], [], 2]);
});
