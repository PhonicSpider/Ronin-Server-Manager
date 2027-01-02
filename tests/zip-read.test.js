'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { openZip } = require('../src/mods/zip-read');
const { makeZip } = require('./helpers-zip');

function zipFile(bytes) {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-zipread-')), 'a.zip');
    fs.writeFileSync(file, bytes);
    return file;
}

test('lists and reads entries', () => {
    const zip = openZip(zipFile(makeZip([['a.txt', 'hello'], ['mods/', ''], ['mods/b.jar', 'jar']])));
    assert.deepStrictEqual(zip.entries.map(entry => [entry.name, entry.isDirectory]), [['a.txt', false], ['mods/', true], ['mods/b.jar', false]]);
    assert.strictEqual(zip.read('a.txt').toString(), 'hello');
    assert.strictEqual(zip.read('missing'), null);
    zip.close();
});

test('refuses a file that is not a zip', () => {
    assert.throws(() => openZip(zipFile(Buffer.from('not a zip at all, just text'))), /not a zip/);
});

test('refuses an entry that unpacks to more than it says', () => {
    const bytes = makeZip([['a.txt', 'x'.repeat(5000)]]);
    // Claim one byte in the central directory.
    bytes.writeUInt32LE(1, bytes.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 24);
    const zip = openZip(zipFile(bytes));
    assert.throws(() => zip.read('a.txt'), /damaged/);
    zip.close();
});

test('refuses a zip that would unpack to far too much', () => {
    const bytes = makeZip([['a', 'x'], ['b', 'y'], ['c', 'z']]);
    for (let at = bytes.indexOf('PK\x01\x02'); at >= 0; at = bytes.indexOf('PK\x01\x02', at + 4)) bytes.writeUInt32LE(0xF0000000, at + 24);
    assert.throws(() => openZip(zipFile(bytes)), /too large/);
});

test('refuses a damaged entry', () => {
    const bytes = makeZip([['a.txt', 'hello hello hello']]);
    bytes.writeUInt32LE(123, bytes.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 16);
    const zip = openZip(zipFile(bytes));
    assert.throws(() => zip.read('a.txt'), /damaged/);
    zip.close();
});
