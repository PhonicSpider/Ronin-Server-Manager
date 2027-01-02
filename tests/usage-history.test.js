'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createUsageHistory } = require('../src/servers/usage-history');

const DAY = 86400000;
function setup() {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-'));
    const clock = { now: Date.parse('2026-12-31T12:00:00Z') };
    const make = () => createUsageHistory({ folder, now: () => clock.now, memoryTotalMB: 16000 });
    return { folder, clock, history: make(), make };
}
const minute = (context, sample) => { context.history.sample('a', { cpu: 10, memoryMB: 100, ...sample }); context.clock.now += 60000; };

test('a step holds the most players and the average processor and memory', () => {
    const context = setup();
    minute(context, { players: 2, cpu: 10, memoryMB: 100 });
    minute(context, { players: 5, cpu: 30, memoryMB: 300 });
    const reply = context.history.query('a', '24h');
    assert.strictEqual(reply.step, 480);
    assert.deepStrictEqual(reply.points.map(({ players, cpu, memoryMB }) => ({ players, cpu, memoryMB })), [{ players: 5, cpu: 20, memoryMB: 200 }]);
    assert.strictEqual(reply.peakPlayers, 5);
    assert.strictEqual(reply.secondsRunning, 120);
    assert.strictEqual(reply.memoryTotalMB, 16000);
});

test('a count that could not be read is unknown, never zero', () => {
    const context = setup();
    minute(context, { players: null });
    const reply = context.history.query('a', '24h');
    assert.strictEqual(reply.points[0].players, null);
    assert.strictEqual(reply.peakPlayers, null);
    assert.strictEqual(reply.uniquePlayers, null);
});

test('time played adds up the time each name was seen', () => {
    const context = setup();
    minute(context, { players: 2, names: ['Moss', 'Pike'], seconds: 60 });
    minute(context, { players: 1, names: ['Moss'], seconds: 300 });
    const reply = context.history.query('a', '24h');
    assert.deepStrictEqual(reply.played, [{ name: 'Moss', seconds: 360 }, { name: 'Pike', seconds: 60 }]);
    assert.strictEqual(reply.uniquePlayers, 2);
});

test('events, start-up times and sizes come back with it, and survive a restart', () => {
    const context = setup();
    context.history.event('a', 'crash');
    context.history.started('a', 71);
    context.history.sizes('a', { world: 5, logs: 6, backups: 7, backupCount: 1, folder: 8, free: 9, drive: 'D:' });
    const reply = context.make().query('a', '24h');
    assert.deepStrictEqual(reply.events.map(event => event.kind), ['crash']);
    assert.deepStrictEqual(reply.starts.map(start => start.seconds), [71]);
    assert.strictEqual(reply.sizes.at(-1).world, 5);
});

test('anything older than 30 days is deleted', () => {
    const context = setup();
    minute(context, { players: 1 });
    context.clock.now += 31 * DAY;
    minute(context, { players: 0 });
    assert.strictEqual(context.history.query('a', '30d').secondsRunning, 60);
    assert.strictEqual(fs.readdirSync(path.join(context.folder, 'a')).length, 1);
});

test('clearing removes one server\'s history only', () => {
    const context = setup();
    minute(context, { players: 1 });
    context.history.sample('b', { players: 1, cpu: 1, memoryMB: 1 });
    context.history.clear('a');
    assert.strictEqual(context.history.query('a', '24h').points.length, 0);
    assert.strictEqual(context.history.query('b', '24h').points.length, 1);
});

test('an id that is not a plain name never leaves the history folder', () => {
    const context = setup();
    context.history.sample('../outside', { players: 1, cpu: 1, memoryMB: 1 });
    context.history.clear('..');
    assert.ok(fs.existsSync(context.folder));
    assert.ok(!fs.existsSync(path.join(context.folder, '..', 'outside')));
});

test('a range that does not exist is refused', () => {
    assert.throws(() => setup().history.query('a', '1y'), /range/);
});

test('finding the last size check reads only the newest days', (t) => {
    const context = setup();
    for (let day = 0; day < 20; day += 1) {
        context.history.sizes('a', { world: day });
        context.clock.now += DAY;
    }
    const expected = context.clock.now - DAY;
    minute(context, { players: 0 });
    const reads = t.mock.method(fs, 'readFileSync');
    assert.strictEqual(context.history.lastSizes('a'), expected);
    assert.strictEqual(reads.mock.callCount(), 2);
    assert.strictEqual(context.history.lastSizes('never'), null);
});
