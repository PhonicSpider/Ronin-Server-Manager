'use strict';

// A game that is still loading cannot save, so a shutdown is asked about first.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { createLoadingTracker, confirmStopQuestion } = require('../src/servers/server-loading');

const LOADED = /advertising for join/;

test('a server is loading until its loaded line appears', () => {
    const loading = createLoadingTracker();
    loading.started('a', LOADED);
    loading.output('a', 'Server: "x" has successfully started!\n');
    assert.strictEqual(loading.isLoading('a'), true);
    loading.output('a', 'Server has completed startup and is now advertising for join.\n');
    assert.strictEqual(loading.isLoading('a'), false);
});

test('a game with no loaded line, and a server that stopped, are never loading', () => {
    const loading = createLoadingTracker();
    loading.started('a', undefined);
    assert.strictEqual(loading.isLoading('a'), false);
    loading.started('b', LOADED);
    loading.ended('b');
    assert.strictEqual(loading.isLoading('b'), false);
});

test('a loaded line that is never seen stops counting after 15 minutes', () => {
    let time = 0;
    const loading = createLoadingTracker({ now: () => time });
    loading.started('a', LOADED);
    time = 14 * 60000;
    assert.strictEqual(loading.isLoading('a'), true);
    time = 16 * 60000;
    assert.strictEqual(loading.isLoading('a'), false);
});

test('the question names what is loading and defaults to Cancel', () => {
    assert.strictEqual(confirmStopQuestion([]), null);
    const question = confirmStopQuestion(['Island', 'Ragnarok']);
    assert.match(question.message, /"Island", "Ragnarok"/);
    assert.match(question.detail, /without saving/);
    assert.deepStrictEqual(question.buttons, ['Cancel', 'Shut down anyway']);
    assert.strictEqual(question.defaultId, 0);
    assert.strictEqual(question.cancelId, 0);
});

test('only ARK: Survival Ascended has a loaded line, and it is not "successfully started"', async () => {
    const url = require('url').pathToFileURL(path.join(__dirname, '..', 'public', 'configs', 'index.js'));
    const { ServerTypeRegistry } = await import(url);
    const withLine = Object.keys(ServerTypeRegistry).filter(slug => ServerTypeRegistry[slug].backend?.loadedText);
    assert.deepStrictEqual(withLine, ['ark-survival-ascended']);
    const ascended = ServerTypeRegistry['ark-survival-ascended'];
    for (const pattern of [ascended.backend.loadedText, ascended.quickSetup.readyText]) {
        assert.match('Server has completed startup and is now advertising for join. (10GB Mem)', pattern);
        assert.doesNotMatch('Server: "Test ARK" has successfully started!', pattern);
    }
});

test('a known reason for not starting is explained once', async () => {
    const url = require('url').pathToFileURL(path.join(__dirname, '..', 'public', 'configs', 'index.js'));
    const { ServerTypeRegistry } = await import(url);
    const failures = ServerTypeRegistry['7-days-to-die'].backend.startFailures;
    const loading = createLoadingTracker();
    loading.started('a', undefined, failures);
    assert.strictEqual(loading.output('a', '2026-12-31T13:04:49 4.548 WRN [EOS] Lockout'), undefined);
    assert.match(loading.output('a', '2026-12-31T13:04:49 4.565 ERR NoLoginTicket: '), /Epic/);
    assert.strictEqual(loading.output('a', 'ERR NoLoginTicket: '), undefined);
    loading.started('a', undefined, failures);
    loading.ended('a');
    assert.strictEqual(loading.output('a', 'ERR NoLoginTicket: '), undefined);
});
