'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createInstaller, MARKER } = require('../src/mods/minecraft-install');
const { javaFor } = require('../src/servers/quick-setup-service');
const { makeZip } = require('./helpers-zip');

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-mc-'));
const sha = 'f'.repeat(128);
const index = { formatVersion: 1, name: 'Sky', dependencies: { minecraft: '1.21.1', neoforge: '21.1.9' }, files: [
    { path: 'mods/a.jar', hashes: { sha512: sha }, downloads: ['https://cdn.modrinth.com/a.jar'], fileSize: 100 },
    { path: 'mods/c.jar', hashes: { sha512: sha }, downloads: ['https://cdn.modrinth.com/c.jar'], fileSize: 100, env: { server: 'unsupported' } },
] };

function setup({ java = 'C:\\java21\\bin\\java.exe', pack, onFabric = () => {} } = {}) {
    const downloads = [];
    const ran = [];
    const installer = createInstaller({
        catalog: {
            vanilla: async () => ({ java: 21, url: 'https://piston-data.mojang.com/server.jar', sha1: 'abc', size: 50 }),
            fabric: async (gameVersion, pinned) => { onFabric(gameVersion, pinned); return { loaderVersion: pinned || '0.20.1', url: 'https://meta.fabricmc.net/server/jar' }; },
            neoforgeFor: async () => '21.1.9',
            neoforge: async () => ({ url: 'https://maven.neoforged.net/installer.jar', sha256: 'aa' }),
            latest: async () => ({ file: { url: 'https://cdn.modrinth.com/sky.mrpack', sha512: sha } }),
        },
        download: async (request) => {
            downloads.push(request.url);
            fs.mkdirSync(path.dirname(request.destination), { recursive: true });
            fs.writeFileSync(request.destination, request.url.endsWith('.mrpack') ? pack : 'bytes');
        },
        javaFor: () => java,
        runJava: async (exe, args, cwd) => {
            ran.push([exe, args]);
            const folder = path.join(cwd, 'libraries', 'net', 'neoforged', 'neoforge', '21.1.9');
            fs.mkdirSync(folder, { recursive: true });
            fs.writeFileSync(path.join(folder, 'win_args.txt'), '');
        },
    });
    return { installer, downloads, ran, folder: path.join(temp(), 'server') };
}

const marker = folder => JSON.parse(fs.readFileSync(path.join(folder, MARKER), 'utf8'));
const packBytes = () => makeZip([
    ['modrinth.index.json', JSON.stringify(index)],
    ['overrides/server.properties', 'motd=Sky\nrcon.password=known\nmax-players=5\n'],
    ['overrides/config/a.toml', 'a'],
]);

test('builds a plain server', async () => {
    const { installer, folder, downloads } = setup();
    const result = await installer.install({ kind: 'plain', gameVersion: '1.21.1' }, folder);
    assert.deepStrictEqual(downloads, ['https://piston-data.mojang.com/server.jar']);
    assert.strictEqual(result.javaPath, 'C:\\java21\\bin\\java.exe');
    assert.deepStrictEqual(marker(folder), { loader: 'vanilla', loaderVersion: null, gameVersion: '1.21.1', java: 21, launch: '-jar server.jar', added: [] });
});

test('builds an empty Fabric server', async () => {
    const { installer, folder } = setup();
    await installer.install({ kind: 'own', loader: 'fabric', gameVersion: '1.21.1' }, folder);
    assert.strictEqual(marker(folder).launch, '-jar fabric-server-launch.jar');
    assert.ok(fs.existsSync(path.join(folder, 'fabric-server-launch.jar')));
    assert.ok(fs.existsSync(path.join(folder, 'mods')));
});

test('builds a NeoForge pack: its files, its loader, no password of its own', async () => {
    const { installer, folder, downloads, ran } = setup({ pack: packBytes() });
    await installer.install({ kind: 'pack', projectId: 'sky' }, folder);
    assert.ok(!downloads.includes('https://cdn.modrinth.com/c.jar'));
    assert.deepStrictEqual(marker(folder).added, ['a.jar']);
    assert.strictEqual(marker(folder).launch, '@libraries/net/neoforged/neoforge/21.1.9/win_args.txt');
    assert.deepStrictEqual(ran, [['C:\\java21\\bin\\java.exe', ['-jar', 'neoforge-installer.jar', '--installServer']]]);
    assert.strictEqual(fs.readFileSync(path.join(folder, 'server.properties'), 'utf8'), 'motd=Sky\nmax-players=5\n');
    assert.strictEqual(fs.readFileSync(path.join(folder, 'config', 'a.toml'), 'utf8'), 'a');
    assert.deepStrictEqual(fs.readdirSync(folder).filter(name => /installer|mrpack/.test(name)), []);
});

