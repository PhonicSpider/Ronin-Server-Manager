// The Upkeep tab, the backup list on Home and "Back up everything". Names and
// paths are only ever set as text, never as HTML.

(() => {
    const byId = id => document.getElementById(id);
    const WINDOW_SETTINGS = /^(preferred-|auto-restart$|launch-on-startup$|cfg-backup-dir$)/;
    let shownId = null;

    function element(tag, properties = {}, ...children) {
        const node = document.createElement(tag);
        Object.assign(node, properties);
        node.append(...children);
        return node;
    }
    const button = (text, onclick, style = 'btn btn-outline') => element('button', { className: style, textContent: text, onclick });

    function ago(iso) {
        if (!iso) return 'never backed up';
        const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
        if (minutes < 2) return 'backed up just now';
        if (minutes < 60) return `backed up ${minutes} minutes ago`;
        if (minutes < 2880) return `backed up ${Math.round(minutes / 60)} hours ago`;
        return `backed up ${Math.round(minutes / 1440)} days ago`;
    }
    const size = bytes => bytes > 2 ** 30 ? `${(bytes / 2 ** 30).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 2 ** 20))} MB`;
    const REASONS = { manual: 'by you', scheduled: 'on schedule', 'before-update': 'before an update', 'before-restart': 'before a restart', 'before-restore': 'before a restore' };

    function say(where, text, isProblem = false) {
        const note = byId(where);
        if (!note) return;
        note.textContent = text;
        note.style.color = isProblem ? 'var(--danger)' : 'var(--dim)';
    }

    // Runs one request, showing what is happening and why it failed.
    async function ask(where, channel, request, working) {
        if (working) say(where, working);
        const answer = await window.api.invoke(channel, request);
        if (!answer.success) say(where, answer.error, true);
        return answer;
    }

    // ---- Home ----
    async function refreshHome() {
        const list = byId('upkeep-home-list');
        if (!list) return;
        const { servers = [] } = await window.api.invoke('upkeep:overview');
        byId('upkeep-home').style.display = servers.length ? 'block' : 'none';
        list.replaceChildren(...servers.map(server => {
            const details = [server.busy || ago(server.lastBackup), server.restartAt && `restarts ${server.restartAt}`, server.failure && `last backup failed: ${server.failure}`];
            const text = element('span', {}, element('strong', { textContent: server.name }), ` ${details.filter(Boolean).join(', ')}`);
            if (server.failure) text.style.color = 'var(--danger)';
            return element('div', { className: 'upkeep-row' }, text, button('Back up', async () => {
                const answer = await ask('upkeep-home-note', 'upkeep:backup', { id: server.id }, `Backing up ${server.name}...`);
                if (answer.success) say('upkeep-home-note', `${server.name} is backed up.`);
                refreshHome();
            }));
        }));
    }

    // ---- One server ----
    async function refreshServer() {
        const id = shownId;
        if (!id) return;
        const answer = await ask('upkeep-note', 'upkeep:get', { id });
        if (!answer.success || id !== shownId) return;

        byId('upkeep-every').value = answer.settings.backupEveryHours || '';
        byId('upkeep-keep').value = answer.settings.keep;
        byId('upkeep-restart').checked = Boolean(answer.settings.restartAt);
        byId('upkeep-restart-at').value = answer.settings.restartAt || '05:00';
        byId('upkeep-boot').checked = answer.settings.startAfterBoot;
        byId('upkeep-own').textContent = answer.ownBackups ? `${answer.ownBackups} RSM's timer is extra, so you can leave it empty.` : '';
        byId('upkeep-destination').textContent = `Saved in ${answer.backupFolder}`;
        byId('upkeep-update').disabled = Boolean(answer.updateProblem);
        byId('upkeep-update-note').textContent = answer.updateProblem || 'Players are warned, the server stops, is backed up, updated and started again.';

        byId('upkeep-places').replaceChildren(...answer.places.map(place =>
            element('li', { textContent: `${place.label}: ${place.path}${place.exists ? '' : ' (not there yet)'}` })));
        byId('upkeep-reset-folder').style.display = answer.chosenFolders ? 'inline-flex' : 'none';

        byId('upkeep-list').replaceChildren(...(answer.backups.length ? answer.backups.map(backup => element('div', { className: 'upkeep-row' },
            element('span', { textContent: `${new Date(backup.created).toLocaleString()}, ${size(backup.bytes)}, made ${REASONS[backup.reason] || backup.reason}${backup.skipped ? `, ${backup.skipped} files missed` : ''}` }),
            button('Restore', () => restore(id, backup)),
        )) : [element('p', { textContent: 'No backups yet.' })]));

        if (answer.busy) say('upkeep-note', `This server is ${answer.busy}.`);
        else if (answer.failure) say('upkeep-note', `The last backup failed: ${answer.failure}`, true);
    }

    async function restore(id, backup) {
        if (!window.confirm(`Put the world back to how it was on ${new Date(backup.created).toLocaleString()}?\n\nThe world you have now is backed up first.`)) return;
        const answer = await ask('upkeep-note', 'upkeep:restore', { id, name: backup.name }, 'Restoring...');
        if (answer.success) say('upkeep-note', 'Restored. You can start the server.');
        refreshServer();
    }

    async function saveSettings() {
        const settings = {
            backupEveryHours: Number(byId('upkeep-every').value) || 0,
            keep: Number(byId('upkeep-keep').value) || 10,
            restartAt: byId('upkeep-restart').checked ? byId('upkeep-restart-at').value : '',
            startAfterBoot: byId('upkeep-boot').checked,
        };
        const answer = await ask('upkeep-note', 'upkeep:save', { id: shownId, settings });
        if (!answer.success) return;
        const needsStartup = settings.startAfterBoot && !byId('launch-startup-chk')?.checked;
        say('upkeep-note', needsStartup ? 'Saved. Also turn on "Launch Manager on Windows Startup" in Settings, or this cannot happen.' : 'Saved.', needsStartup);
    }

    function showTab(tab) {
        byId('manager-ui').classList.toggle('show-upkeep', tab === 'upkeep');
        byId('manager-ui').classList.toggle('show-settings', tab === 'settings');
        byId('manager-ui').classList.toggle('show-mods', tab === 'mods');
        for (const name of ['console', 'upkeep', 'settings', 'mods']) byId(`tab-${name}`).classList.toggle('active', tab === name);
        if (tab === 'upkeep') refreshServer();
        if (tab === 'mods') window.modsUi?.shown();
    }

    window.upkeepUi = {
        // Called by the sidebar whenever a server is opened.
        serverSelected(id) {
            if (id !== shownId) {
                say('upkeep-note', '');
                showTab('console');
            }
            shownId = id;
        },
        homeShown: refreshHome,
    };

    for (const name of ['console', 'upkeep', 'settings', 'mods']) byId(`tab-${name}`).onclick = () => showTab(name);
    for (const id of ['upkeep-every', 'upkeep-keep', 'upkeep-restart', 'upkeep-restart-at', 'upkeep-boot']) byId(id).onchange = saveSettings;

    byId('upkeep-now').onclick = async () => {
        const answer = await ask('upkeep-note', 'upkeep:backup', { id: shownId }, 'Backing up...');
        if (answer.success) say('upkeep-note', 'Backup made.');
        refreshServer();
    };
    byId('upkeep-update').onclick = async () => {
        if (!window.confirm('Update this game now? The server stops while it updates.')) return;
        const answer = await ask('upkeep-note', 'upkeep:update', { id: shownId }, 'Updating. This can take a long time; progress shows in the console.');
        if (answer.success) say('upkeep-note', `Up to date: ${answer.updated.join(', ')}.`);
        refreshServer();
    };
    byId('upkeep-choose-folder').onclick = async () => { await ask('upkeep-note', 'upkeep:save-folder', { id: shownId }); refreshServer(); };
    byId('upkeep-reset-folder').onclick = async () => { await ask('upkeep-note', 'upkeep:save-folder', { id: shownId, reset: true }); refreshServer(); };
    byId('upkeep-change-destination').onclick = async () => { await ask('upkeep-note', 'upkeep:backup-folder'); refreshServer(); };

    byId('upkeep-all').onclick = async () => {
        const answer = await ask('upkeep-home-note', 'upkeep:backup-all', {}, 'Backing up every server...');
        if (answer.success) say('upkeep-home-note', answer.failed.length ? answer.failed.join(' | ') : 'Every server is backed up.', answer.failed.length > 0);
        refreshHome();
    };

    byId('everything-export').onclick = async () => {
        const windowSettings = Object.fromEntries(Object.entries(localStorage).filter(([key]) => WINDOW_SETTINGS.test(key)));
        const answer = await ask('everything-note', 'upkeep:export', { includeWorlds: byId('everything-worlds').checked, windowSettings }, 'Making the backup. Large worlds take a while...');
        if (!answer.success) return;
        if (answer.canceled) return say('everything-note', '');
        say('everything-note', `Saved ${answer.servers} server(s) to ${answer.file}. It holds your game passwords, so keep it private.${answer.unreadable ? ` ${answer.unreadable} files could not be read.` : ''}`);
    };
    byId('everything-import').onclick = async () => {
        const answer = await ask('everything-note', 'upkeep:import', {}, 'Bringing it in...');
        if (!answer.success) return;
        if (answer.canceled) return say('everything-note', '');
        for (const [key, value] of Object.entries(answer.windowSettings)) {
            if (WINDOW_SETTINGS.test(key) && localStorage.getItem(key) === null) localStorage.setItem(key, value);
        }
        say('everything-note', [
            `Added ${answer.added.length} server(s).`,
            answer.skipped.length && `Already here: ${answer.skipped.join(', ')}.`,
            answer.keptFiles.length && `Left as they were: ${answer.keptFiles.join(', ')}.`,
            'Enter your API key and Citadel token again, and download any game that is not installed with Update game.',
        ].filter(Boolean).join(' '));
    };

    refreshHome();
    setInterval(() => { if (byId('no-selection').offsetParent) refreshHome(); }, 30000);
})();
