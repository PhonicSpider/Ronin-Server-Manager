'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');

const load = () => import(pathToFileURL(path.join(__dirname, '..', 'public', 'configs', 'settings-files.js')).href);
const nothing = () => '';

test('finds the listed files the way the desktop editor does', async () => {
    const { settingsFiles } = await load();
    assert.deepStrictEqual(settingsFiles({ type: 'palworld', workingDir: 'C:\\P\\' }, { read: nothing }),
        [{ label: 'PalWorldSettings.ini', path: 'C:\\P\\Pal\\Saved\\Config\\WindowsServer\\PalWorldSettings.ini' }]);
    assert.deepStrictEqual(settingsFiles({ type: 'palworld', workingDir: '' }, { read: nothing }), []);
    assert.deepStrictEqual(settingsFiles({ type: 'nothing-known', workingDir: 'C:\\P' }, { read: nothing }), []);
});

test('adds the loaded Space Engineers world\'s own settings', async () => {
    const { settingsFiles } = await load();
    const server = { type: 'space-engineers', workingDir: 'C:\\SE' };
    const world = loaded => file => file === 'C:\\SE\\SpaceEngineers-Dedicated.cfg' ? `<LoadWorld>${loaded}</LoadWorld>` : '';
    for (const loaded of ['C:\\SE\\Saves\\Moon', 'C:\\SE\\Saves\\Moon\\Sandbox.sbc']) {
        assert.strictEqual(settingsFiles(server, { read: world(loaded) })[1].path, 'C:\\SE\\Saves\\Moon\\Sandbox_config.sbc');
    }
    assert.strictEqual(settingsFiles(server, { read: nothing }).length, 1);
});
