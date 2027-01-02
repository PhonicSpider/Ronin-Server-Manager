'use strict';
// The last 24 hours of console text and of RSM's own warnings, for the server's
// organization and, while they ask for help, Ronin support. Passwords, other
// people's IP addresses and the Windows user name are taken out as each line is
// written, so they never reach these files.

const fs = require('fs');
const path = require('path');
const net = require('net');
const os = require('os');
const crypto = require('crypto');
const { mask, unfinishedLength } = require('./secret-mask');

const KEEP_MILLISECONDS = 24 * 3600_000;
const MAXIMUM_BYTES = 5 * 1024 * 1024;
const PAGE_CHARACTERS = 48_000;
// A longer line is kept in pieces of this size, split after it is hidden.
const LINE_CHARACTERS = 2000;
const LONGEST_LINE = 64_000;
// How far back a cut looks for a place that is not inside a word or address.
const CUT_LOOKBACK = 200;
const FLUSH_MILLISECONDS = 2000;
// A line with no end is written after this long, or at this length.
const PARTIAL_MILLISECONDS = 2000;
const PARTIAL_CHARACTERS = 8000;
const SWEEP_MILLISECONDS = 10 * 60_000;
const MAXIMUM_ADDRESSES = 10_000;
const OWN_ADDRESS_MILLISECONDS = 60_000;

