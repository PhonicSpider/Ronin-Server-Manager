'use strict';

// Every restart or update with a wait before it, asked for or scheduled: warns
// players, can be delayed or cancelled, and runs the job when it ends.

const { savedSchedules, checkedWarnings, nextRun, LONGEST_MINUTES } = require('./schedules');

const LATE_MILLISECONDS = 2 * 60 * 1000;
const BUSY_WAIT_MILLISECONDS = 30 * 60 * 1000;
const DAY_MILLISECONDS = 24 * 60 * 60 * 1000;
const DAILY_RESTART_WARNINGS = [10, 1];

const NOUN = { restart: 'restart', update: 'update' };
const VERB = { restart: 'restarts', update: 'updates' };
const minutesText = count => `${count} minute${count === 1 ? '' : 's'}`;
const refuse = (message, reason) => Object.assign(new Error(message), { reason });

// `run(server, what, scheduled)` does the job. `raise(id, code, ends)` tells
// Citadel. `store` keeps the running countdowns in case RSM closes.
function createCountdowns({
    getServers, isRunning, isLoading, busy, needsAdmin, tell, run, raise, store, persist, log,
    changed = () => {}, now = () => new Date(),
}) {
    const running = new Map(); // id -> { what, ends, startedBy, scheduled, warnings, told, waitingSince }
    const fired = new Set();   // 'id schedule time', so each run starts once
    let jobs = Promise.resolve();

    for (const [id, lost] of Object.entries(store.read() || {})) raise(id, 'countdown-cancelled', lost.ends);
    store.write({});

    const find = id => getServers().find(server => server.id === id);
    const iso = time => new Date(time).toISOString();

    function save() {
        store.write(Object.fromEntries([...running].map(([id, one]) => [id, { what: one.what, ends: iso(one.ends) }])));
    }

    function current(id) {
        const one = running.get(id);
        return one ? { what: one.what, ends: iso(one.ends), startedBy: one.startedBy } : null;
    }

    function end(id, code) {
        const one = running.get(id);
        running.delete(id);
        save();
        if (code) raise(id, code, iso(one.ends));
        changed(id, null);
        return one;
    }

    // One behind another, so servers never all reload at once.
    function queue(server, what, scheduled) {
        jobs = jobs.then(() => run(server, what, scheduled)).catch(error => log(server.id, `The ${NOUN[what]} did not happen: ${error.message}`));
    }

    // Says the warnings that have come due. Several at once become one.
    async function warn(server, one) {
        const left = one.ends - now().getTime();
        const due = one.warnings.filter(minutes => !one.told.has(minutes) && left <= minutes * 60000);
        if (!due.length) return;
        for (const minutes of due) one.told.add(minutes);
        await tell(server, `The server ${VERB[one.what]} in ${minutesText(Math.min(...due))}.`);
    }

    async function begin(server, what, ends, warnings, startedBy, scheduled) {
        if (ends <= now().getTime()) return queue(server, what, scheduled);
        const length = Math.ceil((ends - now().getTime()) / 60000);
        const one = { what, ends, startedBy, scheduled, warnings: warnings.filter(minutes => minutes <= length), told: new Set() };
        running.set(server.id, one);
        save();
        raise(server.id, 'countdown-started', iso(ends));
        changed(server.id, current(server.id));
        await warn(server, one);
    }

    // Asked for by someone, from the window or Citadel.
    async function start(id, { what, minutes, at, warnings = [], startedBy = 'pc' } = {}) {
        const server = find(id);
        if (!server) throw new Error('That server no longer exists.');
        if (!Object.hasOwn(NOUN, what)) throw new Error('Only a restart or an update can be counted down.');
        let ends;
        if (at !== undefined) {
            ends = Date.parse(at);
            const ahead = ends - now().getTime();
            if (!(ahead > 0 && ahead <= DAY_MILLISECONDS)) throw new Error('Choose a time in the next 24 hours, or add a schedule.');
        } else {
            if (!Number.isInteger(minutes) || minutes < 0 || minutes > LONGEST_MINUTES) throw new Error(`Choose from 0 to ${LONGEST_MINUTES} minutes.`);
            ends = now().getTime() + minutes * 60000;
        }
        const times = checkedWarnings(warnings);
        // Asked first: nothing below may wait between the checks and the start.
        const blocked = isRunning(id) && await needsAdmin(server);
        if (running.has(id)) throw refuse(`"${server.name}" already has a countdown. Cancel or delay that one.`, 'busy');
        if (what === 'restart' && !isRunning(id)) throw refuse(`"${server.name}" is not running.`, 'server_not_running');
        if (blocked) throw refuse(`"${server.name}" runs with Administrator rights RSM does not have. Restart RSM as Administrator.`, 'needs_admin');
        if (ends <= now().getTime() && busy(id, what)) throw refuse(`"${server.name}" is busy ${busy(id, what)}. Try again when that has finished.`, 'busy');
        await begin(server, what, ends, times, startedBy, false);
        return current(id);
    }

    async function delay(id, minutes) {
        const one = running.get(id);
        const server = find(id);
        if (!one || !server) throw new Error('There is no countdown to delay.');
        if (!Number.isInteger(minutes) || minutes < 1 || minutes > LONGEST_MINUTES) throw new Error(`Delay by 1 to ${LONGEST_MINUTES} minutes.`);
        one.ends = Math.max(one.ends, now().getTime()) + minutes * 60000;
        one.waitingSince = undefined;
        for (const warning of [...one.told]) if (one.ends - now().getTime() > warning * 60000) one.told.delete(warning);
        save();
        raise(id, 'countdown-delayed', iso(one.ends));
        changed(id, current(id));
        await tell(server, `The ${NOUN[one.what]} was delayed by ${minutesText(minutes)}.`);
        return current(id);
    }

    async function cancel(id) {
        if (!running.has(id)) throw new Error('There is no countdown to cancel.');
        const one = end(id, 'countdown-cancelled');
        const server = find(id);
        if (server) await tell(server, `The ${NOUN[one.what]} was cancelled.`);
    }

    // Stopped, restarted or crashed outside the countdown.
    function serverExited(id) {
        if (running.has(id)) end(id, 'countdown-cancelled');
    }

    // Restart and update schedules start a countdown as long as their first warning.
    async function startDueSchedules(time) {
        for (const server of getServers()) {
            const saved = savedSchedules(server);
            const restartAt = server.upkeep?.restartAt;
            const daily = restartAt ? [{ id: 'daily', what: 'restart', repeat: 'daily', time: restartAt, warnings: DAILY_RESTART_WARNINGS }] : [];
            const finished = [];
            for (const schedule of [...daily, ...saved]) {
                if (!['restart', 'update'].includes(schedule.what)) continue;
                const due = nextRun(schedule, new Date(time.getTime() - LATE_MILLISECONDS + 1));
                if (!due) {
                    if (schedule.repeat === 'once') finished.push(schedule.id);
                    continue;
                }
                const key = `${server.id} ${schedule.id} ${due.getTime()}`;
                const lead = (schedule.warnings[0] || 0) * 60000;
                if (fired.has(key) || time.getTime() < due.getTime() - lead) continue;
                fired.add(key);
                if (schedule.repeat === 'once') finished.push(schedule.id);
                if (running.has(server.id)) continue;
                if (schedule.what === 'restart' && !isRunning(server.id)) continue;
                if (isRunning(server.id) && await needsAdmin(server)) {
                    raise(server.id, 'countdown-failed', iso(due.getTime()));
                    log(server.id, `The scheduled ${NOUN[schedule.what]} needs RSM to run as Administrator.`);
                    continue;
                }
                await begin(server, schedule.what, due.getTime(), schedule.warnings, 'pc', true);
            }
            if (finished.length) {
                server.schedules = saved.filter(one => !finished.includes(one.id));
                persist();
            }
        }
    }

    // Called every few seconds.
    async function tick() {
        const time = now();
        await startDueSchedules(time);
        for (const [id, one] of [...running]) {
            if (running.get(id) !== one) continue; // ended while an earlier one was warned
            const server = find(id);
            if (!server) { end(id, 'countdown-cancelled'); continue; }
            if (one.what === 'restart' && !isRunning(id)) { end(id, 'countdown-cancelled'); continue; }
            const past = time.getTime() - one.ends;
            if (past < 0) { await warn(server, one); continue; }
            if (one.waitingSince === undefined && past > LATE_MILLISECONDS) {
                log(id, `The ${NOUN[one.what]} was missed while the PC was asleep, so it was not run.`);
                end(id, 'countdown-cancelled');
                continue;
            }
            one.waitingSince ??= time.getTime();
            if (isLoading(id)) { one.busySince = undefined; continue; }
            if (busy(id, one.what)) {
                one.busySince ??= time.getTime();
                if (time.getTime() - one.busySince >= BUSY_WAIT_MILLISECONDS) {
                    log(id, `The ${NOUN[one.what]} was given up: the server was busy ${busy(id, one.what)} for 30 minutes.`);
                    end(id, 'countdown-failed');
                }
                continue;
            }
            end(id);
            queue(server, one.what, one.scheduled);
        }
    }

    return { start, delay, cancel, serverExited, tick, current, settled: () => jobs };
}

module.exports = { createCountdowns };
