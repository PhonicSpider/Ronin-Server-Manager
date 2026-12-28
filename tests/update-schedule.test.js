'use strict';

// Server Manager looks for its own updates while it stays open.
const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('events');
const { scheduleUpdateChecks, installAndReopen, SIX_HOURS } = require('../update-schedule');

const setup = t => {
    t.mock.timers.enable({ apis: ['setInterval'] });
    const updater = new EventEmitter();
    let checks = 0;
    updater.checkForUpdates = async () => { checks++; throw new Error('offline'); };
    scheduleUpdateChecks(updater);
    return { updater, checks: () => checks, pass: () => t.mock.timers.tick(SIX_HOURS) };
};

test('looks again every six hours, even after a check that failed', t => {
    const { checks, pass } = setup(t);
    assert.strictEqual(checks(), 0, 'startup has its own check');
    pass();
    pass();
    assert.strictEqual(checks(), 2);
});

test('leaves an update that was found or downloaded alone', t => {
    const { updater, checks, pass } = setup(t);
    updater.emit('update-available', {});
    pass();
    updater.emit('update-downloaded', {});
    pass();
    assert.strictEqual(checks(), 0);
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
