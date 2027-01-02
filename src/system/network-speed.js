'use strict';

// This PC's network speed: the change in the adapter counters since the last
// call. Reading them takes a couple of milliseconds (windows-native.js).

const { adapterBytes } = require('./windows-native');

function createNetworkSpeed({ read = adapterBytes, now = Date.now } = {}) {
    let previous = null;
    let failed = false;

    // Bytes per second. Zero until there are two readings.
    function latest() {
        let counters;
        try {
            counters = { ...read(), at: now() };
        } catch (error) {
            if (!failed) console.warn('[RSM] network-speed -- reading failed:', error.message);
            failed = true;
            previous = null;
            return { rxSec: 0, txSec: 0 };
        }
        failed = false;
        const seconds = previous ? (counters.at - previous.at) / 1000 : 0;
        const rate = key => (seconds > 0 ? Math.max(0, (counters[key] - previous[key]) / seconds) : 0);
        const speed = { rxSec: rate('rx'), txSec: rate('tx') };
        previous = counters;
        return speed;
    }

    return { latest };
}

module.exports = { createNetworkSpeed };
