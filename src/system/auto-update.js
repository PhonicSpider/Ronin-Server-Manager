'use strict';

// Updating a game without being asked: only for servers set to, once per new
// version. The update itself and the countdown are the usual ones.

const MODES = ['off', 'empty', 'countdown'];
const DEFAULT_MINUTES = 15;
const LONGEST_MINUTES = 1440;
const WARNINGS = [10, 5, 1];
const EMPTY_MILLISECONDS = 5 * 60_000;

function checkedChoice(mode, minutes = DEFAULT_MINUTES) {
    if (!MODES.includes(mode)) throw new Error('Choose "Tell me", "Update when no one is on" or "Update after a countdown".');
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > LONGEST_MINUTES) throw new Error(`Count down from 1 to ${LONGEST_MINUTES} minutes.`);
    return { mode, minutes };
}

const modeOf = server => (MODES.includes(server.autoUpdate?.mode) ? server.autoUpdate.mode : 'off');

function createAutoUpdate({
    getServers, getUpdates, rootOf, isRunning, isLoading, busy, canTellEmpty, nobodyOn,
    update, countdowns, persist, record, log, now = Date.now,
}) {
    const waits = new Map(); // install folder -> { next, emptyBefore }
    let ticking = false;

    // Servers running from the same files are updated together.
    async function installs() {
        const found = new Map();
        for (const server of getServers()) {
            const root = await rootOf(server).catch(() => null); // no folder: cannot be updated
            if (!root) continue;
            const key = root.toLowerCase();
            found.set(key, [...(found.get(key) || []), server]);
        }
        return found;
    }

    // Written before the work, so a failure or a restart of RSM never repeats it.
    function noteTried(pending, updates) {
        for (const server of pending) server.autoUpdate = { ...server.autoUpdate, tried: updates[server.id].latest };
        persist();
    }

    async function updateNow(pending, updates) {
        noteTried(pending, updates);
        const [server] = pending;
        try {
            await update(server.id);
        } catch (error) {
            log(server.id, `The automatic update did not happen: ${error.message}`);
            if (error.reason !== 'busy') return;
            // Nothing was touched, so this version still has its try.
            for (const one of pending) delete one.autoUpdate.tried;
            persist();
        }
    }

    async function allEmpty(servers) {
        for (const server of servers) {
            // A count that cannot be read is never "empty".
            if (!await canTellEmpty(server) || !await nobodyOn(server.id).catch(() => false)) return false;
        }
        return true;
    }

    // Seen empty twice, 5 minutes apart, then read once more before stopping.
    async function whenEmpty(key, running, pending, updates) {
        const wait = waits.get(key);
        if (wait && now() < wait.next) return;
        const empty = await allEmpty(running);
        if (empty && wait?.emptyBefore && await allEmpty(running)) {
            waits.delete(key);
            await updateNow(pending, updates);
            return;
        }
        waits.set(key, { next: now() + EMPTY_MILLISECONDS, emptyBefore: empty && !wait?.emptyBefore });
    }

    async function afterCountdown(running, pending, updates) {
        const [server] = running;
        const minutes = Math.max(...pending.map(one => one.autoUpdate.minutes || DEFAULT_MINUTES));
        try {
            await countdowns.start(server.id, { what: 'update', minutes, warnings: WARNINGS, startedBy: 'pc' });
            noteTried(pending, updates);
        } catch (error) {
            if (error.reason === 'busy') return; // tried again later
            noteTried(pending, updates);
            record(server.id, 'update-failed', `could not update the game: ${error.message}`);
        }
    }

    async function look() {
        const updates = getUpdates();
        if (!getServers().some(server => updates[server.id] && modeOf(server) !== 'off')) return;
        for (const [key, servers] of await installs()) {
            const pending = servers.filter(server => updates[server.id]);
            const allowed = servers.every(server => modeOf(server) !== 'off');
            if (!pending.length || !allowed || pending.every(server => server.autoUpdate.tried === updates[server.id].latest)) {
                waits.delete(key);
                continue;
            }
            if (servers.some(server => busy(server.id) || isLoading(server.id) || countdowns.current(server.id))) continue; // not the end of an empty spell
            const running = servers.filter(server => isRunning(server.id));
            if (!running.length) await updateNow(pending, updates);
            // One server waiting for an empty game makes them all wait.
            else if (servers.some(server => modeOf(server) === 'empty')) await whenEmpty(key, running, pending, updates);
            else await afterCountdown(running, pending, updates);
        }
    }

    // Called twice a minute. An update can take longer than that.
    async function tick() {
        if (ticking) return;
        ticking = true;
        try { await look(); }
        finally { ticking = false; }
    }

    return { tick };
}

module.exports = { createAutoUpdate, checkedChoice, modeOf, DEFAULT_MINUTES };
