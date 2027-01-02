// A server's Mods tab: paste an ID, see the list, take one out. Names and IDs
// are only ever set as text, never as HTML.

(() => {
    const byId = id => document.getElementById(id);
    let shownId = null;
    let sources = [];

    const say = (text, isProblem = false) => {
        byId('mods-note').textContent = text;
        byId('mods-note').style.color = isProblem ? 'var(--danger)' : 'var(--dim)';
    };

    function row(mod) {
        const source = sources.find(candidate => candidate.id === mod.source)?.label || mod.source;
        const text = document.createElement('span');
        const title = document.createElement('strong');
        title.textContent = mod.name || mod.id;
        text.append(title, ` ${[source.replace(' only', ''), mod.name && mod.id].filter(Boolean).join(', ')}`);
        const remove = Object.assign(document.createElement('button'), { className: 'btn btn-outline', textContent: 'Remove' });
        remove.onclick = () => {
            if (window.confirm(`Remove ${mod.name || mod.id}? A world that used it may lose what the mod added.`)) change({ action: 'remove', source: mod.source, mod: mod.id });
        };
        const line = Object.assign(document.createElement('div'), { className: 'upkeep-row' });
        line.append(text, remove);
        return line;
    }

    function show(answer) {
        sources = answer.sources || [];
        byId('tab-mods').hidden = !sources.length && !answer.plugins;
        byId('mods-by-id').hidden = Boolean(answer.plugins);
        byId('plugins-card').hidden = !answer.plugins;
        if (answer.plugins) {
            window.pluginsUi.show(shownId);
            return;
        }
        const select = byId('mods-source');
        const chosen = select.value;
        select.replaceChildren(...sources.map(source => new Option(source.label, source.id)));
        if (sources.some(source => source.id === chosen)) select.value = chosen;
        showFields();
        byId('mods-list').replaceChildren(...answer.mods.map(row));
        byId('mods-show-add').disabled = Boolean(answer.problem);
        say(answer.problem || (answer.mods.length ? 'Changes take effect the next time the server starts.' : 'No mods added yet.'), Boolean(answer.problem));
    }

    function showFields() {
        const source = sources.find(candidate => candidate.id === byId('mods-source').value);
        byId('mods-hint').textContent = [source?.hint, source?.extra?.hint].filter(Boolean).join(' ');
        byId('mods-extra-line').style.display = source?.extra ? '' : 'none';
        byId('mods-extra-label').textContent = source?.extra?.label || '';
    }

    // Minecraft has tiles and a search of its own (minecraft-mods-ui.js).
    let minecraft = false;

    function useMinecraft(id, type) {
        minecraft = type === 'minecraft';
        byId('mc-mods').hidden = !minecraft;
        byId('mods-by-id').hidden = minecraft;
        if (minecraft) {
            byId('plugins-card').hidden = true;
            byId('tab-mods').hidden = false;
            window.minecraftModsUi?.serverSelected(id);
        }
    }

    async function refresh() {
        if (minecraft) return window.minecraftModsUi?.shown();
        const id = shownId;
        const answer = await window.api.invoke('mods:list', { id });
        if (id !== shownId) return;
        if (answer.success) show(answer);
        else say(answer.error, true);
    }

    async function change(request) {
        const id = shownId;
        const answer = await window.api.invoke('mods:change', { id, ...request });
        if (id !== shownId) return false;
        if (answer.success) show(answer);
        else say(answer.error, true);
        return answer.success;
    }

    const openForm = open => {
        byId('mods-form').hidden = !open;
        if (open) byId('mods-id').focus();
    };

    window.modsUi = {
        serverSelected(id, type) {
            if (id !== shownId) {
                byId('mods-form').reset();
                openForm(false);
                byId('tab-mods').hidden = true;
                byId('mods-list').replaceChildren();
            }
            shownId = id;
            useMinecraft(id, type);
            // The tiles ask the internet, so they load when the tab is opened.
            if (!minecraft) refresh();
        },
        shown: refresh,
    };

    byId('mods-source').onchange = showFields;
    byId('mods-show-add').onclick = () => openForm(true);
    byId('mods-cancel').onclick = () => openForm(false);
    byId('mods-form').onsubmit = async (event) => {
        event.preventDefault();
        const added = await change({ action: 'add', source: byId('mods-source').value, mod: byId('mods-id').value, modId: byId('mods-extra').value });
        if (!added) return;
        byId('mods-id').value = '';
        byId('mods-extra').value = '';
        openForm(false);
    };
})();
