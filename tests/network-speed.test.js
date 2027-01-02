'use strict';

// This PC's network speed: the change in the adapter counters between two readings.

const test = require('node:test');
const assert = require('node:assert');
const { createNetworkSpeed } = require('../src/system/network-speed');

function setup() {
    let time = 1000;
    let next = { rx: 1000, tx: 500 };
    const speed = createNetworkSpeed({ read: () => { if (next instanceof Error) throw next; return next; }, now: () => time });
    return { speed, at: (milliseconds, counters) => { time += milliseconds; next = counters; return speed.latest(); } };
}

test('speed is the change in the counters over the time between two readings', () => {
    const { at } = setup();
    assert.deepStrictEqual(at(0, { rx: 1000, tx: 500 }), { rxSec: 0, txSec: 0 }, 'one reading is not a speed');
    assert.deepStrictEqual(at(2000, { rx: 5000, tx: 1500 }), { rxSec: 2000, txSec: 500 });
});

test('a counter that goes down, as when an adapter is removed, shows zero and not a minus', () => {
    const { at } = setup();
    at(0, { rx: 9000, tx: 9000 });
    assert.deepStrictEqual(at(2000, { rx: 10, tx: 20 }), { rxSec: 0, txSec: 0 });
});

test('a reading that fails shows zero, and the next good one starts again', () => {
    const { at } = setup();
    at(0, { rx: 1000, tx: 1000 });
    assert.deepStrictEqual(at(2000, new Error('no')), { rxSec: 0, txSec: 0 });
    assert.deepStrictEqual(at(2000, { rx: 5000, tx: 5000 }), { rxSec: 0, txSec: 0 });
    assert.deepStrictEqual(at(2000, { rx: 7000, tx: 6000 }), { rxSec: 1000, txSec: 500 });
});
