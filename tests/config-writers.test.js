'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');

const load = () => import(pathToFileURL(path.join(__dirname, '..', 'public', 'configs', 'config-writers.js')).href);

test('setArg replaces in place, appends when absent, and writes $& literally', async () => {
    const { setArg, readArg } = await load();
    assert.strictEqual(setArg('-name "Old" -port 2456', '-name ', '$& New', { quoted: true }), '-name "$& New" -port 2456');
    assert.strictEqual(setArg('-port 2456', '-world ', 'Midgard', { quoted: true }), '-port 2456 -world "Midgard"');
    assert.strictEqual(setArg('', '-port ', 2466), '-port 2466');
    assert.strictEqual(readArg('-name "Old" -port 2456', '-name '), 'Old');
    assert.strictEqual(readArg('-port 2456', '-name '), null);
});

test('Palworld: only the given settings change', async () => {
    const { setPalworldOptions } = await load();
    const before = '[/Script/Pal.PalGameWorldSettings]\r\nOptionSettings=(ExpRate=2.500000,ServerName="Old, (one)",CrossplayPlatforms=(Steam,Xbox),ServerPlayerMaxNum=32,RESTAPIEnabled=False)\r\n';
    const after = setPalworldOptions(before, { ServerName: 'New $&', ServerPlayerMaxNum: 8, RESTAPIEnabled: 'True' }, ['ServerName']);
    assert.strictEqual(after, before.replace('"Old, (one)"', () => '"New $&"').replace('MaxNum=32', 'MaxNum=8').replace('Enabled=False', 'Enabled=True'));
});

test('Palworld: a missing setting is added, a file without the settings line gives null', async () => {
    const { setPalworldOptions, readPalworldOption } = await load();
    const added = setPalworldOptions('OptionSettings=(ExpRate=1.000000)\n', { AdminPassword: 'abc' }, ['AdminPassword']);
    assert.strictEqual(added, 'OptionSettings=(ExpRate=1.000000,AdminPassword="abc")\n');
    assert.strictEqual(readPalworldOption(added, 'AdminPassword'), 'abc');
    assert.strictEqual(readPalworldOption(added, 'ServerName'), null);
    assert.strictEqual(setPalworldOptions('; sample only', { ServerName: 'x' }, ['ServerName']), null);
});
