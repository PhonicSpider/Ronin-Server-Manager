'use strict';

const test = require('node:test');
const assert = require('node:assert');

const load = () => import('../public/history-data.js');
const at = minutes => new Date(minutes * 60000).toISOString();

test('the line breaks where the server was off, and where a count is unknown', async () => {
    const { runs } = await load();
    const points = [{ at: at(0), players: 1 }, { at: at(8), players: 2 }, { at: at(60), players: 3 }, { at: at(68), players: null }, { at: at(76), players: 4 }];
    assert.deepStrictEqual(runs(points, 480, 'players').map(run => run.map(one => one.value)), [[1, 2], [3], [4]]);
});

test('"off" is marked only for a real gap', async () => {
    const { offSpans } = await load();
    const points = [{ at: at(0) }, { at: at(8) }, { at: at(60) }];
    assert.deepStrictEqual(offSpans(points, 480), [{ from: 8 * 60000, to: 60 * 60000 }]);
});

test('the top of a chart is a round number above the largest value', async () => {
    const { roundTop } = await load();
    assert.deepStrictEqual([0, 3, 15, 41, 130].map(roundTop), [2, 4, 20, 50, 200]);
});

test('durations and sizes read plainly', async () => {
    const { duration, bytes } = await load();
    assert.deepStrictEqual([duration(80100), duration(131), duration(45)], ['22 h 15 m', '2 m 11 s', '45 s']);
    assert.deepStrictEqual([bytes(1932735283), bytes(6291456), bytes(null)], ['1.8 GB', '6 MB', 'unknown']);
});
