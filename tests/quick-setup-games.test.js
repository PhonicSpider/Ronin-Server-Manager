'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');

const load = async (file) => import(pathToFileURL(path.join(__dirname, '..', 'public', 'configs', file)).href);
const setup = async () => ({ ...(await load('quick-setup.js')), games: (await load('index.js')).ServerTypeRegistry });

const DIR = 'C:\\S\\g';
// Every port moved by 100, as for a second server.
const context = (game, extra = {}) => ({
    installDir: DIR, ports: Object.fromEntries(game.firewallPorts.map(def => [def.id, def.default + 100])),
    files: {}, lists: {}, fresh: true, memoryGB: 32, newPassword: () => 'Gen1234567890abc', ...extra,
});
const build = async (slug, answers = {}, extra) => {
    const { buildSetup, validate, games } = await setup();
    assert.deepStrictEqual(validate(games[slug], answers), [], slug);
    return buildSetup(games[slug], answers, context(games[slug], extra));
};

for (const [slug, cfg, map] of [
    ['counter-strike-2', 'game\\csgo\\cfg\\server.cfg', 'de_dust2'],
    ['team-fortress-2', 'tf\\cfg\\server.cfg', 'ctf_2fort'],
    ['garrys-mod', 'garrysmod\\cfg\\server.cfg', 'gm_construct'],
]) {
    test(`${slug}: settings go to server.cfg, the map and ports to the start line`, async () => {
        const built = await build(slug, { name: 'Friday $& Night', password: 'pw1', players: '12' });
        assert.strictEqual(built.writes[0].relPath, cfg);
        assert.strictEqual(built.writes[0].content, 'hostname "Friday $& Night"\nsv_password "pw1"\nrcon_password "Gen1234567890abc"\n');
        assert.match(built.args, /-port 27115 /);
        assert.match(built.args, /maxplayers 12 /);
        assert.match(built.args, new RegExp(`\\+map ${map}$`));
        assert.strictEqual(built.apiPort, '27115');
        assert.strictEqual(built.apiPass, 'Gen1234567890abc');
        assert.ok(!built.args.includes('sv_setsteamaccount'));
    });

    test(`${slug}: an existing server.cfg keeps its other lines and its RCON password`, async () => {
        const before = '// mine\r\nsv_cheats 0\r\nhostname "Old"\r\nrcon_password "keepme"\r\n';
        const built = await build(slug, { name: 'New', token: 'ABC123' }, { files: { [cfg]: before } });
        assert.strictEqual(built.writes[0].content, '// mine\r\nsv_cheats 0\r\nhostname "New"\r\nrcon_password "keepme"\r\nsv_password ""\r\n');
        assert.strictEqual(built.apiPass, 'keepme');
        assert.match(built.args, /\+sv_setsteamaccount ABC123 /);
    });
}
