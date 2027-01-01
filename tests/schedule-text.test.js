'use strict';

const test = require('node:test');
const assert = require('node:assert');

const load = () => import('../public/schedule-text.js');

test('rows read as in the approved screens', async () => {
    const { rows, title, detail } = await load();
    const [daily, backup, update] = rows('05:00', [
        { id: 'b', what: 'backup', repeat: 'weekdays', days: [1, 4], time: '03:00', warnings: [] },
        { id: 'u', what: 'update', repeat: 'once', date: '2027-01-02', time: '06:00', warnings: [30, 10, 5, 1] },
    ]);
    assert.deepStrictEqual([title(daily), detail(daily)], ['Restart, every day at 05:00', 'Warns 10 and 1 minutes before']);
    assert.deepStrictEqual([title(backup), detail(backup)], ['Backup, Monday and Thursday at 03:00', 'The server keeps running, so no warning']);
    assert.deepStrictEqual([title(update), detail(update)], ['Update, once on Sat 2 Jan at 06:00', 'Warns 30, 10, 5 and 1 minutes before']);
});

test('the daily restart stays the old setting until more than its time changes', async () => {
    const { change } = await load();
    const plain = { what: 'restart', repeat: 'daily', time: '06:00', warnings: [10, 1] };
    assert.deepStrictEqual(change('05:00', [], 'daily', plain), { restartAt: '06:00', schedules: [] });
    assert.deepStrictEqual(change('05:00', [], 'daily', null), { restartAt: '', schedules: [] });
    assert.deepStrictEqual(change('05:00', [], 'daily', { ...plain, warnings: [30] }), { restartAt: '', schedules: [{ ...plain, warnings: [30] }] });
});

test('adding, changing and deleting a schedule', async () => {
    const { change } = await load();
    const a = { id: 'a', what: 'backup', repeat: 'daily', time: '01:00', warnings: [] };
    assert.deepStrictEqual(change('', [], null, { ...a, id: undefined }).schedules.length, 1);
    assert.deepStrictEqual(change('', [a], 'a', { ...a, time: '02:00' }).schedules, [{ ...a, time: '02:00' }]);
    assert.deepStrictEqual(change('05:00', [a], 'a', null), { restartAt: '05:00', schedules: [] });
});

test('a time more than a day away becomes a one-time schedule', async () => {
    const { plan } = await load();
    const now = new Date(2026, 11, 30, 4, 0);
    assert.deepStrictEqual(plan('restart', { minutes: 5 }, [5, 1], now), { countdown: { what: 'restart', minutes: 5, warnings: [5, 1] } });
    assert.deepStrictEqual(plan('restart', { minutes: 0 }, [5], now), { countdown: { what: 'restart', minutes: 0, warnings: [] } });
    assert.deepStrictEqual(plan('update', { date: '2026-12-30', time: '06:00' }, [5], now),
        { countdown: { what: 'update', at: new Date(2026, 11, 30, 6, 0).toISOString(), warnings: [5] } });
    assert.deepStrictEqual(plan('update', { date: '2027-01-02', time: '06:00' }, [5], now),
        { schedule: { what: 'update', repeat: 'once', date: '2027-01-02', time: '06:00', warnings: [5] } });
    assert.throws(() => plan('restart', { date: '2026-12-29', time: '06:00' }, [], now), /passed/);
    assert.throws(() => plan('restart', { minutes: NaN }, [], now), /minutes/);
});

test('messages and commands read as in the approved screens', async () => {
    const { title, detail } = await load();
    const message = { what: 'message', repeat: 'hours', every: 2, text: 'Join our Discord', warnings: [] };
    const command = { what: 'command', repeat: 'daily', time: '06:00', text: 'weather clear', warnings: [] };
    assert.deepStrictEqual([title(message), detail(message)], ['Message every 2 hours', 'Players see: "Join our Discord". Only while the server is running.']);
    assert.deepStrictEqual([title(command), detail(command)], ['Command, every day at 06:00', 'Runs: weather clear. Only while the server is running.']);
    assert.strictEqual(title({ ...message, every: 1 }), 'Message every hour');
});
