'use strict';
const test = require('node:test');
const assert = require('node:assert');

const load = () => import('../public/configs/mods.js');
const DIR = 'C:\\Servers\\Game';

// A server folder held in memory. change() writes back into it, as the app does.
function setup(type, { args = '', workingDir = DIR, files = {} } = {}) {
    const disk = new Map(Object.entries(files));
    const server = { id: 1, name: 'Test', type, args, workingDir };
    const io = { read: file => disk.get(file) ?? null, dirs: { documents: 'C:\\Users\\u\\Documents' } };
    return {
        server, disk,
        async list() { return (await load()).listMods(server, io); },
        async change(action, entry) {
            const result = (await load()).changeMods(server, { action, ...entry }, io);
            for (const { path, content } of result.writes) disk.set(path, content);
            if (result.args !== undefined) server.args = result.args;
            return result;
        },
    };
}
const ids = listed => listed.mods.map(mod => `${mod.source}:${mod.id}`);

test('games without mod support have no sources', async () => {
    const { modSources } = await load();
    assert.strictEqual(modSources('terraria'), null);
    assert.deepStrictEqual(modSources('space-engineers').map(source => source.id), ['steam', 'modio']);
    assert.deepStrictEqual(modSources('ark-survival-ascended').map(source => source.id), ['curseforge']);
});

test('a pasted Workshop address is read as its ID, and anything else is refused', async () => {
    const game = setup('unturned', { args: '+InternetServer/RSM' });
    await game.change('add', { source: 'steam', id: ' https://steamcommunity.com/sharedfiles/filedetails/?id=1753134636&searchtext=x ' });
    assert.deepStrictEqual(ids(await game.list()), ['steam:1753134636']);
    for (const bad of ['', 'abc', '12"); os.execute("x', 'https://example.com/123456789']) {
        await assert.rejects(game.change('add', { source: 'steam', id: bad }), /Workshop/);
    }
    await assert.rejects(game.change('add', { source: 'modio', id: '1' }), /not used/);
    await assert.rejects(game.change('add', { source: 'steam', id: '1753134636' }), /already/);
});

const CFG = `${DIR}\\SpaceEngineers-Dedicated.cfg`;
const SBC = 'C:\\Saves\\World\\Sandbox_config.sbc';
const dedicated = network => `<MyConfigDedicated>\r\n  <NetworkType>${network}</NetworkType>\r\n  <LoadWorld>C:\\Saves\\World</LoadWorld>\r\n</MyConfigDedicated>`;
const world = mods => `<?xml version="1.0"?>\r\n<MyObjectBuilder_WorldConfiguration>\r\n  <Settings />\r\n  ${mods}\r\n</MyObjectBuilder_WorldConfiguration>\r\n`;

test('Space Engineers mods go into the loaded world, keeping the ones there', async () => {
    const existing = '<Mods>\r\n    <ModItem FriendlyName="Recyclable Batteries">\r\n      <Name>541217022.sbm</Name>\r\n      <PublishedFileId>541217022</PublishedFileId>\r\n      <PublishedServiceName>Steam</PublishedServiceName>\r\n    </ModItem>\r\n  </Mods>';
    const game = setup('space-engineers', { files: { [CFG]: dedicated('steam'), [SBC]: world(existing) } });

    await game.change('add', { source: 'modio', id: '367614' });
    const listed = await game.list();
    assert.deepStrictEqual(listed.mods, [
        { source: 'steam', id: '541217022', name: 'Recyclable Batteries' },
        { source: 'modio', id: '367614', name: '' },
    ]);
    assert.match(game.disk.get(SBC), /<PublishedServiceName>mod\.io<\/PublishedServiceName>/);
    assert.doesNotMatch(game.disk.get(SBC), /[^\r]\n/);

    await game.change('remove', { source: 'steam', id: '541217022' });
    assert.deepStrictEqual(ids(await game.list()), ['modio:367614']);
});

test('Space Engineers writes a mod list into a world that has none', async () => {
    for (const empty of ['<Mods />', '']) {
        const game = setup('space-engineers', { files: { [CFG]: dedicated('steam'), [SBC]: world(empty) } });
        await game.change('add', { source: 'steam', id: '316190120' });
        assert.deepStrictEqual(ids(await game.list()), ['steam:316190120']);
        assert.match(game.disk.get(SBC), /<\/Mods>\r\n[\s\S]*<\/MyObjectBuilder_WorldConfiguration>/);
    }
});

test('Space Engineers crossplay takes only mod.io, and a new server needs a world first', async () => {
    const crossplay = setup('space-engineers', { files: { [CFG]: dedicated('eos'), [SBC]: world('<Mods />') } });
    await assert.rejects(crossplay.change('add', { source: 'steam', id: '316190120' }), /crossplay/i);

    const fresh = setup('space-engineers', { files: { [CFG]: '<MyConfigDedicated><LoadWorld /></MyConfigDedicated>' } });
    assert.match((await fresh.list()).problem, /Start the server once/);
    await assert.rejects(fresh.change('add', { source: 'steam', id: '316190120' }), /Start the server once/);
});

