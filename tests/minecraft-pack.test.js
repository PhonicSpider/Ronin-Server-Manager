'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { safeRelative, planPack, planServerZip } = require('../src/mods/minecraft-pack');
const { openZip } = require('../src/mods/zip-read');
const { makeZip } = require('./helpers-zip');

function zipOf(entries) {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-pack-')), 'p.zip');
    fs.writeFileSync(file, makeZip(entries));
    return openZip(file);
}

const file = (name, extra) => ({ path: name, hashes: { sha512: 'f'.repeat(128) }, downloads: [`https://cdn.modrinth.com/${name}`], fileSize: 10, ...extra });
const index = (files, dependencies = { minecraft: '1.21.1', neoforge: '21.1.9' }) => JSON.stringify({ formatVersion: 1, name: 'Sky', files, dependencies });

test('refuses names that could leave the server folder or that Windows treats specially', () => {
    for (const bad of ['../a', 'a/../../b', '/a', 'C:/a', 'C:a', '\\\\host\\share', 'a\\..\\..\\b', 'mods/con.jar', 'a./b', 'a /b', '', 'mods/a:b']) {
        assert.throws(() => safeRelative(bad), /not allowed/, bad);
    }
    assert.strictEqual(safeRelative('mods\\a b-1.0+x.jar'), 'mods/a b-1.0+x.jar');
});

test('plans a Modrinth pack, leaving out what only players need', () => {
    const zip = zipOf([
        ['modrinth.index.json', index([file('mods/a.jar'), file('mods/client.jar', { env: { server: 'unsupported' } })])],
        ['overrides/config/a.toml', 'a'], ['overrides/config/b.toml', 'b'], ['server-overrides/config/b.toml', 'server b'], ['client-overrides/options.txt', 'x'],
    ]);
    const plan = planPack(zip);
    assert.deepStrictEqual([plan.name, plan.gameVersion, plan.loader, plan.loaderVersion], ['Sky', '1.21.1', 'neoforge', '21.1.9']);
    assert.deepStrictEqual(plan.downloads, [{ path: 'mods/a.jar', url: 'https://cdn.modrinth.com/mods/a.jar', sha512: 'f'.repeat(128), size: 10 }]);
    assert.strictEqual(plan.skipped, 1);
    assert.deepStrictEqual(plan.copies, [{ path: 'config/a.toml', entry: 'overrides/config/a.toml' }, { path: 'config/b.toml', entry: 'server-overrides/config/b.toml' }]);
});

test('refuses a pack with a bad path, another host, no checksum or a loader it cannot run', () => {
    const plan = (...entries) => () => planPack(zipOf(entries));
    assert.throws(plan(['modrinth.index.json', index([file('../evil.jar')])]), /not allowed/);
    assert.throws(plan(['modrinth.index.json', index([])], ['overrides/../evil', 'x']), /not allowed/);
    assert.throws(plan(['modrinth.index.json', index([file('mods/a.jar', { downloads: ['https://example.com/a.jar'] })])]), /not a place/);
    assert.throws(plan(['modrinth.index.json', index([file('mods/a.jar', { hashes: {} })])]), /checksum/);
    assert.throws(plan(['modrinth.index.json', index([], { minecraft: '1.20.1', forge: '47' })]), /Forge/);
    assert.throws(plan(['modrinth.index.json', index([], { minecraft: '1.20.1', 'quilt-loader': '1' })]), /Quilt/);
    assert.throws(plan(['readme.txt', 'x']), /not a Modrinth pack/);
});

test('reads a server file, with or without a folder around it', () => {
    const neo = planServerZip(zipOf([
        ['Pack/libraries/net/neoforged/neoforge/21.1.9/win_args.txt', 'x'], ['Pack/mods/a.jar', 'a'],
    ]));
    assert.deepStrictEqual([neo.loader, neo.loaderVersion, neo.gameVersion], ['neoforge', '21.1.9', '1.21.1']);
    assert.deepStrictEqual(neo.copies.map(copy => copy.path), ['libraries/net/neoforged/neoforge/21.1.9/win_args.txt', 'mods/a.jar']);

    const installer = planServerZip(zipOf([['neoforge-26.4.1.3-beta-installer.jar', 'x'], ['mods/a.jar', 'a']]));
    assert.deepStrictEqual([installer.loader, installer.loaderVersion, installer.gameVersion, installer.copies.map(copy => copy.path)], ['neoforge', '26.4.1.3-beta', '26.4.1', ['mods/a.jar']]);

    const fabric = planServerZip(zipOf([['fabric-server-launch.jar', 'x'], ['versions/1.20.1/server-1.20.1.jar', 'y']]));
    assert.deepStrictEqual([fabric.loader, fabric.gameVersion], ['fabric', '1.20.1']);
});

test('refuses a server file it cannot start', () => {
    assert.throws(() => planServerZip(zipOf([['forge-1.20.1-47.2.0-installer.jar', 'x']])), /Forge/);
    assert.throws(() => planServerZip(zipOf([['manifest.json', '{}'], ['overrides/a', 'a']])), /server file/);
    assert.throws(() => planServerZip(zipOf([['server.jar', 'x'], ['../a', 'a']])), /not allowed/);
});

test('refuses a loader version that is not a version number', () => {
    for (const dependencies of [{ neoforge: '21.1.9 -javaagent:x' }, { neoforge: '../x' }, { 'fabric-loader': 'a b' }]) {
        const zip = zipOf([['modrinth.index.json', index([], { minecraft: '1.21.1', ...dependencies })]]);
        assert.throws(() => planPack(zip), /loader version/);
    }
    assert.throws(() => planServerZip(zipOf([['libraries/net/neoforged/neoforge/21.1.9 x/win_args.txt', 'x']])), /loader version/);
});

test('does not download the files a pack may not bring', () => {
    const names = ['ops.json', 'Whitelist.json', 'Server.Properties', 'neoforge-21.1.9-installer.jar', 'rsm-minecraft.json', 'mods/a.jar'];
    const plan = planPack(zipOf([['modrinth.index.json', index(names.map(name => file(name)))]]));
    assert.deepStrictEqual(plan.downloads.map(download => download.path), ['mods/a.jar']);
});
