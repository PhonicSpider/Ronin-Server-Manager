'use strict';
// Player and performance history per server, kept on this PC for 30 days: one
// file a day, a line added at a time.

const fs = require('fs');
const path = require('path');

const DAY = 86400000;
const KEPT_DAYS = 30;
const RANGES = { '24h': DAY, '7d': 7 * DAY, '30d': KEPT_DAYS * DAY };
const MAX_POINTS = 200;
const SAMPLE_SECONDS = 60;

function createUsageHistory({ folder, now = Date.now, memoryTotalMB }) {
    const folderOf = id => (/^[\w-]{1,80}$/.test(String(id)) ? path.join(folder, String(id)) : null);
    const dayName = time => `${new Date(time).toISOString().slice(0, 10)}.jsonl`;

    function add(id, record) {
        const own = folderOf(id);
        if (!own) return;
        try {
            fs.mkdirSync(own, { recursive: true });
            const file = path.join(own, dayName(now()));
            // A new day is when the old ones go.
            if (!fs.existsSync(file)) prune(own);
            fs.appendFileSync(file, `${JSON.stringify({ t: now(), ...record })}\n`);
        } catch (error) {
            console.warn(`[RSM] History could not be saved: ${error.message}`);
        }
    }

    function prune(own) {
        const oldest = dayName(now() - KEPT_DAYS * DAY);
        for (const name of fs.readdirSync(own)) if (name < oldest) fs.rmSync(path.join(own, name), { force: true });
    }

    function read(id, since) {
        const own = folderOf(id);
        if (!own || !fs.existsSync(own)) return [];
        return fs.readdirSync(own).filter(name => name >= dayName(since)).sort()
            .flatMap(name => readDay(path.join(own, name)))
            .filter(record => record.t >= since);
    }

    function readDay(file) {
        const records = [];
        for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
            if (!line) continue;
            try { records.push(JSON.parse(line)); }
            catch { /* a line cut short by a power cut is left out */ }
        }
        return records;
    }

    // One minute of a running server. `players` is null when the count could not be read.
    function sample(id, { players = null, cpu, memoryMB, names, seconds = SAMPLE_SECONDS }) {
        add(id, { p: players, c: Math.round(cpu * 10) / 10, m: Math.round(memoryMB), ...(names?.length && { n: names, s: seconds }) });
    }

    const event = (id, kind, bytes) => add(id, { e: kind, ...(bytes && { b: bytes }) });
    const started = (id, seconds) => add(id, { up: Math.round(seconds) });
    const sizes = (id, measured) => add(id, { z: measured });
    // Asked every hour for every server, so it reads the newest days first and stops.
    function lastSizes(id) {
        const own = folderOf(id);
        if (!own || !fs.existsSync(own)) return null;
        const since = now() - KEPT_DAYS * DAY;
        for (const name of fs.readdirSync(own).filter(name => name >= dayName(since)).sort().reverse()) {
            const found = readDay(path.join(own, name)).filter(record => record.z && record.t >= since).at(-1);
            if (found) return found.t;
        }
        return null;
    }

    function clear(id) {
        const own = folderOf(id);
        if (own) fs.rmSync(own, { recursive: true, force: true });
    }

    function query(id, range) {
        if (!Object.hasOwn(RANGES, range)) throw new Error('Unknown range.');
        const step = Math.ceil(RANGES[range] / MAX_POINTS / 1000 / SAMPLE_SECONDS) * SAMPLE_SECONDS;
        const all = read(id, now() - KEPT_DAYS * DAY);
        const records = all.filter(record => record.t >= now() - RANGES[range]);
        const samples = records.filter(record => record.c !== undefined);

        const steps = new Map();
        for (const record of samples) {
            const at = Math.floor(record.t / (step * 1000)) * step * 1000;
            if (!steps.has(at)) steps.set(at, []);
            steps.get(at).push(record);
        }
        const average = (list, key) => Math.round(list.reduce((sum, one) => sum + one[key], 0) / list.length * 10) / 10;
        const most = list => {
            const known = list.filter(one => one.p !== null).map(one => one.p);
            return known.length ? Math.max(...known) : null;
        };
        const seen = new Map();
        for (const record of samples) {
            for (const name of record.n || []) seen.set(name, (seen.get(name) || 0) + record.s);
        }
        const readable = samples.some(record => record.p !== null);
        const at = time => new Date(time).toISOString();
        return {
            step,
            points: [...steps].slice(-MAX_POINTS).map(([time, list]) => ({
                at: at(time), players: most(list), cpu: Math.min(average(list, 'c'), 100), memoryMB: average(list, 'm'),
            })),
            peakPlayers: most(samples),
            uniquePlayers: readable ? seen.size : null,
            secondsRunning: samples.length * SAMPLE_SECONDS,
            memoryTotalMB,
            played: [...seen].sort((a, b) => b[1] - a[1]).slice(0, 100)
                .map(([name, seconds]) => ({ name: String(name).slice(0, 64), seconds })),
            events: records.filter(record => record.e).slice(-100).map(record => ({ at: at(record.t), kind: record.e, ...(record.b && { bytes: record.b }) })),
            // Start-ups and sizes are shown over the whole 30 days, whatever the range.
            starts: all.filter(record => record.up !== undefined).slice(-10).map(record => ({ at: at(record.t), seconds: record.up })),
            sizes: all.filter(record => record.z).slice(-KEPT_DAYS).map(record => ({ at: at(record.t), ...record.z })),
        };
    }

    return { sample, event, started, sizes, lastSizes, query, clear };
}

module.exports = { createUsageHistory };
