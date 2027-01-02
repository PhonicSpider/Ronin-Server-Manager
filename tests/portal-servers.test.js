'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createPortalServers } = require('../src/citadel/portal-servers');

const settle = () => new Promise(done => setImmediate(done));

function setup(extra = {}) {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-portal-'));
    const installRoot = path.join(base, 'Servers');
    const backupFolder = path.join(installRoot, 'Backups');
    fs.mkdirSync(backupFolder, { recursive: true });
    const made = (name, over = {}) => {
        const folder = path.join(installRoot, name);
        fs.mkdirSync(path.join(folder, 'world'), { recursive: true });
        fs.writeFileSync(path.join(folder, 'world', 'save.dat'), 'x');
        return { id: name, name, type: 'game', status: 'Offline', workingDir: folder, path: path.join(folder, 'run.exe'), installedFolder: folder, ...over };
    };
    const servers = [];
    const calls = [];
    const running = new Set();
    let allowed = true;
    const service = createPortalServers({
        isAllowed: async () => allowed,
        loadGames: async () => ({ game: { meta: { displayName: 'Game' }, quickSetup: { fields: [] } } }),
        rules: async () => ({
            describeFields: () => [
                { id: 'name', label: 'Name', default: 'My Server' },
                { id: 'password', label: 'Join password', default: '', secret: true },
                { id: 'admin', label: 'Admin password', default: '', generate: true },
            ],
            currentValues: () => ({ name: 'My Server', password: 'keepme', admin: 'made-up' }),
            validate: (game, answers) => (answers.name === 'bad' ? ['Name is bad.'] : []),
            serverNameFor: (game, answers, typed) => answers.name || typed,
        }),
        contextFor: () => ({}),
        newPassword: () => 'generated1',
        servers: () => servers,
        installRoot: () => installRoot,
        backupFolder: () => backupFolder,
        install: async ({ name, onProgress }) => { calls.push(`install ${name}`); onProgress(50); return { success: true, installDir: path.join(installRoot, name) }; },
        setup: async request => { calls.push(['setup', request]); return { success: true, entry: { id: 'new', name: request.serverName }, ports: { game: 1 }, firewall: { success: true, error: null, rules: [] } }; },
        start: async id => { calls.push(`start ${id}`); },
        isBusy: id => running.has(id),
        backup: async server => { calls.push(`backup ${server.id}`); return { name: 'b.zip', skipped: [], files: ['World/save.dat'] }; },
        worldFiles: async () => /^World\//,
        removeRules: async name => { calls.push(`rules ${name}`); },
        drop: server => { calls.push(`drop ${server.id}`); servers.splice(servers.indexOf(server), 1); },
        ...extra,
    });
    const remove = (serverId, deleteFiles) => service.handle('server-remove', { serverId, deleteFiles });
    return { service, remove, made, servers, calls, running, installRoot, base, deny: () => { allowed = false; } };
}

test('nothing works until this PC allows it', async () => {
    const { service, remove, deny, calls } = setup();
    deny();
    for (const type of ['install-games', 'install-describe', 'install-start', 'install-status']) {
        await assert.rejects(service.handle(type, { game: 'game' }), /Installing servers from Citadel is turned off/);
    }
    await assert.rejects(remove('x', false), /turned off/);
    assert.deepStrictEqual(calls, []);
});

test('describe blanks every password', async () => {
    const { service } = setup();
    const { fields, defaults } = await service.handle('install-describe', { game: 'game' });
    assert.strictEqual(fields.length, 3);
    assert.deepStrictEqual(defaults, { name: 'My Server', password: '', admin: '' });
    await assert.rejects(service.handle('install-describe', { game: '../x' }), /cannot be installed/);
});

test('an install answers at once, then downloads, sets up and starts', async () => {
    let finish;
    const downloading = new Promise(done => { finish = done; });
    const { service, calls } = setup({ install: async ({ name }) => { await downloading; return { success: true, installDir: `${name}-folder` }; } });
    const { job } = await service.handle('install-start', { game: 'game', name: 'Alpha', answers: { name: 'Alpha', password: '', admin: '', extra: 'ignored', path: 'C:\\x' } });
    assert.strictEqual(job.name, 'Alpha');
    await assert.rejects(service.handle('install-start', { game: 'game', name: 'Beta', answers: {} }), /still being installed/);
    finish();
    await settle(); await settle(); await settle();
    const [, request] = calls.find(call => call[0] === 'setup');
    assert.deepStrictEqual(request.answers, { name: 'Alpha', password: '', admin: 'generated1' });
    assert.ok(calls.includes('start new'));
    const { job: done } = await service.handle('install-status', {});
    assert.strictEqual(done.phase, 'done');
    assert.deepStrictEqual(done.firewall, { success: true, error: null });
});

test('bad answers, names and failures are refused or reported', async () => {
    const { service, servers, calls } = setup({ install: async () => ({ success: false, error: 'disk full' }) });
    servers.push({ id: '1', name: 'Taken', workingDir: '' });
    await assert.rejects(service.handle('install-start', { game: 'game', name: 'bad', answers: { name: 'bad' } }), /Name is bad/);
    await assert.rejects(service.handle('install-start', { game: 'game', name: 'taken', answers: { name: 'taken' } }), /already exists/);
    await assert.rejects(service.handle('install-start', { game: 'game', name: 'A', answers: { name: 'A'.repeat(300) } }), /too long/);
    assert.deepStrictEqual(calls, []);
    await service.handle('install-start', { game: 'game', name: 'A', answers: {} });
    await settle(); await settle();
    const { job } = await service.handle('install-status', {});
    assert.strictEqual(job.phase, 'failed');
    assert.match(job.message, /disk full/);
});

