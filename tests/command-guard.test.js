const test = require('node:test');
const assert = require('node:assert');
const { createCommandGuard } = require('../src/servers/command-guard');

const guard = (over = {}) => createCommandGuard({
    pidFor: () => 100,
    canStop: async () => true,
    isLoading: () => false,
    startBlocked: () => null,
    ...over,
});

test('lets a command through when nothing is in the way', async () => {
    for (const op of ['start', 'stop', 'restart']) assert.strictEqual(await guard()(op, 'a'), null);
});

test('start and restart are refused while files are being swapped', async () => {
    const check = guard({ startBlocked: () => 'being updated' });
    for (const op of ['start', 'restart']) assert.strictEqual((await check(op, 'a')).reason, 'busy');
    assert.strictEqual(await check('stop', 'a'), null);
});

test('stop and restart are refused when the server needs Administrator', async () => {
    const check = guard({ canStop: async () => false });
    for (const op of ['stop', 'restart']) assert.strictEqual((await check(op, 'a')).reason, 'needs_admin');
    assert.strictEqual(await check('start', 'a'), null);
});

test('a loading server is only closed when forced', async () => {
    const check = guard({ isLoading: () => true });
    for (const op of ['stop', 'restart']) {
        assert.strictEqual((await check(op, 'a')).reason, 'server_loading');
        assert.strictEqual(await check(op, 'a', { force: true }), null);
    }
});

test('restarting a server that is off is only a start', async () => {
    const check = guard({ pidFor: () => null, canStop: async () => false, isLoading: () => true });
    assert.strictEqual(await check('restart', 'a'), null);
});
