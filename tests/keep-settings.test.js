'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { keepSettings } = require('../src/upkeep/keep-settings');

function folder() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-keep-'));
    const file = name => path.join(root, name);
    return { root, file, write: (name, text) => fs.writeFileSync(file(name), text), read: name => fs.readFileSync(file(name), 'utf8') };
}

test('an update cannot replace or remove a settings file', async () => {
    const { root, file, write, read } = folder();
    write('serverconfig.txt', 'password=mine');
    write('gone.cfg', 'mine too');
    const kept = await keepSettings({ root, files: [file('serverconfig.txt'), file('gone.cfg')], run: async () => {
        write('serverconfig.txt', '# shipped default');
        fs.rmSync(file('gone.cfg'));
        write('game.exe', 'new build');
    } });
    assert.strictEqual(read('serverconfig.txt'), 'password=mine');
    assert.strictEqual(read('gone.cfg'), 'mine too');
    assert.strictEqual(read('game.exe'), 'new build');
    assert.deepStrictEqual(kept, ['serverconfig.txt', 'gone.cfg']);
});

test('settings come back when the update fails part way', async () => {
    const { root, file, write, read } = folder();
    write('server.cfg', 'mine');
    await assert.rejects(keepSettings({ root, files: [file('server.cfg')], run: async () => {
        write('server.cfg', 'half');
        throw new Error('disk full');
    } }), /disk full/);
    assert.strictEqual(read('server.cfg'), 'mine');
});

test('untouched, missing and outside files are left alone', async () => {
    const { root, file, write, read } = folder();
    const outside = folder();
    write('same.cfg', 'a');
    outside.write('else.cfg', 'before');
    const kept = await keepSettings({ root, files: [file('same.cfg'), file('not-yet.cfg'), outside.file('else.cfg')], run: async () => {
        write('not-yet.cfg', 'shipped');
        outside.write('else.cfg', 'after');
    } });
    assert.deepStrictEqual(kept, []);
    assert.strictEqual(read('not-yet.cfg'), 'shipped');
    assert.strictEqual(outside.read('else.cfg'), 'after');
});

test('one file that cannot be put back does not stop the others', async () => {
    const { root, file, write, read } = folder();
    write('locked.cfg', 'one');
    write('other.cfg', 'two');
    await assert.rejects(keepSettings({ root, files: [file('locked.cfg'), file('other.cfg')], run: async () => {
        write('locked.cfg', 'shipped');
        write('other.cfg', 'shipped');
        fs.chmodSync(file('locked.cfg'), 0o444);
    } }), /locked\.cfg/);
    fs.chmodSync(file('locked.cfg'), 0o666);
    assert.strictEqual(read('other.cfg'), 'two');
});
