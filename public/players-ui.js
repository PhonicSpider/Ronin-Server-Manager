// The player list beside the console, and the window for one player.
// Names come from the game, so they are only ever set as text.
(() => {
    const byId = id => document.getElementById(id);
    // A console game is asked by typing into its console, so ask it less often.
    const REFRESH_MILLISECONDS = 30000;
    let serverId = null;
    let timer = null;
    let shown = null; // the player in the window

    const make = (tag, className, text) => {
        const element = document.createElement(tag);
        if (className) element.className = className;
        if (text !== undefined) element.textContent = text;
        return element;
    };
    const line = (label, value) => {
        const row = make('div', 'player-line');
        row.append(make('span', '', label), make('b', '', value));
        return row;
    };

    async function refresh() {
        const id = serverId;
        if (!id) return;
        const answer = await window.api.invoke('players:list', { serverId: id });
        if (id !== serverId) return;
        const players = answer.success ? answer.players : [];
        const note = !answer.success ? answer.error : answer.note || (players.length ? '' : 'Nobody is connected.');
        byId('players-note').textContent = note;
        byId('players-list').replaceChildren(...players.map(player => {
            const row = make('button', 'player-row');
            row.append(make('span', 'player-initial', player.name.charAt(0).toUpperCase()), make('span', '', player.name));
            row.onclick = () => open(player);
            return row;
        }));
    }

    function showSide(side) {
        byId('player-inventory').style.display = side === 'inventory' ? '' : 'none';
        byId('player-actions').style.display = side === 'actions' ? '' : 'none';
        for (const name of ['inventory', 'actions']) byId(`player-tab-${name}`).classList.toggle('active', side === name);
    }

    async function run(action, inputs) {
        const { id, player } = shown;
        if (action.danger && !confirm(`${action.label} ${player.name}?`)) return;
        byId('player-note').textContent = 'Sending...';
        const answer = await window.api.invoke('players:action', { serverId: id, playerId: player.id, actionId: action.id, inputs });
        byId('player-note').textContent = answer.success ? `${action.label}: sent.` : answer.error;
        if (answer.success) setTimeout(refresh, 1000);
    }

    function actionControls(action) {
        const button = make('button', `btn ${action.danger ? 'btn-kill' : 'btn-outline'}`, action.label);
        if (!action.inputs.length) {
            button.onclick = () => run(action, {});
            return [button];
        }
        const fields = action.inputs.map(name => {
            const field = make('input');
            field.placeholder = `${action.label}: ${name}`;
            field.dataset.name = name;
            return field;
        });
        const send = () => run(action, Object.fromEntries(fields.map(field => [field.dataset.name, field.value])));
        for (const field of fields) {
            field.hidden = true;
            field.onkeydown = event => { if (event.key === 'Enter') send(); };
        }
        // The first press shows what to fill in, the next one sends.
        button.onclick = () => {
            if (!fields[0].hidden) return send();
            for (const field of fields) field.hidden = false;
            fields[0].focus();
        };
        return [...fields, button];
    }

    async function open(player) {
        shown = { id: serverId, player };
        const asked = shown;
        byId('player-name').textContent = player.name;
        byId('player-note').textContent = 'Asking the server...';
        for (const box of ['player-info', 'player-inventory', 'player-actions']) byId(box).replaceChildren();
        byId('player-tabs').style.display = 'none';
        byId('player-actions-label').style.display = '';
        showSide('actions');
        byId('player-modal').style.display = 'flex';

        const answer = await window.api.invoke('players:detail', { serverId: asked.id, playerId: player.id });
        if (shown !== asked) return;
        byId('player-note').textContent = answer.success ? '' : answer.error;
        if (!answer.success) return;

        byId('player-info').replaceChildren(...answer.info.map(({ label, value }) => line(label, value)));
        const actions = answer.actions.flatMap(actionControls);
        byId('player-actions').replaceChildren(...(actions.length ? actions : [make('p', 'upkeep-hint', 'No actions are known for this game.')]));
        if (answer.inventory) {
            const items = answer.inventory.map(({ item, count }) => line(item, `x${count}`));
            byId('player-inventory').replaceChildren(...(items.length ? items : [make('p', 'upkeep-hint', 'Carrying nothing.')]));
            byId('player-tabs').style.display = '';
            byId('player-actions-label').style.display = 'none';
            showSide('inventory');
        }
    }

    function close() {
        shown = null;
        byId('player-modal').style.display = 'none';
    }

    window.playersUi = {
        // Called each time a server is opened or its status changes.
        serverSelected(id) {
            if (id !== serverId) {
                close();
                byId('players-list').replaceChildren();
                byId('players-note').textContent = '';
                byId('more-menu').open = false;
            }
            serverId = id;
            clearInterval(timer);
            timer = setInterval(() => { if (byId('players-list').offsetParent) refresh(); }, REFRESH_MILLISECONDS);
            refresh();
        },
    };

    byId('players-refresh').onclick = refresh;
    byId('player-close').onclick = close;
    byId('player-modal').onclick = event => { if (event.target === byId('player-modal')) close(); };
    byId('player-tab-inventory').onclick = () => showSide('inventory');
    byId('player-tab-actions').onclick = () => showSide('actions');
    document.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });
    document.addEventListener('click', event => { if (!byId('more-menu').contains(event.target) || event.target.closest('.more-list')) byId('more-menu').open = false; });
})();
