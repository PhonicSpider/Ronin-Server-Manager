'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createRustPlugins, DLL } = require('../src/mods/rust-plugins');

const ZIP = Buffer.from('pretend zip');
const DIGEST = `sha256:${crypto.createHash('sha256').update(ZIP).digest('hex')}`;
const URL_OK = 'https://github.com/OxideMod/Oxide.Rust/releases/download/2.0.1/Oxide.Rust.zip';

function setup({ running = false, asset = {}, picked = [], type = 'rust', others = [], whileDownloading = () => {}, newest = '2.0.1' } = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-rust-'));
    const server = { id: 'r1', type, name: 'R', workingDir: root };
    const calls = { downloads: [], trashed: [], saves: 0, updates: [], records: [], held: [] };
    const all = [server, ...others];
    const live = { running };
    const plugins = createRustPlugins({
        findServer: id => (id === 'r1' ? server : undefined),
        isRunning: () => live.running,
        rootOf: async () => root,
        fetchJson: async () => ({ tag_name: '2.0.1', assets: [{ name: 'Oxide.Rust.zip', browser_download_url: URL_OK, digest: DIGEST, ...asset }] }),
        download: async (url, file) => { calls.downloads.push(url); fs.writeFileSync(file, ZIP); whileDownloading(live); },
        sharing: async () => all,
        hold: async (servers, work) => { calls.held.push(servers.map(one => one.id)); return work(); },
        record: (id, kind, message) => calls.records.push([id, kind, message]),
        unzip: async (zip, folder) => {
            fs.mkdirSync(path.dirname(path.join(folder, DLL)), { recursive: true });
            fs.writeFileSync(path.join(folder, DLL), 'oxide');
        },
        pickFiles: async () => picked,
        trash: async file => { calls.trashed.push(path.basename(file)); fs.rmSync(file); },
        persist: () => { calls.saves += 1; },
        update: async (id, options) => { calls.updates.push([id, options]); },
        tempDir: () => os.tmpdir(),
        checkJson: async () => { if (newest === null) throw new Error('offline'); return { tag_name: newest }; },
    });
    return { plugins, server, root, calls };
}

const pluginFile = (name, content = 'class A {}') => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-pick-'));
    fs.writeFileSync(path.join(folder, name), content);
    return path.join(folder, name);
};

test('adding Oxide unpacks the checked release and remembers it', async () => {
    const { plugins, server, calls } = setup();
    const state = await plugins.addOxide('r1');
    assert.deepStrictEqual(state, { oxide: '2.0.1', running: false, plugins: [] });
    assert.strictEqual(server.oxide, '2.0.1');
    assert.strictEqual(calls.saves, 1);
    assert.deepStrictEqual(calls.downloads, [URL_OK]);
});

test('a download that does not match its digest is not unpacked', async () => {
    const { plugins, server, root } = setup({ asset: { digest: `sha256:${'0'.repeat(64)}` } });
    await assert.rejects(plugins.addOxide('r1'), /did not match/);
    assert.strictEqual(server.oxide, undefined);
    assert.strictEqual(fs.existsSync(path.join(root, DLL)), false);
});

test('a file from anywhere else, or with no digest, is not downloaded', async () => {
    for (const asset of [{ browser_download_url: 'https://example.com/Oxide.Rust.zip' }, { digest: null }, { name: 'Other.zip' }]) {
        const { plugins, calls } = setup({ asset });
        await assert.rejects(plugins.addOxide('r1'), /could not be checked/);
        assert.deepStrictEqual(calls.downloads, []);
    }
});

test('Oxide is not added or removed while the server runs, or to another game', async () => {
    await assert.rejects(setup({ running: true }).plugins.addOxide('r1'), /Stop the server first/);
    await assert.rejects(setup({ running: true }).plugins.removeOxide('r1'), /Stop the server first/);
    await assert.rejects(setup({ type: 'valheim' }).plugins.addOxide('r1'), /only for Rust/);
});

test('plugin files are copied in, listed, and removed to the Recycle Bin', async () => {
    const { plugins, root, calls } = setup({ picked: [pluginFile('Kits.cs')] });
    await plugins.addOxide('r1');
    assert.deepStrictEqual((await plugins.addFiles('r1')).plugins, ['Kits.cs']);
    assert.strictEqual(fs.readFileSync(path.join(root, 'oxide', 'plugins', 'Kits.cs'), 'utf8'), 'class A {}');
    assert.deepStrictEqual((await plugins.remove('r1', 'Kits.cs')).plugins, []);
    assert.deepStrictEqual(calls.trashed, ['Kits.cs']);
});

