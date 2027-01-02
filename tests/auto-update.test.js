'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { createAutoUpdate, checkedChoice } = require('../src/system/auto-update');

const MINUTE = 60_000;

function setup(servers, extra = {}) {
    const calls = [];
    const state = {
        time: 0, running: new Set(servers.map(server => server.id)), empty: new Set(), busy: new Set(),
        counting: new Set(), loading: new Set(), updates: Object.fromEntries(servers.map(server => [server.id, { installed: '1', latest: '2' }])),
    };
    const auto = createAutoUpdate({
        getServers: () => servers,
        getUpdates: () => state.updates,
        rootOf: async server => server.root || server.id,
        isRunning: id => state.running.has(id),
        isLoading: id => state.loading.has(id),
        busy: id => (state.busy.has(id) ? 'being backed up' : null),
        canTellEmpty: async server => server.counts !== false,
        nobodyOn: async id => { calls.push(`count ${id}`); return state.empty.has(id); },
        update: async id => { calls.push(`update ${id}`); },
        countdowns: {
            current: id => (state.counting.has(id) ? { what: 'restart' } : null),
            start: async (id, options) => { calls.push(['countdown', id, options]); state.counting.add(id); },
        },
        persist: () => calls.push('persist'),
        record: (id, code) => calls.push(`record ${id} ${code}`),
        log: () => {},
        now: () => state.time,
        ...extra,
    });
    const tickAt = async minutes => { state.time = minutes * MINUTE; await auto.tick(); };
    const done = () => calls.filter(call => call !== 'persist' && !String(call).startsWith('count '));
    return { auto, calls, state, tickAt, done };
}

const server = (id, mode, extra = {}) => ({ id, name: id.toUpperCase(), autoUpdate: { mode, minutes: 15 }, ...extra });

test('left on "tell me", nothing is updated', async () => {
    const one = server('a', 'off');
    const { calls, tickAt } = setup([one, { id: 'b', name: 'B' }]);
    await tickAt(0);
    await tickAt(10);
    assert.deepStrictEqual(calls, []);
});

test('an empty server is updated after being seen empty twice, 5 minutes apart, and once more', async () => {
    const { calls, state, tickAt, done } = setup([server('a', 'empty')]);
    state.empty.add('a');
    await tickAt(0);
    await tickAt(1);
    assert.deepStrictEqual(done(), []);
    assert.deepStrictEqual(calls.filter(call => call === 'count a').length, 1, 'not asked again until 5 minutes are up');
    await tickAt(5);
    assert.deepStrictEqual(done(), ['update a']);
    assert.strictEqual(calls.filter(call => call === 'count a').length, 3, 'read once more just before stopping');
});

test('someone joining starts the 5 minutes again', async () => {
    const { state, tickAt, done } = setup([server('a', 'empty')]);
    state.empty.add('a');
    await tickAt(0);
    state.empty.clear();
    await tickAt(5);
    state.empty.add('a');
    await tickAt(10);
    assert.deepStrictEqual(done(), []);
    await tickAt(15);
    assert.deepStrictEqual(done(), ['update a']);
});

test('a count that cannot be read never counts as empty', async () => {
    const { tickAt, done } = setup([server('a', 'empty')], { nobodyOn: async () => { throw new Error('no answer'); } });
    await tickAt(0);
    await tickAt(5);
    await tickAt(10);
    assert.deepStrictEqual(done(), []);
});

test('a game that cannot say who is on is never updated for being empty', async () => {
    const { state, tickAt, done } = setup([server('a', 'empty', { counts: false })]);
    state.empty.add('a');
    await tickAt(0);
    await tickAt(5);
    assert.deepStrictEqual(done(), []);
});

test('a stopped server is updated right away, in either choice', async () => {
    for (const mode of ['empty', 'countdown']) {
        const { state, tickAt, done } = setup([server('a', mode)]);
        state.running.clear();
        await tickAt(0);
        assert.deepStrictEqual(done(), ['update a'], mode);
    }
});

