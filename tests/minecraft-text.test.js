'use strict';

const test = require('node:test');
const assert = require('node:assert');

const load = () => import('../public/minecraft-text.js');

test('words the sizes, downloads and friends lines', async () => {
    const text = await load();
    assert.strictEqual(text.sizeText(640 * 1024 * 1024), '640 MB');
    assert.strictEqual(text.sizeText(1.5 * 1024 ** 3), '1.5 GB');
    assert.strictEqual(text.countText(2100000), '2.1M downloads');
    assert.strictEqual(text.countText(900), '900 downloads');
    const mods = [{ title: 'A', friends: 'yes' }, { title: 'B', friends: 'no' }, { title: 'C', friends: 'unknown' }];
    assert.strictEqual(text.friendsLine(mods), 'Your friends need 1 of these to join. Server Manager cannot tell for 1.');
    assert.strictEqual(text.friendsList(mods), 'A');
    assert.strictEqual(text.friendsLine([{ friends: 'no' }]), 'Your friends need none of these.');
});

test('suggests more memory for a pack only when the PC has plenty', async () => {
    const text = await load();
    assert.strictEqual(text.suggestedMemory('pack', 32), '6');
    assert.strictEqual(text.suggestedMemory('pack', 8), '');
    assert.strictEqual(text.suggestedMemory('plain', 32), '');
});
