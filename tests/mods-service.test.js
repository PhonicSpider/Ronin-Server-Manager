'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createModsService } = require('../src/mods/mods-service');

function service({ running = false, type = 'unturned', failWrite = null } = {}) {
    const calls = { writes: [], saved: [] };
    const server = { id: 7, name: 'U', type, args: '+InternetServer/RSM', workingDir: 'C:\\S' };
    const mods = createModsService({
        findServer: id => (id === 7 ? server : undefined),
        isRunning: () => running,
        readFile: () => null,
        writeFile: (path, content) => (failWrite ? { success: false, error: failWrite } : (calls.writes.push({ path, content }), { success: true })),
        saveArgs: (target, args) => calls.saved.push(args),
        dirs: () => ({ documents: 'C:\\D', home: 'C:\\H' }),
    });
    return { mods, calls, server };
}
const add = { id: 7, action: 'add', source: 'steam', modId: undefined, mod: '1753134636' };

test('lists what a server has and which IDs its game takes', async () => {
    const answer = await service().mods.list({ id: 7 });
    assert.strictEqual(answer.success, true);
    assert.deepStrictEqual(answer.sources.map(source => source.id), ['steam']);
    assert.deepStrictEqual(answer.mods, []);
});

test('a game without mod IDs answers with no sources', async () => {
    assert.strictEqual((await service({ type: 'terraria' }).mods.list({ id: 7 })).sources, null);
});

test('adding writes the file and answers the new list', async () => {
    const { mods, calls } = service();
    const answer = await mods.change(add);
    assert.strictEqual(answer.success, true);
    assert.match(calls.writes[0].path, /WorkshopDownloadConfig\.json$/);
});

test('nothing is written while the server runs', async () => {
    const { mods, calls } = service({ running: true });
    const answer = await mods.change(add);
    assert.match(answer.error, /Stop the server/);
    assert.strictEqual(calls.writes.length, 0);
});

test('a failed write is reported, and the start line is saved only for games that use it', async () => {
    assert.match((await service({ failWrite: 'Access denied' }).mods.change(add)).error, /Access denied/);
    const ark = service({ type: 'ark-survival-ascended' });
    await ark.mods.change({ id: 7, action: 'add', source: 'curseforge', mod: '928793' });
    assert.deepStrictEqual(ark.calls.saved, ['+InternetServer/RSM -mods=928793']);
});
