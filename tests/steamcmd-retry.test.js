'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { installWithRetry } = require('../src/upkeep/steamcmd-retry');

const runs = (...results) => {
    const attempt = () => Promise.resolve(results[attempt.count++]);
    attempt.count = 0;
    return attempt;
};

// A brand new SteamCMD has no app list yet and fails its first install.
test('a first run that has no configuration yet is tried again', async () => {
    const attempt = runs({ code: 8, missingConfig: true }, { code: 0 });
    await installWithRetry(attempt);
    assert.strictEqual(attempt.count, 2);
});

test('a self-update is followed by the real install', async () => {
    const attempt = runs({ code: 7, sawSelfUpdate: true }, { code: 0 });
    await installWithRetry(attempt);
    assert.strictEqual(attempt.count, 2);
});

test('both can happen on one new PC', async () => {
    const attempt = runs({ code: 7, sawSelfUpdate: true }, { code: 8, missingConfig: true }, { code: 0 });
    await installWithRetry(attempt);
    assert.strictEqual(attempt.count, 3);
});

test('other failures are reported at once, and a repeated one does not loop', async () => {
    const other = runs({ code: 5 });
    await assert.rejects(installWithRetry(other), /code 5/);
    assert.strictEqual(other.count, 1);
    const stuck = runs({ code: 8, missingConfig: true }, { code: 8, missingConfig: true }, { code: 0 });
    await assert.rejects(installWithRetry(stuck), /code 8/);
    assert.strictEqual(stuck.count, 2);
});
