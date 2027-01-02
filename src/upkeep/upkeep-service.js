'use strict';

// Backups, updates, restarts and starting after a reboot. Everything that
// touches a process or a disk is handed in, so the order of steps can be tested.

const { savedSchedules, isTyped, nextRun, dueNow, DUE_FOR_MILLISECONDS } = require('./schedules');

const SAVE_SETTLE_MILLISECONDS = 8000;
const BOOT_BUSY_MILLISECONDS = 5000;

function upkeepSettings(server) {
    const saved = server.upkeep || {};
    const whole = (value, fallback, highest) => {
        const number = Number(value);
        return Number.isInteger(number) && number >= 0 ? Math.min(number, highest) : fallback;
    };
    return {
        backupEveryHours: whole(saved.backupEveryHours, 0, 168),
        keep: Math.max(1, whole(saved.keep, 10, 100)),
        restartAt: /^([01]\d|2[0-3]):[0-5]\d$/.test(saved.restartAt || '') ? saved.restartAt : '',
        startAfterBoot: saved.startAfterBoot === true,
    };
}

// Backups someone asked for: Citadel logs its own requests.
const ASKED_FOR = ['manual', 'before-removal'];

function createUpkeep({
    getServers, backups, isRunning, startServer, stopServer, sendCommand, commandsFor,
    updatePlan, updateGame, claimInstaller = () => () => {}, waitReady, freeMemory, log, record = () => {}, persist = () => {}, now = () => new Date(),
    pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds)),
}) {
    const busy = new Map();         // id -> what it is doing
    const halfUpdated = new Set();  // id of a server whose files an update left unfinished
    const backedUp = new Set();     // 'id schedule time', so each run happens once
    let jobs = Promise.resolve();   // scheduled jobs, one behind another
    const lastTimed = new Map();    // id -> time of the last timed backup, or first sighting
    const failures = new Map();     // id -> message, until a backup succeeds

    const find = id => {
        const server = getServers().find(candidate => candidate.id === id);
        if (!server) throw new Error('That server no longer exists.');
        return server;
    };

    // Refuses a second job on any of these servers.
    async function exclusive(servers, doing, work) {
        const taken = servers.find(server => busy.has(server.id));
        if (taken) throw Object.assign(new Error(`"${taken.name}" is busy ${busy.get(taken.id)}. Try again when that has finished.`), { reason: 'busy' });
        for (const server of servers) busy.set(server.id, doing);
        try {
            return await work();
        } finally {
            for (const server of servers) busy.delete(server.id);
        }
    }

    async function tell(server, text) {
        const announce = (await commandsFor(server))?.announce;
        if (!announce || !isRunning(server.id)) return;
        try { await sendCommand(server, announce(text)); }
        catch (error) { log(server.id, `Players could not be told: ${error.message}`); }
    }

    const sent = new Set();    // 'server schedule time', so each run is sent once
    const counting = new Map(); // 'server schedule hours' -> when the wait began

    // Said in the console, and kept so a missed one can be told from a sent one.
    function notSent(server, what, reason) {
        const line = `The scheduled ${what} was not sent: ${reason}`;
        log(server.id, line);
        record(server.id, 'schedule-failed', line);
    }

    async function send(server, { what, text }) {
        try {
            if (what === 'command') return await sendCommand(server, text);
            const announce = (await commandsFor(server))?.announce;
            if (!announce) return notSent(server, 'message', 'this game cannot show messages.');
            await sendCommand(server, announce(text));
        } catch (error) {
            notSent(server, what, error.message);
        }
    }

    // Messages and commands: only to a running server, and a missed time is skipped.
    async function sendDue(server, time) {
        const schedules = savedSchedules(server);
        const finished = [];
        for (const schedule of schedules.filter(isTyped)) {
            if (schedule.repeat === 'hours') {
                const key = `${server.id} ${schedule.id} ${schedule.every}`;
                if (!isRunning(server.id)) counting.delete(key);
                else if (!counting.has(key)) counting.set(key, time.getTime());
                else if (time.getTime() - counting.get(key) >= schedule.every * 3600_000) {
                    counting.set(key, time.getTime());
                    await send(server, schedule);
                }
                continue;
            }
            const run = dueNow(schedule, time);
            const key = run && `${server.id} ${schedule.id} ${run.getTime()}`;
            if (run && !sent.has(key)) {
                sent.add(key);
                if (isRunning(server.id)) await send(server, schedule);
                if (schedule.repeat === 'once') finished.push(schedule.id);
            } else if (!run && schedule.repeat === 'once' && !nextRun(schedule, new Date(time.getTime() - DUE_FOR_MILLISECONDS))) {
                finished.push(schedule.id);
            }
        }
        if (finished.length) {
            // Read again: the list may have been saved while something was being sent.
            server.schedules = savedSchedules(server).filter(one => !finished.includes(one.id));
            persist();
        }
    }

    // So a copy made while the game runs is as fresh as it can be.
    async function askToSave(server) {
        const save = (await commandsFor(server))?.save || [];
        try {
            for (const command of save) await sendCommand(server, command);
            if (save.length) await pause(SAVE_SETTLE_MILLISECONDS);
        } catch (error) {
            log(server.id, `The game could not be asked to save first: ${error.message}`);
        }
    }

    // Every server gets its turn to start, whatever happened to the one before.
    async function startAll(servers) {
        const failed = [];
        for (const server of servers) {
            try { await startServer(server); }
            catch (error) { failed.push(`"${server.name}" did not start again: ${error.message}`); }
        }
        if (failed.length) throw new Error(failed.join(' '));
    }

    async function copy(server, reason) {
        const live = isRunning(server.id);
        if (live) await askToSave(server);
        try {
            // The last copy before a removal must not push out an older one.
            const keep = reason === 'before-removal' ? 0 : upkeepSettings(server).keep;
            const made = await backups.create(server, { reason, live, keep });
            failures.delete(server.id);
            log(server.id, made.skipped.length
                ? `Backup made, but ${made.skipped.length} file(s) could not be read. Older backups were kept.`
                : 'Backup made.');
            // Manual ones were asked for; Citadel logs its own requests.
            if (!ASKED_FOR.includes(reason)) record(server.id, 'backup-automatic', 'made an automatic backup.');
            return made;
        } catch (error) {
            failures.set(server.id, error.message);
            if (!ASKED_FOR.includes(reason) && !/nothing to back up/i.test(error.message)) {
                record(server.id, 'backup-failed', `could not make an automatic backup: ${error.message}`);
            }
            throw error;
        }
    }

    const backup = (id, reason = 'manual') => {
        const server = find(id);
        return exclusive([server], 'being backed up', () => copy(server, reason));
    };

    const restore = (id, name) => {
        const server = find(id);
        return exclusive([server], 'being restored', async () => {
            if (isRunning(id)) throw new Error(`Stop "${server.name}" first, then restore.`);
            const result = await backups.restore(server, name);
            log(id, `Restored ${name}.`);
            return result;
        });
    };

    async function update(id, options = {}) {
        const server = find(id);
        const plan = await updatePlan(server);
        // Servers running from the same files must all be stopped for them to change.
        const sharing = [];
        for (const other of getServers()) {
            if (other.id === id) sharing.push(other);
            else {
                const theirs = await updatePlan(other).catch(() => null);
                if (theirs?.root.toLowerCase() === plan.root.toLowerCase()) sharing.push(other);
            }
        }
        // Only one install or update at a time: taken before anything is stopped.
        const holding = async (work) => {
            const release = claimInstaller();
            try { return await work(); }
            finally { release(); }
        };
        const run = () => exclusive(sharing, 'being updated', () => holding(async () => {
            const wasRunning = sharing.filter(one => isRunning(one.id));
            for (const one of wasRunning) await tell(one, 'The server is going down for an update in a moment.');
            try {
                for (const one of wasRunning) await stopServer(one);
                for (const one of sharing) {
                    // A server that has never made a world has nothing to protect.
                    try { await copy(one, 'before-update'); }
                    catch (error) { if (!/nothing to back up/i.test(error.message)) throw error; }
                }
            } catch (error) {
                // No file has changed yet, so put things back as they were.
                await startAll(wasRunning.filter(one => !isRunning(one.id))).catch(problem => log(id, problem.message));
                throw error;
            }
            // After a failed download the files may be half new: stay stopped.
            try {
                await updateGame(plan.root, server, { ...options, sharing });
            } catch (error) {
                for (const one of sharing) halfUpdated.add(one.id);
                throw error;
            }
            for (const one of sharing) halfUpdated.delete(one.id);
            log(id, 'The game is up to date.');
            record(id, 'update-done', 'updated the game.');
            await startAll(wasRunning);
            return { updated: sharing.map(one => one.name) };
        }));
        try {
            return await run();
        } catch (error) {
            record(id, 'update-failed', `could not update the game: ${error.message}`);
            throw error;
        }
    }

    // What a countdown, asked for or scheduled, does when it ends.
    async function restart(id, { scheduled = false } = {}) {
        const server = find(id);
        await exclusive([server], 'being restarted', async () => {
            await stopServer(server);
            try { await copy(server, 'before-restart'); }
            catch (error) { log(server.id, `Restarting without a backup: ${error.message}`); }
            try {
                await startServer(server);
            } catch (error) {
                if (scheduled) record(server.id, 'scheduled-restart-failed', `could not start the server again after its scheduled restart: ${error.message}`);
                throw error;
            }
            if (scheduled) record(server.id, 'scheduled-restart', 'restarted the server on schedule.');
            await waitReady(server);
        });
    }

    // Called about twice a minute: the timed and scheduled backups, run one
    // behind another. Restarts and updates are counted down in countdowns.js.
    async function tick() {
        const time = now();
        const due = [];
        for (const server of getServers()) {
            const settings = upkeepSettings(server);
            await sendDue(server, time);
            for (const schedule of savedSchedules(server)) {
                const run = schedule.what === 'backup' && dueNow(schedule, time);
                const key = run && `${server.id} ${schedule.id} ${run.getTime()}`;
                if (!run || backedUp.has(key)) continue;
                backedUp.add(key);
                due.push([server, () => backup(server.id, 'scheduled')]);
            }
            if (!isRunning(server.id)) {
                lastTimed.delete(server.id);
                continue;
            }
            if (settings.backupEveryHours) {
                if (!lastTimed.has(server.id)) lastTimed.set(server.id, time.getTime());
                else if (time.getTime() - lastTimed.get(server.id) >= settings.backupEveryHours * 3600_000) {
                    lastTimed.set(server.id, time.getTime());
                    due.push([server, () => { if (isRunning(server.id)) return backup(server.id, 'scheduled'); }]);
                }
            }
        }
        for (const [server, job] of due) {
            jobs = jobs.then(job).catch(error => log(server.id, `Scheduled job did not run: ${error.message}`));
        }
        await jobs;
    }

    // One at a time, so ten servers never load their worlds together.
    async function startAfterBoot() {
        const queue = getServers().filter(server => upkeepSettings(server).startAfterBoot && !isRunning(server.id));
        for (const [index, server] of queue.entries()) {
            // An update or restore that began while it waited its turn goes first.
            while (busy.has(server.id)) await pause(BOOT_BUSY_MILLISECONDS);
            if (halfUpdated.has(server.id)) continue; // stays stopped, as update() leaves it
            const needed = (server.lastMemoryMB || 0) * 1024 * 1024;
            if (needed > freeMemory()) {
                const waiting = queue.slice(index).map(one => one.name);
                log(server.id, `Not enough free memory to start. Waiting: ${waiting.join(', ')}.`);
                return { waiting };
            }
            try {
                await startServer(server);
                record(server.id, 'started-after-reboot', 'started the server after the PC rebooted.');
                await waitReady(server);
            } catch (error) {
                record(server.id, 'start-after-reboot-failed', `could not start the server after the PC rebooted: ${error.message}`);
                log(server.id, `Could not start after the reboot: ${error.message}`);
            }
        }
        return { waiting: [] };
    }

    // The soonest backup the timers, restarts or schedules will make: { id, at } or null.
    // A restart only happens to a running server; a scheduled backup to any.
    function nextBackup() {
        const time = now();
        let next = null;
        for (const server of getServers()) {
            const settings = upkeepSettings(server);
            const up = isRunning(server.id);
            const daily = settings.restartAt ? [{ what: 'restart', repeat: 'daily', time: settings.restartAt }] : [];
            const due = [...daily, ...savedSchedules(server)]
                .filter(schedule => schedule.what === 'backup' || (schedule.what === 'restart' && up))
                .map(schedule => nextRun(schedule, new Date(time.getTime() + 1))?.getTime())
                .filter(Boolean);
            if (up && settings.backupEveryHours) due.push((lastTimed.get(server.id) ?? time.getTime()) + settings.backupEveryHours * 3600_000);
            for (const at of due) if (!next || at < next.at) next = { id: server.id, at };
        }
        return next && { id: next.id, at: new Date(next.at).toISOString() };
    }

    // Whether this game has a command that shows players a message.
    const canMessage = async server => Boolean((await commandsFor(server))?.announce);

    // For other work that changes a server's files: no start, update or install meanwhile.
    const hold = (servers, work) => exclusive(servers, 'being updated', async () => {
        const release = claimInstaller();
        try { return await work(); }
        finally { release(); }
    });

    return { hold, askToSave, tell, canMessage, backup, restore, restart, update, tick, startAfterBoot, nextBackup, busy: id => busy.get(id) || null, failure: id => failures.get(id) || null };
}

module.exports = { createUpkeep, upkeepSettings };
