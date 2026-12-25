'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');

const load = async (file) => import(pathToFileURL(path.join(__dirname, '..', 'public', 'configs', file)).href);
const setup = async () => ({ ...(await load('rcon-args.js')), games: (await load('index.js')).ServerTypeRegistry });

test('a password typed only in the box reaches the start-up line of every game that needs it there', async () => {
    const { syncRcon, games } = await setup();
    const expected = {
        'ark': /ServerAdminPassword=s3cret( |\?)/,
        'ark-survival-ascended': /ServerAdminPassword=s3cret( |\?)/,
        'rust': /\+rcon\.password "s3cret"/,
        'soulmask': /-rconpsw="s3cret"/,
    };
    for (const [slug, pattern] of Object.entries(expected)) {
        const result = syncRcon(games[slug], { args: games[slug].defaults.customArgs, apiPort: '', apiPass: 's3cret' });
        assert.match(result.args, pattern, slug);
        assert.strictEqual(result.apiPass, 's3cret', slug);
    }
});

test('a password typed only in the start-up line fills the box', async () => {
    const { syncRcon, games } = await setup();
    const result = syncRcon(games.rust, { args: '+rcon.port 29000 +rcon.password "abc"', apiPort: '', apiPass: '' });
    assert.deepStrictEqual(result, { args: '+rcon.port 29000 +rcon.password "abc"', apiPort: '29000', apiPass: 'abc' });
});

test('when editing, whichever of the two was changed wins', async () => {
    const { syncRcon, games } = await setup();
    const before = { args: 'Map?ServerAdminPassword=old -log', apiPort: '27020', apiPass: 'old' };
    const lineEdited = syncRcon(games.ark, { ...before, args: 'Map?ServerAdminPassword=new -log' }, before);
    assert.strictEqual(lineEdited.apiPass, 'new');
    const boxEdited = syncRcon(games.ark, { ...before, apiPass: '$&new' }, before);
    assert.strictEqual(boxEdited.args, 'Map?ServerAdminPassword=$&new -log');
});

test('a password that would break the start-up line is refused, and other games are left alone', async () => {
    const { syncRcon, games } = await setup();
    assert.match(syncRcon(games.ark, { args: '-ServerAdminPassword=', apiPort: '', apiPass: 'two words' }).error, /space/);
    assert.match(syncRcon(games.rust, { args: '+rcon.password ""', apiPort: '', apiPass: 'a"b' }).error, /quote/);
    const untouched = { args: '-anything', apiPort: '1', apiPass: 'two words' };
    assert.deepStrictEqual(syncRcon(games.valheim, untouched), untouched);
});
