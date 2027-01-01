// Restart and update choices, the running countdown and the schedule list.
// Names are only ever set as text, never as HTML.

import { rows, title, detail, change, plan } from './schedule-text.js';

const byId = id => document.getElementById(id);
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAILY = { restart: 'restarts', update: 'updates' };

let shownId = null;
let countdown = null;   // the one running on the shown server
let saved = { restartAt: '', schedules: [], canMessage: true, canCommand: true };
const isTyped = what => what === 'message' || what === 'command';
let editing = null;     // id of the row in the schedule dialog
let asking = null;      // { what, gameName, canMessage } in the countdown dialog
let slow = '';          // the shown game's warning about a slow shutdown

function element(tag, properties = {}, ...children) {
    const node = document.createElement(tag);
    Object.assign(node, properties);
    node.append(...children);
    return node;
}

function say(text, isProblem = false) {
    const note = byId('upkeep-note');
    note.textContent = text;
    note.style.color = isProblem ? 'var(--danger)' : 'var(--dim)';
}

// A list of warning times as chips, with a box to add one.
function chips(container, start, onChange = () => {}) {
    let values = [...start];
    function draw() {
        const add = element('input', { type: 'number', min: 1, max: 1440, placeholder: 'minutes', className: 'chip chip-add', ariaLabel: 'Add a warning, in minutes before' });
        const addButton = element('button', { type: 'button', className: 'chip', textContent: 'Add' });
        // Not on each change: the arrows would add every number they pass.
        const commit = () => {
            const minutes = Number(add.value);
            if (Number.isInteger(minutes) && minutes >= 1 && minutes <= 1440 && values.length < 10) set([...values, minutes]);
        };
        add.onkeydown = event => { if (event.key === 'Enter') { event.preventDefault(); commit(); } };
        add.onblur = event => { if (event.relatedTarget !== addButton) commit(); };
        addButton.onclick = commit;
        container.replaceChildren(...values.map(minutes => element('button', {
            type: 'button', className: 'chip chip-on', textContent: `${minutes} ✕`, ariaLabel: `Remove the ${minutes} minute warning`,
            onclick: () => set(values.filter(one => one !== minutes)),
        })), element('span', { className: 'chip-new' }, add, addButton));
    }
    function set(next) { values = [...new Set(next)].sort((a, b) => b - a); draw(); onChange(); }
    draw();
    return { get: () => values };
}

