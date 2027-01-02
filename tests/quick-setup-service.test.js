'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const service = require('../src/servers/quick-setup-service');

const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-qs-'));
const DEFS = [{ id: 'game', default: 8211 }, { id: 'restapi', default: 8212 }];

test('a second server of the same game gets ports of its own', () => {
    assert.deepStrictEqual(service.pickPorts(DEFS, []), { game: 8211, restapi: 8212 });
    assert.deepStrictEqual(service.pickPorts(DEFS, [{ firewallPorts: { game: { port: 8211 } } }]), { game: 8221, restapi: 8222 });
    assert.deepStrictEqual(service.pickPorts(DEFS, [{ apiPort: '8212' }]), { game: 8221, restapi: 8222 });
});

test('writes keep a backup and stay inside the server folder', () => {
    const dir = tempDir();
    fs.writeFileSync(path.join(dir, 'a.ini'), 'old');
    service.applyWrites(dir, [{ relPath: 'a.ini', content: 'new' }, { relPath: 'sub\\b.ini', content: 'b' }]);
    assert.strictEqual(fs.readFileSync(path.join(dir, 'a.ini'), 'utf8'), 'new');
    assert.strictEqual(fs.readFileSync(path.join(dir, 'sub', 'b.ini'), 'utf8'), 'b');
    const backups = fs.readdirSync(dir).filter(name => name.startsWith('a.ini.bak-'));
    assert.strictEqual(backups.length, 1);
    assert.strictEqual(fs.readFileSync(path.join(dir, backups[0]), 'utf8'), 'old');
    assert.throws(() => service.applyWrites(dir, [{ relPath: '..\\x', content: '' }]), /outside/);
    fs.rmSync(dir, { recursive: true, force: true });
});

test('existing settings and folder listings are read, missing ones are left out', () => {
    const dir = tempDir();
    fs.mkdirSync(path.join(dir, 'w'));
    fs.writeFileSync(path.join(dir, 'w', 'map.sav'), '');
    fs.writeFileSync(path.join(dir, 'a.cfg'), 'x');
    assert.deepStrictEqual(service.readFolder(dir, { files: ['a.cfg', 'none.cfg'], lists: ['w', 'none'] }),
        { files: { 'a.cfg': 'x' }, lists: { w: ['map.sav'] } });
    assert.deepStrictEqual(service.readFolder('', { files: ['a.cfg'] }), { files: {}, lists: {} });
    fs.rmSync(dir, { recursive: true, force: true });
});

test('passwords are 16 safe characters and differ', () => {
    const first = service.newPassword();
    assert.match(first, /^[A-Za-z0-9]{16}$/);
    assert.notStrictEqual(first, service.newPassword());
});

test('the LAN address skips loopback and IPv6 and prefers the home network', () => {
    const v4 = (address, internal = false) => ({ family: 'IPv4', address, internal });
    assert.strictEqual(service.lanAddress({
        lo: [v4('127.0.0.1', true)],
        'vEthernet (WSL)': [v4('172.20.0.1')],
        vpn: [v4('100.90.1.2')],
        Ethernet: [{ family: 'IPv6', address: 'fe80::1', internal: false }, v4('192.168.1.20')],
    }), '192.168.1.20');
    assert.strictEqual(service.lanAddress({ lo: [v4('127.0.0.1', true)] }), null);
});

test('a name already in use gets a number', () => {
    assert.strictEqual(service.uniqueName('My Server', []), 'My Server');
    assert.strictEqual(service.uniqueName('My Server', [{ name: 'my server' }, { name: 'My Server 2' }]), 'My Server 3');
});

test('a download can be resumed only into a folder this run created', () => {
    const dir = tempDir();
    const created = new Map();
    assert.strictEqual(service.canInstallInto(dir, false, created), true);
    fs.writeFileSync(path.join(dir, 'half.bin'), '');
    assert.strictEqual(service.canInstallInto(dir, true, created), false);
    created.set(dir, undefined);
    assert.strictEqual(service.canInstallInto(dir, true, created), true);
    assert.strictEqual(service.canInstallInto(dir, false, created), false);
    fs.rmSync(dir, { recursive: true, force: true });
});

test('a Minecraft server\'s ports are read from its own settings', () => {
    const dir = tempDir();
    fs.writeFileSync(path.join(dir, 'server.properties'), '#c\r\nserver-port=25570\r\nrcon.port=25580\r\nquery.port=25570\r\nmotd=x\r\n');
    assert.deepStrictEqual(service.portsFromProperties(dir), [25570, 25580, 25570]);
    assert.deepStrictEqual(service.portsFromProperties(path.join(dir, 'none')), []);
    fs.rmSync(dir, { recursive: true, force: true });
});

