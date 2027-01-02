'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { keepLines } = require('../src/servers/log-tail');

const STATS = '2026-12-26 01:29:49.129 - Thread:   1 ->  STATISTICS,272235.6,0,0,1';
const CHAT = '2026-12-26 01:29:50.000 - Thread:   1 ->  Player joined';

test('Space Engineers statistics rows are hidden, other lines stay', async () => {
    const { ServerTypeRegistry } = await import('../public/configs/index.js');
    const game = ServerTypeRegistry['space-engineers'];
    assert.strictEqual(keepLines(`${STATS}\r\n\r\n${CHAT}`, {}, game), CHAT);
});

test('a server saved before a filter was added still gets it', () => {
    const saved = { logNoisePatterns: ['analytics'] };
    const game = { backend: { logNoisePatterns: ['statistics,'] } };
    assert.strictEqual(keepLines(`${STATS}\nAnalytics sent\n${CHAT}`, saved, game), CHAT);
});

test('a game with no filters keeps everything', () => {
    assert.strictEqual(keepLines(`${STATS}\n${CHAT}`, {}, undefined), `${STATS}\n${CHAT}`);
});
