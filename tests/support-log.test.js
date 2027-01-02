'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSupportLog, createAddressLabels } = require('../src/system/support-log');

const HOUR = 3600_000;
const tempFolder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-support-'));
const everything = folder => fs.readdirSync(folder).map(name => fs.readFileSync(path.join(folder, name), 'utf8')).join('\n');

function make(options = {}) {
    const folder = options.folder || tempFolder();
    const clock = options.clock || { at: Date.parse('2026-12-30T12:00:00Z') };
    const log = createSupportLog({
        folder,
        now: () => clock.at,
        ownAddresses: () => ['192.168.1.10', 'fe80::1%12'],
        secretsFor: () => ['hunter2pass'],
        ...options,
    });
    return { log, folder, clock };
}
const texts = page => page.lines.map(line => line.text);

test('lines come back newest first, timed with the PC offset', () => {
    const { log, clock } = make();
    log.add('s1', 'first\n');
    clock.at += 1000;
    log.add('s1', 'second\r\n');
    const page = log.page('s1');
    assert.deepStrictEqual(texts(page), ['second', 'first']);
    assert.match(page.lines[0].at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}[+-]\d\d:\d\d$/);
    assert.strictEqual(Date.parse(page.lines[0].at), clock.at);
    assert.strictEqual(Date.parse(page.from), clock.at - 1000);
    assert.strictEqual(page.version, 1);
    assert.strictEqual(page.next, null);
});

test('text printed in pieces is put back together before anything is hidden', () => {
    const { log, folder } = make();
    log.add('s1', 'password hunt');
    log.add('s1', 'er2pass from 203.0.');
    log.add('s1', '113.7:25565 joined\nhalf a li');
    log.flush();
    assert.deepStrictEqual(texts(log.page('s1')), ['half a li', 'password [hidden] from Player A:25565 joined']);
    assert.doesNotMatch(everything(folder), /hunter2pass|203\.0\.113/);
});

test('one address keeps one label across logs and two never share one', () => {
    const { log } = make();
    log.add('s1', '203.0.113.7 and 192.168.1.55 and 2001:db8::5\n');
    log.add('s2', '[2001:0DB8:0:0:0:0:0:5]:27015 ::ffff:203.0.113.7 198.51.100.2\n');
    assert.strictEqual(texts(log.page('s1'))[0], 'Player A and Player B and Player C');
    assert.strictEqual(texts(log.page('s2'))[0], '[Player C]:27015 Player A Player D');
});

test('this PC, loopback, versions and times are left alone', () => {
    const { log } = make();
    const line = '[12:34:56] bind 0.0.0.0:25565 [::]:1 local 127.0.0.1 ::1 192.168.1.10 fe80::1 version 1.2.3.4 v1.0.0.1 Windows 10.0.26100.1 Foo::Add 1.21.1';
    log.add('s1', `${line}\n`);
    assert.strictEqual(texts(log.page('s1'))[0], line);
});

test('the Windows user name is not kept', () => {
    const { log } = make();
    log.add(null, 'Could not read C:\\Users\\Some One\\Desktop\\x.json and C:/Users/other/y\n');
    assert.strictEqual(texts(log.page(null))[0], 'Could not read C:\\Users\\[user]\\Desktop\\x.json and C:/Users/[user]/y');
});

test('letters carry on after a restart, no address is saved, and the log says so', () => {
    const folder = tempFolder();
    const file = path.join(folder, 'labels.json');
    createAddressLabels({ file }).label('203.0.113.7 203.0.113.8');
    assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /203\.0/);

    const { log } = make({ folder });
    log.add('s1', 'hello 203.0.113.9\n');
    const page = log.page('s1');
    assert.strictEqual(texts(page)[0], 'hello Player C');
    assert.match(texts(page)[1], /player labels restarted/i);
});

test('labels go past Z', () => {
    const labels = createAddressLabels({ file: path.join(tempFolder(), 'labels.json') });
    const all = Array.from({ length: 28 }, (_, index) => labels.label(`203.0.113.${index + 1}`));
    assert.deepStrictEqual(all.slice(25), ['Player Z', 'Player AA', 'Player AB']);
});

test('lines older than 24 hours are dropped, from the file too', () => {
    const { log, folder, clock } = make();
    log.add('s1', 'old line\n');
    log.flush();
    clock.at += 24 * HOUR + 1;
    log.add('s2', 'another server\n');
    log.flush();
    assert.deepStrictEqual(texts(log.page('s1')), []);
    assert.strictEqual(log.page('s1').from, null);
    assert.doesNotMatch(everything(folder), /old line/);
});

