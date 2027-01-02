'use strict';

const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createMods } = require('../src/mods/minecraft-mods');

const hash = text => crypto.createHash('sha512').update(text).digest('hex');
const version = (projectId, number, requires = []) => ({
    projectId, versionId: `${projectId}-${number}`, version: number, friends: 'no', requires,
    file: { name: `${projectId}-${number}.jar`, url: `https://cdn.modrinth.com/${projectId}-${number}.jar`, sha512: hash(`${projectId}-${number}`), size: 1 },
});

// newest: what the store offers now. Installed files are named and filled "<id>-<number>".
function setup({ newest, installed = [], added = installed, marker = { loader: 'fabric', gameVersion: '1.21.1' }, offline = false }) {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-mods-'));
    fs.mkdirSync(path.join(folder, 'mods'));
    for (const name of installed) fs.writeFileSync(path.join(folder, 'mods', `${name}.jar`), name);
    if (marker) fs.writeFileSync(path.join(folder, 'rsm-minecraft.json'), JSON.stringify({ ...marker, added: added.map(name => `${name}.jar`) }));
    const every = Object.values(newest).flatMap(found => [found, ...installed.filter(name => name.startsWith(`${found.projectId}-`))
        .map(name => version(found.projectId, name.slice(found.projectId.length + 1), found.requires))]);
    const mods = createMods({
        catalog: {
            byHashes: async (hashes) => {
                if (offline) throw new Error('Modrinth could not be reached.');
                return Object.fromEntries(every.filter(found => hashes.includes(found.file.sha512)).map(found => [found.file.sha512, found]));
            },
            projects: async ids => ids.map(projectId => ({ projectId, title: projectId.toUpperCase(), icon: 'i' })),
            picture: async () => 'data:image/png;base64,AA==',
            latest: async projectId => newest[projectId] || null,
        },
        download: async ({ url, destination }) => fs.writeFileSync(destination, path.basename(url, '.jar')),
    });
    const files = () => fs.readdirSync(path.join(folder, 'mods')).sort();
    return { mods, folder, files };
}

test('lists mods with their names and pictures, and which ones a person added', async () => {
    const { mods, folder } = setup({ newest: { map: version('map', '2') }, installed: ['map-1', 'homemade'], added: ['map-1'] });
    const listed = await mods.list(folder, { updates: true });
    assert.deepStrictEqual([listed.loader, listed.gameVersion, listed.problem], ['fabric', '1.21.1', null]);
    assert.deepStrictEqual(listed.mods, [
        { file: 'homemade.jar', title: 'homemade', version: null, icon: null, friends: 'unknown', ours: false, projectId: null, update: null },
        { file: 'map-1.jar', title: 'MAP', version: '1', icon: 'data:image/png;base64,AA==', friends: 'no', ours: true, projectId: 'map', update: '2' },
    ]);
});

test('still lists the files when the store cannot be reached', async () => {
    const { mods, folder } = setup({ newest: {}, installed: ['map-1'], offline: true });
    const listed = await mods.list(folder);
    assert.strictEqual(listed.mods[0].title, 'map-1');
    assert.match(listed.problem, /could not be reached/);
});

test('adds a mod together with what it needs, once', async () => {
    const newest = { tool: version('tool', '1', ['lib']), lib: version('lib', '3') };
    const { mods, folder, files } = setup({ newest });
    assert.deepStrictEqual(await mods.plan(folder, 'tool'), { titles: ['TOOL', 'LIB'] });
    await mods.add(folder, 'tool');
    assert.deepStrictEqual(files(), ['lib-3.jar', 'tool-1.jar']);
    assert.deepStrictEqual(await mods.plan(folder, 'tool'), { titles: [] });
});

test('says so when a mod has nothing for this server', async () => {
    const { mods, folder } = setup({ newest: { tool: version('tool', '1', ['gone']) } });
    await assert.rejects(mods.add(folder, 'tool'), /no version for Fabric, Minecraft 1\.21\.1/);
});

test('removes only what Server Manager added, keeps a copy, and warns when another mod needs it', async () => {
    const newest = { tool: version('tool', '1', ['lib']), lib: version('lib', '3') };
    const { mods, folder, files } = setup({ newest, installed: ['tool-1', 'lib-3', 'mine'], added: ['tool-1', 'lib-3'] });
    await assert.rejects(mods.remove(folder, 'mine.jar'), /did not add/);
    await assert.rejects(mods.remove(folder, '../rsm-minecraft.json'), /not in the list/);
    assert.deepStrictEqual(await mods.remove(folder, 'lib-3.jar'), { neededBy: ['TOOL'] });
    assert.ok(files().includes('lib-3.jar'));
    assert.deepStrictEqual(await mods.remove(folder, 'lib-3.jar', { anyway: true }), { neededBy: [] });
    assert.deepStrictEqual(files(), ['mine.jar', 'tool-1.jar']);
    const kept = fs.readdirSync(path.join(folder, 'rsm-mods-backup'));
    assert.deepStrictEqual(fs.readdirSync(path.join(folder, 'rsm-mods-backup', kept[0])), ['lib-3.jar']);
});

test('updates a mod and keeps the old file', async () => {
    const { mods, folder, files } = setup({ newest: { map: version('map', '2') }, installed: ['map-1'] });
    await mods.update(folder, 'map-1.jar');
    assert.deepStrictEqual(files(), ['map-2.jar']);
    await assert.rejects(mods.update(folder, 'map-2.jar'), /newest/);
});

test('never writes over a file a person put there', async () => {
    const { mods, folder } = setup({ newest: { map: version('map', '2') }, installed: ['map-2'], added: [] });
    fs.writeFileSync(path.join(folder, 'mods', 'map-2.jar'), 'changed by hand');
    await assert.rejects(mods.add(folder, 'map'), /already a file named map-2\.jar/);
});

test('works out the loader of a server it did not set up', async () => {
    const { mods, folder } = setup({ newest: {}, marker: null });
    assert.strictEqual((await mods.list(folder)).loader, null);
    await assert.rejects(mods.add(folder, 'map'), /cannot tell/);
    fs.mkdirSync(path.join(folder, 'versions', '1.20.1'), { recursive: true });
    fs.writeFileSync(path.join(folder, 'fabric-server-launch.jar'), '');
    const listed = await mods.list(folder);
    assert.deepStrictEqual([listed.loader, listed.gameVersion], ['fabric', '1.20.1']);
});
