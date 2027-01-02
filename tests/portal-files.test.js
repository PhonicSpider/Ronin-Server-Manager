'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { createPortalFiles } = require('../src/citadel/portal-files');

const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

function setup(options = {}) {
    const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-files-')));
    const put = (rel, content = 'x') => { const file = path.join(base, rel); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content); return file; };
    const root = path.join(base, 'servers', 'one');
    fs.mkdirSync(root, { recursive: true });
    fs.mkdirSync(path.join(base, 'temp'));
    const servers = [{ id: 'one', name: 'One', workingDir: root }, ...(options.more?.(base) || [])];
    const state = { files: true, programs: false, busy: null, free: 1e12, trashFails: false };
    const trashed = [], records = [];
    const files = createPortalFiles({
        isAllowed: async () => state.files,
        programsAllowed: async () => state.programs,
        servers: () => servers,
        protectedFolders: () => ({ data: [path.join(base, 'appdata'), path.join(base, 'SteamCMD')], hidden: [path.join(root, 'Backups')] }),
        systemFolders: () => [path.join(base, 'Windows'), path.join(base, 'home')],
        secretsFor: () => ['hunter22'],
        trash: async (file) => {
            if (state.trashFails) throw new Error('no bin');
            trashed.push(path.basename(file)); fs.rmSync(file, { recursive: true });
        },
        busy: () => state.busy,
        freeBytes: async () => state.free,
        record: (...entry) => records.push(entry),
        tempDir: () => path.join(base, 'temp'),
    });
    const call = (type, message = {}) => files.handle(type, { serverId: 'one', ...message });
    const download = async (rel) => {
        const start = await call('files-read-start', { path: rel });
        const parts = [];
        for (let offset = 0; offset < start.size; offset += 512 * 1024) {
            const piece = await call('files-read-piece', { transfer: start.transfer, offset, length: Math.min(512 * 1024, start.size - offset) });
            parts.push(Buffer.from(piece.data, 'base64'));
        }
        await call('files-read-end', { transfer: start.transfer });
        const bytes = Buffer.concat(parts);
        assert.strictEqual(sha(bytes), start.sha256);
        return bytes;
    };
    const upload = async (rel, body, more = {}) => {
        const bytes = Buffer.from(body);
        const { transfer } = await call('files-write-start', { path: rel, size: bytes.length, ...more });
        if (bytes.length) await call('files-write-piece', { transfer, offset: 0, data: bytes.toString('base64') });
        await call('files-write-finish', { transfer, sha256: sha(bytes) });
    };
    return { base, root, put, call, download, upload, state, trashed, records, servers, files };
}

test('nothing works while the switch is off', async () => {
    const { state, call } = setup();
    state.files = false;
    for (const type of ['files-list', 'files-read-start', 'files-write-start', 'files-delete']) {
        await assert.rejects(call(type, { path: 'a.txt', size: 1 }), { reason: 'switch_off' });
    }
});

test('a folder is listed, folders first, in pages of 500, without backups', async () => {
    const { put, call } = setup();
    put('servers/one/Backups/old.zip');
    put('servers/one/zz/a.txt');
    for (let i = 0; i < 510; i++) put(`servers/one/f${String(i).padStart(3, '0')}.txt`);
    const first = await call('files-list', { path: '', offset: 0 });
    assert.strictEqual(first.total, 511);
    assert.strictEqual(first.entries.length, 500);
    assert.deepStrictEqual([first.entries[0].name, first.entries[0].folder, first.entries[0].size], ['zz', true, null]);
    assert.strictEqual((await call('files-list', { path: '', offset: 500 })).entries.length, 11);
});

