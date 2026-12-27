'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createServerHistory } = require('../server-history');
const { createUpkeep } = require('../upkeep-service');

const file = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-history-')), 'server-history.json');

test('history survives a restart, newest first, at most 100 handed over', () => {
    const where = file();
    const first = createServerHistory({ file: where });
    for (let i = 0; i < 250; i++) first.record('a', 'update-done', `updated ${i}.`);
    const events = createServerHistory({ file: where }).list('a');
    assert.strictEqual(events.length, 100);
    assert.strictEqual(events[0].message, 'updated 249.');
    assert.match(events[0].at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d$/);
    assert.ok(JSON.parse(fs.readFileSync(where, 'utf8')).a.length <= 200);
});

test('passwords and paths never reach the history', () => {
    const history = createServerHistory({ file: file(), secretsFor: () => ['hunter2pass'] });
    history.record('a', 'backup-failed', 'could not back up: C:\\Users\\Bob Smith\\Saves\\x.sav is in use (hunter2pass).');
    const [{ message }] = history.list('a');
    assert.ok(!/hunter2pass|Bob|C:\\/.test(message), message);
    assert.ok(message.length <= 300);
});

test('a removed server takes its history with it', () => {
    const history = createServerHistory({ file: file() });
    history.record('a', 'update-done', 'updated the game.');
    history.forget('a');
    assert.deepStrictEqual(history.list('a'), []);
});

function upkeep(servers, extra = {}) {
    const events = [];
    const running = new Set(servers.filter(server => server.running).map(server => server.id));
    const service = createUpkeep({
        getServers: () => servers,
        backups: { create: async () => ({ skipped: [] }), list: () => [] },
        isRunning: id => running.has(id),
        startServer: async server => { running.add(server.id); },
        stopServer: async server => { running.delete(server.id); },
        sendCommand: async () => {}, commandsFor: () => ({}),
        updatePlan: async () => ({ root: 'R' }), updateGame: async () => {},
        waitReady: async () => {}, freeMemory: () => 8e9, log: () => {}, pause: async () => {},
        record: (id, kind) => events.push(kind),
        ...extra,
    });
    return { service, events };
}

test('only what Server Manager does by itself is recorded', async () => {
    const { service, events } = upkeep([{ id: 'a', name: 'A' }]);
    await service.backup('a');
    assert.deepStrictEqual(events, []);
    await service.backup('a', 'scheduled');
    assert.deepStrictEqual(events, ['backup-automatic']);
});

test('updates, their backups and failures are recorded', async () => {
    const done = upkeep([{ id: 'a', name: 'A' }]);
    await done.service.update('a');
    assert.deepStrictEqual(done.events, ['backup-automatic', 'update-done']);
    const broken = upkeep([{ id: 'a', name: 'A' }], { updateGame: async () => { throw new Error('no disk'); } });
    await assert.rejects(broken.service.update('a'));
    assert.deepStrictEqual(broken.events, ['backup-automatic', 'update-failed']);
});

test('scheduled restarts and starts after a reboot are recorded', async () => {
    const restart = upkeep([{ id: 'a', name: 'A', running: true, upkeep: { restartAt: '05:00' } }], { now: () => new Date(2026, 11, 25, 5, 0) });
    await restart.service.tick();
    assert.deepStrictEqual(restart.events, ['backup-automatic', 'scheduled-restart']);
    const boot = upkeep([{ id: 'a', name: 'A', upkeep: { startAfterBoot: true } }]);
    await boot.service.startAfterBoot();
    assert.deepStrictEqual(boot.events, ['started-after-reboot']);
});

test('the copy made before a removal prunes nothing and is not logged as automatic', async () => {
    const kept = [];
    const { service, events } = upkeep([{ id: 'a', name: 'A', upkeep: { keep: 3 } }], {
        backups: { create: async (server, options) => { kept.push(options.keep); return { skipped: [] }; }, list: () => [] },
    });
    await service.backup('a', 'before-removal');
    assert.deepStrictEqual([kept, events], [[0], []]);
});
