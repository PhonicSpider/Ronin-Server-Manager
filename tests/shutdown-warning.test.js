'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const load = () => import('../public/shutdown-warning.js');
const registry = async () => (await import('../public/configs/index.js')).ServerTypeRegistry;

test('a game marked slow to shut down gets the approved words', async () => {
    const { shutdownWarning } = await load();
    assert.deepStrictEqual(shutdownWarning((await registry())['space-engineers']), {
        line: 'Shutting down can take about a minute.',
        box: 'Space Engineers can take about a minute to shut down, so a restart takes that much longer.',
    });
});

test('no other game is warned about, nor a custom one', async () => {
    const { shutdownWarning } = await load();
    const warned = Object.entries(await registry()).filter(([, game]) => shutdownWarning(game)).map(([slug]) => slug);
    assert.deepStrictEqual(warned, ['space-engineers']);
    assert.strictEqual(shutdownWarning(undefined), null);
});

test('the page has a place for each of the three warnings', () => {
    const page = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
    for (const id of ['shutdown-hint', 'countdown-slow', 'schedule-slow']) {
        assert.match(page, new RegExp(`id="${id}"[^>]* hidden`), id);
    }
});
