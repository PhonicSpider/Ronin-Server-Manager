'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

const DIRS = {
    documents: 'C:\\U\\Documents', appData: 'C:\\U\\AppData\\Roaming', localAppData: 'C:\\U\\AppData\\Local',
    localLow: 'C:\\U\\AppData\\LocalLow', home: 'C:\\U',
};
const load = () => import('../public/configs/save-locations.js');

async function paths(type, server = {}, files = {}, folders = []) {
    const { saveLocations } = await load();
    return saveLocations({ type, workingDir: 'D:\\S', args: '', ...server }, {
        dirs: DIRS,
        readText: file => files[file] || '',
        exists: file => folders.includes(file),
    }).map(entry => entry.path);
}

test('every game in the registry says where its saves are', async () => {
    const { ServerTypeRegistry } = await import('../public/configs/index.js');
    for (const type of Object.keys(ServerTypeRegistry)) {
        const found = await paths(type);
        assert.ok(found.length > 0, `${type} lists nothing to back up`);
        for (const file of found) assert.ok(path.win32.isAbsolute(file), `${type}: ${file} is not absolute`);
    }
});

test('a start argument that moves the saves is followed', async () => {
    assert.ok((await paths('valheim', { args: '-world "Two" -savedir "E:\\V"' })).includes('E:\\V\\worlds_local\\Two.db'));
    assert.ok((await paths('valheim', { args: '-world Two' })).includes('C:\\U\\AppData\\LocalLow\\IronGate\\Valheim\\worlds_local\\Two.fwl'));
    assert.ok((await paths('v-rising', { args: '-persistentDataPath "." -gamePort 1' })).includes('D:\\S\\Saves'));
    assert.ok((await paths('satisfactory', { args: 'FactoryGame -UserDir="D:\\S\\userdata"' })).includes('D:\\S\\userdata\\Saved\\SaveGames'));
    assert.ok((await paths('sons-of-the-forest', { args: '-userdatapath "D:\\S\\userdata"' })).includes('D:\\S\\userdata\\Saves'));
    assert.ok((await paths('core-keeper', { args: '-datapath "D:\\S\\data"' })).includes('D:\\S\\data\\worlds'));
    assert.ok((await paths('rust', { args: '+server.identity "two"' })).includes('D:\\S\\server\\two'));
    assert.ok((await paths('space-engineers', { args: '-path "D:\\S\\Instance" -console' })).includes('D:\\S\\Instance\\Saves'));
});

test('games sharing one profile folder only take their own world', async () => {
    const zomboid = await paths('project-zomboid', { args: '-servername alpha' });
    assert.ok(zomboid.includes('C:\\U\\Zomboid\\Saves\\Multiplayer\\alpha'));
    assert.ok(!zomboid.includes('C:\\U\\Zomboid'));
    const seven = await paths('7-days-to-die', {}, {
        'D:\\S\\serverconfig.xml': '<property name="GameWorld" value="Navezgane"/><property name="GameName" value="Mine"/>',
    });
    assert.ok(seven.includes('C:\\U\\AppData\\Roaming\\7DaysToDie\\Saves\\Navezgane\\Mine'));
});

test('a Valheim world kept as a folder is taken, as well as the old pair of files', async () => {
    const found = await paths('valheim', { args: '-world Two -savedir "E:\\V"' });
    for (const name of ['Two', 'Two.db', 'Two.fwl']) assert.ok(found.includes(`E:\\V\\worlds_local\\${name}`), name);
});

test('a commented-out example in the 7 Days settings file is not read', async () => {
    const found = await paths('7-days-to-die', {}, {
        'D:\\S\\serverconfig.xml': [
            '<!-- <property name="UserDataFolder" value="absolute_path"/> -->',
            '<property name="GameWorld" value="Navezgane"/><property name="GameName" value="Mine"/>',
            '<property name="UserDataFolder" value="D:\\S\\UserData"/>',
        ].join('\n'),
    });
    assert.ok(found.includes('D:\\S\\UserData\\Saves\\Navezgane\\Mine'), found.join(' | '));
});

test('bans and gameplay settings are part of the backup', async () => {
    assert.ok((await paths('core-keeper', { args: '-datapath "D:\\S\\data"' })).includes('D:\\S\\data\\PlayerBans.json'));
    assert.ok((await paths('soulmask')).includes('D:\\S\\WS\\Saved\\GameplaySettings'));
});

test('the 7 Days admin list is taken once, even for a random world', async () => {
    const list = 'C:\\U\\AppData\\Roaming\\7DaysToDie\\Saves\\serveradmin.xml';
    const settings = world => ({ 'D:\\S\\serverconfig.xml': `<property name="GameWorld" value="${world}"/><property name="GameName" value="Mine"/>` });
    assert.ok((await paths('7-days-to-die', {}, settings('Navezgane'))).includes(list));
    assert.ok(!(await paths('7-days-to-die', {}, settings('RWG'))).includes(list), 'already inside Saves');
});

test('settings files name the world for Minecraft and Terraria', async () => {
    assert.ok((await paths('minecraft', {}, { 'D:\\S\\server.properties': 'level-name=hills' })).includes('D:\\S\\hills'));
    const terraria = await paths('terraria', { args: '-config serverconfig.txt' }, { 'D:\\S\\serverconfig.txt': 'world=E:\\W\\a.wld' });
    assert.ok(terraria.includes('E:\\W\\a.wld'));
});

test('a server added from a folder deeper inside the game is traced to its root', async () => {
    const found = await paths('ark', { workingDir: 'D:\\A\\ShooterGame\\Binaries\\Win64' }, {}, ['D:\\A\\ShooterGame']);
    assert.ok(found.includes('D:\\A\\ShooterGame\\Saved\\SavedArks'));
});

test('folders the owner chose replace the built-in list', async () => {
    assert.deepStrictEqual(await paths('valheim', { backupPaths: ['E:\\Mine'] }), ['E:\\Mine']);
});

test('a Rust backup takes Oxide\'s plugins and settings when they are there', async () => {
    const find = async exists => (await load()).saveLocations({ type: 'rust', args: '', workingDir: 'D:\\S' },
        { dirs: {}, readText: () => '', exists }).map(one => one.path);
    assert.ok((await find(file => file.endsWith('oxide'))).includes('D:\\S\\oxide'));
    assert.ok(!(await find(() => false)).includes('D:\\S\\oxide'));
});

test('a Source server with a plugin loader backs up its plugins and their settings', async () => {
    const { saveLocations } = await import('../public/configs/save-locations.js');
    const labels = exists => saveLocations({ type: 'team-fortress-2', workingDir: 'C:\\s' }, { dirs: {}, readText: () => '', exists }).map(one => one.label);
    assert.deepStrictEqual(labels(file => file === 'C:\\s\\tf'), ['Settings']);
    assert.deepStrictEqual(labels(() => true), ['Settings', 'Plugins', 'Plugin settings']);
});
