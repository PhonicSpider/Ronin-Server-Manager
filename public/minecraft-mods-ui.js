// A Minecraft server's Mods tab: the installed mods as picture tiles, and a
// search for more.
import { element, button, text, picture } from './minecraft-dom.js';
import { friendsLine, friendsList, countText, LOADER_NAMES } from './minecraft-text.js';

const invoke = window.api.invoke;
const box = () => document.getElementById('mc-mods');
let serverId = null;
let installed = { mods: [] };
let screen = 0; // a slow answer for a screen or server already left is dropped

const badge = (caption, warn) => text('span', `mc-badge${warn ? ' warn' : ''}`, caption);
const friendsBadge = friends => (friends === 'yes' ? badge('Friends need it too', true) : friends === 'no' ? badge('Server only') : badge('Friends may need it'));

function tile(mod, meta, mark, ...actions) {
    return element('div', { className: 'mc-tile' },
        picture(mod.icon, mod.title, 'mc-tile-picture'),
        element('h4', { textContent: mod.title }),
        text('div', 'mc-meta', meta),
        mark,
        element('div', { className: 'mc-actions' }, ...actions));
}

function card(...content) {
    box().replaceChildren(element('div', { className: 'card' }, ...content));
}

const say = (message, isProblem) => {
    const line = document.getElementById('mc-note');
    if (!line) return;
    line.textContent = message || '';
    line.className = `upkeep-note${isProblem ? ' mc-problem' : ''}`;
};
const note = () => element('p', { id: 'mc-note', className: 'upkeep-note', ariaLive: 'polite' });

// Runs one request with the tiles' buttons off, so nothing is asked twice.
async function request(channel, data, waiting) {
    const mine = screen;
    const id = serverId;
    const buttons = [...box().querySelectorAll('button')].filter(item => !item.disabled);
    buttons.forEach(item => { item.disabled = true; });
    say(waiting);
    const answer = await invoke(channel, { serverId: id, ...data });
    if (mine !== screen || id !== serverId) return null;
    buttons.forEach(item => { item.disabled = false; });
    say(answer.success ? '' : answer.error, !answer.success);
    return answer.success ? answer : null;
}

async function remove(mod) {
    if (!window.confirm(`Remove ${mod.title}? A world that used it may lose what the mod added.`)) return;
    let answer = await request('minecraft:mods-remove', { file: mod.file }, 'Removing.');
    if (answer?.neededBy.length) {
        if (!window.confirm(`${answer.neededBy.join(', ')} needs ${mod.title} and may not start without it. Remove it anyway?`)) return;
        answer = await request('minecraft:mods-remove', { file: mod.file, anyway: true }, 'Removing.');
    }
    if (answer) showInstalled(answer);
}

async function update(mod) {
    const answer = await request('minecraft:mods-update', { file: mod.file }, `Updating ${mod.title}.`);
    if (answer) showInstalled(answer);
}

function installedTile(mod) {
    if (!mod.ours) return tile(mod, 'You added this file', badge('Yours'));
    const meta = mod.update ? `${mod.update} is out` : mod.version ? `Version ${mod.version}` : mod.file;
    return tile(mod, meta, friendsBadge(mod.friends),
        mod.update && button('Update', () => update(mod), 'btn-primary'), button('Remove', () => remove(mod)));
}

function showInstalled(list) {
    screen += 1;
    installed = list;
    const { mods, loader, gameVersion } = list;
    const head = element('div', { className: 'mc-head' }, element('h3', { textContent: `Mods (${mods.length})` }));
    if (loader) head.append(button('+ Add mods', showFind, 'btn-primary'), button('Check for updates', () => refresh(true)));
    const about = element('p', { className: 'upkeep-hint' });
    if (loader) about.append(`${LOADER_NAMES[loader]}, Minecraft ${gameVersion}. ${friendsLine(mods)} `);
    else about.append(mods.length ? 'Server Manager cannot tell which mod loader this server runs, so it cannot add mods.' : 'This server runs plain Minecraft, which takes no mods.');
    if (friendsList(mods)) {
        const copy = button('Copy the list for them', async () => {
            await navigator.clipboard.writeText(friendsList(mods));
            copy.textContent = 'Copied';
        }, 'btn-outline small');
        about.append(copy);
    }
    card(head, about, note(), element('div', { className: 'mc-tiles' }, ...mods.map(installedTile)));
    if (list.problem) say(list.problem, true);
    else if (loader && !mods.length) say('No mods added yet.');
}

async function add(mod) {
    const plan = await request('minecraft:mods-plan', { projectId: mod.projectId }, `Checking what ${mod.title} needs.`);
    if (!plan) return false;
    if (plan.titles.length > 1 && !window.confirm(`Adding ${mod.title} adds these: ${plan.titles.join(', ')}. Add them all?`)) return false;
    const answer = await request('minecraft:mods-add', { projectId: mod.projectId }, `Downloading ${mod.title}.`);
    if (answer) installed = answer;
    return Boolean(answer);
}

const done = () => text('span', 'mc-ok', '✓ Installed');

function foundTile(mod) {
    const has = installed.mods.some(other => other.projectId === mod.projectId);
    const addButton = has ? null : button('Add', async () => {
        if (await add(mod)) addButton.replaceWith(done());
    }, 'btn-primary');
    return tile(mod, countText(mod.downloads), friendsBadge(mod.friends), has ? done() : addButton);
}

function showFind() {
    const mine = ++screen;
    const query = element('input', { type: 'text', placeholder: 'Search for a mod', ariaLabel: 'Search for a mod' });
    const results = element('div', { className: 'mc-tiles' });
    const form = element('form', { className: 'mc-search' }, query, element('button', { type: 'submit', className: 'btn btn-primary', textContent: 'Search' }));
    card(element('div', { className: 'mc-head' }, button('← Installed', () => refresh(false), 'btn-outline small'), element('h3', { textContent: 'Add mods' })),
        form,
        text('p', 'upkeep-hint', `Only mods that work on a ${LOADER_NAMES[installed.loader]} server, Minecraft ${installed.gameVersion}. Results from Modrinth. Mods are programs that run on this PC, so add only ones you trust.`),
        note(), results);
    let asked = 0;
    const search = async () => {
        const turn = ++asked;
        const id = serverId;
        say('Searching.');
        const answer = await invoke('minecraft:mods-search', { serverId: id, query: query.value });
        if (mine !== screen || turn !== asked || id !== serverId) return;
        say(answer.success ? (answer.mods.length ? '' : 'No mods found.') : answer.error, !answer.success);
        results.replaceChildren(...(answer.success ? answer.mods.map(foundTile) : []));
    };
    form.onsubmit = (event) => { event.preventDefault(); search(); };
    search();
}

async function refresh(updates) {
    const mine = ++screen;
    const id = serverId;
    if (!box().firstChild) card(text('p', 'upkeep-note', 'Reading the mods folder.'));
    else say(updates ? 'Checking for updates.' : 'Reading the mods folder.');
    const answer = await invoke('minecraft:mods', { serverId: id, updates });
    if (mine !== screen || id !== serverId) return;
    if (!answer.success) return void card(text('p', 'mc-problem', answer.error));
    showInstalled(answer);
    if (updates && !answer.problem) say(answer.mods.some(mod => mod.update) ? '' : 'Everything Server Manager added is up to date.');
}

window.minecraftModsUi = {
    // Another server was picked: what is on screen belongs to the last one.
    serverSelected(id) {
        // The same server again must not drop a download that is under way.
        if (id === serverId) return;
        box().replaceChildren();
        serverId = id;
        screen += 1;
    },
    shown: () => refresh(false),
};
