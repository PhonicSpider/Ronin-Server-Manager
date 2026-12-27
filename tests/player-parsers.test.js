'use strict';

const test = require('node:test');
const assert = require('node:assert');

const load = () => import('../public/configs/player-parsers.js');
const one = players => players[0];

test('Minecraft names come from the list reply', async () => {
    const { minecraftList } = await load();
    assert.deepStrictEqual(minecraftList('There are 2 of a max of 20 players online: Ada, Bo_2').map(p => p.name), ['Ada', 'Bo_2']);
    assert.deepStrictEqual(minecraftList('There are 0 of a max of 20 players online:'), []);
});

test('Minecraft inventory reads new and old item counts and skips items inside items', async () => {
    const { minecraftInventory } = await load();
    const reply = 'Ada has the following entity data: [{Slot: 0b, id: "minecraft:diamond_pickaxe", count: 1}, '
        + '{Slot: 1b, id: "minecraft:shulker_box", count: 1, components: {"minecraft:container": [{slot: 0, item: {id: "minecraft:dirt", count: 5}}]}}, '
        + '{Slot: 2b, Count: 42b, id: "minecraft:torch"}]';
    assert.deepStrictEqual(minecraftInventory(reply), [
        { item: 'Diamond Pickaxe', count: 1 }, { item: 'Shulker Box', count: 1 }, { item: 'Torch', count: 42 },
    ]);
    assert.strictEqual(minecraftInventory('No entity was found'), null);
});

test('Minecraft single values', async () => {
    const { minecraftValue } = await load();
    assert.strictEqual(minecraftValue('Ada has the following entity data: 23'), '23');
    assert.strictEqual(minecraftValue('Ada has the following entity data: 20.0f'), '20');
    assert.strictEqual(minecraftValue('Ada has the following entity data: 18.5f'), '18.5');
    assert.strictEqual(minecraftValue('Ada has the following entity data: [1.5d, 64.0d, -30.2d]'), '2, 64, -30');
    assert.strictEqual(minecraftValue('No entity was found'), null);
});

test('Terraria names, never the address', async () => {
    const { terrariaList } = await load();
    const players = terrariaList('Ada Lovelace (192.168.1.5:50123)\n1 player connected.');
    assert.deepStrictEqual(players, [{ id: 'Ada Lovelace', name: 'Ada Lovelace', info: [] }]);
});

test('7 Days to Die players with level, health and ping', async () => {
    const { sevenDaysList, sevenDaysInventory } = await load();
    const reply = '1. id=171, Ada, pos=(10.5, 61.1, -200.0), rot=(0.0, 90.0, 0.0), remote=True, health=88, deaths=1, zombies=5, players=0, score=5, level=7, pltfmid=Steam_7656, crossid=EOS_0002, ip=10.0.0.9, ping=30\nTotal of 1 in the game';
    const player = one(sevenDaysList(reply));
    assert.strictEqual(player.id, '171');
    assert.strictEqual(player.name, 'Ada');
    assert.deepStrictEqual(player.info.find(([label]) => label === 'Level'), ['Level', '7']);
    assert.ok(!JSON.stringify(player).includes('10.0.0.9'));
    assert.deepStrictEqual(sevenDaysInventory('Belt of player Ada:\n    Slot 0: 001 * gunPistol - quality: 3\nBagpack of player Ada:\n    Slot 4: 012 * foodCanChili'), [
        { item: 'gunPistol', count: 1 }, { item: 'foodCanChili', count: 12 },
    ]);
    assert.strictEqual(sevenDaysInventory('Playerdata not found'), null);
});

test('ARK numbered list', async () => {
    const { arkList } = await load();
    assert.deepStrictEqual(arkList('0. Ada, 76561198000000001\n1. Bo, 76561198000000002').map(p => [p.id, p.name]), [['76561198000000001', 'Ada'], ['76561198000000002', 'Bo']]);
    assert.deepStrictEqual(arkList('No Players Connected'), []);
});

test('Conan table', async () => {
    const { conanList } = await load();
    const reply = 'Idx | Char name | Player name | User ID | Platform ID | Platform Name\n0 | Conan | Ada#1 | A1B2 | 7656 | Steam';
    const player = one(conanList(reply));
    assert.strictEqual(player.name, 'Conan');
    assert.strictEqual(player.id, 'A1B2');
});

