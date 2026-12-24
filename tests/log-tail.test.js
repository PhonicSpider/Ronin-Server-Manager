'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { tailLog } = require('../log-tail');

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