const OCTET = String.raw`(?:25[0-5]|2[0-4]\d|1?\d?\d)`;
const IPV4 = new RegExp(String.raw`(?<![\w.])${OCTET}(?:\.${OCTET}){3}(?!\w|\.\d)`, 'g');
// Starts only where a word starts, or a long word would be scanned from every letter.
const COLON_WORD = /(?<![\w.%])[\w.%]*:[\w.%]*:[\w:.%]*/g;
// One pass, so letters are given out in the order a line is read.
const ADDRESS_LIKE = new RegExp(`${COLON_WORD.source}|${IPV4.source}`, 'g');
const VERSION_BEFORE = /(?:\bv|\bversion|\bbuild)[\s:=]*$/i;
const USER_FOLDER = /([A-Za-z]:[\\/]+Users[\\/]+)[^\\/\r\n"']+/g;
const RESTARTED = 'Server Manager: player labels restarted. A player seen before now may get a new letter.';

const machineAddresses = () => Object.values(os.networkInterfaces()).flat().map(entry => entry.address);

// The nearest place at or before `at` that does not split a word or an address.
function safeCut(text, at) {
    for (let end = at; end > Math.max(0, at - CUT_LOOKBACK); end--) if (!/[\w.:%]/.test(text[end - 1])) return end;
    return at;
}

function* pieces(text) {
    for (let start = 0, end; start < text.length; start = end) {
        end = Math.min(start + LINE_CHARACTERS, text.length);
        // Never between the two halves of one character.
        if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
        yield text.slice(start, end);
    }
}

// 0 is A, 26 is AA.
function letters(index) {
    let result = '';
    for (let value = index + 1; value > 0; value = Math.floor((value - 1) / 26)) result = String.fromCharCode(65 + (value - 1) % 26) + result;
    return result;
}

// One spelling for each address, or null when the text is not one.
function canonical(text) {
    const address = text.split('%')[0];
    if (net.isIPv4(address)) return address;
    if (!net.isIPv6(address)) return null;
    const short = new URL(`http://[${address}]/`).hostname.slice(1, -1);
    const mapped = short.match(/^::ffff:([0-9a-f]+):([0-9a-f]+)$/);
    if (!mapped) return short;
    const [high, low] = [parseInt(mapped[1], 16), parseInt(mapped[2], 16)];
    return [high >> 8, high & 255, low >> 8, low & 255].join('.');
}

const staysReadable = address => /^(127\.|255\.)/.test(address) || ['0.0.0.0', '::', '::1'].includes(address);

// Only the count of letters used is saved, never an address.
function createAddressLabels({ file, ownAddresses = machineAddresses, now = Date.now, warn = console.warn }) {
    const labels = new Map();
    let used = 0;
    let own = new Set();
    let ownReadAt = -Infinity;
    try {
        used = Number(JSON.parse(fs.readFileSync(file, 'utf8')).used) || 0;
    } catch (error) {
        if (error.code !== 'ENOENT') warn(`[RSM] support log -- label count not read: ${error.message}`);
    }
    const restarted = used > 0;

    function labelFor(address) {
        if (now() - ownReadAt >= OWN_ADDRESS_MILLISECONDS) {
            own = new Set(ownAddresses().map(canonical));
            ownReadAt = now();
        }
        if (staysReadable(address) || own.has(address)) return null;
        if (!labels.has(address)) {
            if (labels.size >= MAXIMUM_ADDRESSES) labels.clear();
            labels.set(address, `Player ${letters(used++)}`);
            try {
                fs.mkdirSync(path.dirname(file), { recursive: true });
                fs.writeFileSync(file, JSON.stringify({ used }));
            } catch (error) {
                warn(`[RSM] support log -- label count not saved: ${error.message}`);
            }
        }
        return labels.get(address);
    }

    function replaceWord(word) {
        const trimmed = word.replace(/[.:]+$/, match => (match === '::' ? match : ''));
        // "ip:2001:db8::5" carries a name in front of the address.
        const prefix = canonical(trimmed) ? '' : (trimmed.match(/^[^:]*[g-zG-Z_][^:]*:/)?.[0] || '');
        const candidate = trimmed.slice(prefix.length);
        const address = candidate.includes(':') ? canonical(candidate) : null;
        const label = address && labelFor(address);
        // Not one IPv6 address, so look for IPv4 ones inside it.
        return label ? prefix + label + word.slice(trimmed.length) : word.replace(IPV4, replaceIPv4);
    }

    const replaceIPv4 = (match, offset, text) => (VERSION_BEFORE.test(text.slice(Math.max(0, offset - 12), offset)) ? match : labelFor(match) || match);

    return {
        restarted,
        label: text => text.replace(ADDRESS_LIKE, (match, offset) => (match.includes(':') ? replaceWord(match) : replaceIPv4(match, offset, text))),
    };
}

// Local time with its offset, so a reader elsewhere still has the right moment.
function localTime(at) {
    const offset = -new Date(at).getTimezoneOffset();
    const two = value => String(value).padStart(2, '0');
    const local = new Date(at + offset * 60_000).toISOString().slice(0, -1);
    return `${local}${offset < 0 ? '-' : '+'}${two(Math.floor(Math.abs(offset) / 60))}:${two(Math.abs(offset) % 60)}`;
}

function createSupportLog({
    folder, secretsFor = () => [], ownAddresses, now = Date.now, warn = console.warn,
    maxBytes = MAXIMUM_BYTES, pageCharacters = PAGE_CHARACTERS,
}) {
    const addresses = createAddressLabels({ file: path.join(folder, 'labels.json'), ownAddresses, now, warn });
    const partial = new Map();  // source -> { text, at }
    const pending = new Map();  // source -> records not yet on disk
    const lastNumber = new Map();
    const toldRestart = new Set();
    let timer = null;
    let sweptAt = now();

    // A server id is hashed so it can never name a path.
    const fileFor = source => path.join(folder, source === null ? 'rsm.log' : `server-${crypto.createHash('sha256').update(String(source)).digest('hex').slice(0, 24)}.log`);

    function readRecords(file) {
        let content = '';
        try {
            content = fs.readFileSync(file, 'utf8');
        } catch (error) {
            if (error.code !== 'ENOENT') throw error;
        }
        return content.split('\n').flatMap((line) => {
            // A line cut off by a crash is not a record.
            try { return line ? [JSON.parse(line)] : []; } catch { return []; }
        });
    }

    const fresh = records => records.filter(record => record.t > now() - KEEP_MILLISECONDS);
    const serialize = record => `${JSON.stringify(record)}\n`;

    // Drops what is too old, then the oldest lines until the file fits.
    function prune(file) {
        const lines = fresh(readRecords(file)).map(serialize);
        let size = lines.reduce((total, line) => total + Buffer.byteLength(line), 0);
        let first = 0;
        // Room to spare, so a full log is not rewritten on every write.
        if (size > maxBytes) while (size > maxBytes * 0.9) size -= Buffer.byteLength(lines[first++]);
        if (first === lines.length) fs.rmSync(file, { force: true });
        else fs.writeFileSync(file, lines.slice(first).join(''));
    }

    function store(source, text) {
        if (!lastNumber.has(source)) lastNumber.set(source, readRecords(fileFor(source)).at(-1)?.n || 0);
        const number = Math.max(lastNumber.get(source) + 1, now() * 1000);
        lastNumber.set(source, number);
        if (!pending.has(source)) pending.set(source, []);
        pending.get(source).push({ n: number, t: now(), x: text });
    }

    function take(source, line) {
        let hidden = mask(line.replace(/\r+$/, ''), secretsFor(source)).replace(USER_FOLDER, '$1[user]');
        if (hidden.length > LONGEST_LINE) hidden = `${hidden.slice(0, safeCut(hidden, LONGEST_LINE))}[cut]`;
        if (!hidden.trim()) return;
        const labelled = addresses.label(hidden);
        if (labelled !== hidden && addresses.restarted && !toldRestart.has(source)) {
            toldRestart.add(source);
            store(source, RESTARTED);
        }
        for (const piece of pieces(labelled)) store(source, piece);
    }

    function write(everything) {
        try {
            for (const [source, held] of partial) {
                if (!everything && now() - held.at < PARTIAL_MILLISECONDS) continue;
                partial.delete(source);
                take(source, held.text);
            }
            for (const [source, records] of pending) {
                const file = fileFor(source);
                fs.mkdirSync(folder, { recursive: true });
                fs.appendFileSync(file, records.map(serialize).join(''));
                pending.delete(source);
                if (fs.statSync(file).size > maxBytes) prune(file);
            }
            if (now() - sweptAt >= SWEEP_MILLISECONDS && fs.existsSync(folder)) {
                sweptAt = now();
                for (const name of fs.readdirSync(folder)) if (name.endsWith('.log')) prune(path.join(folder, name));
            }
        } catch (error) {
            // Keeping a log must never stop a server, and a full disk must not grow the queue.
            pending.clear();
            warn(`[RSM] support log -- not written: ${error.message}`);
        }
    }

    function add(source, chunk) {
        if (!timer) {
            timer = setInterval(() => write(false), FLUSH_MILLISECONDS);
            timer.unref?.();
        }
        const lines = ((partial.get(source)?.text || '') + chunk).split('\n');
        const rest = lines.pop();
        for (const line of lines) take(source, line);
        if (rest.length >= PARTIAL_CHARACTERS) {
            // The end waits for the next piece, so nothing to be hidden is cut in two.
            const secrets = secretsFor(source);
            const text = mask(rest, secrets);
            const end = safeCut(text, text.length - Math.max(CUT_LOOKBACK / 2, unfinishedLength(text, secrets)));
            take(source, text.slice(0, end));
            partial.set(source, { text: text.slice(end), at: now() });
        } else if (rest) partial.set(source, { text: rest, at: now() });
        else partial.delete(source);
    }

    // Newest first. `before` is the cursor a previous page gave.
    function page(source, before) {
        write(false);
        const held = fresh(readRecords(fileFor(source)));
        const older = before ? held.filter(record => record.n < Number(before)) : held;
        const lines = [];
        let size = 0;
        let index = older.length - 1;
        for (; index >= 0; index--) {
            size += older[index].x.length;
            if (lines.length && size > pageCharacters) break;
            lines.push({ at: localTime(older[index].t), text: older[index].x });
        }
        return {
            version: 1,
            lines,
            next: index >= 0 ? String(older[index + 1].n) : null,
            from: held.length ? localTime(held[0].t) : null,
        };
    }

    return { add, page, flush: () => write(true) };
}

module.exports = { createSupportLog, createAddressLabels };
