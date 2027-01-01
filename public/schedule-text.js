// What the schedule list says, and what a choice in the window turns into.

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const NAMES = { restart: 'Restart', update: 'Update', backup: 'Backup', message: 'Message', command: 'Command' };
const DAILY_WARNINGS = [10, 1];
const DAY_MILLISECONDS = 24 * 60 * 60 * 1000;

const list = parts => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : String(parts[0]));
const localDate = date => new Date(...date.split('-').map((part, index) => Number(part) - (index === 1 ? 1 : 0)));

// The old daily restart time is shown as one more schedule.
export function rows(restartAt, schedules) {
    const daily = restartAt ? [{ id: 'daily', what: 'restart', repeat: 'daily', time: restartAt, warnings: DAILY_WARNINGS }] : [];
    return [...daily, ...schedules];
}

export function title({ what, repeat, date, time, days, every }) {
    if (repeat === 'hours') return `${NAMES[what]} every ${every === 1 ? 'hour' : `${every} hours`}`;
    let when = 'every day';
    if (repeat === 'once') {
        const day = localDate(date);
        when = `once on ${DAYS[day.getDay()].slice(0, 3)} ${day.getDate()} ${MONTHS[day.getMonth()]}`;
    } else if (repeat === 'weekdays') {
        when = list(days.map(day => DAYS[day]));
    }
    return `${NAMES[what]}, ${when} at ${time}`;
}

export function detail({ what, warnings, text }) {
    if (what === 'message') return `Players see: "${text}". Only while the server is running.`;
    if (what === 'command') return `Runs: ${text}. Only while the server is running.`;
    if (what === 'backup') return 'The server keeps running, so no warning';
    if (!warnings.length) return 'No warning before';
    return `Warns ${list(warnings)} minute${warnings.length === 1 && warnings[0] === 1 ? '' : 's'} before`;
}

// Adds (id null), changes or deletes (edited null) one row.
export function change(restartAt, schedules, id, edited) {
    if (id === 'daily') {
        const plain = edited && edited.what === 'restart' && edited.repeat === 'daily' && String(edited.warnings) === String(DAILY_WARNINGS);
        if (!edited || plain) return { restartAt: edited?.time || '', schedules };
        return { restartAt: '', schedules: [...schedules, edited] };
    }
    if (!id) return { restartAt, schedules: [...schedules, edited] };
    return { restartAt, schedules: schedules.flatMap(one => (one.id !== id ? [one] : edited ? [edited] : [])) };
}

// `when` is { minutes } or { date, time }. Countdowns reach a day ahead.
export function plan(what, when, warnings, now = new Date()) {
    if ('minutes' in when) {
        if (!Number.isInteger(when.minutes) || when.minutes < 0 || when.minutes > 1440) throw new Error('Choose from 0 to 1440 minutes.');
        return { countdown: { what, minutes: when.minutes, warnings: warnings.filter(minutes => minutes <= when.minutes) } };
    }
    if (!when.date || !when.time) throw new Error('Choose a date and a time.');
    const at = localDate(when.date);
    at.setHours(...when.time.split(':').map(Number));
    if (at <= now) throw new Error('That time has already passed.');
    if (at - now > DAY_MILLISECONDS) return { schedule: { what, repeat: 'once', date: when.date, time: when.time, warnings } };
    return { countdown: { what, at: at.toISOString(), warnings } };
}
