'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { checkedSchedules, savedSchedules, nextRun, dueNow } = require('../schedules');

// 30 December 2026 is a Wednesday.
const at = (clock, day = 30) => new Date(2026, 11, day, ...clock.split(':').map(Number));
const daily = { what: 'restart', repeat: 'daily', time: '05:00', warnings: [1, 10] };

test('a schedule gets an id and its warnings are sorted largest first', () => {
    const [one] = checkedSchedules([daily], at('04:00'));
    assert.ok(one.id);
    assert.deepStrictEqual(one.warnings, [10, 1]);
    assert.deepStrictEqual(checkedSchedules([one], at('04:00')), [one]);
});

test('a backup has no warnings', () => {
    const [one] = checkedSchedules([{ ...daily, what: 'backup' }], at('04:00'));
    assert.deepStrictEqual(one.warnings, []);
});

test('bad schedules are refused', () => {
    for (const bad of [
        { ...daily, what: 'format' }, { ...daily, repeat: 'hourly' }, { ...daily, time: '24:00' },
        { ...daily, repeat: 'weekdays', days: [] }, { ...daily, repeat: 'weekdays', days: [7] },
        { ...daily, repeat: 'once', date: '2026-02-30' }, { ...daily, repeat: 'once', date: '2026-12-29' },
        { ...daily, warnings: [0] }, { ...daily, warnings: [1441] }, { ...daily, warnings: Array.from({ length: 11 }, (_, i) => i + 1) },
        null,
    ]) assert.throws(() => checkedSchedules([bad], at('04:00')), JSON.stringify(bad));
    assert.throws(() => checkedSchedules(Array(21).fill(daily), at('04:00')), /20/);
    assert.throws(() => checkedSchedules('no', at('04:00')));
});

test('a damaged saved entry is dropped, the rest are kept', () => {
    const [good] = checkedSchedules([daily], at('04:00'));
    assert.deepStrictEqual(savedSchedules({ schedules: [good, { what: 'x' }, null] }), [good]);
    assert.deepStrictEqual(savedSchedules({}), []);
});

test('the next run of each kind', () => {
    assert.deepStrictEqual(nextRun(daily, at('04:00')), at('05:00'));
    assert.deepStrictEqual(nextRun(daily, at('06:00')), at('05:00', 31));
    assert.deepStrictEqual(nextRun({ ...daily, repeat: 'weekdays', days: [1] }, at('04:00')), new Date(2027, 0, 4, 5, 0));
    assert.deepStrictEqual(nextRun({ ...daily, repeat: 'once', date: '2026-12-31' }, at('04:00')), at('05:00', 31));
    assert.strictEqual(nextRun({ ...daily, repeat: 'once', date: '2026-12-30' }, at('06:00')), null);
});

test('due only in its own two minutes, so a missed time is skipped', () => {
    assert.deepStrictEqual(dueNow(daily, at('05:01')), at('05:00'));
    assert.strictEqual(dueNow(daily, at('04:59')), null);
    assert.strictEqual(dueNow(daily, at('05:02')), null);
});

test('a time skipped by daylight saving runs when the clock moves on', () => {
    const before = process.env.TZ;
    process.env.TZ = 'America/Chicago';
    try {
        const run = nextRun({ ...daily, time: '02:30' }, new Date(2027, 2, 14, 0, 0));
        assert.strictEqual(`${run.getDate()} ${run.getHours()}:${run.getMinutes()}`, '14 3:0');
    } finally {
        if (before === undefined) delete process.env.TZ; else process.env.TZ = before;
    }
});