test('Rust JSON, without the address', async () => {
    const { rustList } = await load();
    const player = one(rustList(JSON.stringify([{ SteamID: '7656', DisplayName: 'Ada', Ping: 40, Address: '10.0.0.9:2', ConnectedSeconds: 3725, Health: 87.6 }])));
    assert.strictEqual(player.id, '7656');
    assert.strictEqual(player.connectedSeconds, 3725);
    assert.deepStrictEqual(player.info, [['Health', '88'], ['Ping', '40 ms'], ['Steam ID', '7656']]);
    assert.deepStrictEqual(rustList('not json'), []);
});

test('Palworld REST players, without the address', async () => {
    const { palworldList } = await load();
    const player = one(palworldList([{ name: 'Ada', userId: 'steam_1', level: 12, ping: 33.4, location_x: 10.4, location_y: -5.6, ip: '10.0.0.9' }]));
    assert.strictEqual(player.id, 'steam_1');
    assert.deepStrictEqual(player.info, [['Level', '12'], ['Ping', '33 ms'], ['Location', '10, -6'], ['User ID', 'steam_1']]);
});

test('Project Zomboid names', async () => {
    const { zomboidList } = await load();
    assert.deepStrictEqual(zomboidList('Players connected (2): \n-Ada\n-Bo').map(p => p.name), ['Ada', 'Bo']);
});

test('Space Engineers players', async () => {
    const { vrageList } = await load();
    const player = one(vrageList([{ SteamID: '7656', DisplayName: 'Ada', FactionName: 'Reds', PromoteLevel: 4, Ping: 21 }]));
    assert.deepStrictEqual(player.info, [['Faction', 'Reds'], ['Rank', 'Admin'], ['Ping', '21 ms'], ['Steam ID', '7656']]);
});

test('Squad lists only connected players', async () => {
    const { squadList } = await load();
    const reply = '----- Active Players -----\nID: 3 | Online IDs: EOS: 0002aa steam: 765000 | Name: Ada | Team ID: 1 | Squad ID: 2\n----- Recently Disconnected Players [Max of 15] -----\nID: 4 | Name: Cy';
    const player = one(squadList(reply));
    assert.strictEqual(player.id, '3');
    assert.deepStrictEqual(player.info, [['Team', '1'], ['Squad', '2']]);
    assert.strictEqual(squadList(reply).length, 1);
});

test('Soulmask columns are read by their headings', async () => {
    const { soulmaskList } = await load();
    const player = one(soulmaskList('| Account | PlayerName | Level |\n| 7656 | Ada | 9 |'));
    assert.strictEqual(player.name, 'Ada');
    assert.deepStrictEqual(player.info, [['Account', '7656'], ['Level', '9']]);
    assert.deepStrictEqual(soulmaskList('| Account | PlayerName |'), []);
});

test('Source status in the three shapes, without addresses or bots', async () => {
    const { sourceList } = await load();
    const tf2 = '# userid name                uniqueid            connected ping loss state  adr\n#      2 "Ada"            [U:1:123]           01:05:02    45    0 active 10.0.0.9:27005\n#      3 "Bot Bill"       BOT                                     active';
    const l4d2 = '# 4 1 "Bo" STEAM_1:0:55 12:30 60 0 active 30000 10.0.0.8:27005';
    const cs2 = '  id     time ping loss      state   rate adr name\n     0    01:23   12    0     active 786432 10.0.0.7:27005 \'Cy\'\n 65535 [NoChan]    0    0 challenging      0 \'\'';
    const ada = one(sourceList(tf2));
    assert.deepStrictEqual([ada.id, ada.name, ada.connectedSeconds, sourceList(tf2).length], ['2', 'Ada', 3902, 1]);
    assert.strictEqual(one(sourceList(l4d2)).id, '4');
    assert.deepStrictEqual([one(sourceList(cs2)).id, one(sourceList(cs2)).name, sourceList(cs2).length], ['0', 'Cy', 1]);
    assert.ok(!/10\.0\.0/.test(JSON.stringify([sourceList(tf2), sourceList(l4d2), sourceList(cs2)])));
});

test("Don't Starve Together players", async () => {
    const { dstList } = await load();
    assert.deepStrictEqual(dstList('[00:01:02]: [1] (KU_aBc-1) Ada <wilson>').map(p => [p.id, p.name]), [['KU_aBc-1', 'Ada']]);
});