test('paths cannot leave the folder', async () => {
    const { base, root, put, call, download, upload } = setup();
    put('outside/secret.txt', 'out');
    put('appdata/servers.json', '{}');
    fs.symlinkSync(path.join(base, 'outside'), path.join(root, 'link'), 'junction');
    for (const bad of ['../x.txt', 'a/../../x.txt', 'C:/x.txt', 'a\\b.txt', 'con.txt', 'x.txt:stream', 'a.', 'link/secret.txt', 'Backups/old.txt']) {
        await assert.rejects(upload(bad, 'x'), bad);
        await assert.rejects(download(bad), bad);
    }
    await assert.rejects(call('files-list', { path: 'link' }));
    await assert.rejects(call('files-delete', { path: 'link/secret.txt' }));
    // The link itself can go; what it points at stays.
    await call('files-delete', { path: 'link' });
    assert.ok(fs.existsSync(path.join(base, 'outside', 'secret.txt')));
    assert.ok(!fs.existsSync(path.join(root, 'link')));
});

test('a server in a system folder or around Server Manager data is refused', async () => {
    const { base, call } = setup({ more: base => [
        { id: 'drive', name: 'Drive', workingDir: path.parse(base).root },
        { id: 'win', name: 'Win', workingDir: path.join(base, 'Windows', 'System32') },
        { id: 'home', name: 'Home', workingDir: path.join(base, 'home') },
        { id: 'all', name: 'All', workingDir: base },
    ] });
    for (const dir of ['Windows/System32', 'home']) fs.mkdirSync(path.join(base, dir), { recursive: true });
    for (const serverId of ['drive', 'win', 'home', 'all']) await assert.rejects(call('files-list', { serverId, path: '' }), /cannot be opened/, serverId);
});

test('someone limited to some servers cannot use a shared folder', async () => {
    const { call } = setup({ more: base => [{ id: 'two', name: 'Two', workingDir: path.join(base, 'servers', 'one', 'sub') }] });
    await assert.rejects(call('files-list', { path: '', only: ['one'] }), /shared/);
    await call('files-list', { path: '', only: ['one', 'two'] });
});

test('passwords are hidden in what is downloaded, whatever the file is called', async () => {
    const { put, download } = setup();
    put('servers/one/server.cfg', 'rcon_password "abcd1234"\nhostname "x"\n');
    put('servers/one/notes.dat', 'the word is hunter22 ok');
    assert.strictEqual(String(await download('server.cfg')), 'rcon_password "[hidden]"\nhostname "x"\n');
    assert.strictEqual(String(await download('notes.dat')), 'the word is [hidden] ok');
    const binary = Buffer.from([0, 1, 2, ...Buffer.from('hunter22')]);
    put('servers/one/world.bin', binary);
    assert.deepStrictEqual(await download('world.bin'), binary);
});

test('password files are never sent or renamed; databases need the programs switch', async () => {
    const { put, call, download, state } = setup();
    for (const name of ['cluster_token.txt', 'databases.cfg', '.env', 'key.pem', 'world.db']) {
        put(`servers/one/${name}`);
        await assert.rejects(download(name), name);
        await assert.rejects(call('files-rename', { path: name, name: 'other.txt' }), name);
    }
    state.programs = true;
    await download('world.db');
    await assert.rejects(download('databases.cfg'));
});

test('programs need the second switch, on upload and rename', async () => {
    const { put, call, upload, state } = setup();
    put('servers/one/note.txt');
    for (const name of ['a.exe', 'a.dll', 'a.jar', 'a.cs', 'a.smx', 'a.lua', 'a.bat', 'noextension']) {
        await assert.rejects(upload(name, 'x'), /programs/, name);
        await assert.rejects(call('files-rename', { path: 'note.txt', name }), /programs/, name);
    }
    await upload('a.cfg', 'x');
    state.programs = true;
    await upload('a.dll', 'x');
});

