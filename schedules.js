'use strict';

// Restart, update and backup times: what a schedule may hold and when it runs.
// Clock times are the PC's own. Fields are as agreed with Citadel.

const crypto = require('crypto');

const MOST_SCHEDULES = 20;
const MOST_WARNINGS = 10;
const LONGEST_MINUTES = 1440;
const DUE_FOR_MILLISECONDS = 2 * 60 * 1000; // later than this it was slept through
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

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
    const { id, what, repeat, date, time, days, warnings } = given || {};
    if (!['restart', 'update', 'backup'].includes(what)) throw new Error('A schedule is a restart, an update or a backup.');
    if (!CLOCK.test(time || '')) throw new Error('The time must look like 04:30.');
    const schedule = {
        id: typeof id === 'string' && /^[\w-]{1,40}$/.test(id) ? id : crypto.randomUUID(),
        what, repeat, time,
        warnings: what === 'backup' ? [] : checkedWarnings(warnings),
    };
    if (repeat === 'once') {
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

module.exports = { checkedSchedules, savedSchedules, checkedWarnings, nextRun, dueNow, LONGEST_MINUTES };