test('a log past its size limit loses its oldest lines', () => {
    const { log, folder } = make({ maxBytes: 2000 });
    for (let index = 0; index < 100; index++) log.add('s1', `line number ${index}\n`);
    log.flush();
    const kept = texts(log.page('s1'));
    assert.strictEqual(kept[0], 'line number 99');
    assert.ok(kept.length < 100 && kept.length > 10, `${kept.length} kept`);
    const sizes = fs.readdirSync(folder).map(name => fs.statSync(path.join(folder, name)).size);
    assert.ok(Math.max(...sizes) <= 2000);
});

test('pages hold every line once, however new lines arrive between them', () => {
    const { log, clock } = make({ pageCharacters: 30 });
    for (let index = 0; index < 10; index++) log.add('s1', `line number ${index}\n`);
    const seen = [];
    let page = log.page('s1');
    for (;;) {
        seen.push(...texts(page));
        assert.ok(texts(page).join('').length <= 30);
        if (!page.next) break;
        log.add('s1', 'newer\n');
        clock.at += 1;
        page = log.page('s1', page.next);
    }
    assert.deepStrictEqual(seen, Array.from({ length: 10 }, (_, index) => `line number ${9 - index}`));
});

test('a cursor whose lines have aged out gets no lines', () => {
    const { log, clock } = make({ pageCharacters: 5 });
    log.add('s1', 'aaaa\nbbbb\n');
    const { next } = log.page('s1');
    clock.at += 25 * HOUR;
    log.add('s1', 'cccc\n');
    assert.deepStrictEqual(log.page('s1', next), { version: 1, lines: [], next: null, from: log.page('s1').from });
});

// Oldest first, as the line was printed.
const printed = (log, source = 's1') => texts(log.page(source)).reverse();

test('a long line is kept whole, in pieces of at most 2000 characters', () => {
    const { log } = make();
    const line = Array.from({ length: 900 }, (_, index) => `word${index}`).join(' ');
    log.add('s1', `${line}\n`);
    const pieces = printed(log);
    assert.ok(pieces.length > 1 && pieces.every(piece => piece.length <= 2000));
    assert.strictEqual(pieces.join(''), line);
});

test('an address across a piece boundary is labelled before the split', () => {
    const { log, folder } = make();
    log.add('s1', `${'x'.repeat(1994)} 203.0.113.7 hunter2pass\n`);
    assert.strictEqual(printed(log).join(''), `${'x'.repeat(1994)} Player A [hidden]`);
    assert.doesNotMatch(everything(folder), /203\.0|hunter2/);
});

test('a line with no end does not show an address or password cut in two', () => {
    for (const secret of ['203.0.113.7', 'hunter2pass']) {
        const { log, folder } = make();
        const start = `${'word '.repeat(1598)}end4 ${secret.slice(0, 7)}`;
        log.add('s1', start);
        log.add('s1', `${secret.slice(7)} done\n`);
        log.flush();
        assert.ok(start.length >= 8000);
        assert.match(printed(log).join(''), /(Player A|\[hidden\]) done$/);
        assert.doesNotMatch(everything(folder), /203\.0|hunter2/);
    }
});

test('a line past 64000 characters is cut before the word it would split', () => {
    const { log, folder } = make();
    log.add('s1', `${'word '.repeat(12_798)}tail 203.0.113.7 more\n`);
    const whole = printed(log).join('');
    assert.match(whole, /tail \[cut\]$/);
    assert.ok(whole.length <= 64_010);
    assert.doesNotMatch(everything(folder), /203\.0/);
});

test('order survives a restart', () => {
    const folder = tempFolder();
    const first = make({ folder });
    first.log.add('s1', 'before\n');
    first.log.flush();
    const second = make({ folder });
    second.log.add('s1', 'after\n');
    assert.deepStrictEqual(texts(second.log.page('s1')), ['after', 'before']);
});

test('a server id cannot name a file outside the folder', () => {
    const { log, folder } = make();
    log.add('..\\..\\escape', 'hello\n');
    log.flush();
    assert.strictEqual(fs.readdirSync(folder).length, 1);
    assert.strictEqual(texts(log.page('..\\..\\escape'))[0], 'hello');
});

test('a huge line is handled quickly', () => {
    const { log } = make();
    const started = Date.now();
    for (let index = 0; index < 20; index++) log.add('s1', `${'a'.repeat(200_000)}\n${'ab.'.repeat(1300)}\n`);
    assert.ok(Date.now() - started < 1500, `${Date.now() - started} ms`);
});