test('Unturned keeps the rest of its download file, and never replaces one it cannot read', async () => {
    const file = `${DIR}\\Servers\\Mine\\WorkshopDownloadConfig.json`;
    const game = setup('unturned', { args: '-batchmode +InternetServer/Mine', files: { [file]: '{ "File_IDs": [111111111], "Query_Cache_Max_Age_Seconds": 600 }' } });
    await game.change('add', { source: 'steam', id: '222222222' });
    assert.deepStrictEqual(JSON.parse(game.disk.get(file)), { File_IDs: [111111111, 222222222], Query_Cache_Max_Age_Seconds: 600 });

    const broken = setup('unturned', { args: '+InternetServer/Mine', files: { [file]: '{ "File_IDs": [1,' } });
    await assert.rejects(broken.change('add', { source: 'steam', id: '222222222' }), /could not be read/);
});

test('Arma Reforger mods go in game.mods of the config the start line names', async () => {
    const file = `${DIR}\\my.json`;
    const game = setup('arma-reforger', { args: '-config "my.json"', files: { [file]: '{"publicPort":2001,"game":{"name":"A"}}' } });
    await game.change('add', { source: 'reforger', id: '591af5bda9f7ce8b' });
    assert.deepStrictEqual(JSON.parse(game.disk.get(file)).game, { name: 'A', mods: [{ modId: '591AF5BDA9F7CE8B' }] });
    await game.change('remove', { source: 'reforger', id: '591AF5BDA9F7CE8B' });
    assert.deepStrictEqual(JSON.parse(game.disk.get(file)).game.mods, []);
});

test('start line games add and remove their own switch only', async () => {
    const ark = setup('ark-survival-ascended', { args: 'TheIsland_WP?listen -server -log' });
    await ark.change('add', { source: 'curseforge', id: '928793' });
    await ark.change('add', { source: 'curseforge', id: '940975' });
    assert.strictEqual(ark.server.args, 'TheIsland_WP?listen -server -log -mods=928793,940975');
    await ark.change('remove', { source: 'curseforge', id: '928793' });
    await ark.change('remove', { source: 'curseforge', id: '940975' });
    assert.strictEqual(ark.server.args, 'TheIsland_WP?listen -server -log');

    const soulmask = setup('soulmask', { args: 'Level01_Main -server' });
    await soulmask.change('add', { source: 'steam', id: '3324057706' });
    assert.strictEqual(soulmask.server.args, 'Level01_Main -server -mod="3324057706"');
});

test("Garry's Mod has one collection, so a new one takes its place", async () => {
    const game = setup('garrys-mod', { args: '-console +maxplayers 16 +map gm_construct' });
    await game.change('add', { source: 'steam', id: '157384458' });
    await game.change('add', { source: 'steam', id: '222222222' });
    assert.strictEqual(game.server.args, '-console +maxplayers 16 +map gm_construct +host_workshop_collection 222222222');
    assert.deepStrictEqual(ids(await game.list()), ['steam:222222222']);
});

test('Project Zomboid keeps Workshop items and Mod IDs in their two lines', async () => {
    const file = `${DIR}\\Zomboid\\Server\\rsmserver.ini`;
    const args = `-cachedir="${DIR}\\Zomboid" -servername rsmserver`;
    const game = setup('project-zomboid', {
        args,
        files: { [file]: 'PVP=true\r\nMods=\r\nWorkshopItems=\r\n', [`${DIR}\\Zomboid\\server-console.txt`]: 'LOG : General> version=41.78.16 demo=false' },
    });

    await assert.rejects(game.change('add', { source: 'steam', id: '2398274461' }), /Mod ID/);
    await game.change('add', { source: 'steam', id: '2398274461', modId: 'Brita; Brita_2' });
    assert.strictEqual(game.disk.get(file), 'PVP=true\r\nMods=Brita;Brita_2\r\nWorkshopItems=2398274461\r\n');
    assert.deepStrictEqual(ids(await game.list()), ['steam:2398274461', 'modid:Brita', 'modid:Brita_2']);

    await game.change('remove', { source: 'modid', id: 'Brita' });
    assert.match(game.disk.get(file), /^Mods=Brita_2\r$/m);
    for (const bad of ['a\nRCONPassword=x', 'a=b']) {
        await assert.rejects(game.change('add', { source: 'modid', id: bad }), /Mod ID/);
    }
});

