'use strict';

// Windows readings made inside the app, with no other program started.

const test = require('node:test');
const assert = require('node:assert');
const childProcess = require('child_process');

const native = require('../src/system/windows-native');

const windowsOnly = { skip: process.platform !== 'win32' };
const ROW = 1352;

function adapterTable(adapters) {
    const buffer = Buffer.alloc(8 + adapters.length * ROW);
    buffer.writeUInt32LE(adapters.length, 0);
    adapters.forEach(({ flags, type = 6, up = 1, rx, tx }, index) => {
        const at = 8 + index * ROW;
        buffer.writeUInt32LE(type, at + 1128);
        buffer[at + 1152] = flags;
        buffer.writeUInt32LE(up, at + 1156);
        buffer.writeBigUInt64LE(BigInt(rx), at + 1208);
        buffer.writeBigUInt64LE(BigInt(tx), at + 1280);
    });
    return buffer;
}

test('only real adapters are counted, so no traffic is counted twice', () => {
    const table = adapterTable([
        { flags: 5, rx: 1000, tx: 100 },   // the network card
        { flags: 2, rx: 1000, tx: 100 },   // a driver layer on top of it
        { flags: 0, rx: 700, tx: 70 },     // a virtual switch
        { flags: 1, type: 71, up: 2, rx: 5, tx: 1 },
    ]);
    assert.deepStrictEqual(native.sumAdapterBytes(table), { rx: 1005, tx: 101 });
});

test('a PC with no hardware adapter counts the ones that are up', () => {
    const table = adapterTable([
        { flags: 0, rx: 700, tx: 70 },
        { flags: 2, rx: 700, tx: 70 },
        { flags: 0, type: 24, rx: 9, tx: 9 }, // loopback
        { flags: 0, up: 2, rx: 9, tx: 9 },
    ]);
    assert.deepStrictEqual(native.sumAdapterBytes(table), { rx: 700, tx: 70 });
});

test('established connections are listed by the process that owns them', () => {
    const v4 = Buffer.alloc(4 + 2 * 24);
    v4.writeUInt32LE(2, 0);
    v4.writeUInt32LE(5, 4); v4.writeUInt32LE(111, 4 + 20);        // established
    v4.writeUInt32LE(2, 28); v4.writeUInt32LE(222, 28 + 20);      // listening
    const v6 = Buffer.alloc(4 + 56);
    v6.writeUInt32LE(1, 0);
    v6.writeUInt32LE(5, 4 + 48); v6.writeUInt32LE(333, 4 + 52);
    assert.deepStrictEqual(native.establishedOwners(v4, 4), [111]);
    assert.deepStrictEqual(native.establishedOwners(v6, 6), [333]);
});

test('on this PC, adapters and connections are read without starting any program', windowsOnly, async () => {
    const net = require('net');
    const started = [];
    const originals = {};
    for (const name of ['spawn', 'exec', 'execFile', 'execSync', 'execFileSync', 'spawnSync']) {
        originals[name] = childProcess[name];
        childProcess[name] = (...args) => { started.push(args[0]); return originals[name](...args); };
    }
    const server = net.createServer();
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const client = net.connect(server.address().port, '127.0.0.1');
    await new Promise(resolve => client.on('connect', resolve));
    try {
        const bytes = native.adapterBytes();
        assert.ok(bytes.rx > 0 && bytes.tx > 0, JSON.stringify(bytes));
        assert.ok(native.establishedConnections().includes(process.pid));
        assert.deepStrictEqual(started, []);
    } finally {
        Object.assign(childProcess, originals);
        client.destroy();
        server.close();
    }
});

// Electron forbids memory borrowed from a library, which plain Node allows.
test('adapters are read by copying, as the packaged app requires', windowsOnly, () => {
    const koffi = require('koffi');
    const { view } = koffi;
    koffi.view = () => { throw new Error('This runtime does not support external buffers'); };
    try {
        assert.ok(native.adapterBytes().rx > 0);
    } finally {
        koffi.view = view;
    }
});
