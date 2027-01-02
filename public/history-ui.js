// The History tab: players, load, events, start-up times and disk space over 30 days.

import { runs, offSpans, roundTop, duration, bytes } from './history-data.js';

const DAY = 86400000;
const RANGES = [['24h', '24 hours', DAY], ['7d', '7 days', 7 * DAY], ['30d', '30 days', 30 * DAY]];
const EVENTS = { crash: ['C', 'Server crashed'], start: ['S', 'Started or restarted'], update: ['U', 'Game updated'], backup: ['B', 'Backup made'] };
const BLUE = '#3987e5';
const WIDTH = 470, HEIGHT = 156, LEFT = 46, BOTTOM = 20, TOP = 18, RIGHT = 6;
const REFRESH_MILLISECONDS = 60000;

const panel = document.getElementById('history-panel');
let serverId = null;
let range = '24h';
let timer = null;
let asked = 0;

const element = (tag, className, text) => {
    const made = document.createElement(tag);
    if (className) made.className = className;
    if (text !== undefined) made.textContent = text;
    return made;
};
const shape = (tag, attributes, text) => {
    const made = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attributes)) made.setAttribute(name, value);
    if (text !== undefined) made.textContent = text;
    return made;
};

function card(title, ...content) {
    const made = element('div', 'card history-chart');
    made.append(element('h3', '', title), ...content);
    return made;
}
const note = text => element('p', 'upkeep-hint', text);

function tiles(list, className) {
    const row = element('div', className);
    for (const [name, value, under] of list) {
        const tile = element('div', 'card history-tile');
        tile.append(element('small', '', name), element('b', '', value));
        if (under) tile.append(element('small', '', under));
        row.append(tile);
    }
    return row;
}

const badge = kind => element('b', `history-badge ${kind}`, EVENTS[kind][0]);

const clockLabel = (time, span) => new Date(time).toLocaleString([], span <= DAY
    ? { hour: '2-digit', minute: '2-digit' }
    : { day: 'numeric', month: 'short' });

