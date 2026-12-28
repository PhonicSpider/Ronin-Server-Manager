'use strict';

// The sidebar's update button.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');

const load = () => import(pathToFileURL(path.join(__dirname, '..', 'public', 'update-notice.js')).href);

test('stays out of the way until there is an update', async () => {
    const { updateNotice } = await load();
    for (const status of ['checking', 'not-available', 'error', 'idle']) {
        assert.strictEqual(updateNotice(status, {}, false), null, status);
    }
});

test('follows an update from available to ready to install', async () => {
    const { updateNotice } = await load();
    assert.deepStrictEqual(updateNotice('available', { version: '1.12.0' }, false), { label: '⬇ Update to v1.12.0', busy: false });
    assert.deepStrictEqual(updateNotice('downloading', { percent: 40 }, true), { label: 'Downloading… 40%', busy: true });
    assert.deepStrictEqual(updateNotice('downloaded', { version: '1.12.0' }, true), { label: '⟳ Restart to update', busy: false });
});

test('a download that fails says so and can be tried again', async () => {
    const { updateNotice } = await load();
    assert.deepStrictEqual(updateNotice('error', {}, true), { label: 'Update failed. Try again', busy: false });
    assert.deepStrictEqual(updateNotice('checking', {}, true), { label: 'Checking…', busy: true });
});
