'use strict';

// This PC's network speed, from Windows' own adapter counters read by one
// background PowerShell, so nothing ever holds up the app's window.

const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('child_process');
const { EventEmitter } = require('events');
const { createNetworkSpeed, readerScript } = require('../network-speed');

function fakeReader() {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.killed = false;
    child.kill = () => { child.killed = true; };
    return child;
}

function setup() {
    const children = [];
    let time = 1000;
    const speed = createNetworkSpeed({ start: () => { children.push(fakeReader()); return children.at(-1); }, now: () => time });
    return { speed, children, pass: milliseconds => { time += milliseconds; }, say: text => children.at(-1).stdout.emit('data', Buffer.from(text)) };
}

test('speed is the change in the counters over the time between two readings', () => {
    const { speed, say } = setup();
    assert.deepStrictEqual(speed.latest(), { rxSec: 0, txSec: 0 });
    say('0 1000 500\r\n');
    assert.deepStrictEqual(speed.latest(), { rxSec: 0, txSec: 0 }, 'one reading is not a speed');
    say('2000 5000 1500\r\n');
    assert.deepStrictEqual(speed.latest(), { rxSec: 2000, txSec: 500 });
});

test('a line that arrives in pieces is read once it is whole, and noise is ignored', () => {
    const { speed, say } = setup();
    speed.latest();
    say('0 0 0\n#< CLIXML\n10');
    say('00 3000 ');
    say('100\n');
    assert.deepStrictEqual(speed.latest(), { rxSec: 3000, txSec: 100 });
});

test('a counter that goes down, as when an adapter is removed, shows zero and not a minus', () => {
    const { speed, say } = setup();
    speed.latest();
    say('0 9000 9000\n2000 10 20\n');
    assert.deepStrictEqual(speed.latest(), { rxSec: 0, txSec: 0 });
});

test('one reader is shared, and a speed that stopped arriving goes back to zero', () => {
    const { speed, children, say, pass } = setup();
    speed.latest();
    speed.latest();
    say('0 0 0\n2000 2000 2000\n');
    assert.strictEqual(children.length, 1);
    pass(15_000);
    assert.deepStrictEqual(speed.latest(), { rxSec: 0, txSec: 0 });
});

test('a reader that dies is started again, but not more than every half minute', () => {
    const { speed, children, pass } = setup();
    speed.latest();
    children[0].emit('exit', 1);
    speed.latest();
    assert.strictEqual(children.length, 1);
    pass(30_000);
    speed.latest();
    assert.strictEqual(children.length, 2);
});

test('a reader that cannot start does not throw', () => {
    const { speed, children } = setup();
    speed.latest();
    assert.doesNotThrow(() => children[0].emit('error', new Error('spawn ENOENT')));
});

test('stopping ends the reader for good', () => {
    const { speed, children, pass } = setup();
    speed.latest();
    speed.stop();
    pass(60_000);
    speed.latest();
    assert.strictEqual(children[0].killed, true);
    assert.strictEqual(children.length, 1);
});

const windowsOnly = { skip: process.platform !== 'win32' };
const powershell = script => spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });

test('on this PC the reader reports counters that have moved bytes', windowsOnly, async () => {
    const child = powershell(readerScript(process.pid));
    let text = '';
    try {
        await new Promise((resolve, reject) => {
            child.on('error', reject);
            child.on('exit', () => reject(new Error(`the reader ended after: ${text}`)));
            child.stdout.on('data', data => { text += data; if (text.trim().split(/\r?\n/).length >= 2) resolve(); });
        });
    } finally {
        child.kill();
    }
    const [first, second] = text.trim().split(/\r?\n/).map(line => line.split(' ').map(Number));
    assert.ok(second[0] > first[0], 'time moves on');
    assert.ok(second[1] > 0 && second[1] >= first[1], `bytes received: ${second[1]}`);
});

test('the reader ends by itself once Server Manager is gone', windowsOnly, async () => {
    const gone = powershell('exit');
    await new Promise(resolve => gone.on('exit', resolve));
    const child = powershell(readerScript(gone.pid));
    const code = await new Promise(resolve => child.on('exit', resolve));
    assert.strictEqual(code, 0);
});
