'use strict';

const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { download } = require('../src/mods/safe-download');

const body = Buffer.from('a mod');
const sha512 = crypto.createHash('sha512').update(body).digest('hex');
const url = 'https://cdn.modrinth.com/data/x/a.jar';
const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-download-'));
const answer = (bytes, init) => async () => new Response(bytes, init);

test('puts the file in place once its checksum matches', async () => {
    const destination = path.join(folder(), 'mods', 'a.jar');
    await download({ url, destination, sha512, fetch: answer(body) });
    assert.strictEqual(fs.readFileSync(destination, 'utf8'), 'a mod');
});

test('leaves nothing behind when the checksum is wrong or the file is too big', async () => {
    const root = folder();
    const destination = path.join(root, 'a.jar');
    await assert.rejects(download({ url, destination, sha512, fetch: answer('changed') }), /does not match/);
    await assert.rejects(download({ url, destination, sha512, maxBytes: 2, fetch: answer(body) }), /larger than/);
    await assert.rejects(download({ url, destination, fetch: answer('', { status: 500 }) }), /HTTP 500/);
    assert.deepStrictEqual(fs.readdirSync(root), []);
});

test('keeps the old file when the new download fails', async () => {
    const destination = path.join(folder(), 'a.jar');
    fs.writeFileSync(destination, 'old');
    await assert.rejects(download({ url, destination, sha512, fetch: answer('changed') }), /does not match/);
    assert.strictEqual(fs.readFileSync(destination, 'utf8'), 'old');
});

test('refuses other hosts, plain http, and a redirect that leaves the list', async () => {
    const destination = path.join(folder(), 'a.jar');
    const never = async () => { throw new Error('asked'); };
    await assert.rejects(download({ url: 'https://example.com/a.jar', destination, fetch: never }), /not a place/);
    await assert.rejects(download({ url: 'http://cdn.modrinth.com/a.jar', destination, fetch: never }), /not a place/);
    const away = async () => new Response(null, { status: 302, headers: { location: 'https://example.com/a.jar' } });
    await assert.rejects(download({ url, destination, fetch: away }), /not a place/);
});

test('follows a redirect that stays on the list', async () => {
    const destination = path.join(folder(), 'a.jar');
    let calls = 0;
    const fetch = async () => (calls++ === 0
        ? new Response(null, { status: 302, headers: { location: 'https://release-assets.githubusercontent.com/a' } })
        : new Response(body));
    await download({ url: 'https://github.com/o/r/releases/download/v1/a.jar', destination, sha512, fetch });
    assert.strictEqual(calls, 2);
});