test('two servers set to one control port are reported', () => {
    const server = { id: 'a', name: 'Test', apiPort: '8080' };
    assert.deepStrictEqual(service.sharedControlPort(server, [server, { id: 'b', name: 'Test 2', apiPort: 8080 }, { id: 'c', name: 'Other', apiPort: '8081' }]), ['Test 2']);
    assert.deepStrictEqual(service.sharedControlPort({ id: 'v', apiPort: '' }, [{ id: 'w', apiPort: '' }]), []);
});

test('a folder that already belongs to a server is not set up a second time', () => {
    const servers = [{ name: 'One', workingDir: 'C:\\S\\Rust' }];
    assert.strictEqual(service.folderOwner('c:/s/rust/', servers), 'One');
    assert.strictEqual(service.folderOwner('C:\\S\\Rust2', servers), null);
});

test('a download cannot be resumed into the folder of another game', () => {
    const dir = tempDir();
    fs.writeFileSync(path.join(dir, 'half.bin'), '');
    const created = new Map([[dir, 'valheim']]);
    assert.strictEqual(service.canInstallInto(dir, true, created, 'valheim'), true);
    assert.strictEqual(service.canInstallInto(dir, true, created, 'rust'), false);
    fs.rmSync(dir, { recursive: true, force: true });
});

test('an install is refused before the download for a taken name or folder', () => {
    const servers = [{ name: 'Test', workingDir: 'C:\\S\\Test' }];
    assert.match(service.installClash('test', 'C:\\S\\New', servers), /already exists/);
    assert.match(service.installClash('Other', 'C:\\S\\Test', servers), /already uses this folder/);
    assert.strictEqual(service.installClash('Other', 'C:\\S\\Other', servers), null);
});

test('only ports a program really holds identify it', () => {
    const java = { type: 'minecraft', path: 'C:\\j\\java.exe', apiPort: '8080', firewallPorts: {} };
    assert.deepStrictEqual(service.matchPorts(java, []), []);
    assert.deepStrictEqual(service.matchPorts(java, [25570]), [25570]);
    assert.deepStrictEqual(service.matchPorts({ type: 'rust', path: 'C:\\r\\RustDedicated.exe', apiPort: '28016', firewallPorts: { game: { port: 28015 } } }, []), [28015, '28016']);
});

test('the newest installed Java is found, or none', () => {
    const root = tempDir();
    for (const name of ['jre-1.8', 'jdk-25.0.2', 'jdk-17']) {
        fs.mkdirSync(path.join(root, name, 'bin'), { recursive: true });
        fs.writeFileSync(path.join(root, name, 'bin', 'java.exe'), '');
    }
    fs.mkdirSync(path.join(root, 'jdk-99'), { recursive: true }); // no java inside
    assert.strictEqual(service.findJava([path.join(root, 'none'), root]), path.join(root, 'jdk-25.0.2', 'bin', 'java.exe'));
    assert.strictEqual(service.findJava([path.join(root, 'none')]), null);
    fs.rmSync(root, { recursive: true, force: true });
});

test('a server whose files sit inside the folder also owns the folder', () => {
    const servers = [{ name: 'SE', workingDir: 'C:\\S\\Space\\Instance' }];
    assert.strictEqual(service.folderOwner('C:\\S\\Space', servers), 'SE');
    assert.strictEqual(service.folderOwner('C:\\S\\Spa', servers), null);
});

test('a settings file saved as UTF-16 is read as text', () => {
    const root = tempDir();
    fs.writeFileSync(path.join(root, 'a.ini'), Buffer.from('\uFEFF[A]\r\nB=ü\r\n', 'utf16le'));
    assert.strictEqual(service.readFolder(root, { files: ['a.ini'] }).files['a.ini'], '[A]\r\nB=ü\r\n');
    fs.rmSync(root, { recursive: true, force: true });
});

test('a password is stored the way Space Engineers checks it', () => {
    const salt = Buffer.from([...Array(16).keys()]);
    assert.deepStrictEqual(service.hashPassword('friends1', salt), { salt: salt.toString('base64'), hash: '9wcJW8Gqd+vCvotIcCPjQBDFjN0=' });
    assert.notStrictEqual(service.hashPassword('friends1').salt, service.hashPassword('friends1').salt);
    assert.strictEqual(Buffer.from(service.newKey(), 'base64').length, 16);
});

test('folders under Documents are listed for games that keep worlds there', () => {
    const documents = fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-docs-'));
    fs.mkdirSync(path.join(documents, 'Worlds'));
    fs.writeFileSync(path.join(documents, 'Worlds', 'Home.wld'), '');
    const found = service.readFolder('', { documentLists: ['Worlds', 'Missing'] }, documents);
    assert.deepStrictEqual(found.documentLists, { Worlds: ['Home.wld'] });
    fs.rmSync(documents, { recursive: true, force: true });
});