test('a countdown warns players and happens once for a version', async () => {
    const { state, tickAt, done } = setup([server('a', 'countdown')]);
    await tickAt(0);
    state.counting.clear(); // cancelled by someone
    await tickAt(10);
    assert.deepStrictEqual(done(), [['countdown', 'a', { what: 'update', minutes: 15, warnings: [10, 5, 1], startedBy: 'pc' }]]);
    state.updates.a.latest = '3';
    await tickAt(20);
    assert.strictEqual(done().length, 2, 'a newer version gets its own try');
});

test('a failed update is not tried again for the same version', async () => {
    const one = server('a', 'countdown');
    let tries = 0;
    const { state, tickAt } = setup([one], { update: async () => { tries++; throw new Error('download failed'); } });
    state.running.clear();
    await tickAt(0);
    await tickAt(10);
    assert.strictEqual(tries, 1);
    assert.strictEqual(one.autoUpdate.tried, '2');
});

test('nothing starts while a server is busy, loading or already counting down', async () => {
    for (const which of ['busy', 'loading', 'counting']) {
        const { state, tickAt, done } = setup([server('a', 'countdown')]);
        state[which].add('a');
        await tickAt(0);
        assert.deepStrictEqual(done(), [], which);
        state[which].clear();
        await tickAt(1);
        assert.strictEqual(done().length, 1, `${which}: tried once it is over`);
    }
});

test('a countdown that is refused is recorded as a failed update', async () => {
    const { tickAt, done } = setup([server('a', 'countdown')], {
        countdowns: { current: () => null, start: async () => { throw Object.assign(new Error('needs Administrator'), { reason: 'needs_admin' }); } },
    });
    await tickAt(0);
    await tickAt(1);
    assert.deepStrictEqual(done(), ['record a update-failed']);
});

test('servers sharing one install update only if every one allows it and all are empty', async () => {
    const shared = (id, mode) => server(id, mode, { root: 'C:\\game' });
    const refused = setup([shared('a', 'countdown'), shared('b', 'off')]);
    await refused.tickAt(0);
    assert.deepStrictEqual(refused.done(), []);

    const both = setup([shared('a', 'empty'), shared('b', 'countdown')]);
    both.state.empty.add('a');
    await both.tickAt(0);
    await both.tickAt(5);
    assert.deepStrictEqual(both.done(), [], 'b has players');
    both.state.empty.add('b');
    await both.tickAt(10);
    await both.tickAt(15);
    assert.deepStrictEqual(both.done(), ['update a'], 'one update covers both');
});

test('the choice is checked before it is saved', () => {
    assert.deepStrictEqual(checkedChoice('countdown', 30), { mode: 'countdown', minutes: 30 });
    assert.deepStrictEqual(checkedChoice('off'), { mode: 'off', minutes: 15 });
    for (const bad of [['on', 15], ['countdown', 0], ['countdown', 1441], ['countdown', 2.5], ['countdown', '15']]) {
        assert.throws(() => checkedChoice(...bad), JSON.stringify(bad));
    }
});

test('an install or another job in between does not restart the 5 minutes', async () => {
    const { state, tickAt, done } = setup([server('a', 'empty')]);
    state.empty.add('a');
    await tickAt(0);
    state.busy.add('a'); // another game is being installed, or a backup is running
    await tickAt(2);
    state.busy.clear();
    await tickAt(5);
    assert.deepStrictEqual(done(), ['update a']);
});

test('a refusal because something else was busy does not use up the version', async () => {
    let refuse = true;
    const one = server('a', 'empty');
    let asked = 0;
    const { state, tickAt } = setup([one], {
        update: async () => { asked += 1; if (refuse) throw Object.assign(new Error('busy'), { reason: 'busy' }); },
    });
    state.running.clear();
    await tickAt(0);
    assert.strictEqual(asked, 1);
    assert.strictEqual(one.autoUpdate.tried, undefined);
    refuse = false;
    await tickAt(1);
    assert.strictEqual(asked, 2);
    assert.ok(one.autoUpdate.tried);
});
