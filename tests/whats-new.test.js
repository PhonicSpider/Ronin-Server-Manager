'use strict';

// The What's new popup: when it shows, and what it takes from the website.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createWhatsNew, cleanNews } = require('../src/system/whats-new');

const entry = (id, title = id) => ({ id, title, text: `About ${id}` });
const setup = (options = {}) => {
    const file = options.file || path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-news-')), 'news-seen.json');
    const news = createWhatsNew({
        file, version: '1.12.0',
        bundled: () => ({ updates: options.manager || [entry('players')] }),
        fetchCitadel: options.fetchCitadel || (async () => ({ updates: [entry('dock')] })),
        connected: async () => options.connected || false,
    });
    return { news, file };
};

test('shows while something is unseen, and not again once seen', async () => {
    const { news, file } = setup();
    const first = await news.get();
    assert.strictEqual(first.show, true);
    assert.deepStrictEqual([first.manager[0].id, first.citadel[0].id, first.version], ['players', 'dock', '1.12.0']);

    news.seen(first);
    assert.strictEqual((await news.get()).show, false);
    assert.strictEqual((await setup({ file, manager: [entry('newer'), entry('players')] }).news.get()).show, true);
});

test('an unreachable website leaves the rest working and forgets nothing', async () => {
    const { news, file } = setup();
    news.seen(await news.get());

    const offline = await setup({ file, fetchCitadel: async () => { throw new Error('offline'); } }).news.get();
    assert.deepStrictEqual([offline.show, offline.citadel], [false, []]);
    news.seen(offline);
    assert.strictEqual((await news.get()).show, false, 'the Citadel entry is still seen');
});

test('a damaged record of what was seen only means it shows again', async () => {
    const { news, file } = setup();
    fs.writeFileSync(file, 'not json');
    assert.strictEqual((await news.get()).show, true);
});

test('website entries are limited to short plain text, newest five', () => {
    const long = 'x'.repeat(2000);
    const updates = [{ id: 'a', title: long, text: long, extra: 'no' }, { id: 7, title: 'n' }, null,
        ...['b', 'c', 'd', 'e', 'f'].map(id => entry(id))];
    const clean = cleanNews({ updates });
    assert.deepStrictEqual(clean.map(item => item.id), ['a', 'b', 'c', 'd', 'e']);
    assert.deepStrictEqual(Object.keys(clean[0]), ['id', 'title', 'text']);
    assert.ok(clean[0].title.length <= 100 && clean[0].text.length <= 300);
    assert.deepStrictEqual(cleanNews('<html>'), []);
});

test('the news shipped with the app is readable and fits', () => {
    const shipped = require('../public/news.json');
    assert.deepStrictEqual(cleanNews(shipped), shipped.updates);
});

test('a later read that fails keeps what was already read', async () => {
    let calls = 0;
    const { news } = setup({ fetchCitadel: async () => { if (calls++) throw new Error('slow'); return { updates: [entry('dock')] }; } });
    await news.get();
    assert.deepStrictEqual((await news.get()).citadel.map(item => item.id), ['dock']);
});
