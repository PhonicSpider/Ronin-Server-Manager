'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { createPortalUpkeep } = require('../src/citadel/portal-upkeep');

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

const daily = { what: 'restart', repeat: 'daily', time: '05:00', warnings: [10] };

function scheduling(extra = {}) {
    const made = [];
    const found = {
        settings: good, backups: [], updateProblem: '', busy: null, failure: null,
        schedules: [{ id: 's', ...daily }], countdown: { what: 'restart', ends: '2026-12-30T12:05:00.000Z', startedBy: 'pc' },
        canMessage: true,
    };
    const set = setup({
        describe: async () => found,
        clock: () => ({ offsetMinutes: -360, timeZone: 'America/Chicago' }),
        save: async (id, settings, schedules) => { made.push(['save', schedules]); return { settings, schedules: schedules || [] }; },
        countdowns: {
            start: async (id, options) => { made.push(['start', options]); return found.countdown; },
            delay: async (id, minutes) => { made.push(['delay', minutes]); return found.countdown; },
            cancel: async () => { made.push(['cancel']); },
            current: () => found.countdown,
        },
        ...extra,
    });
    return { ...set, made, found };
}

test('upkeep-get adds schedules, countdown, clock and canMessage beside the settings', async () => {
    const { ask, found } = scheduling();
    const got = await ask('upkeep-get');
    assert.deepStrictEqual(Object.keys(got.settings).sort(), ['backupEveryHours', 'keep', 'restartAt', 'startAfterBoot']);
    assert.deepStrictEqual([got.schedules, got.countdown, got.canMessage], [found.schedules, found.countdown, true]);
    assert.deepStrictEqual(got.clock, { offsetMinutes: -360, timeZone: 'America/Chicago' });
});

test('upkeep-save without schedules leaves them alone, and one bad entry changes nothing', async () => {
    const { ask, made } = scheduling();
    await ask('upkeep-save', { settings: good });
    assert.deepStrictEqual(made, [['save', undefined]]);
    await assert.rejects(ask('upkeep-save', { settings: good, schedules: [daily, { what: 'x' }] }));
    assert.strictEqual(made.length, 1);
    await ask('upkeep-save', { settings: good, schedules: [daily] });
    assert.strictEqual(made[1][1][0].time, '05:00');
});

test('a restart countdown needs no switch, an update does, and cancel is never refused', async () => {
    const { ask, made, deny, found } = scheduling();
    deny();
    await ask('countdown-start', { what: 'restart', minutes: 5, warnings: [5] });
    await ask('countdown-delay', { minutes: 10 });
    assert.deepStrictEqual(made[0], ['start', { what: 'restart', minutes: 5, at: undefined, warnings: [5], startedBy: 'citadel' }]);
    await assert.rejects(ask('countdown-start', { what: 'update', minutes: 5 }), { reason: 'switch_off' });
    found.countdown = { ...found.countdown, what: 'update' };
    await assert.rejects(ask('countdown-delay', { minutes: 10 }), { reason: 'switch_off' });
    assert.deepStrictEqual(await ask('countdown-cancel'), { cancelled: true });
});

test('a refused countdown keeps its reason', async () => {
    const { ask } = scheduling({ countdowns: { start: async () => { throw Object.assign(new Error('not running'), { reason: 'server_not_running' }); }, current: () => null } });
    await assert.rejects(ask('countdown-start', { what: 'restart', minutes: 5 }), { reason: 'server_not_running' });
});

test('an update that cannot run is refused when the countdown starts, not at the end', async () => {
    const { ask, made, found } = scheduling();
    found.updateProblem = 'This copy belongs to Steam, which updates it itself.';
    await assert.rejects(ask('countdown-start', { what: 'update', minutes: 5 }), /belongs to Steam/);
    assert.deepStrictEqual(made, []);
});

test('the automatic update choice travels beside the settings', async () => {
    const saved = [];
    const found = { settings: good, backups: [], updateProblem: '', schedules: [], autoUpdate: { mode: 'countdown', minutes: 30 }, autoUpdateChoices: ['off', 'countdown'] };
    const { ask } = setup({
        describe: async () => found,
        save: async (id, settings, schedules, choice) => { saved.push(choice); return { settings, autoUpdate: choice || found.autoUpdate }; },
    });
    const got = await ask('upkeep-get');
    assert.strictEqual(got.autoUpdate, 'countdown');
    assert.strictEqual(got.autoUpdateMinutes, 30);
    assert.deepStrictEqual(got.autoUpdateChoices, ['off', 'countdown']);
    assert.ok(!('autoUpdate' in got.settings));

    const answer = await ask('upkeep-save', { settings: good, autoUpdate: 'off' });
    assert.strictEqual(answer.autoUpdate, 'off');
    assert.ok(!('autoUpdate' in answer.settings));
    await ask('upkeep-save', { settings: good }); // today's portal
    assert.deepStrictEqual(saved, [{ mode: 'off', minutes: 15 }, undefined]);
    await assert.rejects(ask('upkeep-save', { settings: good, autoUpdate: 'sometimes' }));
});

test('a game Server Manager cannot update says nothing about automatic updates', async () => {
    const { ask } = setup();
    const got = await ask('upkeep-get');
    assert.ok(!('autoUpdate' in got) && !('autoUpdateMinutes' in got) && !('autoUpdateChoices' in got));
});

