'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { tailLog } = require('../src/servers/log-tail');

const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
const temporaryFolder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-tail-'));

function collect(logPath) {
    const received = [];
    const handle = tailLog({ logPath, intervalMilliseconds: 20, onText: text => received.push(text) });
    return { received, handle, text: () => received.join('') };
}

test('tails a file path that does not exist yet (Rust, Valheim, V Rising)', async () => {
    const file = path.join(temporaryFolder(), 'logs', 'server.log');
    const tail = collect(file);
    await wait(60);
    fs.mkdirSync(path.dirname(file));
    fs.writeFileSync(file, 'booting\n');
    await wait(80);
    fs.appendFileSync(file, 'ready\n');
    await wait(80);
    tail.handle.stop();
    assert.strictEqual(tail.text(), 'booting\nready\n');
});

test('switches to the newer file a folder gets on the next run', async () => {
    const folder = temporaryFolder();
    fs.writeFileSync(path.join(folder, 'old.log'), 'old run\n');
    const past = new Date(Date.now() - 60_000);
    fs.utimesSync(path.join(folder, 'old.log'), past, past);
    const tail = collect(folder);
    await wait(60);
    fs.writeFileSync(path.join(folder, 'new.log'), 'new run\n');
    await wait(80);
    tail.handle.stop();
    assert.strictEqual(tail.text(), 'old run\nnew run\n');
});

test('does not split a line that arrives in two writes', async () => {
    const file = path.join(temporaryFolder(), 'a.log');
    fs.writeFileSync(file, '');
    const tail = collect(file);
    await wait(60);
    fs.appendFileSync(file, 'half ');
    await wait(80);
    assert.strictEqual(tail.text(), '');
    fs.appendFileSync(file, 'line\n');
    await wait(80);
    tail.handle.stop();
    assert.strictEqual(tail.text(), 'half line\n');
});

test('a fresh start skips what an earlier run left in the log', async (t) => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-tail-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const logPath = path.join(directory, 'server.log');
    fs.writeFileSync(logPath, 'old run: Startup Completed\n');
    const earlier = new Date(Date.now() - 60000);
    fs.utimesSync(logPath, earlier, earlier);

    let text = '';
    const tail = tailLog({ logPath, since: Date.now() - 1000, intervalMilliseconds: 20, onText: (chunk) => { text += chunk; } });
    t.after(() => tail.stop());
    fs.appendFileSync(logPath, 'new run\n');
    await new Promise((resolve) => setTimeout(resolve, 200));

    assert.strictEqual(text, 'new run\n');
});

// ARK writes side logs into the same folder, so a folder path flips between files.
test('switching back to an earlier file does not replay it', async (t) => {
    const folder = temporaryFolder();
    t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
    const main = path.join(folder, 'main.log');
    const side = path.join(folder, 'side.log');
    fs.writeFileSync(main, 'one\n');
    const tail = collect(folder);
    t.after(() => tail.handle.stop());
    await wait(60);
    fs.writeFileSync(side, 'two\n');
    fs.utimesSync(side, new Date(Date.now() + 5000), new Date(Date.now() + 5000));
    await wait(80);
    fs.appendFileSync(main, 'three\n');
    fs.utimesSync(main, new Date(Date.now() + 10000), new Date(Date.now() + 10000));
    await wait(80);
    assert.strictEqual(tail.text(), 'one\ntwo\nthree\n');
});

test('follows console.log in the newest run folder, not the files beside it (Arma Reforger)', async () => {
    const folder = temporaryFolder();
    const run = name => {
        const directory = path.join(folder, name);
        fs.mkdirSync(directory);
        return file => path.join(directory, file);
    };
    const old = run('logs_2026-01-01_10-00-00');
    fs.writeFileSync(old('console.log'), 'old run\n');
    const past = new Date(Date.now() - 60_000);
    fs.utimesSync(old('console.log'), past, past);
    const tail = collect(folder);
    await wait(60);
    const current = run('logs_2026-01-02_10-00-00');
    fs.writeFileSync(current('console.log'), 'new run\n');
    await wait(60);
    fs.writeFileSync(current('error.log'), 'only errors\n');
    await wait(80);
    tail.handle.stop();
    assert.strictEqual(tail.text(), 'old run\nnew run\n');
});