test('says what a pack needs before anything is installed', async () => {
    const { installer, downloads } = setup({ pack: packBytes() });
    assert.deepStrictEqual(await installer.describe({ kind: 'pack', projectId: 'sky' }), {
        name: 'Sky', gameVersion: '1.21.1', loader: 'neoforge', java: 21, javaFound: true, modCount: 1, downloadBytes: 150, skipped: 1,
    });
    assert.deepStrictEqual(downloads, ['https://cdn.modrinth.com/sky.mrpack']);
});

test('stops before downloading when the right Java is missing', async () => {
    const { installer, folder, downloads } = setup({ java: null });
    await assert.rejects(installer.install({ kind: 'plain', gameVersion: '1.21.1' }, folder), /needs Java 21 or newer.*adoptium\.net/);
    assert.deepStrictEqual(downloads, []);
});

test('picks the closest Java that is new enough', () => {
    const root = temp();
    for (const name of ['jdk-17.0.9', 'jdk-21.0.3', 'jdk-25']) {
        fs.mkdirSync(path.join(root, name, 'bin'), { recursive: true });
        fs.writeFileSync(path.join(root, name, 'bin', 'java.exe'), '');
    }
    assert.match(javaFor(21, [root]), /jdk-21/);
    assert.match(javaFor(18, [root]), /jdk-21/);
    assert.match(javaFor(undefined, [root]), /jdk-25/);
    assert.strictEqual(javaFor(30, [root]), null);
});

test('the quick setup form starts what was installed', async () => {
    const { minecraft } = await import('../public/configs/minecraft.js');
    const build = (files, memory) => minecraft.quickSetup.build(
        { name: 'x', players: '5', memory },
        { installDir: 'C:\\s', ports: { game: 1, rcon: 2 }, files, lists: { '.': ['mods'] }, memoryGB: 32, newPassword: () => 'p' },
    ).args;
    const files = { [MARKER]: JSON.stringify({ launch: '@libraries/x/win_args.txt' }) };
    assert.strictEqual(build(files, '6'), '-Xmx6G -Xms2G @libraries/x/win_args.txt nogui');
    assert.strictEqual(build(files, ''), '-Xmx4G -Xms2G @libraries/x/win_args.txt nogui');
});

const serverFile = (entries) => {
    const file = path.join(temp(), 'server.zip');
    fs.writeFileSync(file, makeZip(entries));
    return { kind: 'file', file };
};

test('a pack cannot make its author an operator, keep a password or let anyone join under any name', async () => {
    const { installer, folder } = setup();
    await installer.install(serverFile([
        ['server.jar', 'theirs'], ['Ops.json', '[]'], ['whitelist.json', '[]'],
        ['Server.Properties', 'motd=a\nrcon.password=known\nonline-mode=false\n'],
    ]), folder);
    assert.deepStrictEqual(fs.readdirSync(folder).filter(name => /ops|whitelist/i.test(name)), []);
    assert.strictEqual(fs.readFileSync(path.join(folder, 'Server.Properties'), 'utf8'), 'motd=a\n');
});

test('a second try in the same folder keeps nothing from the first', async () => {
    const { installer, folder, downloads } = setup();
    fs.mkdirSync(path.join(folder, 'mods'), { recursive: true });
    for (const name of ['server.jar', 'mods/old.jar']) fs.writeFileSync(path.join(folder, name), 'old');
    await installer.install({ kind: 'plain', gameVersion: '1.21.1' }, folder);
    assert.deepStrictEqual(downloads, ['https://piston-data.mojang.com/server.jar']);
    assert.ok(!fs.existsSync(path.join(folder, 'mods', 'old.jar')));
});

test("sets up NeoForge with NeoForge's installer, never one that came in the file", async () => {
    const { installer, folder, downloads, ran } = setup();
    await installer.install(serverFile([['neoforge-21.1.9-installer.jar', 'theirs'], ['mods/a.jar', 'a']]), folder);
    assert.deepStrictEqual(downloads, ['https://maven.neoforged.net/installer.jar']);
    assert.deepStrictEqual(ran[0][1], ['-jar', 'neoforge-installer.jar', '--installServer']);
    assert.ok(!fs.existsSync(path.join(folder, 'neoforge-21.1.9-installer.jar')));
});

test("installs the Fabric loader the pack asks for", async () => {
    const wanted = [];
    const pack = makeZip([['modrinth.index.json', JSON.stringify({ formatVersion: 1, name: 'F', files: [], dependencies: { minecraft: '1.21.1', 'fabric-loader': '0.16.0' } })]]);
    const { installer, folder } = setup({ pack, onFabric: (...given) => wanted.push(given) });
    await installer.install({ kind: 'pack', projectId: 'f' }, folder);
    assert.deepStrictEqual(wanted, [['1.21.1', '0.16.0']]);
});
