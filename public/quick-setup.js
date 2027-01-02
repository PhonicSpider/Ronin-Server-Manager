// The quick setup form: a few questions, then download, set up and start.
import { ServerTypeRegistry } from './configs/index.js';
import { validate, watchOutput, serverNameFor, formValues, cardAfterStop } from './configs/quick-setup.js';

const STEPS = ['download', 'setup', 'firewall', 'start'];

let session = null; // { slug, mode, installDir, onMoreSettings, fields, busy }

const byId = (id) => document.getElementById(id);

function showError(message) {
    const error = byId('quick-error');
    error.textContent = message || '';
    error.style.display = message ? 'block' : 'none';
}

// Marks the steps before `current` as done and `current` as running.
function showStep(current) {
    const reached = STEPS.indexOf(current);
    byId('quick-stepper').style.display = current ? 'flex' : 'none';
    STEPS.forEach((step, index) => {
        const element = byId(`quick-step-${step}`);
        element.classList.toggle('forge-step-done', index < reached);
        element.classList.toggle('forge-step-active', index === reached);
    });
}

function setBusy(busy) {
    session.busy = busy;
    for (const element of byId('wizard-step-q').querySelectorAll('input, select, button')) element.disabled = busy;
}

window.api.receive('forge:progress', (progress) => {
    if (!session?.busy || typeof progress?.percent !== 'number') return;
    byId('quick-status').textContent = `Downloading the server: ${progress.percent.toFixed(0)}%`;
});

function renderFields(fields, values) {
    const container = byId('quick-fields');
    container.replaceChildren();
    for (const field of fields) {
        const block = document.createElement('div');
        block.className = 'input-block';
        const label = document.createElement('label');
        label.className = 'tiny-label';
        label.htmlFor = `quick-${field.id}`;
        label.textContent = field.label.toUpperCase();
        const input = document.createElement(field.type === 'select' ? 'select' : 'input');
        input.id = `quick-${field.id}`;
        if (field.type === 'checkbox') {
            input.type = 'checkbox';
            input.checked = values[field.id] === 'yes';
            label.classList.add('quick-check');
            label.prepend(input);
            block.append(label);
        } else {
            if (field.type === 'select') {
                for (const option of field.options) input.add(new Option(option.label, option.value));
            } else {
                input.type = 'text';
                input.spellcheck = false;
            }
            input.value = values[field.id] ?? '';
            block.append(label, input);
        }
        if (field.note) {
            const note = document.createElement('p');
            note.className = 'quick-note';
            note.textContent = field.note;
            block.append(note);
        }
        if (field.link) {
            const link = document.createElement('button');
            link.className = 'btn btn-outline small';
            link.textContent = field.link.text;
            link.onclick = () => window.api.send('open-docs', field.link.page);
            block.append(link);
        }
        container.append(block);
    }
}

function readAnswers() {
    return Object.fromEntries(session.fields.map((field) => {
        const input = byId(`quick-${field.id}`);
        return [field.id, field.type === 'checkbox' ? (input.checked ? 'yes' : '') : input.value];
    }));
}

export async function openQuickSetup({ slug, mode, installDir = '', name = '', exePath = '', onMoreSettings }) {
    const game = ServerTypeRegistry[slug];
    const described = await window.api.invoke('quick-setup:describe', { gameSlug: slug, installDir, mode });
    session = { slug, mode, installDir, typedName: name, exePath, onMoreSettings, fields: described.fields || [], busy: false };
    byId('quick-title').textContent = game.meta.displayName;
    renderFields(session.fields, formValues(game, described.values, name));
    byId('quick-note').textContent = mode === 'install'
        ? 'Change anything you like, or just press Create server. The download can take a while.'
        : 'These were read from your server folder where possible.';
    byId('quick-status').textContent = '';
    byId('quick-create-btn').textContent = 'Create server';
    showStep(null);
    showError(described.success ? '' : described.error);
    for (const element of byId('wizard-step-q').querySelectorAll('input, select, button')) element.disabled = false;
    window.showWizardStep('q');
}

export function quickSetupBack() {
    window.showWizardStep(session.mode === 'install' ? 1 : '2b');
}

export function quickSetupMoreSettings() {
    session.onMoreSettings(readAnswers().name);
}

export async function runQuickSetup(onCreated) {
    if (!session || session.busy) return;
    const current = session;
    const game = ServerTypeRegistry[current.slug];
    const answers = readAnswers();
    const serverName = serverNameFor(game, answers, current.typedName);
    const errors = validate(game, answers);
    if (errors.length) return showError(errors.join(' '));

    showError('');
    setBusy(true);
    const fail = (message) => {
        if (session !== current) return;
        setBusy(false);
        showStep(null);
        byId('quick-status').textContent = '';
        byId('quick-create-btn').textContent = 'Try again';
        showError(message);
    };

    try {
        if (current.mode === 'install' && !current.installDir) {
            showStep('download');
            byId('quick-status').textContent = 'Downloading the server. This can take a while.';
            const installRoot = localStorage.getItem('forge-install-root')
                || await window.api.invoke('forge:get-install-root');
            // resume only has an effect on a folder this run of RSM created.
            const installed = await window.api.invoke('forge:install', { gameSlug: current.slug, serverName, installRoot, resume: true });
            if (!installed.success) {
                const hint = /not empty/.test(installed.error) ? ' Pick another server name.' : '';
                return fail(`The download did not finish. ${installed.error}${hint}`);
            }
            current.installDir = installed.installDir;
        }

        showStep('setup');
        byId('quick-status').textContent = 'Writing the settings and opening the firewall.';
        const created = await window.api.invoke('quick-setup:create', {
            gameSlug: current.slug, installDir: current.installDir, serverName, answers,
            mode: current.mode, exePath: current.exePath,
        });
        if (!created.success) return fail(created.error);

        showStep('start');
        byId('quick-status').textContent = 'Starting the server.';
        setBusy(false);
        serverCreated(created, game);
        onCreated(created);
    } catch (error) {
        fail(error.message);
    }
}

