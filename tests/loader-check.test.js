'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { cachedFetch, isNewer } = require('../src/mods/loader-check');

test('a version is newer by its numbers, not its spelling', () => {
    assert.ok(isNewer('1.0.381', '1.0.99'));
    assert.ok(isNewer('1.12.0.7300', '1.12.0.7273'));
    assert.ok(!isNewer('2.0.1', '2.0.1'));
    assert.ok(!isNewer('1.0.99', '1.0.381'), 'an older release is not offered');
});

test('an answer is kept for an hour and a failure for five minutes', async () => {
    let time = 0, calls = 0, broken = false;
    const check = cachedFetch(async () => { calls += 1; if (broken) throw new Error('offline'); return calls; }, () => time);
    assert.strictEqual(await check('a'), 1);
    time = 59 * 60000; assert.strictEqual(await check('a'), 1);
    time = 61 * 60000; broken = true;
    await assert.rejects(check('a'), /offline/);
    time += 4 * 60000; await assert.rejects(check('a'), /offline/);
    assert.strictEqual(calls, 2);
    time += 2 * 60000; broken = false; assert.strictEqual(await check('a'), 3);
});