const typedOne = { id: 'c1', what: 'command', repeat: 'daily', time: '06:00', warnings: [], text: 'weather clear' };
const restartOne = { id: 'r1', what: 'restart', repeat: 'daily', time: '05:00', warnings: [5] };
function withCommand() {
    const made = [];
    return {
        made,
        ...setup({
            describe: async () => ({ settings: good, backups: [], schedules: [restartOne, typedOne], updateProblem: '' }),
            save: async (id, settings, schedules) => { made.push(schedules); return { settings, schedules }; },
        }),
    };
}

test('Citadel is not told about messages and commands', async () => {
    const got = await withCommand().ask('upkeep-get');
    assert.deepStrictEqual(got.schedules, [restartOne]);
});

test('Citadel saving its list keeps the messages and commands made on this PC', async () => {
    const context = withCommand();
    const answer = await context.ask('upkeep-save', { settings: good, schedules: [] });
    assert.deepStrictEqual(context.made, [[typedOne]]);
    assert.deepStrictEqual(answer.schedules, []);
});

test('Citadel cannot add a message or a command', async () => {
    const context = withCommand();
    await assert.rejects(context.ask('upkeep-save', { settings: good, schedules: [{ ...typedOne, id: 'new', text: 'op someone' }] }), /only be made in Server Manager/);
    assert.deepStrictEqual(context.made, []);
});

test('a full list says that the messages and commands on this PC count too', async () => {
    const context = withCommand();
    const many = Array.from({ length: 20 }, (_, i) => ({ ...restartOne, id: `r${i}` }));
    await assert.rejects(context.ask('upkeep-save', { settings: good, schedules: many }), /messages and commands you cannot see here count/);
    assert.deepStrictEqual(context.made, []);
});

const message = { id: 'm1', what: 'message', repeat: 'daily', time: '06:00', warnings: [], text: 'Hello' };
const command = { id: 'c1', what: 'command', repeat: 'hours', every: 2, warnings: [], text: 'weather clear' };

function typedSetup({ saved = [restartOne, message, command], canMessage = true, canCommand = true } = {}) {
    const made = [];
    const context = setup({
        describe: async () => ({
            settings: { backupEveryHours: 6, keep: 10, restartAt: '', startAfterBoot: false },
            backups: [], updateProblem: '', busy: null, failure: null, schedules: saved, canMessage, canCommand,
        }),
        save: async (id, settings, schedules) => { made.push(schedules); return { settings, schedules }; },
        clean: (id, text) => text.replace(/hunter2/g, '********'),
    });
    return { ...context, made };
}
const ids = list => list.map(one => one.id);

test('Citadel is told about the kinds it names, and no others', async () => {
    const { ask } = typedSetup();
    const plain = await ask('upkeep-get');
    assert.deepStrictEqual(ids(plain.schedules), [restartOne.id]);
    assert.strictEqual(plain.canCommand, undefined);
    const messages = await ask('upkeep-get', { typed: 'messages' });
    assert.deepStrictEqual(ids(messages.schedules), [restartOne.id, 'm1']);
    assert.strictEqual(messages.canCommand, true);
    assert.deepStrictEqual(ids((await ask('upkeep-get', { typed: 'all' })).schedules), [restartOne.id, 'm1', 'c1']);
    assert.deepStrictEqual(ids((await ask('upkeep-get', { typed: 'everything' })).schedules), [restartOne.id]);
});

test('a save replaces only the kinds named and keeps the rest', async () => {
    const { ask, made } = typedSetup();
    const reply = await ask('upkeep-save', { settings: good, typed: 'messages', schedules: [restartOne, { ...message, text: 'Changed' }] });
    assert.deepStrictEqual(made[0].map(one => [one.id, one.text]), [[restartOne.id, undefined], ['m1', 'Changed'], ['c1', 'weather clear']]);
    assert.deepStrictEqual(ids(reply.schedules), [restartOne.id, 'm1']);
    await assert.rejects(ask('upkeep-save', { settings: good, typed: 'messages', schedules: [command] }), /only be made/);
    await ask('upkeep-save', { settings: good, typed: 'all', schedules: [] });
    assert.deepStrictEqual(made[1], []);
});

test('a text holding a password is not sent, and is kept on save', async () => {
    const secret = { ...command, id: 'c2', text: 'login hunter2' };
    const { ask, made } = typedSetup({ saved: [command, secret] });
    assert.deepStrictEqual(ids((await ask('upkeep-get', { typed: 'all' })).schedules), ['c1']);
    const reply = await ask('upkeep-save', { settings: good, typed: 'all', schedules: [command] });
    assert.deepStrictEqual(made[0].map(one => one.text), ['weather clear', 'login hunter2']);
    assert.deepStrictEqual(ids(reply.schedules), ['c1']);
});

test('an id cannot repeat or take the place of a kept entry', async () => {
    const { ask, made } = typedSetup();
    await assert.rejects(ask('upkeep-save', { settings: good, typed: 'messages', schedules: [{ ...restartOne, id: 'c1' }] }), /same id/);
    await assert.rejects(ask('upkeep-save', { settings: good, schedules: [restartOne, restartOne] }), /same id/);
    assert.deepStrictEqual(made, []);
});

test('a game that cannot take a message or command gets no new one', async () => {
    const { ask, made } = typedSetup({ saved: [message], canMessage: false, canCommand: false });
    await assert.rejects(ask('upkeep-save', { settings: good, typed: 'all', schedules: [{ ...message, id: undefined }] }), /cannot show messages/);
    await assert.rejects(ask('upkeep-save', { settings: good, typed: 'all', schedules: [command] }), /cannot run commands/);
    await ask('upkeep-save', { settings: good, typed: 'all', schedules: [message] }); // already there
    assert.strictEqual(made.length, 1);
});
