'use strict';

// Restart, update, backup, message and command times: what a schedule may hold and when it runs.
// Clock times are the PC's own. Fields are as agreed with Citadel.

const crypto = require('crypto');

const MOST_SCHEDULES = 20;
const MOST_WARNINGS = 10;
const LONGEST_MINUTES = 1440;
const DUE_FOR_MILLISECONDS = 2 * 60 * 1000; // later than this it was slept through
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const LONGEST_TEXT = 200;
const MOST_HOURS = 24;
const KINDS = ['restart', 'update', 'backup', 'message', 'command'];

// A message or a command: made on this PC only, and sent while the server runs.
const isTyped = schedule => schedule?.what === 'message' || schedule?.what === 'command';

// A schedule must never put a link in front of players that they can click, and
// a message must stay a message: some games wrap it in quotes inside a command.
function checkedText(what, given) {
    const text = typeof given === 'string' ? given.trim() : '';
    // eslint-disable-next-line no-control-regex
    if (!text || text.length > LONGEST_TEXT || /[\u0000-\u001f\u007f\u2028\u2029]/.test(text)) {
        throw new Error(`Type one line, from 1 to ${LONGEST_TEXT} characters.`);
    }
    if (what === 'message') {
        if (/["\\;]/.test(text)) throw new Error('A message cannot contain " \\ or ;');
        return text;
    }
    // A backslash could spell these another way.
    if (/open_url|click_?event/i.test(text) || text.includes('\\')) {
        throw new Error('A scheduled command cannot make clickable text or contain a backslash.');
    }
    const blank = text.match(/<[^<>]*>/)?.[0];
    if (blank) throw new Error(`Fill in ${blank} before saving.`);
    return text;
}

function checkedWarnings(given = []) {
    const whole = value => Number.isInteger(value) && value >= 1 && value <= LONGEST_MINUTES;
    if (!Array.isArray(given) || given.length > MOST_WARNINGS || !given.every(whole)) {
        throw new Error(`Choose up to ${MOST_WARNINGS} warning times, from 1 to ${LONGEST_MINUTES} minutes before.`);
    }
    return [...new Set(given)].sort((a, b) => b - a);
}

// The PC's clock reading on a day. A reading daylight saving skips runs when the
// clock moves on.
function clockOn(year, month, day, time) {
    const [hours, minutes] = time.split(':').map(Number);
    const moment = new Date(year, month, day, hours, minutes);
    if (moment.getHours() !== hours) moment.setMinutes(0, 0, 0);
    return moment;
}

const dateParts = date => date.split('-').map((part, index) => Number(part) - (index === 1 ? 1 : 0));

function checkedOne(given) {
    const { id, what, repeat, date, time, days, warnings, every, text } = given || {};
    if (!KINDS.includes(what)) throw new Error('A schedule is a restart, an update, a backup, a message or a command.');
    const hourly = repeat === 'hours' && isTyped({ what });
    if (!hourly && !CLOCK.test(time || '')) throw new Error('The time must look like 04:30.');
    const schedule = {
        id: typeof id === 'string' && /^[\w-]{1,40}$/.test(id) ? id : crypto.randomUUID(),
        what, repeat,
        ...(!hourly && { time }),
        warnings: what === 'backup' || isTyped({ what }) ? [] : checkedWarnings(warnings),
        ...(isTyped({ what }) && { text: checkedText(what, text) }),
    };
    if (hourly) {
        if (!Number.isInteger(every) || every < 1 || every > MOST_HOURS) throw new Error(`Choose from 1 to ${MOST_HOURS} hours.`);
        schedule.every = every;
    } else if (repeat === 'once') {
        const real = /^\d{4}-\d{2}-\d{2}$/.test(date || '') && new Date(`${date}T00:00:00Z`);
        if (!real || Number.isNaN(real.getTime()) || real.toISOString().slice(0, 10) !== date) throw new Error('Choose a date.');
        schedule.date = date;
    } else if (repeat === 'weekdays') {
        if (!Array.isArray(days) || !days.length || !days.every(day => Number.isInteger(day) && day >= 0 && day <= 6)) {
            throw new Error('Choose at least one day.');
        }
        schedule.days = [...new Set(days)].sort();
    } else if (repeat !== 'daily') {
        throw new Error('A schedule runs once, every day or on chosen days.');
    }
    return schedule;
}

// The first time it runs at or after `from`, or null when it never will.
function nextRun(schedule, from) {
    if (schedule.repeat === 'hours') return null; // counted from when the server runs
    if (schedule.repeat === 'once') {
        const run = clockOn(...dateParts(schedule.date), schedule.time);
        return run >= from ? run : null;
    }
    for (let ahead = 0; ahead <= 7; ahead++) {
        const run = clockOn(from.getFullYear(), from.getMonth(), from.getDate() + ahead, schedule.time);
        if (run >= from && (schedule.repeat === 'daily' || schedule.days.includes(run.getDay()))) return run;
    }
    return null;
}

// The run that is due at `now`, or null. A missed one is never run late.
function dueNow(schedule, now) {
    const run = nextRun(schedule, new Date(now.getTime() - DUE_FOR_MILLISECONDS + 1));
    return run && run <= now ? run : null;
}

// The whole list from a window or Citadel: one bad entry refuses all of it.
function checkedSchedules(given, now = new Date()) {
    if (!Array.isArray(given) || given.length > MOST_SCHEDULES) throw new Error(`A server can have up to ${MOST_SCHEDULES} schedules.`);
    return given.map(one => {
        const schedule = checkedOne(one);
        if (!one.id && schedule.repeat === 'once' && !nextRun(schedule, now)) throw new Error('That time has already passed.');
        return schedule;
    });
}

// What is saved on a server. A damaged entry is left out, not fatal.
function savedSchedules(server) {
    const saved = Array.isArray(server.schedules) ? server.schedules.slice(0, MOST_SCHEDULES) : [];
    return saved.flatMap(one => {
        try { return [checkedOne(one)]; }
        catch { return []; } // Hand-edited or from a newer version.
    });
}

module.exports = { MOST_SCHEDULES, isTyped, checkedSchedules, savedSchedules, checkedWarnings, nextRun, dueNow, LONGEST_MINUTES, DUE_FOR_MILLISECONDS };
