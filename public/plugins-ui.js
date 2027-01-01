// A Rust server's Mods tab: Oxide and the owner's plugin files. Names are only
// ever set as text, never as HTML.

(() => {
    const byId = id => document.getElementById(id);
    let shownId = null;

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

    function draw({ oxide, plugins }) {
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
                    ask('plugins:remove-oxide', {}, 'Updating the server to remove Oxide...');
                }
            }));
        }
        byId('plugins-list').replaceChildren(...rows);
    }

    const busy = new Set(); // server ids with a request under way
    async function ask(channel, extra = {}, waiting = '') {
        const id = shownId;
        if (busy.has(id)) return;
        busy.add(id);
        if (waiting) say(waiting);
        try {
            const answer = await window.api.invoke(channel, { id, ...extra });
            if (id !== shownId) return;
            if (answer.success) draw(answer);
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

    byId('plugins-add-oxide').onclick = () => ask('plugins:add-oxide', {}, 'Downloading Oxide...');
    byId('plugins-add').onclick = () => ask('plugins:add');
})();
