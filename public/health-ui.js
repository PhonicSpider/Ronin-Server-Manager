// The PC health card on Machine Overview. The checks run when asked for.

const WORST_FIRST = ['problem', 'warn', 'unknown', 'ok'];
const LABELS = { problem: 'Problem', warn: 'Check', unknown: 'Not checked', ok: 'OK' };
const NAMES = {
    'disk-space': 'Disk space', memory: 'Memory', restart: 'Restart', sleep: 'Sleep',
    firewall: 'Firewall', 'unexpected-shutdown': 'Shutdowns', 'windows-support': 'Windows support',
    'network-link': 'Network',
};

const button = document.getElementById('health-check');
const list = document.getElementById('health-list');
const note = document.getElementById('health-note');

function row({ id, state, summary }) {
    const line = document.createElement('div');
    line.className = 'upkeep-row health-row';
    const text = document.createElement('span');
    const name = document.createElement('strong');
    name.textContent = NAMES[id] || id;
    text.append(name, ` ${summary}`);
    const badge = document.createElement('span');
    badge.className = `health-badge health-${state}`;
    badge.textContent = LABELS[state] || state;
    line.append(text, badge);
    return line;
}

button.addEventListener('click', async () => {
    button.disabled = true;
    const answer = await window.api.invoke('health:get').catch(error => ({ success: false, error: error.message }));
    button.disabled = false;
    if (!answer.success) {
        note.textContent = `The check did not run: ${answer.error}`;
        return;
    }
    const checks = [...answer.report.checks].sort((a, b) => WORST_FIRST.indexOf(a.state) - WORST_FIRST.indexOf(b.state));
    list.replaceChildren(...checks.map(row));
    note.textContent = `Checked at ${new Date(answer.report.checkedAt).toLocaleTimeString()}. Nothing was changed on this PC.`;
    button.textContent = 'Check again';
});
