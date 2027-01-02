'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createUsage, createPortalUsage } = require('../src/servers/usage-main');
const { folderBytes } = require('../src/servers/usage-sizes');
const { createLoadingTracker } = require('../src/servers/server-loading');

function setup({ consoleGame = false } = {}) {
    const written = [];
    const asked = [];
    const clock = { now: 0 };
    let measured = null;
    const history = {
        sample: (id, sample) => written.push(['sample', id, sample]),
        started: (id, seconds) => written.push(['started', id, seconds]),
        event: (id, kind) => written.push(['event', id, kind]),
        sizes: (id, sizes) => { measured = clock.now; written.push(['sizes', id, sizes]); },
        lastSizes: () => measured,
    };
    const state = { online: null, loading: false };
    const usage = createUsage({
        history, now: () => clock.now,
        getServers: () => [{ id: 'a' }, { id: 'stopped' }],
        stats: () => ({ a: { cpu: 5, ramMB: 200 } }),
        isRunning: id => id === 'a',
        isLoading: () => state.loading,
        players: async () => { asked.push(clock.now); return { players: 1, names: ['Ada'], console: consoleGame }; },
        countOnline: async () => state.online,
        hasLoadedLine: async () => false,
        measure: async () => ({ world: 1 }),
    });
    return { usage, written, asked, clock, state };
}
const samples = context => context.written.filter(entry => entry[0] === 'sample').map(entry => entry[2]);

test('only a running server is sampled', async () => {
    const context = setup();
    await context.usage.tick();
    assert.deepStrictEqual(samples(context), [{ cpu: 5, memoryMB: 200, players: 1, names: ['Ada'], seconds: 60 }]);
});

test('a console game is asked who is on only every five minutes', async () => {
    const context = setup({ consoleGame: true });
    for (let minute = 0; minute < 6; minute++) { context.clock.now = minute * 60000; await context.usage.tick(); }
    assert.deepStrictEqual(context.asked, [0, 300000]);
    assert.strictEqual(samples(context)[0].seconds, 300);
    assert.strictEqual(samples(context)[1].players, null);
});

test('a server still loading is not asked who is on', async () => {
    const context = setup();
    context.state.loading = true;
    await context.usage.tick();
    assert.deepStrictEqual(context.asked, []);
    assert.strictEqual(samples(context)[0].players, null);
});

test('sizes are measured once a day', async () => {
    const context = setup();
    await context.usage.measureDue();
    await context.usage.measureDue();
    context.clock.now = 86400000;
    await context.usage.measureDue();
    assert.strictEqual(context.written.filter(entry => entry[0] === 'sizes' && entry[1] === 'a').length, 2);
});

test('start-up time runs until the server first answers', async () => {
    const context = setup();
    await context.usage.serverStarted({ id: 'a' });
    await context.usage.checkStarting();
    context.clock.now = 70000;
    context.state.online = 0;
    await context.usage.checkStarting();
    await context.usage.checkStarting();
    assert.deepStrictEqual(context.written.filter(entry => entry[0] === 'started'), [['started', 'a', 70]]);
});

test('a game with a loaded line reports how long it took', () => {
    let time = 0;
    const loaded = [];
    const tracker = createLoadingTracker({ now: () => time, onLoaded: (id, seconds) => loaded.push([id, seconds]) });
    tracker.started('a', /ready/);
    time = 42000;
    tracker.output('a', 'server ready');
    assert.deepStrictEqual(loaded, [['a', 42]]);
});

test('a folder is measured with everything in it, and a missing one is nothing', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'size-'));
    fs.mkdirSync(path.join(root, 'in'));
    fs.writeFileSync(path.join(root, 'a'), '123');
    fs.writeFileSync(path.join(root, 'in', 'b'), '12');
    assert.strictEqual(await folderBytes(root), 5);
    assert.strictEqual(await folderBytes(path.join(root, 'none')), 0);
    assert.strictEqual(await folderBytes(path.join(root, 'a')), 3);
});

function portal({ allowed = true } = {}) {
    const done = [];
    const handler = createPortalUsage({
        findServer: id => (id === 'a' ? { id: 'a', name: 'A' } : null),
        history: { query: (id, range) => ({ id, range }), clear: id => done.push(['clear', id]) },
        isAllowed: async () => allowed,
        onCleared: server => done.push(['told', server.name]),
    });
    return { handler, done };
}

test('Citadel reads the history without a switch, and clears it only with upkeep changes allowed', async () => {
    const off = portal({ allowed: false });
    assert.deepStrictEqual(await off.handler.handle('usage-get', { serverId: 'a', range: '24h' }), { id: 'a', range: '24h' });
    await assert.rejects(off.handler.handle('usage-clear', { serverId: 'a' }), { reason: 'switch_off' });
    assert.deepStrictEqual(off.done, []);
    const on = portal();
    assert.deepStrictEqual(await on.handler.handle('usage-clear', { serverId: 'a' }), { cleared: true });
    assert.deepStrictEqual(on.done, [['clear', 'a'], ['told', 'A']]);
});

test('an unknown server or message is refused', async () => {
    const { handler, done } = portal();
    await assert.rejects(handler.handle('usage-clear', { serverId: 'nope' }), /Server not found/);
    await assert.rejects(handler.handle('usage-delete', { serverId: 'a' }), /Unknown request/);
    assert.deepStrictEqual(done, []);
});
