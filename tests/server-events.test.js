const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createServerEvents } = require('../src/servers/server-events');

const DAY = 24 * 60 * 60 * 1000;

function setup({ file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-events-')), 'events.json') } = {}) {
    let time = Date.parse('2026-12-30T12:00:00Z');
    const timers = [];
    const events = createServerEvents({ file, now: () => time, schedule: (run, wait) => { timers.push({ run, wait }); return {}; } });
    const sent = [];
    return { events, file, sent, timers, wait: (ms) => { time += ms; }, connect: () => events.connect(event => { sent.push(event); return true; }) };
}
const codes = list => list.map(event => event.code);

test('a first request gets the place to start from and no old news', () => {
    const { events } = setup();
    events.record('a', 'server-started');
    const first = events.since({});
    assert.deepStrictEqual([first.events, first.next, first.more], [[], 1, false]);
    assert.match(first.stream, /^[A-Za-z0-9_-]{1,64}$/);
});

test('an event carries only its number, server, time and code', () => {
    const { events } = setup();
    const { stream } = events.since({});
    events.record('a', 'server-crashed');
    events.record(null, 'manager-updated', { version: '1.12.18' });
    events.record('a', 'manager-updated', { version: 'C:\\Users\\someone' });
    const [crash, updated, odd] = events.since({ stream, after: 0 }).events;
    assert.deepStrictEqual(crash, { seq: 1, serverId: 'a', at: '2026-12-30T12:00:00.000Z', code: 'server-crashed' });
    assert.deepStrictEqual([updated.serverId, updated.version], [null, '1.12.18']);
    assert.strictEqual(odd.version, undefined);
});

test('an unknown code is not kept', () => {
    const { events } = setup();
    events.record('a', 'backup-automatic');
    assert.strictEqual(events.since({}).next, 0);
});

test('replays 200 at a time and says when there is more', () => {
    const { events } = setup();
    const { stream } = events.since({});
    for (let i = 0; i < 250; i++) events.record('a', 'server-started');
    const first = events.since({ stream, after: 0 });
    assert.deepStrictEqual([first.events.length, first.next, first.more], [200, 200, true]);
    const second = events.since({ stream, after: first.next });
    assert.deepStrictEqual([second.events.length, second.next, second.more], [50, 250, false]);
});

test('keeps the newest 1,000 and nothing older than a day, across restarts', () => {
    const { events, file, wait } = setup();
    const { stream } = events.since({});
    events.record('a', 'server-stopped');
    wait(DAY + 1000);
    for (let i = 0; i < 1005; i++) events.record('a', 'server-started');
    const again = setup({ file }).events;
    const replay = again.since({ stream, after: 0 });
    assert.strictEqual(replay.events[0].seq, 7);
    wait(DAY + 1000);
    assert.deepStrictEqual(events.since({ stream, after: 0 }).events, []);
});

test('a changed stream starts again from the beginning', () => {
    const { events } = setup();
    events.record('a', 'server-started');
    assert.strictEqual(events.since({ stream: 'old', after: 99 }).events.length, 1);
});

test('pushes nothing until the replay is finished, then only what is new', () => {
    const { events, sent, connect } = setup();
    const { stream } = events.since({});
    events.record('a', 'server-started');
    connect();
    events.record('a', 'server-stopped');
    assert.deepStrictEqual(sent, []);
    const reply = events.since({ stream, after: 0 });
    events.record('a', 'server-crashed');
    events.live(reply.next);
    assert.deepStrictEqual(codes(sent), ['server-crashed']);
    assert.strictEqual(sent[0].stream, stream);
    events.record('a', 'crash-restarted');
    assert.deepStrictEqual(codes(sent), ['server-crashed', 'crash-restarted']);
    events.disconnect();
    events.record('a', 'server-stopped');
    assert.strictEqual(sent.length, 2);
});

test('the push limit delays, it never skips', () => {
    const { events, sent, timers, connect, wait } = setup();
    connect();
    events.live(events.since({}).next);
    for (let i = 0; i < 35; i++) events.record('a', 'server-started');
    assert.strictEqual(sent.length, 30);
    assert.strictEqual(timers.length, 1);
    wait(timers[0].wait);
    timers[0].run();
    assert.deepStrictEqual(sent.map(event => event.seq), Array.from({ length: 35 }, (_, i) => i + 1));
});

test('one alert for each new version, remembered across restarts', () => {
    const { events, file } = setup();
    const { stream } = events.since({});
    events.once('game:a', '100', 'a', 'update-available');
    events.once('game:a', '100', 'a', 'update-available');
    setup({ file }).events.once('game:a', '100', 'a', 'update-available');
    const later = setup({ file }).events;
    later.once('game:a', '101', 'a', 'update-available');
    assert.strictEqual(later.since({ stream, after: 0 }).events.length, 2);
});

test('says Server Manager was updated only when the version changed', () => {
    const { events, file } = setup();
    const { stream } = events.since({});
    events.noteVersion('1.12.18');
    events.noteVersion('1.12.18');
    const later = setup({ file }).events;
    later.noteVersion('1.12.19');
    assert.deepStrictEqual(later.since({ stream, after: 0 }).events.map(e => [e.code, e.version]), [['manager-updated', '1.12.19']]);
});

test('countdown events carry when the countdown ends, and nothing else may', () => {
    const { events } = setup();
    const { stream } = events.since({});
    const ends = '2026-12-30T12:05:00.000Z';
    events.record('a', 'countdown-started', { ends });
    events.record('a', 'countdown-failed', { ends: 'soon' });
    events.record('a', 'server-stopped', { ends });
    const got = events.since({ stream, after: 0 }).events;
    assert.deepStrictEqual(got.map(event => [event.code, event.ends]),
        [['countdown-started', ends], ['countdown-failed', undefined], ['server-stopped', undefined]]);
});
