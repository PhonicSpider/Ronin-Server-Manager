'use strict';

// What Citadel raises Discord alerts from: short codes, never free text.
// Citadel asks with events-since for what it missed, then each new one is pushed.
// Design: vault, "Discord integration design".

const crypto = require('crypto');
const fs = require('fs');

const KEPT = 1000;
const KEPT_FOR_MILLISECONDS = 24 * 60 * 60 * 1000;
const PAGE = 200;
const PUSHES_PER_MINUTE = 30;
const VERSION_PATTERN = /^\d+\.\d+\.\d+[A-Za-z0-9.-]{0,20}$/;

const CODES = new Set([
    'server-started', 'server-stopped', 'server-crashed', 'crash-restarted', 'crash-gave-up',
    'scheduled-restart', 'scheduled-restart-failed', 'started-after-reboot', 'start-after-reboot-failed',
    'update-available', 'update-done', 'update-failed', 'backup-failed',
    'stopped-without-save', 'start-failed', 'manager-update-available', 'manager-updated',
    'countdown-started', 'countdown-delayed', 'countdown-cancelled', 'countdown-failed',
]);
// Entries of the activity history that are also alerts. The rest share their code's name.
const HISTORY_CODES = { 'crash-detected': 'server-crashed' };

function createServerEvents({ file, now = Date.now, schedule = setTimeout }) {
    let kept = { stream: crypto.randomUUID(), last: 0, events: [], seen: {} };
    try {
        const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (typeof saved.stream === 'string' && Number.isSafeInteger(saved.last) && Array.isArray(saved.events)) {
            kept = { seen: {}, ...saved };
        }
    } catch (error) {
        if (error.code !== 'ENOENT') console.warn(`[RSM] Alert events could not be read, starting again: ${error.message}`);
    }

    let send = null;    // the open connection's sender
    let sentUpTo = null; // null while a replay is unfinished: nothing is pushed
    let pushedAt = [];
    let waiting = false;

    function save() {
        try {
            fs.writeFileSync(`${file}.tmp`, JSON.stringify(kept));
            fs.renameSync(`${file}.tmp`, file);
        } catch (error) {
            console.warn(`[RSM] Alert events could not be saved: ${error.message}`);
        }
    }

    function prune() {
        const oldest = now() - KEPT_FOR_MILLISECONDS;
        kept.events = kept.events.filter(event => Date.parse(event.at) >= oldest).slice(-KEPT);
    }

    // In order, at most 30 a minute. A later event never overtakes a waiting one.
    function pump() {
        while (send && sentUpTo !== null && !waiting) {
            const event = kept.events.find(candidate => candidate.seq > sentUpTo);
            if (!event) return;
            pushedAt = pushedAt.filter(time => now() - time < 60000);
            if (pushedAt.length >= PUSHES_PER_MINUTE) {
                waiting = true;
                const timer = schedule(() => { waiting = false; pump(); }, pushedAt[0] + 60000 - now());
                timer?.unref?.();
                return;
            }
            if (!send({ stream: kept.stream, ...event })) return;
            pushedAt.push(now());
            sentUpTo = event.seq;
        }
    }

    function record(serverId, code, { version, ends } = {}) {
        if (!CODES.has(code)) return;
        const event = { seq: ++kept.last, serverId: serverId === null ? null : String(serverId), at: new Date(now()).toISOString(), code };
        if (serverId === null && VERSION_PATTERN.test(version || '')) event.version = version;
        if (code.startsWith('countdown-') && !Number.isNaN(Date.parse(ends))) event.ends = new Date(ends).toISOString();
        kept.events.push(event);
        prune();
        save();
        pump();
    }

    const recordHistory = (serverId, kind) => record(serverId, HISTORY_CODES[kind] || kind);

    // Raised again only when `value` changes: one alert for each new version.
    function once(key, value, serverId, code, extra) {
        if (!value || kept.seen[key] === value) return;
        kept.seen[key] = value;
        record(serverId, code, extra);
    }

    function noteVersion(version) {
        const before = kept.seen.running;
        if (before === version) return;
        kept.seen.running = version;
        if (before) record(null, 'manager-updated', { version });
        else save();
    }

    // With no stream, the place to start from. With another stream, everything kept.
    function since({ stream, after } = {}) {
        sentUpTo = null;
        prune();
        if (!stream) return { stream: kept.stream, events: [], next: kept.last, more: false };
        const from = stream === kept.stream && Number.isSafeInteger(after) ? after : 0;
        const missed = kept.events.filter(event => event.seq > from);
        const events = missed.slice(0, PAGE);
        return { stream: kept.stream, events, next: events.at(-1)?.seq ?? kept.last, more: missed.length > PAGE };
    }

    // Called once the reply that finished the replay has gone out.
    function live(after) { sentUpTo = after; pump(); }
    function connect(sender) { send = sender; sentUpTo = null; }
    function disconnect() { send = null; sentUpTo = null; }

    // A new stream is saved at once, so it survives a restart before the first event.
    save();

    return { record, recordHistory, once, noteVersion, since, live, connect, disconnect };
}

module.exports = { createServerEvents };
