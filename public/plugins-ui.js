// The Mods tab for games with plugins: the loader (Oxide, SourceMod or
// CounterStrikeSharp) and the owner's plugin files. Names are only ever set as
// text, never as HTML.

(() => {
    const byId = id => document.getElementById(id);
    let shownId = null;
    const OXIDE_HINT = byId('plugins-hint').textContent;

    const say = (text, isProblem = false) => {
        byId('plugins-note').textContent = text;
        byId('plugins-note').style.color = isProblem ? 'var(--danger)' : 'var(--dim)';
    };

    function row(title, detail, label, onclick) {
        const text = document.createElement('span');
        text.append(Object.assign(document.createElement('strong'), { textContent: title }), ` ${detail}`);
        const button = Object.assign(document.createElement('button'), { className: 'btn btn-outline', textContent: label, onclick });
        const line = Object.assign(document.createElement('div'), { className: 'upkeep-row' });
        line.append(text, button);
        return line;
    }

    const remove = (label, question, extra) => () => {
        if (window.confirm(question)) ask('plugins:remove', extra);
    };

    function drawSource({ loader, loaderName, hint, note, addLabel, plugins }) {
        byId('plugins-none').hidden = Boolean(loader);
        byId('plugins-add').hidden = !loader;
        byId('plugins-add').textContent = addLabel;
        byId('plugins-add-oxide').textContent = `Add ${loaderName}`;
        byId('plugins-hint').textContent = hint;
        adding = `Downloading ${loaderName}...`;
        say(note);
        const rows = plugins.map(({ name, title, detail }) =>
            row(title, detail, 'Remove', remove(name, `Remove ${name}? It goes to the Recycle Bin.`, { name })));
        if (loader) {
            rows.unshift(row(loader.title, loader.detail, `Remove ${loaderName}`, () => {
                if (window.confirm(`Remove ${loaderName}? Your plugins and settings stay.`)) ask('plugins:remove-loader');
            }));
        }
        byId('plugins-list').replaceChildren(...rows);
    }

    let adding = '';
    function draw(answer) {
        if (answer.source) return drawSource(answer);
        const { oxide, plugins } = answer;
        adding = 'Downloading Oxide...';
        byId('plugins-add').textContent = 'Add plugin file';
        byId('plugins-add-oxide').textContent = 'Add Oxide';
        byId('plugins-hint').textContent = OXIDE_HINT;
        byId('plugins-none').hidden = Boolean(oxide);
        byId('plugins-add').hidden = !oxide;
        say(oxide
            ? 'A running server loads a new plugin straight away.'
            : 'Rust plugins need Oxide. With it your server shows as Modded in the server list players see.');
        const rows = plugins.map(name => row(name.replace(/\.cs$/i, ''), name, 'Remove', () => {
            if (window.confirm(`Remove ${name}? The file goes to the Recycle Bin.`)) ask('plugins:remove', { name });
        }));
        if (oxide) {
            rows.unshift(row(`Oxide ${oxide}`, 'installed', 'Remove Oxide', () => {
                if (window.confirm('Remove Oxide? The server is updated to put the game\'s own files back, which can take a while. Your plugin files stay.')) {
                    ask('plugins:remove-loader', {}, 'Updating the server to remove Oxide...');
                }
            }));
        }
        byId('plugins-list').replaceChildren(...rows);
    }

    // Asked after the card is drawn, so a slow or missing connection delays nothing.
    async function checkLoader() {
        const id = shownId;
        const line = byId('plugins-list').firstElementChild;
        if (!line || !byId('plugins-none').hidden) return;
        const answer = await window.api.invoke('plugins:check', { id });
        if (id !== shownId || !line.isConnected || !answer.success) return;
        const [text, remove] = line.children;
        if (answer.failed) { text.append('. Could not check for a newer version.'); return; }
        if (!answer.update) { text.append('. Up to date.'); return; }
        const update = Object.assign(document.createElement('button'), {
            className: 'btn btn-primary', textContent: `Update to ${answer.update}`,
            onclick: () => ask('plugins:add-loader', {}, 'Downloading the update...'),
        });
        const buttons = document.createElement('span');
        buttons.style.cssText = 'display:flex;gap:8px';
        say(`${loader} ${answer.update} is out. Stop the server to update it. Your plugins and settings stay.`);
        remove.textContent = 'Remove';
        buttons.append(update, remove);
        line.append(buttons);
    }

    let loader = '';
    const busy = new Set(); // server ids with a request under way
    async function ask(channel, extra = {}, waiting = '') {
        const id = shownId;
        if (busy.has(id)) return;
        busy.add(id);
        if (waiting) say(waiting);
        try {
            const answer = await window.api.invoke(channel, { id, ...extra });
            if (id !== shownId) return;
            if (answer.success) {
                draw(answer);
                loader = answer.source ? answer.loaderName : 'Oxide';
                checkLoader();
            }
            else say(answer.error, true);
        } finally {
            busy.delete(id);
        }
    }

    window.pluginsUi = {
        show(id) {
            if (id !== shownId) {
                shownId = id;
                byId('plugins-list').replaceChildren();
                byId('plugins-add').hidden = true;
                byId('plugins-none').hidden = true;
                say('');
            }
            ask('plugins:get');
        },
    };

    byId('plugins-add-oxide').onclick = () => ask('plugins:add-loader', {}, adding);
    byId('plugins-add').onclick = () => ask('plugins:add');
})();
