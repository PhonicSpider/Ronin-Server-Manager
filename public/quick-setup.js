// The quick setup form: a few questions, then download, set up and start.
import { ServerTypeRegistry } from './configs/index.js';
import { validate } from './configs/quick-setup.js';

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
    for (const element of byId('wizard-step-q').querySelectorAll('input, button')) element.disabled = busy;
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
        const input = document.createElement('input');
        input.type = 'text';
        input.id = `quick-${field.id}`;
        input.value = values[field.id] ?? '';
        input.spellcheck = false;
        block.append(label, input);
        container.append(block);
    }
}

function readAnswers() {
    return Object.fromEntries(session.fields.map(field => [field.id, byId(`quick-${field.id}`).value]));
}

export async function openQuickSetup({ slug, mode, installDir = '', name = '', onMoreSettings }) {
    const game = ServerTypeRegistry[slug];
    const described = await window.api.invoke('quick-setup:describe', { gameSlug: slug, installDir });
    session = { slug, mode, installDir, onMoreSettings, fields: described.fields || [], busy: false };
    byId('quick-title').textContent = game.meta.displayName;
    renderFields(session.fields, { ...described.values, ...(name ? { name } : {}) });
    byId('quick-note').textContent = mode === 'install'
        ? 'Change anything you like, or just press Create server. The download can take a while.'
        : 'These were read from your server folder where possible.';
    byId('quick-status').textContent = '';
    byId('quick-create-btn').textContent = 'Create server';
    showStep(null);
    showError(described.success ? '' : described.error);
    for (const element of byId('wizard-step-q').querySelectorAll('input, button')) element.disabled = false;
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
    const serverName = String(answers.name || '').trim() || game.quickSetup.fields[0].default;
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
        });
        if (!created.success) return fail(created.error);

        showStep('start');
        byId('quick-status').textContent = 'Starting the server.';
        window.api.send('start-server', created.entry);
        setBusy(false);
        onCreated(created, answers);
    } catch (error) {
        fail(error.message);
    }
}
