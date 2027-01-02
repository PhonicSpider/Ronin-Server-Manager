'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { pickAsset, installRelease, installedRelease } = require('../src/system/release-download');

const url = 'https://github.com/o/r/releases/download/v1/server.zip';
const release = (asset) => ({ tag_name: 'v1', assets: [{ name: 'other.zip' }, asset] });
const bytes = Buffer.from('server files');
const digest = 'sha256:' + crypto.createHash('sha256').update(bytes).digest('hex');
const good = { name: 'server.zip', browser_download_url: url, digest };

test('takes the named file and its published checksum', () => {
    assert.deepStrictEqual(pickAsset(release(good), 'server.zip', 'o/r'), { tag: 'v1', url, sha256: digest.slice(7) });
});

test('refuses a release without the file, without a checksum, or pointing elsewhere', () => {
    assert.throws(() => pickAsset(release(good), 'missing.zip', 'o/r'), /missing\.zip/);
    assert.throws(() => pickAsset(release({ ...good, digest: null }), 'server.zip', 'o/r'), /checksum/);
    assert.throws(() => pickAsset(release({ ...good, browser_download_url: 'https://example.com/server.zip' }), 'server.zip', 'o/r'), /address/);
});

function fakes(contents) {
    const extracted = [];
    return {
        extracted,
        fetchJson: async () => release(good),
        download: async (_url, destination) => fs.writeFileSync(destination, contents),
        // Windows' unpacker refuses any file that does not end in .zip.
        extract: async (archive, folder) => {
            assert.match(archive, /\.zip$/);
            extracted.push([fs.readFileSync(archive, 'utf8'), folder]);
        },
    };
}

test('unpacks a download that matches and removes the archive', async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-release-'));
    const tools = fakes(bytes);
    await installRelease({ repository: 'o/r', asset: 'server.zip', installDir: folder, ...tools });
    assert.deepStrictEqual(tools.extracted, [['server files', folder]]);
    // The version is noted, so a newer release can be offered later.
    assert.deepStrictEqual(fs.readdirSync(folder), ['rsm-release.json']);
    assert.strictEqual(installedRelease(folder), 'v1');
});

test('never unpacks a download that does not match, and removes it', async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-release-'));
    const tools = fakes(Buffer.from('something else'));
    await assert.rejects(installRelease({ repository: 'o/r', asset: 'server.zip', installDir: folder, ...tools }), /checksum/);
    assert.deepStrictEqual(tools.extracted, []);
    assert.deepStrictEqual(fs.readdirSync(folder), []);
});
