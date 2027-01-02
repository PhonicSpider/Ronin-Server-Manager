'use strict';

// Which installed game servers have a newer version waiting.
const test = require('node:test');
const assert = require('node:assert');
const { createGameUpdates, parseAppInfo, installedBuild } = require('../src/upkeep/game-updates');

// The shape SteamCMD prints for +app_info_print.
const appInfo = builds => Object.entries(builds).map(([id, build]) =>
    `AppID : ${id}, change number : 1\r\n"${id}"\r\n{\r\n\t"depots"\r\n\t{\r\n\t\t"branches"\r\n\t\t{\r\n\t\t\t"public"\r\n\t\t\t{\r\n\t\t\t\t"buildid"\t\t"${build}"\r\n\t\t\t}\r\n\t\t}\r\n\t}\r\n}\r\n`).join('');
const manifest = (build, beta) => `"AppState"\n{\n\t"buildid"\t\t"${build}"\n${beta ? `\t"UserConfig"\n\t{\n\t\t"BetaKey"\t\t"${beta}"\n\t}\n` : ''}}`;

const server = (id, type) => ({ id, type });
const PLANS = {
    pal: { root: 'C:\\pal', appId: '2394010' },
    rust: { root: 'C:\\rust', appId: '258550' },
    tml: { root: 'C:\\tml', release: { repository: 'tModLoader/tModLoader' } },
};

function setup(over = {}) {
    const asked = [];
    const seen = [];
    const games = createGameUpdates({
        getServers: () => [server('p', 'pal'), server('r', 'rust'), server('t', 'tml'), server('m', 'minecraft')],
        updatePlan: async ({ type }) => { if (!PLANS[type]) throw new Error('cannot'); return PLANS[type]; },
        readManifest: (root) => ({ 'C:\\pal': manifest('100'), 'C:\\rust': manifest('7') })[root] ?? '',
        readRelease: () => 'v1',
        askSteam: async ids => { asked.push(ids); return appInfo({ 2394010: '101', 258550: '7' }); },
        latestRelease: async () => 'v2',
        onChange: state => seen.push(state),
        ...over,
    });
    return { games, asked, seen };
}

test('reads the public build of each game from what SteamCMD prints', () => {
    assert.deepStrictEqual(parseAppInfo(appInfo({ 10: '5', 20: '6' }), ['10', '20', '30']), { 10: '5', 20: '6' });
});

test('a server on a test branch or with no record is left alone', () => {
    assert.strictEqual(installedBuild(manifest('9')), '9');
    assert.strictEqual(installedBuild(manifest('9', 'experimental')), null);
    assert.strictEqual(installedBuild(''), null);
});

test('lists the servers that are behind, asking Steam once for all of them', async () => {
    const { games, asked, seen } = setup();
    const state = await games.check();
    assert.deepStrictEqual(Object.keys(state.updates).sort(), ['p', 't']);
    assert.deepStrictEqual(state.updates.p, { installed: '100', latest: '101' });
    assert.deepStrictEqual(asked, [['2394010', '258550']]);
    assert.deepStrictEqual([seen[0].checking, seen.at(-1).checking], [true, false]);
});

test('a check that cannot reach Steam keeps what was already known', async () => {
    let fail = false;
    const { games } = setup({ askSteam: async () => { if (fail) throw new Error('offline'); return appInfo({ 2394010: '101', 258550: '7' }); } });
    await games.check();
    fail = true;
    assert.ok((await games.check()).updates.p);
});

test('two checks asked for together run once', async () => {
    const { games, asked } = setup();
    await Promise.all([games.check(), games.check()]);
    assert.strictEqual(asked.length, 1);
});

// SteamCMD sometimes spends a run updating itself and prints no games.
test('asks Steam once more when the first answer names no game', async () => {
    let calls = 0;
    const { games } = setup({ askSteam: async () => (calls++ ? appInfo({ 2394010: '101', 258550: '7' }) : 'Update complete, launching...') });
    assert.ok((await games.check()).updates.p);
    assert.strictEqual(calls, 2);
});
