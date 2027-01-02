// Add Server, Minecraft: what it runs, which version or pack, then a check of
// what will be installed before anything is downloaded.
import { element, button, text, picture } from './minecraft-dom.js';
import { sizeText, countText, suggestedMemory, LOADER_NAMES } from './minecraft-text.js';
import { ServerTypeRegistry } from './configs/index.js';
import { serverCreated } from './quick-setup.js';

const invoke = window.api.invoke;
const DEFAULT_NAME = 'My Minecraft Server';
let screen = 0;      // a slow answer for a screen already left is dropped
let onCreated = () => {};
let statusLine = null;

window.api.receive('minecraft:progress', (progress) => {
    if (statusLine) statusLine.textContent = progress.text;
});

// Replaces the pop-up's content and answers whether this screen is still shown.
function show(title, back, ...content) {
    const mine = ++screen;
    statusLine = null;
    const heading = element('div', { className: 'mc-head' }, back && button('← Back', back, 'btn-outline small'), element('h3', { textContent: title }));
    const footer = element('div', { className: 'modal-footer' }, button('Cancel', () => window.closeModal(), 'btn-outline full-width'));
    document.getElementById('wizard-step-mc').replaceChildren(heading, ...content, footer);
    return () => mine === screen;
}

const problem = message => text('p', 'mc-problem', message);
const label = (caption, control) => element('label', { className: 'mc-field' }, text('span', 'tiny-label', caption), control);

function choiceCard(title, about, onclick) {
    return element('button', { type: 'button', className: 'add-method-card mc-card', onclick },
        element('div', {}, element('h4', { textContent: title }), element('p', { textContent: about })));
}

export function openMinecraftSetup(created) {
    onCreated = created;
    window.showWizardStep('mc');
    start();
}

function start() {
    const edition = element('div', { className: 'mc-editions' },
        text('span', 'mc-edition chosen', 'Java (PC)'), text('span', 'mc-edition later', 'Bedrock (later)'));
    show('Minecraft', () => window.showWizardStep(1),
        text('span', 'tiny-label', 'EDITION'), edition,
        text('span', 'tiny-label', 'WHAT SHOULD THE SERVER RUN?'),
        element('div', { className: 'mc-stack' },
            choiceCard('Plain Minecraft', 'No mods. Friends join with normal Minecraft.', () => chooseVersion('plain')),
            choiceCard('My own choice of mods', 'Start empty, then add mods one at a time on the Mods tab.', () => chooseVersion('own')),
            choiceCard('A modpack', 'A ready-made set of mods. Friends install the same pack.', choosePack)));
}

async function chooseVersion(kind) {
    const title = kind === 'plain' ? 'Plain Minecraft' : 'My own choice of mods';
    const versions = element('select');
    const loader = element('select', {}, new Option('Fabric', 'fabric'), new Option('NeoForge', 'neoforge'));
    const next = button('Next', () => check({ kind, gameVersion: versions.value, loader: kind === 'own' ? loader.value : undefined }, () => chooseVersion(kind)), 'btn-primary');
    next.disabled = true;
    const note = text('p', 'quick-note', 'Asking Mojang which versions there are.');
    const current = show(title, start,
        kind === 'own' && label('MOD LOADER', loader), label('MINECRAFT VERSION', versions), note, next);
    const answer = await invoke('minecraft:versions');
    if (!current()) return;
    if (!answer.success) return void note.replaceWith(problem(answer.error));
    versions.replaceChildren(...answer.versions.map(version => new Option(version, version)));
    note.textContent = kind === 'own' ? 'Your mods must be made for this version and loader.' : 'Friends must use the same version.';
    next.disabled = false;
}

function packRow(pack) {
    return element('button', { type: 'button', className: 'mc-pick', onclick: () => check({ kind: 'pack', projectId: pack.projectId }, choosePack, pack.description) },
        picture(pack.icon, pack.title, 'mc-pick-picture'),
        element('div', {}, element('h4', { textContent: pack.title }), text('div', 'mc-meta', countText(pack.downloads)), text('div', 'mc-meta', pack.description)));
}

async function serverFile() {
    const file = await invoke('open-dialog', 'modpack');
    if (file) check({ kind: 'file', file }, choosePack);
}