// ---- the running countdown ----
function drawCountdown() {
    const banner = byId('countdown-banner');
    banner.hidden = !countdown;
    if (!countdown) return;
    const left = Math.max(0, Math.round((Date.parse(countdown.ends) - Date.now()) / 1000));
    const hours = Math.floor(left / 3600);
    const clock = `${hours ? `${hours}:${String(Math.floor(left / 60) % 60).padStart(2, '0')}` : Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    byId('countdown-clock').textContent = left ? `${countdown.what === 'restart' ? 'Restarting' : 'Updating'} in ${clock}` : `Waiting to ${countdown.what}`;
    const at = new Date(countdown.ends).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    byId('countdown-detail').textContent = `At ${at}. ${saved.canMessage ? 'Players are warned.' : 'Players cannot be warned in this game.'} Stopping or restarting by hand cancels it.`;
    byId('countdown-cancel').textContent = `Cancel ${countdown.what}`;
}

async function refreshCountdown() {
    const id = shownId;
    const answer = await window.api.invoke('upkeep:countdown', { id });
    if (id !== shownId) return;
    countdown = answer.success ? answer.countdown : null;
    if (answer.success) saved.canMessage = answer.canMessage;
    drawCountdown();
}

async function countdownAction(channel, request = {}) {
    const answer = await window.api.invoke(channel, { id: shownId, ...request });
    if (!answer.success) say(answer.error, true);
    refreshCountdown();
    return answer;
}

// ---- restart or update ----
let restartChips;

function chosenWhen() {
    const choice = document.querySelector('input[name="when"]:checked').value;
    if (choice === 'five') return { minutes: 5 };
    if (choice === 'now') return { minutes: 0 };
    if (choice === 'minutes') return { minutes: Number(byId('when-minutes').value) };
    return { date: byId('when-date').value, time: byId('when-time').value };
}

function preview() {
    const when = chosenWhen();
    const fitting = restartChips.get().filter(minutes => !('minutes' in when) || minutes <= when.minutes);
    const first = fitting[0];
    byId('countdown-preview').textContent = !asking.canMessage ? ''
        : first ? `They see: "The server ${DAILY[asking.what]} in ${first} minute${first === 1 ? '' : 's'}."` : 'Players get no warning.';
}

async function ask(what) {
    const answer = await window.api.invoke('upkeep:countdown', { id: shownId });
    if (!answer.success) return say(answer.error, true);
    asking = { what, canMessage: answer.canMessage, gameName: answer.gameName };
    byId('countdown-title').textContent = `${what === 'restart' ? 'Restart' : 'Update'} ${answer.name}`;
    byId('countdown-silent').hidden = answer.canMessage;
    byId('countdown-silent').textContent = `Players cannot be warned in ${answer.gameName}. Tell them another way. Discord is still told if alerts are on.`;
    byId('countdown-warnings').hidden = !answer.canMessage;
    document.querySelector('input[name="when"][value="five"]').checked = true;
    const tomorrow = new Date(Date.now() + 24 * 3600_000);
    byId('when-date').value = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
    byId('countdown-error').textContent = '';
    restartChips = chips(byId('countdown-chips'), [5, 1], preview);
    preview();
    byId('countdown-dialog').showModal();
}

async function startChosen() {
    try {
        const chosen = plan(asking.what, chosenWhen(), asking.canMessage ? restartChips.get() : []);
        const answer = chosen.schedule
            ? await window.upkeepUi.save({}, change(saved.restartAt, saved.schedules, null, chosen.schedule).schedules)
            : await window.api.invoke('upkeep:countdown-start', { id: shownId, ...chosen.countdown });
        if (!answer.success) throw new Error(answer.error);
        byId('countdown-dialog').close();
        if (chosen.schedule) say('Saved as a one-time schedule.');
        else if (chosen.countdown.minutes === 0) say(`Started. Progress shows in the console.`);
        refreshCountdown();
    } catch (error) {
        byId('countdown-error').textContent = error.message;
    }
}

// ---- schedules ----
let scheduleChips;

function drawSchedules() {
    const all = rows(saved.restartAt, saved.schedules);
    byId('schedule-list').replaceChildren(...(all.length ? all.map(row => element('div', { className: 'upkeep-row' },
        element('div', {}, element('strong', { textContent: title(row) }), element('div', { className: 'upkeep-hint', textContent: detail(row) })),
        element('div', { className: 'upkeep-line' },
            element('button', { className: 'btn btn-outline', textContent: 'Edit', onclick: () => edit(row) }),
            element('button', { className: 'btn btn-outline', textContent: 'Delete', onclick: () => remove(row) })),
    )) : [element('p', { textContent: 'Nothing is scheduled.' })]));
}

function showFields() {
    const what = byId('schedule-what').value;
    const typed = isTyped(what);
    const repeat = byId('schedule-repeat');
    repeat.querySelector('[value="hours"]').hidden = !typed;
    repeat.querySelector('[value="hours"]').disabled = !typed;
    if (!typed && repeat.value === 'hours') repeat.value = 'daily';
    byId('schedule-days').hidden = repeat.value !== 'weekdays';
    byId('schedule-date-label').hidden = repeat.value !== 'once';
    byId('schedule-time-label').hidden = repeat.value === 'hours';
    byId('schedule-every-label').hidden = repeat.value !== 'hours';
    byId('schedule-text-line').hidden = !typed;
    byId('schedule-text-name').textContent = what === 'command' ? 'Command' : 'Message';
    // Only a restart or update stops the server, so only they warn players.
    const stops = what === 'restart' || what === 'update';
    byId('schedule-warnings').hidden = !stops || !saved.canMessage;
    byId('schedule-silent').hidden = !stops || saved.canMessage;
    byId('schedule-slow').hidden = !stops || !slow;
}

function edit(row) {
    editing = row?.id || null;
    byId('schedule-title').textContent = row ? 'Change a schedule' : 'Add a schedule';
    for (const [what, can] of [['message', saved.canMessage], ['command', saved.canCommand]]) {
        byId('schedule-what').querySelector(`[value="${what}"]`).disabled = !can && row?.what !== what;
    }
    byId('schedule-what').value = row?.what || 'restart';
    byId('schedule-repeat').value = row?.repeat || 'daily';
    byId('schedule-time').value = row?.time || '05:00';
    byId('schedule-every').value = row?.every || 2;
    byId('schedule-text').value = row?.text || '';
    byId('schedule-date').value = row?.date || '';
    for (const box of byId('schedule-days').querySelectorAll('input')) box.checked = Boolean(row?.days?.includes(Number(box.value)));
    scheduleChips = chips(byId('schedule-chips'), row?.what === 'restart' || row?.what === 'update' ? row.warnings : [30, 10, 5, 1]);
    byId('schedule-error').textContent = '';
    showFields();
    byId('schedule-dialog').showModal();
}

async function store(next) {
    const answer = await window.upkeepUi.save({ restartAt: next.restartAt }, next.schedules);
    if (answer.success) say('Saved.');
    return answer;
}

async function saveSchedule() {
    const repeat = byId('schedule-repeat').value;
    const what = byId('schedule-what').value;
    const row = {
        ...(editing && editing !== 'daily' && { id: editing }),
        what, repeat,
        ...(repeat === 'hours' ? { every: Number(byId('schedule-every').value) } : { time: byId('schedule-time').value }),
        warnings: what === 'restart' || what === 'update' ? scheduleChips.get() : [],
        ...(isTyped(what) && { text: byId('schedule-text').value }),
        ...(repeat === 'once' && { date: byId('schedule-date').value }),
        ...(repeat === 'weekdays' && { days: [...byId('schedule-days').querySelectorAll('input:checked')].map(box => Number(box.value)) }),
    };
    const answer = await store(change(saved.restartAt, saved.schedules, editing, row));
    if (answer.success) byId('schedule-dialog').close();
    else byId('schedule-error').textContent = answer.error;
}

async function remove(row) {
    if (!window.confirm(`Delete "${title(row)}"?`)) return;
    await store(change(saved.restartAt, saved.schedules, row.id, null));
}

window.scheduleUi = {
    slowShutdown(text) {
        slow = text;
        for (const id of ['countdown-slow', 'schedule-slow']) byId(id).textContent = text;
        byId('countdown-slow').hidden = !text;
        showFields();
    },
    // Called by the Upkeep tab with what the server has saved.
    shown(answer) {
        // A save answers without the two flags, so the last ones are kept.
        saved = { ...saved, restartAt: answer.settings.restartAt, schedules: answer.schedules || [],
            ...('canMessage' in answer && { canMessage: answer.canMessage, canCommand: answer.canCommand }) };
        drawSchedules();
    },
    serverSelected(id) {
        if (id === shownId) return;
        shownId = id;
        countdown = null;
        drawCountdown();
        refreshCountdown();
    },
    restart: () => ask('restart'),
    update: () => ask('update'),
};

byId('schedule-days').replaceChildren(...DAY_NAMES.map((name, day) =>
    element('label', { className: 'chip chip-day' }, element('input', { type: 'checkbox', value: day }), element('span', { textContent: name }))));
byId('upkeep-restart-now').onclick = () => ask('restart');
byId('upkeep-update').onclick = () => ask('update');
byId('countdown-start').onclick = startChosen;
byId('countdown-close').onclick = () => byId('countdown-dialog').close();
byId('countdown-dialog').oninput = event => {
    // Typing in a box picks its choice.
    const choice = { 'when-minutes': 'minutes', 'when-date': 'at', 'when-time': 'at' }[event.target.id];
    if (choice) document.querySelector(`input[name="when"][value="${choice}"]`).checked = true;
    preview();
};
byId('countdown-delay-ten').onclick = () => countdownAction('upkeep:countdown-delay', { minutes: 10 });
byId('countdown-delay-other').onclick = () => { byId('delay-error').textContent = ''; byId('delay-dialog').showModal(); };
byId('delay-close').onclick = () => byId('delay-dialog').close();
byId('delay-save').onclick = async () => {
    const answer = await countdownAction('upkeep:countdown-delay', { minutes: Number(byId('delay-minutes').value) });
    if (answer.success) byId('delay-dialog').close();
    else byId('delay-error').textContent = answer.error;
};
byId('countdown-cancel').onclick = () => countdownAction('upkeep:countdown-cancel');
byId('schedule-add').onclick = () => edit(null);
byId('schedule-what').onchange = showFields;
byId('schedule-repeat').onchange = showFields;
byId('schedule-save').onclick = saveSchedule;
byId('schedule-close').onclick = () => byId('schedule-dialog').close();

window.api.receive('countdown-changed', ({ id, countdown: now }) => {
    if (id !== shownId) return;
    countdown = now;
    drawCountdown();
});
setInterval(() => { if (countdown) drawCountdown(); }, 1000);
