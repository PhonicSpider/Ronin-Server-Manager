'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { createPortalUpkeep } = require('../portal-upkeep');

function setup(extra = {}) {
    const calls = [];
    let allowed = true;
    const server = { id: 'a', name: 'A', status: 'Offline' };
    const service = createPortalUpkeep({
        isAllowed: async () => allowed,
        findServer: id => (id === 'a' ? server : undefined),
        describe: async () => ({
            settings: { backupEveryHours: 6, keep: 10, restartAt: '', startAfterBoot: false },
            backups: Array.from({ length: 60 }, (_, i) => ({ name: `${i}.zip`, created: '2026-12-27T00:00:00.000Z', reason: 'manual', bytes: 5, entries: [{ label: 'x' }] })),
            places: [{ path: 'C:\\secret' }], backupFolder: 'C:\\secret',
            updateProblem: '', busy: null, failure: 'could not read C:\\Users\\Bob\\world.sav',
        }),
        save: async (id, settings) => { calls.push(['save', settings]); return { settings }; },
        restore: async (id, name) => { calls.push(`restore ${name}`); return {}; },
        update: async id => { calls.push(`update ${id}`); },
        clean: (id, text) => text.replace(/C:\\\S+/g, 'a folder on this PC'),
        ...extra,
    });
    const ask = (type, body = {}) => service.handle(type, { serverId: 'a', ...body });
    return { ask, calls, server, deny: () => { allowed = false; } };
}

const good = { backupEveryHours: 12, keep: 5, restartAt: '04:30', startAfterBoot: true };

test('reading works without the switch and carries no paths', async () => {
    const { ask, deny } = setup();
    deny();
    const got = await ask('upkeep-get');
    assert.strictEqual(got.backups.length, 50);
    assert.deepStrictEqual(got.backups[0], { name: '0.zip', created: '2026-12-27T00:00:00.000Z', reason: 'manual', sizeBytes: 5 });
    assert.strictEqual(got.canUpdate, true);
    assert.ok(!JSON.stringify(got).includes('C:\\\\'));
});

test('changes need the switch', async () => {
    const { ask, deny, calls } = setup();
    deny();
    for (const type of ['upkeep-save', 'upkeep-restore', 'upkeep-update']) await assert.rejects(ask(type, { settings: good, backup: '0.zip' }), /turned off/);
    assert.deepStrictEqual(calls, []);
});

test('only sensible schedules are saved', async () => {
    const { ask, calls } = setup();
    for (const bad of [{ ...good, keep: 0 }, { ...good, backupEveryHours: 169 }, { ...good, restartAt: '25:00' }, { ...good, startAfterBoot: 'yes' }, null]) {
        await assert.rejects(ask('upkeep-save', { settings: bad }));
    }
    assert.deepStrictEqual(await ask('upkeep-save', { settings: { ...good, extra: 1 } }), { settings: good });
    assert.deepStrictEqual(calls, [['save', good]]);
});

test('restore takes a listed backup of a stopped server only', async () => {
    const { ask, calls, server } = setup();
    await assert.rejects(ask('upkeep-restore', { backup: '..\\x.zip' }), /not one of/);
    server.status = 'Online';
    await assert.rejects(ask('upkeep-restore', { backup: '0.zip' }), /Stop "A" first/);
    server.status = 'Offline';
    assert.deepStrictEqual(await ask('upkeep-restore', { backup: '0.zip' }), { restored: true });
    assert.deepStrictEqual(calls, ['restore 0.zip']);
});

test('an update answers once accepted and refuses when it cannot run', async () => {
    let finish;
    const ok = setup({ update: () => new Promise(done => { finish = done; }) });
    assert.deepStrictEqual(await ok.ask('upkeep-update'), { started: true });
    finish();
    const describe = over => async () => ({ settings: good, backups: [], updateProblem: '', busy: null, ...over });
    await assert.rejects(setup({ describe: describe({ updateProblem: 'This copy belongs to Steam.' }) }).ask('upkeep-update'), /belongs to Steam/);
    await assert.rejects(setup({ describe: describe({ busy: 'being backed up' }) }).ask('upkeep-update'), /busy being backed up/);
    await assert.rejects(setup().ask('upkeep-get', { serverId: 'nope' }), /not found/);
});