test('replacing a plugin keeps the old file in the Recycle Bin', async () => {
    const { plugins, calls } = setup({ picked: [pluginFile('Kits.cs')] });
    await plugins.addOxide('r1');
    await plugins.addFiles('r1');
    await plugins.addFiles('r1');
    assert.deepStrictEqual(calls.trashed, ['Kits.cs']);
});

test('only plugin files go in, and a name cannot point elsewhere', async () => {
    const bad = setup({ picked: [pluginFile('run.exe')] });
    await bad.plugins.addOxide('r1');
    await assert.rejects(bad.plugins.addFiles('r1'), /\.cs/);
    for (const name of ['..\\server.cfg', '../a.cs', 'a.dll', '', undefined]) {
        await assert.rejects(bad.plugins.remove('r1', name), /not one of/);
    }
    await assert.rejects(setup({ picked: [pluginFile('Kits.cs')] }).plugins.addFiles('r1'), /Add Oxide first/);
});

test('after an update Oxide is put back, but only on a server that has it', async () => {
    const { plugins, root, calls } = setup();
    const server = { id: 'r1', type: 'rust', name: 'R' };
    await plugins.afterUpdate(root, [server]);
    assert.deepStrictEqual(calls.downloads, []);
    await plugins.afterUpdate(root, [server, { ...server, id: 'r2', oxide: '1.0.0' }]);
    assert.strictEqual(calls.downloads.length, 1);
    assert.strictEqual(fs.existsSync(path.join(root, DLL)), true);
});

test('removing Oxide updates the server with the game files restored, and keeps plugins', async () => {
    const { plugins, server, root, calls } = setup({ picked: [pluginFile('Kits.cs')] });
    await plugins.addOxide('r1');
    await plugins.addFiles('r1');
    await plugins.removeOxide('r1');
    assert.strictEqual(server.oxide, undefined);
    assert.deepStrictEqual(calls.updates, [['r1', { restore: true }]]);
    assert.strictEqual(fs.existsSync(path.join(root, 'oxide', 'plugins', 'Kits.cs')), true);
});

test('Oxide is added with every server on those files held', async () => {
    const other = { id: 'r2', type: 'rust', name: 'S' };
    const { plugins, calls, server } = setup({ others: [other] });
    await plugins.addOxide('r1');
    assert.deepStrictEqual(calls.held, [['r1', 'r2']]);
    assert.deepStrictEqual([server.oxide, other.oxide], ['2.0.1', '2.0.1']);
});

test('a server started during the download leaves the files alone', async () => {
    const { plugins, root, server } = setup({ whileDownloading: live => { live.running = true; } });
    await assert.rejects(plugins.addOxide('r1'), /Stop the server first/);
    assert.strictEqual(fs.existsSync(path.join(root, DLL)), false);
    assert.strictEqual(server.oxide, undefined);
});

test('removing Oxide takes it from every server on those files, or from none', async () => {
    const other = { id: 'r2', type: 'rust', name: 'S', oxide: '2.0.1' };
    const { plugins, server } = setup({ others: [other] });
    server.oxide = '2.0.1';
    await plugins.removeOxide('r1');
    assert.deepStrictEqual([server.oxide, other.oxide], [undefined, undefined]);
});

test('what is added and removed goes in the server history', async () => {
    const { plugins, calls } = setup({ picked: [pluginFile('Kits.cs')] });
    await plugins.addOxide('r1');
    await plugins.addFiles('r1');
    await plugins.remove('r1', 'Kits.cs');
    await plugins.removeOxide('r1');
    assert.deepStrictEqual(calls.records.map(([, kind, message]) => [kind, message]), [
        ['plugin-added', 'added Oxide 2.0.1.'], ['plugin-added', 'added the plugin Kits.cs.'],
        ['plugin-removed', 'removed the plugin Kits.cs.'], ['plugin-removed', 'removed Oxide.'],
    ]);
});

test('a newer Oxide is reported once Oxide is there', async () => {
    for (const [newest, expected] of [['2.0.2', { update: '2.0.2', failed: false }], ['2.0.1', { update: null, failed: false }], [null, { update: null, failed: true }]]) {
        const { plugins } = setup({ newest });
        assert.deepStrictEqual(await plugins.check('r1'), { update: null, failed: false });
        await plugins.addOxide('r1');
        assert.deepStrictEqual(await plugins.check('r1'), expected);
    }
});