// ── Ready to play ──────────────────────────────────────────────────────────
// One entry per server created in this run of the app.

const READY_WITHOUT_TEXT_MILLISECONDS = 20000;
const panels = {}; // { [serverId]: { state, created, game, output, timer, shownFor } }
let shownId = null;

// Starts a server that has just been set up and shows how to join it.
export function serverCreated(created, game) {
    window.api.send('start-server', created.entry);
    panels[created.entry.id] = { state: 'starting', created, game, output: '', firewall: created.firewall };
}

function setState(id, state) {
    const panel = panels[id];
    clearTimeout(panel.timer);
    panel.state = state;
    if (id === shownId) renderReadyPanel(id);
}

window.api.receive('status-change', ({ id, status, asked }) => {
    const panel = panels[id];
    if (!panel) return;
    if (status === 'Offline') {
        const next = cardAfterStop({ asked });
        if (next) return setState(id, next);
        clearTimeout(panel.timer);
        delete panels[id];
        if (id === shownId) renderReadyPanel(id);
        return;
    }
    if (status !== 'Online') return;
    if (panel.state === 'stopped') {
        panel.output = '';
        setState(id, 'starting');
    }
    // A game that prints nothing when it is ready counts as ready once it has
    // stayed up for a while.
    if (!panel.game.quickSetup.readyText && panel.state === 'starting') {
        clearTimeout(panel.timer);
        panel.timer = setTimeout(() => setState(id, 'ready'), READY_WITHOUT_TEXT_MILLISECONDS);
    }
});

window.api.receive('console-out', ({ id, msg }) => {
    const panel = panels[id];
    if (!panel) return;
    const { ready, output } = watchOutput(panel.output, msg, panel.game.quickSetup.readyText);
    panel.output = output;
    if (ready && panel.state === 'starting') setState(id, 'ready');
});

function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
}

function button(text, onClick) {
    const node = element('button', text, 'btn btn-outline small');
    node.onclick = onClick;
    return node;
}

function joinSection(panel) {
    const { created, game } = panel;
    const address = created.address || "this computer's IP address";
    const lines = game.quickSetup.joinHelp(address, created.ports.game ?? created.ports.query, created.values.password || '', created.values);
    const list = element('ol', '', 'ready-list');
    for (const line of lines) list.append(element('li', line));
    const open = created.firewall.rules.filter(rule => rule.tcp || rule.udp)
        .map(rule => `${rule.port} ${[rule.tcp && 'TCP', rule.udp && 'UDP'].filter(Boolean).join(' and ')}`);
    return [
        element('h4', 'Friends on your home network'),
        list,
        element('h4', 'Friends outside your home'),
        element('p', `You, the host, may need to forward these ports on your own router: ${open.join(', ')}. Your friends do not need to change anything on theirs.`),
        button('How to forward ports', () => window.api.send('open-docs', 'connect')),
    ];
}

function firewallSection(panel) {
    const box = element('div', '', 'ready-warning');
    box.append(
        element('strong', 'Friends cannot join yet: Windows Firewall was not opened.'),
        element('p', `${String(panel.firewall.error || '').replace(/\.?\s*$/, '.')} To fix it, close Server Manager, right-click it, choose Run as administrator, open this server and press Apply Rules.`),
        button('Try again', async () => {
            const result = await window.api.invoke('apply-firewall-rules', { serverName: panel.created.entry.name, ports: panel.firewall.rules });
            panel.firewall = { ...panel.firewall, ...result };
            if (panel.created.entry.id === shownId) renderReadyPanel(shownId);
        }),
    );
    return box;
}

// Shows the card for the selected server, or hides it when there is none.
export function renderReadyPanel(id) {
    shownId = id;
    const card = byId('ready-panel');
    const panel = panels[id];
    card.style.display = panel ? 'block' : 'none';
    card.replaceChildren();
    if (!panel) return;
    card.dataset.state = panel.state;

    const titles = { starting: 'Starting your server', ready: 'Ready to play', stopped: 'The server stopped' };
    card.append(element('h3', titles[panel.state]));
    if (panel.state === 'stopped') {
        const lines = panel.output.split(/\r?\n/).filter(line => line.trim()).slice(-15);
        card.append(
            element('p', 'These are its last messages:'),
            element('pre', lines.join('\n') || 'It closed without printing anything.', 'ready-log'),
        );
    } else {
        if (panel.state === 'starting') card.append(element('p', 'The first start can take several minutes. You can leave this screen.'));
        if (!panel.firewall.success) card.append(firewallSection(panel));
        card.append(...joinSection(panel));
    }
    card.append(button('Close', () => {
        delete panels[id];
        renderReadyPanel(id);
    }));
}

export function renderAdminPassword(server) {
    const row = byId('admin-password-row');
    const show = Boolean(server.apiPass && ServerTypeRegistry[server.type]?.quickSetup?.adminPassword);
    row.style.display = show ? 'flex' : 'none';
    if (!show) return;
    byId('admin-password-value').textContent = server.apiPass;
    const copy = byId('admin-password-copy');
    copy.textContent = 'Copy';
    copy.onclick = async () => {
        await navigator.clipboard.writeText(server.apiPass);
        copy.textContent = 'Copied';
    };
}
