'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { createCatalog, friendsNeed, neoforgePrefix } = require('../src/mods/minecraft-catalog');

// Answers by the first route whose text is in the address.
function fake(routes) {
    const asked = [];
    const fetch = async (url, options) => {
        asked.push({ url: String(url), options });
        const route = Object.keys(routes).find(key => String(url).includes(key));
        if (!route) return new Response('', { status: 404 });
        const body = routes[route];
        return new Response(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
    };
    return { asked, catalog: createCatalog({ fetch, userAgent: 'Ronin-Server-Manager/9.9.9' }) };
}

test('says whether friends need a mod only when that is known', () => {
    assert.strictEqual(friendsNeed(['client_and_server']), 'yes');
    assert.strictEqual(friendsNeed('server_only'), 'no');
    assert.strictEqual(friendsNeed(['client_or_server_prefers_both']), 'no');
    assert.strictEqual(friendsNeed(['unknown']), 'unknown');
    assert.strictEqual(friendsNeed(undefined), 'unknown');
});

test('searches mods that run on a server with this loader and version', async () => {
    const { asked, catalog } = fake({ '/v2/search': { hits: [
        { project_id: 'aaa', title: 'Map', downloads: 12, icon_url: 'https://cdn.modrinth.com/i.png', environment: ['server_only'] },
        { project_id: 'bbb', title: 'Minimap', downloads: 5, environment: ['client_only'] },
    ] } });
    const found = await catalog.searchMods({ query: 'map', loader: 'fabric', gameVersion: '1.21.1' });
    assert.deepStrictEqual(found, [{ projectId: 'aaa', title: 'Map', description: '', downloads: 12, icon: 'https://cdn.modrinth.com/i.png', friends: 'no' }]);
    const url = new URL(asked[0].url);
    assert.deepStrictEqual(JSON.parse(url.searchParams.get('facets')), [['project_type:mod'], ['categories:fabric'], ['versions:1.21.1']]);
    assert.strictEqual(url.searchParams.get('index'), 'relevance');
    assert.strictEqual(asked[0].options.headers['User-Agent'], 'Ronin-Server-Manager/9.9.9');
});

test('shows the most downloaded first when nothing is typed', async () => {
    const { asked, catalog } = fake({ '/v2/search': { hits: [] } });
    await catalog.searchPacks({ query: '  ' });
    assert.strictEqual(new URL(asked[0].url).searchParams.get('index'), 'downloads');
});

test('gives the newest release of a project with its file and what it needs', async () => {
    const version = (id, type) => ({
        id, project_id: 'aaa', version_type: type, version_number: id, environment: 'client_and_server',
        game_versions: ['1.21.1'], loaders: ['fabric'],
        files: [{ primary: true, filename: `${id}.jar`, url: 'https://cdn.modrinth.com/x.jar', hashes: { sha512: 'f' }, size: 3 }],
        dependencies: [{ project_id: 'lib', dependency_type: 'required' }, { project_id: 'opt', dependency_type: 'optional' }],
    });
    const { catalog } = fake({ '/v2/project/aaa/version': [version('beta2', 'beta'), version('one', 'release')] });
    assert.deepStrictEqual(await catalog.latest('aaa', { loader: 'fabric', gameVersion: '1.21.1' }), {
        projectId: 'aaa', versionId: 'one', version: 'one', friends: 'yes', requires: ['lib'],
        file: { name: 'one.jar', url: 'https://cdn.modrinth.com/x.jar', sha512: 'f', size: 3 },
    });
});

test('finds the vanilla server and the Java it needs', async () => {
    const { catalog } = fake({
        version_manifest: { latest: { release: '26.4.1' }, versions: [
            { id: '26.4.1', type: 'release', url: 'https://piston-meta.mojang.com/v1/packages/a/26.4.1.json' },
            { id: '26.4.1-rc-4', type: 'snapshot', url: 'https://piston-meta.mojang.com/v1/packages/b/rc.json' },
        ] },
        '26.4.1.json': { javaVersion: { majorVersion: 25 }, downloads: { server: { url: 'https://piston-data.mojang.com/s.jar', sha1: 'abc', size: 10 } } },
    });
    assert.deepStrictEqual(await catalog.releases(), ['26.4.1']);
    assert.deepStrictEqual(await catalog.vanilla('26.4.1'), { java: 25, url: 'https://piston-data.mojang.com/s.jar', sha1: 'abc', size: 10 });
    await assert.rejects(catalog.vanilla('0.0'), /no server for Minecraft 0\.0/);
});

test('builds the Fabric and NeoForge addresses', async () => {
    assert.strictEqual(neoforgePrefix('1.21.1'), '21.1.');
    assert.strictEqual(neoforgePrefix('1.21'), '21.0.');
    assert.strictEqual(neoforgePrefix('26.4'), '26.4.0.');
    assert.strictEqual(neoforgePrefix('26.4.1'), '26.4.1.');
    const { catalog } = fake({
        '/versions/loader': [{ version: '0.21.0', stable: false }, { version: '0.20.1', stable: true }],
        '/versions/installer': [{ version: '2.0.1', stable: true }],
        '.sha256': 'a'.repeat(64),
        '/api/maven/versions': { versions: ['21.1.9', '21.1.10', '21.1.11-beta', '21.10.1'] },
    });
    assert.deepStrictEqual(await catalog.fabric('1.21.1'), {
        loaderVersion: '0.20.1', url: 'https://meta.fabricmc.net/v2/versions/loader/1.21.1/0.20.1/2.0.1/server/jar',
    });
    assert.strictEqual(await catalog.neoforgeFor('1.21.1'), '21.1.10');
    assert.deepStrictEqual(await catalog.neoforge('21.1.10'), {
        url: 'https://maven.neoforged.net/releases/net/neoforged/neoforge/21.1.10/neoforge-21.1.10-installer.jar', sha256: 'a'.repeat(64),
    });
    await assert.rejects(catalog.neoforge('../x'), /version/);
});

test('turns a small picture into data for the page and drops anything else', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4E, 0x47, 1, 2]);
    const { catalog } = fake({ 'good.png': png, 'bad.png': '<svg onload=x>' });
    assert.strictEqual(await catalog.picture('https://cdn.modrinth.com/good.png'), `data:image/png;base64,${png.toString('base64')}`);
    assert.strictEqual(await catalog.picture('https://cdn.modrinth.com/bad.png'), null);
    assert.strictEqual(await catalog.picture('https://example.com/good.png'), null);
    assert.strictEqual(await catalog.picture(null), null);
});

test('says plainly when the service cannot be reached', async () => {
    const catalog = createCatalog({ fetch: async () => { throw new Error('ENOTFOUND'); }, userAgent: 'x' });
    await assert.rejects(catalog.searchPacks({}), /Modrinth could not be reached\. Check the internet connection/);
});

test('asks Fabric for a pinned loader', async () => {
    const { catalog } = fake({ '/versions/loader': [{ version: '0.20.1', stable: true }], '/versions/installer': [{ version: '2.0.1', stable: true }] });
    assert.strictEqual((await catalog.fabric('1.21.1', '0.16.0')).url, 'https://meta.fabricmc.net/v2/versions/loader/1.21.1/0.16.0/2.0.1/server/jar');
});