// A line over time. `series` is a list of unbroken runs of {time, value}.
function lineChart({ series, from, to, top, format, off = [], marks = [], label }) {
    const svg = shape('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, width: '100%', role: 'img', 'aria-label': label });
    const x = time => LEFT + (WIDTH - LEFT - RIGHT) * Math.min(Math.max((time - from) / (to - from), 0), 1);
    const y = value => TOP + (HEIGHT - TOP - BOTTOM) * (1 - Math.min(value / top, 1));
    for (const part of [0, 0.5, 1]) {
        svg.append(shape('line', { x1: LEFT, x2: WIDTH - RIGHT, y1: y(top * part), y2: y(top * part), class: 'history-grid' }),
            shape('text', { x: LEFT - 6, y: y(top * part) + 4, 'text-anchor': 'end' }, format(top * part)));
    }
    for (const run of series) {
        const path = `M${run.map(one => `${x(one.time).toFixed(1)},${y(one.value).toFixed(1)}`).join(' L')}`;
        svg.append(shape('path', { d: `${path} L${x(run.at(-1).time)},${y(0)} L${x(run[0].time)},${y(0)}Z`, fill: BLUE, opacity: 0.14 }),
            // A single reading still shows, as a dot.
            run.length > 1 ? shape('path', { d: path, fill: 'none', stroke: BLUE, 'stroke-width': 2 })
                : shape('circle', { cx: x(run[0].time), cy: y(run[0].value), r: 2, fill: BLUE }));
    }
    for (const span of off) {
        if (x(span.to) - x(span.from) > 18) svg.append(shape('text', { x: (x(span.from) + x(span.to)) / 2, y: y(top * 0.12), 'text-anchor': 'middle' }, 'off'));
    }
    let lastMark = -99;
    for (const mark of marks) {
        const at = x(Date.parse(mark.at));
        if (at - lastMark < 18) continue; // the list below the charts has every one
        lastMark = at;
        const flag = shape('g', {});
        flag.append(shape('title', {}, `${new Date(mark.at).toLocaleString()} ${EVENTS[mark.kind][1]}`),
            shape('line', { x1: at, x2: at, y1: TOP, y2: y(0), class: 'history-event' }),
            shape('rect', { x: at - 8, y: 0, width: 16, height: 16, rx: 4, class: `history-flag ${mark.kind}` }),
            shape('text', { x: at, y: 12, 'text-anchor': 'middle', class: 'history-strong' }, EVENTS[mark.kind][0]));
        svg.append(flag);
    }
    [[from, 'start'], [from + (to - from) / 2, 'middle'], [to, 'end']].forEach(([time, anchor]) =>
        svg.append(shape('text', { x: x(time), y: HEIGHT - 5, 'text-anchor': anchor }, anchor === 'end' ? 'now' : clockLabel(time, to - from))));

    // Point at the chart to read a value.
    const all = series.flat();
    const cross = shape('line', { y1: TOP, y2: y(0), class: 'history-cross', visibility: 'hidden' });
    const reading = shape('text', { y: TOP + 10, class: 'history-strong', visibility: 'hidden' });
    svg.append(cross, reading);
    svg.addEventListener('mousemove', (event) => {
        if (!all.length) return;
        const box = svg.getBoundingClientRect();
        const pointed = (event.clientX - box.left) / box.width * WIDTH;
        const near = all.reduce((best, one) => (Math.abs(x(one.time) - pointed) < Math.abs(x(best.time) - pointed) ? one : best));
        const at = x(near.time);
        cross.setAttribute('x1', at);
        cross.setAttribute('x2', at);
        reading.setAttribute('x', at > WIDTH / 2 ? at - 6 : at + 6);
        reading.setAttribute('text-anchor', at > WIDTH / 2 ? 'end' : 'start');
        reading.textContent = `${clockLabel(near.time, to - from)}  ${format(near.value)}`;
        cross.setAttribute('visibility', 'visible');
        reading.setAttribute('visibility', 'visible');
    });
    svg.addEventListener('mouseleave', () => {
        cross.setAttribute('visibility', 'hidden');
        reading.setAttribute('visibility', 'hidden');
    });
    return svg;
}

function barChart(starts) {
    const top = roundTop(Math.max(...starts.map(one => one.seconds)));
    const svg = shape('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, width: '100%', role: 'img', 'aria-label': 'Start-up times' });
    for (const part of [0, 0.5, 1]) {
        const y = TOP + (HEIGHT - TOP - BOTTOM) * (1 - part);
        svg.append(shape('line', { x1: LEFT, x2: WIDTH - RIGHT, y1: y, y2: y, class: 'history-grid' }),
            shape('text', { x: LEFT - 6, y: y + 4, 'text-anchor': 'end' }, `${Math.round(top * part)} s`));
    }
    starts.forEach((one, index) => {
        const height = (HEIGHT - TOP - BOTTOM) * one.seconds / top;
        const bar = shape('rect', { x: LEFT + 10 + index * 41, y: HEIGHT - BOTTOM - height, width: 26, height, rx: 3, fill: BLUE });
        bar.append(shape('title', {}, `${new Date(one.at).toLocaleString()}: ${duration(one.seconds)}`));
        svg.append(bar);
    });
    svg.append(shape('text', { x: LEFT + 10, y: HEIGHT - 5 }, 'older'), shape('text', { x: WIDTH - RIGHT, y: HEIGHT - 5, 'text-anchor': 'end' }, 'latest'));
    return svg;
}

function timePlayed(played, hasPlayers) {
    if (!played.length) return note(hasPlayers ? 'No player names have been seen in this time.' : 'This game does not report who is on.');
    const list = element('div', 'history-played');
    const most = played[0].seconds;
    const row = ({ name, seconds }) => {
        const line = element('div', 'history-bar');
        const track = element('div');
        const fill = element('i');
        fill.style.width = `${Math.max(seconds / most * 100, 2)}%`;
        track.append(fill);
        line.append(element('span', '', name), track, element('b', '', duration(seconds)));
        return line;
    };
    list.append(...played.slice(0, 5).map(row));
    if (played.length > 5) {
        const all = element('button', 'btn btn-outline small', `Show all ${played.length}`);
        all.onclick = () => { all.remove(); list.append(...played.slice(5).map(row)); };
        list.append(all);
    }
    return list;
}

function happened(events, notSent) {
    if (!events.length && !notSent.length) return note('Nothing in this time.');
    const list = element('div', 'history-log');
    for (const event of [...events, ...notSent].sort((a, b) => new Date(b.at) - new Date(a.at))) {
        const row = element('div');
        const size = event.bytes ? ` (${bytes(event.bytes)})` : '';
        row.append(EVENTS[event.kind] ? badge(event.kind) : element('b', 'history-badge crash', '!'),
            element('span', '', new Date(event.at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })),
            element('span', '', EVENTS[event.kind] ? `${EVENTS[event.kind][1]}${size}` : event.message));
        list.append(row);
    }
    return list;
}

function diskSpace(sizes) {
    const heading = element('h3', 'history-section', 'Disk space ');
    heading.append(element('span', 'upkeep-hint', 'measured once a day, last 30 days'));
    if (!sizes.length) return [heading, note('Not measured yet. The first measuring is a minute or so after Server Manager opens.')];
    const now = sizes.at(-1);
    const change = (key) => {
        if (sizes.length < 2 || now[key] === null || sizes[0][key] === null) return '';
        const difference = now[key] - sizes[0][key];
        return `${difference < 0 ? '-' : '+'}${bytes(Math.abs(difference))} since ${new Date(sizes[0].at).toLocaleDateString([], { day: 'numeric', month: 'short' })}`;
    };
    const free = `Free on drive ${now.drive || ''}`.trim();
    const graph = (title, key) => {
        const known = sizes.filter(one => one[key] !== null);
        if (known.length < 2) return card(title, note('A graph appears after two days.'));
        const gigabytes = known.map(one => ({ time: Date.parse(one.at), value: one[key] / 1024 ** 3 }));
        return card(title, lineChart({
            series: [gigabytes], label: title,
            from: gigabytes[0].time, to: gigabytes.at(-1).time,
            top: roundTop(Math.max(...gigabytes.map(one => one.value))),
            format: value => `${Math.round(value * 10) / 10} GB`,
        }));
    };
    const grid = element('div', 'history-two');
    grid.append(graph('World save', 'world'), graph('Log files', 'logs'), graph('Backups', 'backups'), graph(free, 'free'));
    return [heading, tiles([
        ['World save', bytes(now.world), change('world')],
        ['Log files', bytes(now.logs), change('logs')],
        ['Backups', bytes(now.backups), `${now.backupCount} backup${now.backupCount === 1 ? '' : 's'}`],
        ['Server folder', bytes(now.folder), change('folder')],
        [free, bytes(now.free), change('free')],
    ], 'history-tiles'), grid];
}

function header() {
    const row = element('div', 'history-head');
    for (const [key, label] of RANGES) {
        const button = element('button', `history-range${key === range ? ' active' : ''}`, label);
        button.setAttribute('aria-pressed', String(key === range));
        button.onclick = () => { range = key; load(); };
        row.append(button);
    }
    const clear = element('button', 'btn btn-outline small history-clear', 'Clear history');
    clear.onclick = async () => {
        const id = serverId;
        if (!window.confirm('Delete this server\'s history? Player names, graphs and sizes start again from now. Your server and backups are not touched.')) return;
        const reply = await window.api.invoke('usage:clear', { serverId: id });
        if (!reply.success) window.alert(`The history could not be cleared: ${reply.error}`);
        load();
    };
    row.append(clear);
    return row;
}

function draw(history) {
    const { points, step, events, starts, played } = history;
    const to = Date.now();
    const from = to - RANGES.find(([key]) => key === range)[2];
    const hasPlayers = history.peakPlayers !== null;
    const off = offSpans(points, step);
    const load = (key, label, top, format) => lineChart({ series: runs(points, step, key), from, to, top, format, off, marks: events, label });

    const key = element('div', 'history-key');
    for (const kind of Object.keys(EVENTS)) {
        const item = element('span');
        item.append(badge(kind), EVENTS[kind][1]);
        key.append(item);
    }
    const grid = element('div', 'history-two');
    grid.append(
        card('Players online', hasPlayers
            ? load('players', 'Players online', roundTop(history.peakPlayers), value => `${Math.round(value)}`)
            : note(points.length ? 'No player count could be read in this time. Some games do not report one.' : 'Nothing recorded yet.')),
        card('Time played', points.length ? timePlayed(played || [], hasPlayers) : note('Nothing recorded yet.')),
        card('Processor', load('cpu', 'Processor', 100, value => `${Math.round(value)}%`)),
        card('Memory', load('memoryMB', 'Memory', roundTop(Math.max(0, ...points.map(point => point.memoryMB)) / 1024) * 1024, value => `${Math.round(value / 102.4) / 10} GB`)),
        card('What happened', happened(events, (history.notSent || []).filter(entry => new Date(entry.at) >= from))),
        card('How long it takes to start', starts.length ? barChart(starts) : note('Nothing timed yet. Some games do not say when they have finished loading.')),
    );
    const content = [header()];
    if (!points.length) content.push(note('No history for this time. It is recorded while the server runs, from now on.'));
    content.push(tiles([
        ['Most on at once', history.peakPlayers === null ? 'unknown' : String(history.peakPlayers)],
        ['Different players', history.uniquePlayers === null ? 'unknown' : String(history.uniquePlayers)],
        ['Time running', duration(history.secondsRunning)],
        ['Crashes', String(events.filter(event => event.kind === 'crash').length)],
        ['Last start took', starts.length ? duration(starts.at(-1).seconds) : 'unknown'],
    ], 'history-tiles'), key, grid, ...diskSpace(history.sizes),
    note('Kept on this PC for 30 days. Nothing is deleted from your server folders; sizes are only shown.'));
    const scrolled = panel.scrollTop;
    panel.replaceChildren(...content);
    panel.scrollTop = scrolled;
}

async function load() {
    if (!serverId) return;
    const request = ++asked;
    const reply = await window.api.invoke('usage:get', { serverId, range });
    if (request !== asked) return; // another server or range was chosen meanwhile
    if (!reply.success) { panel.replaceChildren(header(), note(`History could not be read: ${reply.error}`)); return; }
    draw(reply);
}

window.historyUi = {
    shown() {
        load();
        clearInterval(timer);
        timer = setInterval(() => { if (panel.offsetParent) load(); }, REFRESH_MILLISECONDS);
    },
    hidden() { clearInterval(timer); },
    serverSelected(id) {
        if (id !== serverId) panel.replaceChildren();
        serverId = id;
    },
};
