'use strict';

// Server Manager looks for its own updates while it stays open.
const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('events');
const { scheduleUpdateChecks, installAndReopen, SIX_HOURS } = require('../src/upkeep/update-schedule');

const setup = t => {
    t.mock.timers.enable({ apis: ['setInterval'] });
    const updater = new EventEmitter();
    const quiet = [];
    let schedule;
    updater.checkForUpdates = async () => { quiet.push(schedule.isQuiet()); throw new Error('offline'); };
    schedule = scheduleUpdateChecks(updater);
    return { updater, schedule, quiet, checks: () => quiet.length, pass: () => t.mock.timers.tick(SIX_HOURS) };
};

test('looks again every six hours, even after a check that failed', t => {
    const { checks, pass } = setup(t);
    assert.strictEqual(checks(), 0, 'startup has its own check');
    pass();
    pass();
    assert.strictEqual(checks(), 2);
});

// A newer release must still be noticed, without resetting the update button.
test('keeps looking quietly after an update was found or downloaded', async t => {
    const { updater, schedule, quiet, pass } = setup(t);
    updater.emit('update-available', {});
    pass();
    await new Promise(resolve => setImmediate(resolve));
    assert.strictEqual(schedule.isQuiet(), false);
    updater.emit('update-downloaded', {});
    pass();
    assert.deepStrictEqual(quiet, [true, true]);
});

test('looks again after a download that failed', t => {
    const { updater, checks, pass } = setup(t);
    updater.emit('update-available', {});
    updater.emit('error', new Error('download failed'));
    pass();
    assert.strictEqual(checks(), 1);
});

// quitAndInstall(isSilent, isForceRunAfter): no setup wizard, and the app comes back.
test('installs an update without the setup wizard and reopens', () => {
    const calls = [];
    installAndReopen({ quitAndInstall: (...args) => calls.push(args) });
    assert.deepStrictEqual(calls, [[true, true]]);
});