// Build 42 downloads a mod listed without the backslash, then does not use it.
test('Project Zomboid Build 42 writes each Mod ID with a backslash, and Build 42 is assumed', async () => {
    const file = `${DIR}\\Zomboid\\Server\\rsmserver.ini`;
    const args = `-cachedir="${DIR}\\Zomboid" -servername rsmserver`;
    for (const log of [null, 'LOG : General> version=42.23.0 bda9fe80f6 demo=false']) {
        const files = { [file]: 'Mods=\\tsarslib\r\nWorkshopItems=3402491515\r\n' };
        if (log) files[`${DIR}\\Zomboid\\server-console.txt`] = log;
        const game = setup('project-zomboid', { args, files });

        await game.change('add', { source: 'steam', id: '3402493701', modId: 'autotsartrailers' });
        assert.match(game.disk.get(file), /^Mods=\\tsarslib;\\autotsartrailers\r$/m);
        assert.deepStrictEqual(ids(await game.list()), ['steam:3402491515', 'steam:3402493701', 'modid:tsarslib', 'modid:autotsartrailers']);
        await assert.rejects(game.change('add', { source: 'modid', id: '\\autotsartrailers' }), /already added/);

        await game.change('remove', { source: 'modid', id: 'tsarslib' });
        assert.match(game.disk.get(file), /^Mods=\\autotsartrailers\r$/m);
    }
});

test("Don't Starve Together downloads and switches on each mod, keeping other settings", async () => {
    const root = 'C:\\Servers\\DST';
    const setupFile = `${root}\\mods\\dedicated_server_mods_setup.lua`;
    const cluster = `${root}\\saves\\Cluster_1`;
    const overrides = `${cluster}\\Master\\modoverrides.lua`;
    const caves = `${cluster}\\Caves\\modoverrides.lua`;
    const kept = 'return {\n  ["workshop-111111111"] = { enabled = true, configuration_options = { a = "} {" } },\n}\n';
    const game = setup('dont-starve-together', {
        workingDir: `${root}\\bin64`,
        args: `-persistent_storage_root "${root}" -conf_dir saves -cluster Cluster_1 -shard Master`,
        files: { [setupFile]: '--ServerModSetup("350811795")\nServerModSetup("111111111")\n', [overrides]: kept, [`${cluster}\\Caves\\server.ini`]: '[SHARD]' },
    });

    await game.change('add', { source: 'steam', id: '378160973' });
    assert.deepStrictEqual(ids(await game.list()), ['steam:111111111', 'steam:378160973']);
    assert.match(game.disk.get(overrides), /\["workshop-378160973"\] = \{ enabled = true \}/);
    assert.match(game.disk.get(caves), /workshop-378160973/);

    await game.change('remove', { source: 'steam', id: '111111111' });
    assert.doesNotMatch(game.disk.get(overrides), /111111111|configuration_options/);
    assert.match(game.disk.get(overrides), /workshop-378160973/);
    assert.match(game.disk.get(setupFile), /--ServerModSetup\("350811795"\)/);
});

test('only a listed mod can be removed', async () => {
    const game = setup('dont-starve-together', { workingDir: 'C:\\S\\bin64', files: { 'C:\\S\\mods\\dedicated_server_mods_setup.lua': 'ServerModSetup("111111111")\n' } });
    await assert.rejects(game.change('remove', { source: 'steam', id: '.*' }), /not in the list/);
    assert.strictEqual(game.disk.size, 1);
});

// What a contributor relies on: a game's own config file says where its mods come from.
test('a new game gets the Mods tab from its config block alone', async () => {
    const { ServerTypeRegistry } = await import('../public/configs/index.js');
    const { modSource, startList } = await import('../public/configs/mod-stores.js');
    const nexus = modSource({ id: 'thunder', label: 'Thunderstore', hint: 'Use the package name.', pattern: /^[\w-]{3,80}$/ });
    ServerTypeRegistry['made-up'] = { mods: startList(nexus, { flag: 'addons' }) };
    try {
        const game = setup('made-up', { args: '-port 1' });
        await game.change('add', { source: 'thunder', id: 'Some-Pack' });
        assert.strictEqual(game.server.args, '-port 1 -addons=Some-Pack');
        await assert.rejects(game.change('add', { source: 'thunder', id: 'a b' }), /Thunderstore/);
    } finally { delete ServerTypeRegistry['made-up']; }
});

test('every mods block in the game configs is complete', async () => {
    const { ServerTypeRegistry } = await import('../public/configs/index.js');
    const withMods = Object.entries(ServerTypeRegistry).filter(([, game]) => game.mods);
    assert.strictEqual(withMods.length, 8);
    for (const [type, { mods }] of withMods) {
        assert.ok(typeof mods.list === 'function' && typeof mods.change === 'function', type);
        for (const source of mods.sources) assert.ok(source.id && source.label && source.hint && typeof source.parse === 'function', type);
    }
});
