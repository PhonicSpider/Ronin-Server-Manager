'use strict';

// The "Ready to play" card only reports a stop nobody asked for.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

test('closes on a stop that was asked for, and reports one that was not', async () => {
    const url = require('url').pathToFileURL(path.join(__dirname, '..', 'public', 'configs', 'quick-setup.js'));
    const { cardAfterStop } = await import(url);
    assert.strictEqual(cardAfterStop({ asked: true }), null);
    assert.strictEqual(cardAfterStop({ asked: false }), 'stopped');
    assert.strictEqual(cardAfterStop({}), 'stopped');
});
