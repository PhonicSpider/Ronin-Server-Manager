'use strict';
// Gathers each server's history: a sample a minute while it runs, how long it
// took to start, and once a day what it takes on disk.

const TICK_MILLISECONDS = 60000;
const STARTING_CHECK_MILLISECONDS = 5000;
const CONSOLE_PLAYERS_MILLISECONDS = 5 * 60000; // asking prints into the console
const SIZES_MILLISECONDS = 86400000;
const START_GIVE_UP_MILLISECONDS = 15 * 60000;

function createUsage({ history, getServers, stats, isRunning, isLoading, players, countOnline, hasLoadedLine, measure, now = Date.now }) {
    const consoleAsked = new Map(); // id -> when a console game was last asked
    const starting = new Map();     // id -> { server, since }
    let ticking = false;
    let measuring = false;

    async function who(server) {
        if (isLoading(server.id)) return { players: null };
        const last = consoleAsked.get(server.id);
        if (last !== undefined && now() - last < CONSOLE_PLAYERS_MILLISECONDS) return { players: null };
        const found = await players(server.id);
        if (found.console) consoleAsked.set(server.id, now());
        return { players: found.players, names: found.names, seconds: (found.console ? CONSOLE_PLAYERS_MILLISECONDS : TICK_MILLISECONDS) / 1000 };
    }

    async function tick() {
        if (ticking) return;
        ticking = true;
        try {
            await Promise.all(getServers().filter(server => isRunning(server.id)).map(async (server) => {
                const load = stats()[server.id];
                if (!load) return;
                const found = await who(server).catch(() => ({ players: null }));
                history.sample(server.id, { cpu: load.cpu || 0, memoryMB: load.ramMB || 0, ...found });
            }));
        } finally {
            ticking = false;
        }
    }

    async function measureDue() {
        if (measuring) return;
        measuring = true;
        try {
            for (const server of getServers()) {
                const last = history.lastSizes(server.id);
                if (last !== null && now() - last < SIZES_MILLISECONDS) continue;
                try { history.sizes(server.id, await measure(server)); }
                catch (error) { console.warn(`[RSM] Sizes of "${server.name}" could not be measured: ${error.message}`); }
            }
        } finally {
            measuring = false;
        }
    }

    // A game with its own "loaded" line is timed by that instead (server-loading.js).
    async function serverStarted(server) {
        consoleAsked.delete(server.id);
        history.event(server.id, 'start');
        const since = now();
        if (!await hasLoadedLine(server)) starting.set(server.id, { server, since });
    }

    async function checkStarting() {
        for (const [id, { server, since }] of starting) {
            if (!isRunning(id) || now() - since > START_GIVE_UP_MILLISECONDS) { starting.delete(id); continue; }
            const online = await Promise.resolve(countOnline(server)).catch(() => null);
            if (online === null || online === undefined || !starting.delete(id)) continue;
            history.started(id, (now() - since) / 1000);
        }
    }

    function begin() {
        const run = work => () => work().catch(error => console.warn(`[RSM] History: ${error.message}`));
        setInterval(run(tick), TICK_MILLISECONDS);
        setInterval(run(checkStarting), STARTING_CHECK_MILLISECONDS);
        // The first measuring waits until the app has settled.
        setTimeout(run(measureDue), TICK_MILLISECONDS);
        setInterval(run(measureDue), 60 * TICK_MILLISECONDS);
    }

    return { tick, measureDue, serverStarted, checkStarting, begin };
}

// Citadel's messages. Reading needs no switch; clearing deletes, so it needs the
// same one as other upkeep changes.
function createPortalUsage({ findServer, history, isAllowed, onCleared = () => {} }) {
    async function handle(type, { serverId, range } = {}) {
        if (type !== 'usage-get' && type !== 'usage-clear') throw new Error('Unknown request.');
        const server = findServer(serverId);
        if (!server) throw new Error('Server not found');
        if (type === 'usage-get') return history.query(serverId, range);
        if (!await isAllowed()) {
            throw Object.assign(new Error('Changing upkeep from Citadel is turned off on this computer.'), { reason: 'switch_off' });
        }
        history.clear(serverId);
        onCleared(server);
        return { cleared: true };
    }

    return { handle };
}

module.exports = { createUsage, createPortalUsage };