test('an upload over a file asks first, keeps the old one in the bin and checks the bytes', async () => {
    const { root, put, call, upload, state, trashed, records } = setup();
    put('servers/one/a.cfg', 'old');
    await assert.rejects(upload('a.cfg', 'new'), /already/);
    await upload('a.cfg', 'new', { replace: true });
    assert.strictEqual(fs.readFileSync(path.join(root, 'a.cfg'), 'utf8'), 'new');
    assert.deepStrictEqual(trashed, ['a.cfg']);
    assert.strictEqual(records.at(-1)[1], 'file-uploaded');

    const { transfer } = await call('files-write-start', { path: 'b.cfg', size: 3 });
    await call('files-write-piece', { transfer, offset: 0, data: Buffer.from('abc').toString('base64') });
    await assert.rejects(call('files-write-finish', { transfer, sha256: sha(Buffer.from('zzz')) }));
    assert.deepStrictEqual(fs.readdirSync(root).sort(), ['a.cfg']);

    await assert.rejects(upload('c.cfg', 'rcon_password "[hidden]"'), /\[hidden\]/);
    state.free = 1;
    await assert.rejects(upload('d.cfg', 'four'), /space/);
    assert.deepStrictEqual(fs.readdirSync(root).sort(), ['a.cfg']);
});

test('a cancelled upload leaves nothing, and pieces must arrive in order', async () => {
    const { root, call } = setup();
    const { transfer } = await call('files-write-start', { path: 'a.cfg', size: 6 });
    await assert.rejects(call('files-write-piece', { transfer, offset: 3, data: 'YWJj' }));
    await call('files-write-cancel', { transfer });
    assert.deepStrictEqual(fs.readdirSync(root), []);
});

test('folders, renames and deletes, and nothing changes while the server is busy', async () => {
    const { root, put, call, upload, state, trashed } = setup();
    await call('files-make-folder', { path: 'maps' });
    await call('files-rename', { path: 'maps', name: 'oldmaps' });
    put('servers/one/oldmaps/a.txt');
    state.busy = 'being updated';
    await assert.rejects(call('files-delete', { path: 'oldmaps' }), { reason: 'busy' });
    await assert.rejects(upload('a.cfg', 'x'), { reason: 'busy' });
    await assert.rejects(call('files-make-folder', { path: 'm' }), { reason: 'busy' });
    state.busy = null;
    state.trashFails = true;
    await assert.rejects(call('files-delete', { path: 'oldmaps' }), /Recycle Bin/);
    assert.ok(fs.existsSync(path.join(root, 'oldmaps', 'a.txt')));
    state.trashFails = false;
    await call('files-delete', { path: 'oldmaps' });
    assert.deepStrictEqual(trashed, ['oldmaps']);
    await assert.rejects(call('files-delete', { path: '' }));
});

// Windows gives long names a second, short one such as CLUSTE~1.TXT. A drive can
// have these turned off, and then there is nothing to get past.
test('a short name does not get past any protection', async (t) => {
    const { root, put, call, download, upload } = setup();
    put('servers/one/cluster_token.txt', 'the token');
    put('servers/one/Backups/old.zip');
    put('servers/one/averylongprogramname.settings.dll', 'code');
    if (!fs.existsSync(path.join(root, 'CLUSTE~1.TXT'))) return t.skip('this drive makes no short names');
    const short = ['CLUSTE~1.TXT', 'BACKUP~1', 'AVERYL~1.DLL'].filter(name => fs.existsSync(path.join(root, name)));
    for (const name of short) {
        await assert.rejects(call('files-rename', { path: name, name: 'a.txt' }), `rename ${name}`);
        await assert.rejects(call('files-delete', { path: name }), `delete ${name}`);
        await assert.rejects(upload(name, 'x', { replace: true }), `upload ${name}`);
    }
    await assert.rejects(download('CLUSTE~1.TXT'));
    await assert.rejects(call('files-list', { path: 'BACKUP~1' }));
    assert.strictEqual(fs.readFileSync(path.join(root, 'cluster_token.txt'), 'utf8'), 'the token');
    assert.ok(fs.existsSync(path.join(root, 'Backups', 'old.zip')));
    assert.ok(fs.existsSync(path.join(root, 'averylongprogramname.settings.dll')));
});