test('remove keeps the files unless asked', async () => {
    const { remove, made, servers, calls } = setup();
    const server = made('Keep');
    servers.push(server);
    assert.deepStrictEqual(await remove('Keep', false), { removed: true, filesDeleted: false, backup: null });
    assert.ok(fs.existsSync(server.workingDir));
    assert.deepStrictEqual(calls, ['drop Keep', 'rules Keep']);
});

test('uninstall backs up first, then deletes the folder', async () => {
    const { remove, made, servers, calls } = setup();
    const server = made('Gone');
    servers.push(server);
    assert.deepStrictEqual(await remove('Gone', true), { removed: true, filesDeleted: true, backup: 'b.zip' });
    assert.ok(!fs.existsSync(server.workingDir));
    assert.deepStrictEqual(calls, ['backup Gone', 'drop Gone', 'rules Gone']);
});

test('a server that is not stopped is never removed', async () => {
    const { remove, made, servers, running, calls } = setup();
    servers.push(made('On', { status: 'Online' }), made('Busy'));
    running.add('Busy');
    await assert.rejects(remove('On', false), /Stop .*first/);
    await assert.rejects(remove('Busy', false), /Stop .*first/);
    assert.deepStrictEqual(calls, []);
});

test('uninstall refuses anything it should not delete, and changes nothing', async () => {
    const world = setup();
    const { made, servers, installRoot, base, remove, calls } = world;
    const outside = path.join(base, 'Outside');
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(outside, 'precious.txt'), 'x');
    const link = path.join(installRoot, 'Linked');
    fs.symlinkSync(outside, link, 'junction');

    const cases = {
        Old: { installedFolder: undefined },
        Root: { installedFolder: installRoot },
        Above: { installedFolder: base },
        Elsewhere: { installedFolder: outside },
        BackupsHere: { installedFolder: path.join(installRoot, 'Backups') },
        Link: { installedFolder: link },
    };
    for (const [name, over] of Object.entries(cases)) servers.push(made(name, over));
    const shared = made('Shared');
    servers.push(shared, made('Neighbour', { workingDir: path.join(shared.workingDir, 'world'), installedFolder: undefined }));
    for (const name of [...Object.keys(cases), 'Shared']) {
        await assert.rejects(remove(name, true), Error, name);
    }
    assert.ok(fs.existsSync(path.join(outside, 'precious.txt')) && fs.existsSync(shared.workingDir));
    assert.deepStrictEqual(calls, []);
});

test('uninstall deletes nothing when the backup fails or is incomplete', async () => {
    for (const backup of [
        async () => { throw new Error('There is nothing to back up yet.'); },
        async () => ({ name: 'b.zip', skipped: ['a'], files: ['World/save.dat'] }),
        async () => ({ name: 'b.zip', skipped: [], files: ['Settings/server.cfg'] }), // settings, but no world
    ]) {
        const { remove, made, servers, calls } = setup({ backup });
        const server = made('Safe');
        servers.push(server);
        await assert.rejects(remove('Safe', true), /Nothing was deleted/);
        assert.ok(fs.existsSync(server.workingDir));
        assert.deepStrictEqual(calls, []);
    }
});

test('a link inside the folder is removed without touching what it points at', async () => {
    const { remove, made, servers, base } = setup();
    const server = made('HasLink');
    const outside = path.join(base, 'Mods');
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(outside, 'mod.txt'), 'x');
    fs.symlinkSync(outside, path.join(server.workingDir, 'mods'), 'junction');
    servers.push(server);
    await remove('HasLink', true);
    assert.ok(fs.existsSync(path.join(outside, 'mod.txt')));
});

test('each game that keeps a world says what shows it was backed up', async () => {
    const url = require('url').pathToFileURL(path.join(__dirname, '..', 'public', 'configs', 'index.js'));
    const { ServerTypeRegistry: games } = await import(url.href);
    const has = (slug, file) => games[slug].worldFiles.test(file);
    assert.ok(has('rust', 'World/proceduralmap.3000.1.sav') && !has('rust', 'World/cfg/server.cfg'));
    assert.ok(has('conan-exiles', 'Saved game and settings/game.db') && !has('conan-exiles', 'Saved game and settings/Config/Game.ini'));
    assert.ok(has('tmodloader', 'World/RSMWorld.wld') && !has('tmodloader', 'Settings/serverconfig.txt'));
    for (const slug of ['squad', 'counter-strike-2', 'team-fortress-2', 'left-4-dead-2', 'garrys-mod']) assert.ok(!games[slug].worldFiles, slug);
});

// The desktop app removes servers too; the Citadel switch is not about it.
test('this computer can always remove a server, files and rules included', async () => {
    const { service, made, servers, calls, deny } = setup();
    deny();
    servers.push(made('Alpha'));
    const result = await service.remove({ serverId: 'Alpha', deleteFiles: true });
    assert.strictEqual(result.filesDeleted, true);
    assert.deepStrictEqual(calls, ['backup Alpha', 'drop Alpha', 'rules Alpha']);
});