async function choosePack() {
    const query = element('input', { type: 'text', placeholder: 'Search for a modpack', ariaLabel: 'Search for a modpack' });
    const results = element('div', { className: 'mc-stack mc-results' });
    const form = element('form', { className: 'mc-search' }, query, element('button', { type: 'submit', className: 'btn btn-primary', textContent: 'Search' }));
    const own = element('button', { type: 'button', className: 'mc-file', onclick: serverFile },
        element('h4', { textContent: 'Use a server file from this PC' }),
        text('div', 'mc-meta', "For CurseForge packs: download the pack's server file from CurseForge, then choose it here. A .mrpack file works too."));
    const current = show('Choose a modpack', start, form, results, own, text('p', 'quick-note', 'Results from Modrinth. Click a pack to see what it needs.'));
    let asked = 0;
    const search = async () => {
        const mine = ++asked;
        results.replaceChildren(text('p', 'quick-note', 'Searching.'));
        const answer = await invoke('minecraft:packs', { query: query.value });
        if (!current() || mine !== asked) return;
        if (!answer.success) return void results.replaceChildren(problem(answer.error));
        results.replaceChildren(...(answer.packs.length ? answer.packs.map(packRow) : [text('p', 'quick-note', 'No packs found.')]));
    };
    form.onsubmit = (event) => { event.preventDefault(); search(); };
    search();
}

function facts(found, kind) {
    const friends = kind === 'plain' ? `Join with normal Minecraft ${found.gameVersion}`
        : kind === 'own' ? 'Need the mods you add that say so'
            : `Need ${found.name} in their own Minecraft`;
    const runs = [found.gameVersion ? `Minecraft ${found.gameVersion}` : 'Minecraft', found.loader === 'vanilla' ? '' : `with ${LOADER_NAMES[found.loader]}`].join(' ').trim();
    const java = found.javaFound ? text('span', 'mc-ok', `✓ Java${found.java ? ` ${found.java} or newer` : ''} found on this PC`)
        : text('span', 'mc-problem', `Java${found.java ? ` ${found.java} or newer` : ''} is needed. Install it from adoptium.net, then try again.`);
    const left = found.skipped ? ` (${found.skipped} files only players need are left out)` : '';
    const rows = [['Runs', runs], ['Download', found.downloadBytes ? `${sizeText(found.downloadBytes)}${left}` : 'A small download'],
        ['Mods', found.modCount || null], ['Java', java], ['Friends', friends]];
    return element('div', { className: 'mc-facts' }, ...rows.filter(([, value]) => value !== null).flatMap(([name, value]) => [
        text('span', 'mc-meta', name), typeof value === 'object' ? value : element('span', { textContent: value })]));
}

function memorySelect(kind, pcGigabytes) {
    const field = ServerTypeRegistry.minecraft.quickSetup.fields.find(candidate => candidate.id === 'memory');
    const select = element('select', {}, ...field.options.filter(option => !option.value || Number(option.value) < pcGigabytes).map(option => new Option(option.label, option.value)));
    select.value = suggestedMemory(kind, pcGigabytes);
    return select;
}

async function check(choice, back, about = '') {
    const waiting = text('p', 'quick-note', choice.kind === 'pack' || choice.kind === 'file' ? 'Reading the pack. No mods are downloaded yet.' : 'Checking.');
    const current = show('Check and create', back, waiting);
    const found = await invoke('minecraft:describe', { choice });
    if (!current()) return;
    if (!found.success) return void waiting.replaceWith(problem(found.error));
    createForm(choice, found, back, about);
}

function createForm(choice, found, back, about) {
    const name = element('input', { type: 'text', value: found.name || DEFAULT_NAME });
    const players = element('input', { type: 'text', value: '20', inputMode: 'numeric' });
    const memory = memorySelect(choice.kind, found.pcMemoryGB);
    const accepted = element('input', { type: 'checkbox' });
    const error = problem('');
    const status = text('p', 'quick-note', '');
    const create = button('Download and create server', undefined, 'btn-primary');
    create.disabled = !found.javaFound;

    show(found.name || (choice.kind === 'plain' ? 'Plain Minecraft' : 'My own choice of mods'), back,
        element('div', { className: 'mc-summary' }, about && text('div', 'mc-meta', about), facts(found, choice.kind)),
        label('SERVER NAME', name),
        element('div', { className: 'mc-two' }, label('MAX PLAYERS', players), label(`MEMORY (this PC has ${found.pcMemoryGB} GB)`, memory)),
        element('label', { className: 'quick-check' }, accepted, 'I accept the Minecraft licence (EULA)'),
        button('Read the licence', () => window.api.send('open-docs', 'eula'), 'btn-outline small'),
        text('p', 'quick-note', 'Mods are programs that run on this PC, so use only packs you trust.'),
        status, error, create);
    statusLine = status;

    create.onclick = async () => {
        const controls = [name, players, memory, accepted, create];
        const busy = on => controls.forEach(control => { control.disabled = on; });
        busy(true);
        error.textContent = '';
        status.textContent = 'Starting.';
        const serverName = name.value.trim();
        const answers = { name: serverName, players: players.value.trim(), memory: memory.value, eula: accepted.checked ? 'yes' : '' };
        const created = await invoke('minecraft:create', { choice, serverName, answers });
        if (!created.success) {
            busy(false);
            status.textContent = '';
            error.textContent = created.error;
            create.textContent = 'Try again';
            return;
        }
        statusLine = null;
        serverCreated(created, ServerTypeRegistry.minecraft);
        onCreated(created);
    };
}
