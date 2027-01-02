'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createSourcePlugins, zipNames } = require('../src/mods/source-plugins');

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-src-'));
const write = (root, rel, text = 'x') => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
};
const read = (root, rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const there = (root, rel) => fs.existsSync(path.join(root, rel));

// A zip's central directory, which is all that is read before unpacking.
function zipOf(...names) {
    const entries = names.map(name => {
        const head = Buffer.alloc(46 + Buffer.byteLength(name));
        head.writeUInt32LE(0x02014b50, 0);
        head.writeUInt32LE(10, 24);
        head.writeUInt16LE(Buffer.byteLength(name), 28);
        head.write(name, 46);
        return head;
    });
    const directory = Buffer.concat(entries);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(names.length, 10);
    end.writeUInt32LE(directory.length, 12);
    return Buffer.concat([directory, end]);
}

// What each download unpacks to.
const CONTENT = {
    metamod: ['addons/metamod.vdf', 'addons/metamod/bin/server.dll'],
    sourcemod: ['addons/sourcemod/bin/sourcemod.dll', 'addons/sourcemod/plugins/basebans.smx', 'addons/sourcemod/configs/admins_simple.ini', 'cfg/sourcemod/sourcemod.cfg'],
    counterstrikesharp: ['addons/counterstrikesharp/api/api.dll', 'addons/metamod/counterstrikesharp.vdf'],
};
const GAMEINFO = 'SearchPaths\r\n{\r\n\t\t\tGame_LowViolence\tcsgo_lv\r\n\t\t\tGame\tcsgo\r\n}\r\n';
const FILES = { 'team-fortress-2': ['tf', 'gameinfo.txt'], 'left-4-dead-2': ['left4dead2', 'gameinfo.txt'], 'counter-strike-2': ['game/csgo', 'gameinfo.gi'] };

function setup({ type = 'team-fortress-2', running = false, picked = [], badDigest = false, pluginContent = [], newest = '1.12.0.7', offline = false } = {}) {
    const root = temp();
    const [gameRel, info] = FILES[type];
    const game = path.join(root, gameRel);
    write(game, info, GAMEINFO);
    const server = { id: 's1', type, name: 'S', workingDir: root };
    const calls = { records: [], trashed: [], held: [], downloads: [] };
    const release = (tag, name) => ({
        tag_name: tag, prerelease: false,
        assets: [{ name, browser_download_url: `https://github.com/${name.startsWith('counter') ? 'roflmuffin/CounterStrikeSharp' : name.startsWith('mm') ? 'alliedmodders/metamod-source' : 'alliedmodders/sourcemod'}/releases/download/${tag}/${name}`, digest: `sha256:${badDigest ? '0'.repeat(64) : crypto.createHash('sha256').update(name).digest('hex')}` }],
    });
    const plugins = createSourcePlugins({
        findServer: id => (id === 's1' ? server : undefined),
        isRunning: () => running,
        sharing: async () => [server],
        hold: async (servers, work) => { calls.held.push(servers.map(one => one.id)); return work(); },
        fetchJson: async url => {
            if (url.includes('roflmuffin')) return release('v1.0.381', 'counterstrikesharp-with-runtime-windows-1.0.381.zip');
            if (url.includes('metamod')) return [release('2.0.0.9', 'mmsource-2.0.0-git9-windows.zip'), release('1.12.0.5', 'mmsource-1.12.0-git5-windows.zip')];
            return [{ ...release('1.13.0.1', 'sourcemod-1.13.0-git1-windows.zip'), prerelease: true }, release('1.12.0.7', 'sourcemod-1.12.0-git7-windows.zip')];
        },
        download: async (url, file) => { calls.downloads.push(path.basename(url)); fs.writeFileSync(file, path.basename(url)); },
        unzip: async (zip, folder) => {
            const text = fs.readFileSync(zip);
            const kind = /^mmsource/.test(text) ? 'metamod' : /^sourcemod/.test(text) ? 'sourcemod' : /^counterstrikesharp/.test(text) ? 'counterstrikesharp' : null;
            for (const rel of kind ? CONTENT[kind] : pluginContent) write(folder, rel, 'new');
        },
        pickFiles: async () => picked,
        trash: async file => { calls.trashed.push(path.basename(file)); fs.rmSync(file, { recursive: true }); },
        record: (id, kind, message) => calls.records.push([kind, message]),
        tempDir: () => os.tmpdir(),
        checkJson: async () => { if (offline) throw new Error('offline'); return [release(newest, `sourcemod-${newest}-windows.zip`)]; },
    });
    return { plugins, root, game, calls, server };
}

const pick = (name, content) => { const folder = temp(); fs.writeFileSync(path.join(folder, name), content); return path.join(folder, name); };

test('SourceMod 1.12 and Metamod 1.12 go into the game folder, not the newest test builds', async () => {
    const { plugins, game, calls } = setup();
    const state = await plugins.addLoader('s1');
    assert.deepStrictEqual(calls.downloads, ['mmsource-1.12.0-git5-windows.zip', 'sourcemod-1.12.0-git7-windows.zip']);
    assert.ok(there(game, 'addons/sourcemod/bin/sourcemod.dll') && there(game, 'addons/metamod.vdf'));
    assert.deepStrictEqual(state.loader, { title: 'SourceMod 1.12.0.7', detail: 'with Metamod:Source 1.12' });
    assert.deepStrictEqual(state.plugins, [], 'the ones SourceMod ships are not listed');
    assert.deepStrictEqual(calls.held, [['s1']]);
});

test('nothing is written while the server runs or when a download does not match', async () => {
    for (const options of [{ running: true }, { badDigest: true }]) {
        const { plugins, game } = setup(options);
        await assert.rejects(plugins.addLoader('s1'), /Stop the server first|did not match/);
        assert.strictEqual(there(game, 'addons'), false);
    }
});

test('adding again keeps the owner\'s settings', async () => {
    const { plugins, game } = setup();
    await plugins.addLoader('s1');
    write(game, 'addons/sourcemod/configs/admins_simple.ini', 'mine');
    await plugins.addLoader('s1');
    assert.strictEqual(read(game, 'addons/sourcemod/configs/admins_simple.ini'), 'mine');
});

test('a SourceMod plugin is added, listed and removed', async () => {
    const { plugins, game, calls } = setup({ picked: [pick('vote.smx', 'p')] });
    await assert.rejects(plugins.addFiles('s1'), /Add SourceMod first/);
    await plugins.addLoader('s1');
    const added = await plugins.addFiles('s1');
    assert.deepStrictEqual(added.plugins, [{ name: 'vote.smx', title: 'vote', detail: 'vote.smx' }]);
    await assert.rejects(plugins.remove('s1', 'basebans.smx'), /not one of/);
    await plugins.remove('s1', 'vote.smx');
    assert.deepStrictEqual(calls.trashed, ['vote.smx']);
    assert.strictEqual(there(game, 'addons/sourcemod/plugins/vote.smx'), false);
});

test('removing SourceMod leaves the owner\'s plugins and settings', async () => {
    const { plugins, game } = setup({ picked: [pick('vote.smx', 'p')] });
    await plugins.addLoader('s1');
    await plugins.addFiles('s1');
    const state = await plugins.removeLoader('s1');
    assert.strictEqual(state.loader, null);
    assert.strictEqual(there(game, 'addons/sourcemod/bin/sourcemod.dll'), false);
    assert.strictEqual(there(game, 'addons/metamod.vdf'), false);
    assert.ok(there(game, 'addons/sourcemod/plugins/vote.smx'));
    assert.ok(there(game, 'addons/sourcemod/configs/admins_simple.ini'));
});

test('a changed list of files cannot make removal delete anything else', async () => {
    const { plugins, root, game } = setup();
    await plugins.addLoader('s1');
    write(root, 'keep.txt', 'k');
    const list = JSON.parse(read(game, 'addons/rsm-loader.json'));
    list.files.push('addons/../../keep.txt', 'gameinfo.txt');
    write(game, 'addons/rsm-loader.json', JSON.stringify(list));
    await plugins.removeLoader('s1');
    assert.ok(there(root, 'keep.txt') && there(game, 'gameinfo.txt'));
});

test('Counter-Strike 2 gets its gameinfo line, again after an update, and loses it on removal', async () => {
    const { plugins, root, game } = setup({ type: 'counter-strike-2' });
    await plugins.addLoader('s1');
    const line = /Game_LowViolence\tcsgo_lv\r\n\t\t\tGame\tcsgo\/addons\/metamod\r\n/;
    assert.match(read(game, 'gameinfo.gi'), line);
    write(game, 'gameinfo.gi', GAMEINFO);
    await plugins.afterUpdate(root);
    await plugins.afterUpdate(root);
    assert.strictEqual(read(game, 'gameinfo.gi').match(/addons\/metamod/g).length, 1);
    await plugins.removeLoader('s1');
    assert.strictEqual(read(game, 'gameinfo.gi'), GAMEINFO);
});

test('an update of a server without the loader changes nothing', async () => {
    const { plugins, root, game } = setup({ type: 'counter-strike-2' });
    await plugins.afterUpdate(root);
    assert.strictEqual(read(game, 'gameinfo.gi'), GAMEINFO);
});

test('a Counter-Strike 2 plugin zip becomes its own folder', async () => {
    const zip = zipOf('addons/counterstrikesharp/plugins/MatchZy/MatchZy.dll');
    const { plugins, game, calls } = setup({
        type: 'counter-strike-2', picked: [pick('m.zip', zip)],
        pluginContent: ['addons/counterstrikesharp/plugins/MatchZy/MatchZy.dll', 'addons/counterstrikesharp/plugins/MatchZy/lang/en.json', 'readme.txt'],
    });
    await plugins.addLoader('s1');
    const state = await plugins.addFiles('s1');
    assert.deepStrictEqual(state.plugins, [{ name: 'MatchZy', title: 'MatchZy', detail: 'folder MatchZy' }]);
    assert.ok(there(game, 'addons/counterstrikesharp/plugins/MatchZy/lang/en.json'));
    await plugins.remove('s1', 'MatchZy');
    assert.deepStrictEqual(calls.trashed, ['MatchZy']);
});

test('a zip that is not a plugin, or reaches outside, is refused', async () => {
    for (const [names, error] of [[['readme.txt'], /not laid out as a plugin/], [['../evil.dll'], /outside/], [['C:/evil.dll'], /outside/], [['a\\..\\..\\evil.dll'], /outside/]]) {
        const { plugins } = setup({ type: 'counter-strike-2', picked: [pick('bad.zip', zipOf(...names))], pluginContent: ['readme.txt'] });
        await plugins.addLoader('s1');
        await assert.rejects(plugins.addFiles('s1'), error);
    }
});

test('zip names are read from the directory', () => {
    assert.deepStrictEqual(zipNames(pick('a.zip', zipOf('a/b.dll', 'c'))).map(entry => entry.name), ['a/b.dll', 'c']);
    assert.throws(() => zipNames(pick('n.zip', 'not a zip')), /not a zip/);
});

test('a DLL whose name would point outside its own plugin folder is refused', async () => {
    for (const dll of ['.dll', '..dll', '...dll']) {
        const { plugins, game, calls } = setup({ type: 'counter-strike-2', picked: [pick('bad.zip', zipOf('x'))], pluginContent: [dll] });
        await plugins.addLoader('s1');
        write(game, 'addons/counterstrikesharp/plugins/Mine/Mine.dll');
        await assert.rejects(plugins.addFiles('s1'), /not laid out as a plugin/, dll);
        assert.ok(there(game, 'addons/counterstrikesharp/plugins/Mine/Mine.dll'), dll);
        assert.deepStrictEqual(calls.trashed, [], dll);
    }
});

test('a shared library in a zip is not installed as a plugin', async () => {
    const { plugins } = setup({
        type: 'counter-strike-2', picked: [pick('m.zip', zipOf('x'))],
        pluginContent: ['addons/counterstrikesharp/plugins/Match/Match.dll', 'addons/counterstrikesharp/shared/Api/Api.dll'],
    });
    await plugins.addLoader('s1');
    assert.deepStrictEqual((await plugins.addFiles('s1')).plugins.map(one => one.name), ['Match']);
});

test('an unexpected gameinfo.gi stops the loader before anything is copied', async () => {
    const { plugins, game } = setup({ type: 'counter-strike-2' });
    write(game, 'gameinfo.gi', 'changed by Valve');
    await assert.rejects(plugins.addLoader('s1'), /not laid out as expected/);
    assert.strictEqual(there(game, 'addons'), false);
});

test('an update that moves that line notes it and does not keep the server stopped', async () => {
    const { plugins, root, game, calls } = setup({ type: 'counter-strike-2' });
    await plugins.addLoader('s1');
    write(game, 'gameinfo.gi', 'changed by Valve');
    await plugins.afterUpdate(root, ['s1']);
    assert.match(calls.records.at(-1)[1], /plugins are off/);
});

test('a newer loader is reported, and the same one is not', async () => {
    for (const [options, expected] of [[{ newest: '1.12.0.9' }, { update: '1.12.0.9', failed: false }], [{}, { update: null, failed: false }], [{ offline: true }, { update: null, failed: true }]]) {
        const { plugins } = setup(options);
        assert.deepStrictEqual(await plugins.check('s1'), { update: null, failed: false }, 'nothing installed, nothing to check');
        await plugins.addLoader('s1');
        assert.deepStrictEqual(await plugins.check('s1'), expected);
    }
});

test('updating removes files the old version had and the new one does not', async () => {
    const { plugins, game, calls } = setup();
    await plugins.addLoader('s1');
    write(game, 'addons/sourcemod/extensions/old.dll');
    write(game, 'addons/sourcemod/configs/old.cfg');
    write(game, 'addons/sourcemod/plugins/mine.smx');
    const list = JSON.parse(read(game, 'addons/rsm-loader.json'));
    list.files.push('addons/sourcemod/extensions/old.dll', 'addons/sourcemod/configs/old.cfg');
    write(game, 'addons/rsm-loader.json', JSON.stringify(list));
    await plugins.addLoader('s1');
    assert.strictEqual(there(game, 'addons/sourcemod/extensions/old.dll'), false);
    assert.ok(there(game, 'addons/sourcemod/configs/old.cfg') && there(game, 'addons/sourcemod/plugins/mine.smx'));
    assert.match(calls.records.at(-1)[1], /^updated SourceMod to /);
});
