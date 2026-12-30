import { updateNotice } from './update-notice.js';
import { ServerTypeRegistry } from './configs/index.js';
import { settingsFilePath } from './configs/settings-files.js';
import { syncRcon } from './configs/rcon-args.js';
import { openQuickSetup, runQuickSetup, quickSetupBack, quickSetupMoreSettings, renderReadyPanel, renderAdminPassword } from './quick-setup.js';

//      ___ __  __ ____   ___  ____ _____ ____      __  ____  _____  _  _____ _____
//     |_ _|  \/  |  _ \ / _ \|  _ |_   _/ ___|    / / / ___||_   _|/ \|_   _| ____|
//      | || |\/| | |_) | | | | |_) || | \___ \    / /  \___ \ | | / _ \ | | |  _|
//      | || |  | |  __/| |_| |  _ < | |  ___) |  / /    ___) || |/ ___ \| | | |___
//     |___|_|  |_|_|    \___/|_| \_\|_| |____/  /_/    |____/ |_/_/   \_|_| |_____|
//

const DebugActive = true;    // Set to true to enable verbose debug logging
const debugPrefix = "[RSM-DEBUG]";
const DebugLogging = false;  // Set to true to enable detailed sub-operation logging

function DebugLog(message) {
    if (DebugActive) console.log(`${debugPrefix} ${message}`);
}

function DebugConsoleLogs(message) {
    if (DebugLogging) console.log(`${debugPrefix} ${message}`);
}

// Writes to both the DevTools console and the Home Page system console.
// Use for notable one-off actions (server events, config saves, API changes).
// Do NOT use inside polling loops or high-frequency handlers.
function SystemLog(msg) {
    console.log(`[RSM] ${msg}`);
    window.updateSystemLog(msg);
}

// Escapes text for safe interpolation into an innerHTML template (element text
// AND double-quoted attribute values). Anything that originates outside this
// file -- server names, Windows Firewall rule names written by other programs,
// game config labels, error messages -- must pass through here before it is
// placed in markup, otherwise a name like `<img onerror=...>` runs with the
// renderer's full IPC access (config file writes, server launch, firewall).
const HTML_ESCAPE_LOOKUP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => HTML_ESCAPE_LOOKUP[character]);
}

// Updates the status text on the init overlay during startup.
// Safe to call before the overlay element exists; silently ignored if not found.
function setInitStatus(text) {
    const el = document.getElementById('init-status-text');
    if (el) el.textContent = text;
}

// Global application state
let servers = [];             // Stores all server objects (name, path, status, etc.)
let activeId = null;          // The ID of the server currently being viewed in the Dashboard
const serverFirewallStatus = {}; // { [srvId]: true | false }--cached per-server firewall rule state
let targetId = null;          // The ID of the server targeted by the Gear icon menu
let draggedItemIndex = null;  // Used for reordering the sidebar list
const GAUGE_MAX = 173;        // SVG stroke-dasharray value for a full semicircle gauge (π × r55)
const DEFAULT_ACCENT = '#007bff';

// Status dashboard timers
let uptimeStart = null;        // Timestamp (ms) when the active server went Online
let uptimeInterval = null;     // setInterval handle for the uptime clock
let playerPollInterval = null; // setInterval handle for player count polling

// Network graph rolling history (60 samples × 2s = 2 min window)
const NET_HISTORY_LEN = 60;
let netRxHistory = new Array(NET_HISTORY_LEN).fill(0);
let netTxHistory = new Array(NET_HISTORY_LEN).fill(0);

// Connection graph rolling history (450 samples × 2s = 15 min window)
const CONN_HISTORY_LEN = 450;
let connHistory = new Array(CONN_HISTORY_LEN).fill(null);


//      ___ _   _ ___ _____
//     |_ _| \ | |_ _|_   _|
//      | ||  \| || |  | |
//      | || |\  || |  | |
//     |___|_| \_|___| |_|
//

async function init() {
    console.log('[RSM] init--renderer initializing...');

    setInitStatus('Loading server list...');
    try {
        servers = await window.api.invoke('get-servers');
        if (!Array.isArray(servers)) servers = [];
        console.log(`[RSM] init--loaded ${servers.length} server(s) from main process`);
    } catch (err) {
        console.error('[RSM] init--failed to fetch servers:', err);
        servers = [];
    }

    setInitStatus('Applying theme and preferences...');
    console.log('[RSM] init--applying theme and rendering sidebar');
    initTheme();
    renderSidebar();
    renderTypeCards();
    showView('home');

    setInitStatus('Updating app preferences...');
    const startupPref = localStorage.getItem('launch-on-startup') === 'true';
    const startupChk = document.getElementById('launch-startup-chk');
    if (startupChk) startupChk.checked = startupPref;
    // Older versions removed the Windows startup entry on every launch.
    if (startupPref) window.api.send('update-startup-settings', true);
    // Older versions had one Auto-Restart tick for every server.
    if (servers.length && localStorage.getItem('auto-restart') !== null) {
        if (localStorage.getItem('auto-restart') === 'true') {
            window.api.send('adopt-auto-restart');
            for (const server of servers) server.autoRestart ??= true;
        }
        localStorage.removeItem('auto-restart');
    }
    const autoRestartChk = document.getElementById('auto-restart-chk');
    if (autoRestartChk) {
        autoRestartChk.onchange = () => {
            const server = servers.find(candidate => candidate.id === activeId);
            if (!server) return;
            server.autoRestart = autoRestartChk.checked;
            window.api.send('set-auto-restart', { id: server.id, enabled: server.autoRestart });
        };
    }

    // The main process keeps the folder; one chosen before is handed to it once.
    cfgBackupDir = await window.api.invoke('config-backup-folder', localStorage.getItem('cfg-backup-dir'));
    localStorage.removeItem('cfg-backup-dir');
    const backupInput = document.getElementById('backup-folder-input');
    if (backupInput) backupInput.value = cfgBackupDir;

    setInitStatus('Applying window settings...');
    const savedWinOpacity = parseFloat(localStorage.getItem('preferred-win-opacity') || '1.0');
    console.log(`[RSM] init--applying window opacity: ${savedWinOpacity}`);
    window.api.send('update-window-opacity', savedWinOpacity);
    const winSlider = document.getElementById('win-opacity-slider');
    const winLabel  = document.getElementById('win-opacity-label');
    if (winSlider) winSlider.value = savedWinOpacity;
    if (winLabel)  winLabel.innerText = Math.round(savedWinOpacity * 100) + '%';

    setInitStatus('Loading API settings...');
    await loadApiSettings();
    await loadCitadelSettings();
    await loadVersionInfo();

    setInitStatus('Waiting for startup scan...');
    console.log('[RSM] init--renderer ready, awaiting startup scan');
    window.updateSystemLog("Ronin Server Manager initialized successfully.");
}

init();

function initTheme() {
    const savedAccent = localStorage.getItem('preferred-accent') || DEFAULT_ACCENT;
    document.documentElement.style.setProperty('--accent', savedAccent);
    window.updateSystemLog(`Applied saved accent color: ${savedAccent}.`);

    const accPicker = document.getElementById('accent-picker');
    const accHex = document.getElementById('hex-display');
    if (accPicker) accPicker.value = savedAccent;
    if (accHex) accHex.innerText = savedAccent.toUpperCase();
    window.updateSystemLog("Synchronized accent color pickers and labels with saved preference.");

    const savedBg = localStorage.getItem('preferred-bg-color') || '#0f111a';
    document.documentElement.style.setProperty('--bg-color', hexToRgb(savedBg));
    window.updateSystemLog(`Applied saved background color: ${savedBg}.`);

    const bgPicker = document.getElementById('bg-color-picker');
    const bgHex = document.getElementById('bg-hex-display');
    if (bgPicker) bgPicker.value = savedBg;
    if (bgHex) bgHex.innerText = savedBg.toUpperCase();
    window.updateSystemLog("Synchronized background color pickers and labels with saved preference.");

    const savedBgOp = localStorage.getItem('preferred-bg-opacity') || "1.0";
    document.documentElement.style.setProperty('--bg-opacity', savedBgOp);
    window.updateSystemLog(`Applied saved background opacity: ${savedBgOp}.`);

    const opSlider = document.getElementById('bg-opacity-slider');
    const opLabel = document.getElementById('bg-opacity-label');
    if (opSlider) opSlider.value = savedBgOp;
    if (opLabel) opLabel.innerText = Math.round(savedBgOp * 100) + "%";
    window.updateSystemLog("Synchronized background opacity slider and label with saved preference.");

    const accentGrid = document.querySelector('.card:nth-child(2) .swatch-grid');
    if (accentGrid) updateActiveSwatches(accentGrid, savedAccent);
    window.updateSystemLog("Updated active state on accent color swatches.");

    const bgGrid = document.querySelector('.card:nth-child(3) .swatch-grid');
    if (bgGrid) updateActiveSwatches(bgGrid, savedBg);
    window.updateSystemLog("Updated active state on background color swatches.");

    const savedText = localStorage.getItem('preferred-text-color') || '#ffffff';
    document.documentElement.style.setProperty('--text-color', hexToRgb(savedText));
    window.updateSystemLog(`Applied saved text color: ${savedText}.`);

    const textPicker = document.getElementById('text-color-picker');
    const textHex = document.getElementById('text-hex-display');
    if (textPicker) textPicker.value = savedText;
    if (textHex) textHex.innerText = savedText.toUpperCase();
    window.updateSystemLog("Synchronized text color pickers and labels with saved preference.");

    window.updateSystemLog("Initialization complete. Server types rendered and UI is ready.");
}

// Asks the backend if we have Admin rights; displays the green badge if true
window.api.invoke('check-admin').then(isAdmin => {
    if (isAdmin) {
        document.getElementById('admin-badge').style.display = 'inline-block';
        console.log("[RSM] Running with Administrative privileges.");
        window.updateSystemLog("Running with Administrative privileges. You can manage servers that require elevated permissions.");
    } else {
        window.updateSystemLog("Running without Administrative privileges. Some servers may require elevation to start/stop properly.");
    }
});

// Dynamically builds the server type selection cards on the Add/Edit Server modal
function renderTypeCards() {
    const grid = document.getElementById('server-type-grid');
    if (!grid) return;

    grid.innerHTML = '';

    Object.keys(ServerTypeRegistry).forEach(key => {
        const config = ServerTypeRegistry[key];
        const card = document.createElement('div');
        card.className = 'type-card';
        card.onclick = () => window.selectServerType(key);

        const iconHtml = config.meta.icon.includes('/')
            ? `<img src="${escapeHtml(config.meta.icon)}" class="type-icon" style="width:40px; height:40px; object-fit:contain;">`
            : `<span class="type-icon">${escapeHtml(config.meta.icon)}</span>`;

        card.innerHTML = `
            ${iconHtml}
            <span>${escapeHtml(config.meta.displayName)}</span>
        `;
        grid.appendChild(card);
    });

    const otherCard = document.createElement('div');
    otherCard.className = 'type-card';
    otherCard.onclick = () => window.selectServerType('other');
    otherCard.innerHTML = `<span class="type-icon">🛠️</span><span>Custom / Other</span>`;
    grid.appendChild(otherCard);
}


//  __   _____ _______        __  __    _    _   _    _    ____ _____ __  __ _____ _   _ _____
//  \ \ / /_ _| ____\ \      / / |  \/  |  / \  | \ | |  / \  / ___|| __||  \/  | __| \| |_   _|
//   \ V / | ||  _|  \ \ /\ / /  | |\/| | / _ \ |  \| | / _ \| |  _ |  _| | |\/| | _| .` | | |
//    | |  | || |___  \ V  V /   | |  | |/ ___ \| |\  |/ ___ | |_| || |___| |  | | |__| |\ | | |
//    |_| |___|_____|  \_/\_/    |_|  |_/_/   \_|_| \_/_/   \_\____|_|____|_|  |_|_____|_| \_| |_|
//

window.showView = (viewName) => {
    const views = {
        'home':    document.getElementById('no-selection'),
        'manager': document.getElementById('manager-ui'),
        'settings': document.getElementById('settings-ui'),
        'portier': document.getElementById('portier-ui')
    };

    Object.values(views).forEach(view => {
        if (view) {
            view.style.setProperty('display', 'none', 'important');
            view.style.pointerEvents = 'none';
        }
    });

    const activeView = views[viewName];
    if (activeView) {
        const displayType = (viewName === 'settings' || viewName === 'portier') ? 'block' : 'flex';
        activeView.style.setProperty('display', displayType, 'important');
        activeView.style.pointerEvents = 'auto';
        activeView.style.height = viewName === 'manager' ? '100%' : 'auto';
    }

    // Sidebar active highlight
    document.querySelectorAll('.nav-item').forEach(el => el.style.borderLeft = '');
    if (viewName === 'home')    document.querySelector('.nav-item[onclick*="home"]')?.style.setProperty('border-left', '3px solid var(--accent)');
    if (viewName === 'portier') document.getElementById('nav-portier')?.style.setProperty('border-left', '3px solid var(--accent)');

    if (viewName === 'home') window.upkeepUi?.homeShown();

    if (viewName !== 'manager') {
        activeId = null;
        renderSidebar();
    }

    if (viewName === 'portier') loadPortierView();
};


//      ____  ___ ____  _____  ____    _    ____     __  ____  _____ ______     _______ ____
//     / ___|_ _|  _ \| ____|| __ )  / \  |  _ \   / / / ___|| ____|  _ \ \   / / ____|  _ \
//     \___ \| || | | | _|   |  _ \ / _ \ | |_) | / /  \___ \|  _| | |_) \ \ / /|  _| | |_) |
//      ___) | || |_| | |___ | |_) / ___ \|  _ < / /    ___) | |___|  _ < \ V / | |___|  _ <
//     |____/___|____/|_____||____/_/   \_|_| \_/_/    |____/|_____|_| \_\ \_/  |_____|_| \_\
//

// Which servers have a newer version of their game, by server id.
let gameUpdates = {};

function showGameUpdates({ checking, updates }) {
    gameUpdates = updates;
    if (checking && !_scanDone) setInitStatus('Checking your games for updates…');
    renderSidebar();
    showGameUpdateButton();
}

function showGameUpdateButton() {
    document.getElementById('game-update-btn').hidden = !gameUpdates[activeId];
}

window.api.receive('game-updates', showGameUpdates);
window.api.invoke('upkeep:game-versions').then(answer => { if (answer.success) showGameUpdates(answer); });
// The update itself, with its warning and progress, lives on the Upkeep tab.
document.getElementById('game-update-btn').addEventListener('click', () => {
    document.getElementById('tab-upkeep').click();
    document.getElementById('upkeep-update').click();
});

function renderSidebar() {
    const nav = document.getElementById('server-list');
    const menu = document.getElementById("options-dropdown");
    nav.innerHTML = "";

    if (menu) menu.classList.remove('show');

    if (servers.length === 0) {
        nav.innerHTML = '<div class="dim-text" style="padding:10px; font-size:12px;">No servers added...</div>';
        return;
    }

    servers.forEach((server, index) => {
        const item = document.createElement('div');
        item.className = `nav-item ${activeId === server.id ? 'active' : ''}`;
        item.draggable = true;

        const config = ServerTypeRegistry[server.type];
        const icon = config ? config.meta.icon : '🖥️';
        const iconHtml = icon.includes('/') ? `<img src="${escapeHtml(icon)}" class="nav-type-icon" style="width:25px; height:25px; margin-right:5px; margin-top:5px; object-fit:contain;">` : `<span class="type-icon" style="margin-right:3px;">${escapeHtml(icon)}</span>`;

        const hasFwPorts = (config?.firewallPorts?.length > 0);
        let fwBadgeHtml = '';
        if (hasFwPorts) {
            const status = serverFirewallStatus[server.id];
            const badgeState = status === true ? 'active' : status === false ? 'none' : 'inactive';
            const badgeTip   = status === true ? 'Firewall rules active' : status === false ? 'No firewall rules applied' : 'Firewall status unknown';
            fwBadgeHtml = `<span class="portier-nav-badge portier-srv-badge ${badgeState}" title="${badgeTip}"></span>`;
        }

        item.innerHTML = `
            <div class="nav-content">
                <span class="status-dot ${server.status === 'Online' ? 'dot-online' : 'dot-offline'}"></span>
                ${iconHtml}
                <span class="server-name">${escapeHtml(server.name)}</span>
                ${gameUpdates[server.id] ? '<span class="update-badge" title="A newer version of this game is available" aria-label="Update available">⬆</span>' : ''}
            </div>
            ${fwBadgeHtml}
            <div class="item-options-gear" data-server-id="${escapeHtml(server.id)}" onclick="toggleSidebarMenu(event, this.dataset.serverId)" style="position:absolute; right:0;">
                ⚙️
            </div>
        `;

        item.addEventListener('dragstart', () => { draggedItemIndex = index; item.style.opacity = '0.4'; });
        item.addEventListener('dragend', () => item.style.opacity = '1');
        item.addEventListener('dragover', (event) => event.preventDefault());
        item.addEventListener('drop', (event) => {
            event.preventDefault();
            handleSort(draggedItemIndex, index);
        });
        item.onclick = (event) => {
            if (!event.target.closest('.item-options-gear')) selectServer(server.id);
        };
        nav.appendChild(item);
    });
}

// Saves the new order after a drag-drop reorder
function handleSort(fromIndex, toIndex) {
    if (fromIndex === toIndex) return;
    const movedItem = servers.splice(fromIndex, 1)[0];
    servers.splice(toIndex, 0, movedItem);
    window.api.send('save-servers', servers);
    renderSidebar();
}

// Populates the dashboard with logs and info for the selected server
function selectServer(id) {
    console.log(`[RSM] selectServer--id: ${id}`);
    activeId = id;
    const srv = servers.find(server => server.id === id);
    if (!srv) return;

    updateGauge('cpu', 0, '...');
    updateGauge('ram', 0, '...');

    showView('manager');
    window.upkeepUi?.serverSelected(id);
    window.playersUi?.serverSelected(id);
    window.modsUi?.serverSelected(id);
    const typeLabel = srv.type ? ` [${srv.type}]` : "";
    document.getElementById('active-name').innerText = srv.name + typeLabel;

    const consoleEl = document.getElementById('console');
    consoleEl.innerHTML = "";
    if (srv.logs) {
        const history = document.createElement('div');
        history.style.whiteSpace = 'pre-wrap';
        history.textContent = srv.logs;
        consoleEl.appendChild(history);
    } else {
        consoleEl.innerHTML = "<div>Console ready...</div>";
    }

    setTimeout(() => { consoleEl.scrollTop = consoleEl.scrollHeight; }, 50);

    const statusEl = document.getElementById('active-status');
    statusEl.innerText = srv.status || 'Offline';
    statusEl.style.color = srv.status === 'Online' ? 'var(--success)' : 'var(--danger)';

    const pidEl = document.getElementById('stat-pid');
    if (pidEl) pidEl.innerText = srv.pid || '--';

    renderReadyPanel(id);
    renderAdminPassword(srv);

    // Clear connection history when switching servers--old server's data is not relevant
    connHistory = new Array(CONN_HISTORY_LEN).fill(null);
    const connEl = document.getElementById('stat-connections');
    if (connEl) connEl.innerText = '--';

    renderSidebar();

    // Uptime and player polling belong to the selected server only.
    stopStatusDashboard();
    if (srv.status === 'Online') startStatusDashboard(id);

    showGameUpdateButton();

    // Show or hide the Edit Config button based on whether this game has config files defined
    const config = ServerTypeRegistry[srv.type];
    const editCfgBtn = document.getElementById('btn-edit-config');
    if (editCfgBtn) {
        editCfgBtn.style.display = config?.gameFiles?.configs?.length ? 'inline-flex' : 'none';
    }

    const autoRestartBox = document.getElementById('auto-restart-chk');
    if (autoRestartBox) autoRestartBox.checked = srv.autoRestart === true;

    // Populate quick action buttons from the game config
    const actions = config?.quickActions || [];
    const qaCard = document.getElementById('quick-actions-card');
    const qaBar = document.getElementById('quick-actions-bar');

    if (qaCard && qaBar) {
        if (actions.length > 0) {
            qaBar.innerHTML = '';
            actions.forEach(({ label, command, confirm: asks }) => {
                const btn = document.createElement('button');
                btn.className = 'quick-action-btn';
                btn.textContent = label;
                btn.disabled = (srv.status !== 'Online');
                btn.title = command;
                btn.onclick = () => {
                    // A command with blanks goes to the console box to be filled in.
                    const blank = command.match(/<\w+>/)?.[0];
                    if (blank) {
                        const input = document.getElementById('console-input');
                        input.value = command;
                        input.focus();
                        const at = command.indexOf(blank);
                        input.setSelectionRange(at, at + blank.length);
                        return;
                    }
                    if (!asks || confirm(`${label} on "${srv.name}"?`)) window.sendQuickAction(command);
                };
                qaBar.appendChild(btn);
            });
            qaCard.style.display = 'flex';
        } else {
            qaCard.style.display = 'none';
        }
    }

    renderFirewallPorts(srv, config);
}

function renderFirewallPorts(srv, config) {
    console.log(`[RSM] renderFirewallPorts--srv: "${srv.name}" | portDefs: ${config?.firewallPorts?.length || 0}`);
    const card = document.getElementById('firewall-ports-card');
    const rows = document.getElementById('firewall-ports-rows');
    if (!card || !rows) return;

    const portDefs = config?.firewallPorts;
    if (!portDefs?.length) {
        card.style.display = 'none';
        updateFirewallStatus(null);
        return;
    }

    // Merge config defaults with any per-server overrides saved on the server object
    const overrides = srv.firewallPorts || {};

    rows.innerHTML = '';
    portDefs.forEach(def => {
        const override = overrides[def.id] || {};
        const portVal  = override.port ?? def.default;
        const tcpVal   = override.tcp  ?? def.tcp;
        const udpVal   = override.udp  ?? def.udp;

        const row = document.createElement('div');
        row.className = 'fw-port-row';
        row.dataset.portId = def.id;
        row.innerHTML = `
            <span class="fw-port-label" title="${escapeHtml(def.description || '')}">${escapeHtml(def.label)}</span>
            <input class="fw-port-input" type="number" min="1" max="65535"
                   value="${escapeHtml(portVal)}" data-id="${escapeHtml(def.id)}" />
            <label class="fw-toggle" title="TCP">
                <input type="checkbox" data-id="${def.id}" data-proto="tcp" ${tcpVal ? 'checked' : ''}>
                <span>TCP</span>
            </label>
            <label class="fw-toggle" title="UDP">
                <input type="checkbox" data-id="${def.id}" data-proto="udp" ${udpVal ? 'checked' : ''}>
                <span>UDP</span>
            </label>
            <span class="fw-port-desc">${def.description || ''}</span>`;
        rows.appendChild(row);
    });

    card.style.display = 'block';
    checkFirewallStatus(srv);
}

window.saveFirewallPortOverrides = async function () {
    const srv = servers.find(server => server.id === activeId);
    if (!srv) return;
    console.log(`[RSM] saveFirewallPortOverrides--srv: "${srv.name}"`);

    const config = ServerTypeRegistry[srv.type];
    const portDefs = config?.firewallPorts || [];
    const overrides = {};

    portDefs.forEach(def => {
        const portInput = document.querySelector(`.fw-port-input[data-id="${def.id}"]`);
        const tcpInput  = document.querySelector(`input[data-id="${def.id}"][data-proto="tcp"]`);
        const udpInput  = document.querySelector(`input[data-id="${def.id}"][data-proto="udp"]`);
        if (!portInput) return;
        overrides[def.id] = {
            port: parseInt(portInput.value, 10) || def.default,
            tcp:  tcpInput  ? tcpInput.checked  : def.tcp,
            udp:  udpInput  ? udpInput.checked  : def.udp,
        };
    });

    // Conflict check--runs BEFORE touching any existing rules; exclude this server's own rules
    const newPorts = Object.values(overrides).map(override => override.port);
    const conflicts = await window.api.invoke('check-port-conflicts', { ports: newPorts, excludeServerName: srv.name });
    console.log(`[RSM] saveFirewallPortOverrides--conflicts:`, conflicts);
    if (conflicts?.length) {
        const names = conflicts.map(conflict => `Port ${conflict.port} (${conflict.protocol}): "${conflict.ruleName}"`).join('; ');
        window.updateSystemLog(`[RSM] ⚠ Port conflict--the following ports are already claimed by other rules: ${names}. Review before applying.`);
    }

    // If rules are currently active, remove old ones and apply new ones automatically
    const rulesActive = await window.api.invoke('check-firewall-rules', { serverName: srv.name });
    if (rulesActive) {
        const isAdmin = await window.api.invoke('check-admin');
        if (isAdmin) {
            const ports = portDefs.map(def => {
                const ov = overrides[def.id] || {};
                return { id: def.id, label: def.label, port: ov.port ?? def.default, tcp: ov.tcp ?? def.tcp, udp: ov.udp ?? def.udp };
            });
            window.updateSystemLog(`[RSM] Port config changed--removing old rules and applying updated ports for "${srv.name}"...`);
            const result = await window.api.invoke('apply-firewall-rules', { serverName: srv.name, ports });
            if (result.success) {
                window.updateSystemLog(`[RSM] Firewall rules updated for "${srv.name}".`);
                updateFirewallStatus(true);
            } else {
                window.updateSystemLog(`[RSM] Warning: Config saved but rules could not be updated: ${result.error || 'Unknown error'}`);
            }
        } else {
            window.updateSystemLog(`[RSM] Warning: Active rules exist for "${srv.name}" but RSM needs Administrator to update them. Rules may be out of sync with saved ports.`);
        }
    }

    srv.firewallPorts = overrides;
    window.api.send('save-servers', servers);
    window.updateSystemLog(`[RSM] Firewall port config saved for ${srv.name}.`);
};

function updateFirewallStatus(active) {
    const statusEl = document.getElementById('fw-status');
    if (!statusEl) return;
    if (active === null) {
        statusEl.className = 'fw-status fw-status-unknown';
        statusEl.textContent = '';
    } else if (active) {
        statusEl.className = 'fw-status fw-status-active';
        statusEl.textContent = '● Rules Active';
    } else {
        statusEl.className = 'fw-status fw-status-inactive';
        statusEl.textContent = '○ No Rules';
    }
}

async function checkFirewallStatus(srv) {
    console.log(`[RSM] checkFirewallStatus--srv: "${srv.name}"`);
    const statusEl = document.getElementById('fw-status');
    if (statusEl) {
        statusEl.className = 'fw-status fw-status-unknown';
        statusEl.textContent = '● Checking...';
    }
    const isActive = await window.api.invoke('check-firewall-rules', { serverName: srv.name });
    console.log(`[RSM] checkFirewallStatus--result: ${isActive}`);
    serverFirewallStatus[srv.id] = isActive;
    updateFirewallStatus(isActive);
    renderSidebar();
}

window.applyFirewallRules = async function () {
    const srv = servers.find(server => server.id === activeId);
    if (!srv) return;
    console.log(`[RSM] applyFirewallRules--srv: "${srv.name}"`);

    const isAdmin = await window.api.invoke('check-admin');
    console.log(`[RSM] applyFirewallRules--isAdmin: ${isAdmin}`);
    if (!isAdmin) {
        window.updateSystemLog('[RSM] Cannot apply firewall rules: RSM must be run as Administrator.');
        return;
    }

    const config = ServerTypeRegistry[srv.type];
    const portDefs = config?.firewallPorts || [];
    const overrides = srv.firewallPorts || {};
    const ports = portDefs.map(def => {
        const ov = overrides[def.id] || {};
        return { id: def.id, label: def.label, port: ov.port ?? def.default, tcp: ov.tcp ?? def.tcp, udp: ov.udp ?? def.udp };
    });

    window.updateSystemLog(`[RSM] Applying firewall rules for "${srv.name}"...`);
    const result = await window.api.invoke('apply-firewall-rules', { serverName: srv.name, ports });
    console.log(`[RSM] applyFirewallRules--result:`, result);
    if (result.success) {
        window.updateSystemLog(`[RSM] Firewall rules applied for "${srv.name}".`);
        serverFirewallStatus[srv.id] = true;
        updateFirewallStatus(true);
        renderSidebar();
    } else {
        window.updateSystemLog(`[RSM] Failed to apply rules: ${result.error || 'Unknown error'}`);
    }
};

window.removeFirewallRules = async function () {
    const srv = servers.find(server => server.id === activeId);
    if (!srv) return;
    console.log(`[RSM] removeFirewallRules--srv: "${srv.name}"`);

    const isAdmin = await window.api.invoke('check-admin');
    console.log(`[RSM] removeFirewallRules--isAdmin: ${isAdmin}`);
    if (!isAdmin) {
        window.updateSystemLog('[RSM] Cannot remove firewall rules: RSM must be run as Administrator.');
        return;
    }

    window.updateSystemLog(`[RSM] Removing firewall rules for "${srv.name}"...`);
    const result = await window.api.invoke('remove-firewall-rules', { serverName: srv.name });
    console.log(`[RSM] removeFirewallRules--result:`, result);
    if (result.success) {
        window.updateSystemLog(`[RSM] Firewall rules removed for "${srv.name}".`);
        serverFirewallStatus[srv.id] = false;
        updateFirewallStatus(false);
        renderSidebar();
    } else {
        window.updateSystemLog(`[RSM] Failed to remove rules: ${result.error || 'Unknown error'}`);
    }
};


//      ____   ___  ____ _____ ___ _____ ____
//     |  _ \ / _ \|  _ \_   _|_ _| ____|  _ \
//     | |_) | | | | |_) || |  | ||  _| | |_) |
//     |  __/| |_| |  _ < | |  | || |___|  _ <
//     |_|    \___/|_| \_\|_| |___|_____|_| \_\
//

function updatePortierNavBadge(state) {
    const badge = document.getElementById('portier-nav-badge');
    if (!badge) return;
    badge.className = `portier-nav-badge badge-${state}`;
    badge.title = {
        active:   'Firewall rules are active',
        inactive: 'Ports configured--rules not yet applied',
        none:     'No firewall ports configured'
    }[state] || '';
}

function portierLog(msg) {
    const log = document.getElementById('portier-log');
    if (!log) return;
    const now = new Date();
    const ts = now.toLocaleTimeString('en-GB', { hour12: false });
    const line = document.createElement('div');
    line.textContent = `[${ts}] ${msg}`;
    log.appendChild(line);
    log.scrollTop = log.scrollHeight;
}

async function loadPortierView() {
    const list       = document.getElementById('portier-rules-list');
    const count      = document.getElementById('portier-rule-count');
    const adminBadge = document.getElementById('portier-admin-badge');
    if (!list) return;

    list.innerHTML = '<span class="portier-empty">Loading...</span>';
    if (count) count.textContent = '--';

    const isAdmin = await window.api.invoke('check-admin');
    console.log('[Portier] loadPortierView--isAdmin:', isAdmin);
    if (adminBadge) {
        adminBadge.textContent = isAdmin ? '● Admin' : '○ Not Admin';
        adminBadge.className = `portier-admin-badge ${isAdmin ? 'admin-yes' : 'admin-no'}`;
    }
    const addBtn      = document.querySelector('.portier-add-btn');
    const applyAllBtn = document.querySelector('.portier-apply-all-btn');
    if (addBtn)      addBtn.disabled      = !isAdmin;
    if (applyAllBtn) applyAllBtn.disabled = !isAdmin;
    console.log('[Portier] addBtn found:', !!addBtn, '| disabled:', addBtn?.disabled);

    const rules = await window.api.invoke('get-firewall-rules');

    if (!rules || !rules.length) {
        list.innerHTML = '<span class="portier-empty">No managed rules found.</span>';
        if (count) count.textContent = '0 rules';
        return;
    }

    if (count) count.textContent = `${rules.length} rule${rules.length !== 1 ? 's' : ''}`;
    list.innerHTML = '';

    rules.forEach(rule => {
        const enabled = rule.enabled === 'True';
        const row = document.createElement('div');
        row.className = 'portier-rule-row';
        // Rule names come from the Windows Firewall, where any program with
        // admin rights can create one -- treat them as untrusted. Build with
        // DOM APIs and real listeners instead of interpolating the name into
        // markup or an inline onclick string.
        row.innerHTML = `
            <span class="portier-rule-name"></span>
            <span class="portier-rule-pill portier-rule-proto"></span>
            <span class="portier-rule-pill portier-rule-port"></span>
            <button class="portier-toggle-btn ${enabled ? 'toggle-on' : 'toggle-off'}" ${!isAdmin ? 'disabled' : ''}>${enabled ? 'Enabled' : 'Disabled'}</button>
            <button class="btn btn-outline portier-remove-btn" ${!isAdmin ? 'disabled' : ''}>Remove</button>`;

        const nameElement = row.querySelector('.portier-rule-name');
        nameElement.textContent = rule.name;
        nameElement.title = rule.name;
        row.querySelector('.portier-rule-proto').textContent = rule.protocol || '--';
        row.querySelector('.portier-rule-port').textContent = rule.port || '--';
        row.querySelector('.portier-toggle-btn').addEventListener('click', () => window.togglePortierRule(rule.name, enabled));
        row.querySelector('.portier-remove-btn').addEventListener('click', () => window.removePortierRule(rule.name));
        list.appendChild(row);
    });
}

window.togglePortierRule = async function (displayName, currentlyEnabled) {
    console.log(`[Portier] togglePortierRule--displayName: "${displayName}" | currentlyEnabled: ${currentlyEnabled}`);
    const isAdmin = await window.api.invoke('check-admin');
    if (!isAdmin) { portierLog('Error: RSM must be run as Administrator to manage firewall rules.'); return; }

    const newState = !currentlyEnabled;
    portierLog(`${newState ? 'Enabling' : 'Disabling'} rule "${displayName}"...`);
    const result = await window.api.invoke('toggle-firewall-rule', { displayName, enabled: newState });
    console.log(`[Portier] togglePortierRule--result:`, result);

    if (result.success) {
        portierLog(`Rule "${displayName}" ${newState ? 'enabled' : 'disabled'}.`);
        await loadPortierView();
    } else {
        portierLog(`Failed to toggle rule: ${result.error || 'Unknown error'}`);
    }
};

window.applyAllServerRules = async function () {
    console.log('[Portier] applyAllServerRules--called');
    const isAdmin = await window.api.invoke('check-admin');
    if (!isAdmin) { portierLog('Error: RSM must be run as Administrator to manage firewall rules.'); return; }

    const targets = servers.filter(server => {
        const portDefs = ServerTypeRegistry[server.type]?.firewallPorts;
        return portDefs && portDefs.length > 0;
    });

    if (!targets.length) {
        portierLog('No servers with configured firewall ports found.');
        return;
    }
    console.log(`[Portier] applyAllServerRules--targets: ${targets.length}`);

    portierLog(`Applying firewall rules for ${targets.length} server${targets.length !== 1 ? 's' : ''}...`);
    let ok = 0, fail = 0;
    for (const srv of targets) {
        const config   = ServerTypeRegistry[srv.type];
        const portDefs = config.firewallPorts;
        const overrides = srv.firewallPorts || {};
        const ports = portDefs.map(def => {
            const ov = overrides[def.id] || {};
            return { id: def.id, label: def.label, port: ov.port ?? def.default, tcp: ov.tcp ?? def.tcp, udp: ov.udp ?? def.udp };
        });
        portierLog(`  → ${srv.name}...`);
        const result = await window.api.invoke('apply-firewall-rules', { serverName: srv.name, ports });
        if (result.success) {
            ok++;
            serverFirewallStatus[srv.id] = true;
        } else {
            fail++;
            portierLog(`    Failed: ${result.error || 'Unknown error'}`);
        }
    }
    portierLog(`Done--${ok} succeeded${fail > 0 ? `, ${fail} failed` : ''}.`);
    renderSidebar();
    await loadPortierView();
};

window.addCustomRule = async function () {
    console.log('[Portier] addCustomRule called');
    const nameEl = document.getElementById('portier-rule-name');
    const portEl = document.getElementById('portier-rule-port');
    const tcp    = document.getElementById('portier-tcp')?.checked;
    const udp    = document.getElementById('portier-udp')?.checked;
    const addBtn = document.querySelector('.portier-add-btn');

    const displayName = nameEl?.value.trim();
    const port = parseInt(portEl?.value, 10);
    console.log('[Portier] addCustomRule--name:', displayName, '| port:', port, '| tcp:', tcp, '| udp:', udp);

    if (!displayName) { portierLog('Error: A display name is required.'); return; }
    if (!port || port < 1 || port > 65535) { portierLog('Error: Enter a valid port (1–65535).'); return; }
    if (!tcp && !udp) { portierLog('Error: Select at least one protocol (TCP or UDP).'); return; }

    const isAdmin = await window.api.invoke('check-admin');
    console.log('[Portier] addCustomRule--isAdmin:', isAdmin);
    if (!isAdmin) { portierLog('Error: RSM must be run as Administrator to manage firewall rules.'); return; }

    // Reset acknowledgement if the port changed since the warning was shown
    if (window._portierAddConflictPort !== port) {
        window._portierAddConflictAcknowledged = false;
        if (addBtn) addBtn.textContent = '+ Add Rule';
    }

    // Conflict check--skip if user already clicked through the warning for this port
    if (!window._portierAddConflictAcknowledged) {
        const conflicts = await window.api.invoke('check-port-conflicts', { ports: [port] });
        console.log('[Portier] addCustomRule--conflicts:', conflicts);
        if (conflicts?.length) {
            const names = conflicts.map(conflict => `Port ${conflict.port} (${conflict.protocol}): "${conflict.ruleName}"`).join('; ');
            portierLog(`⚠ Port conflict--${names}. Click Add Anyway to proceed.`);
            window._portierAddConflictAcknowledged = true;
            window._portierAddConflictPort = port;
            if (addBtn) addBtn.textContent = 'Add Anyway';
            return;
        }
    }
    window._portierAddConflictAcknowledged = false;
    window._portierAddConflictPort = null;
    if (addBtn) addBtn.textContent = '+ Add Rule';

    portierLog(`Adding rule "${displayName}" on port ${port}${tcp ? ' TCP' : ''}${udp ? ' UDP' : ''}...`);
    const result = await window.api.invoke('add-firewall-rule', { displayName, port, tcp, udp });
    console.log('[Portier] addCustomRule--add-firewall-rule result:', result);

    if (result.success) {
        portierLog(`Rule "${displayName}" added successfully.`);
        if (nameEl) nameEl.value = '';
        if (portEl) portEl.value = '';
        await loadPortierView();
    } else {
        portierLog(`Failed to add rule: ${result.error || 'Unknown error'}`);
    }
};

window.removePortierRule = async function (displayName) {
    const isAdmin = await window.api.invoke('check-admin');
    if (!isAdmin) { portierLog('Error: RSM must be run as Administrator to manage firewall rules.'); return; }

    portierLog(`Removing rule "${displayName}"...`);
    const result = await window.api.invoke('remove-firewall-rule', { displayName });

    if (result.success) {
        portierLog(`Rule "${displayName}" removed.`);
        await loadPortierView(); // badge updated inside loadPortierView
    } else {
        portierLog(`Failed to remove rule: ${result.error || 'Unknown error'}`);
    }
};


//       ____  _____    _    ____    __  __ _____ _   _ _   _
//      / ___|| ____|  / \  |  _ \  |  \/  | ____| \ | | | | |
//     | |  _ |  _|   / _ \ | |_) | | |\/| |  _| |  \| | | | |
//     | |_| || |___ / ___ \|  _ <  | |  | | |___| |\  | |_| |
//      \____||_____/_/   \_|_| \_\ |_|  |_|_____|_| \_|\___/
//

window.toggleSidebarMenu = (event, srvId) => {
    event.stopPropagation();

    targetId = srvId;

    const menu = document.getElementById("options-dropdown");
    const links = menu.querySelectorAll('a');

    if (links[0]) links[0].onclick = () => window.openEditModal(srvId);
    if (links[1]) links[1].onclick = () => window.openServerFolder(srvId);
    if (links[2]) links[2].onclick = () => window.deleteServer(srvId);

    menu.style.top = `${event.clientY}px`;
    menu.style.left = `${event.clientX + 10}px`;
    menu.classList.add("show");

    DebugLog(`Menu opened for server: ${srvId}`);
};

window.deleteServer = async (id) => {
    const idToRemove = String(id || targetId || '');
    // The main process knows which folders Server Manager downloaded itself.
    const server = (await window.api.invoke('get-servers')).find(one => one.id.toString() === idToRemove);
    if (!server) return;

    if (server.status === 'Online') {
        alert('Stop this server before deleting it.');
        return;
    }

    const dialog = document.getElementById('remove-dialog');
    const files = document.getElementById('remove-files');
    document.getElementById('remove-title').textContent = `Delete "${server.name}"?`;
    document.getElementById('remove-files-row').hidden = !server.installedFolder;
    files.checked = false;
    document.getElementById('remove-note').textContent = '';
    document.getElementById('remove-confirm').onclick = async () => {
        const note = document.getElementById('remove-note');
        const button = document.getElementById('remove-confirm');
        button.disabled = true;
        note.textContent = files.checked ? 'Backing up the world, then deleting...' : 'Deleting...';
        const answer = await window.api.invoke('server:remove', { serverId: server.id, deleteFiles: files.checked });
        button.disabled = false;
        if (!answer.success) { note.textContent = answer.error; return; }
        dialog.close();
        servers = servers.filter(one => one.id !== server.id);
        if (activeId === server.id) window.showView('home');
        renderSidebar();
    };
    dialog.showModal();
};

window.openEditModal = (serverId) => {
    DebugLog(`openEditModal triggered with ID: ${serverId}`);

    if (!serverId) {
        console.error("[RSM-ERROR] No serverId passed to the function!");
        return;
    }

    const srv = servers.find(server => server.id.toString() === serverId.toString());

    if (!srv) {
        console.error("[RSM-ERROR] Could not find server in the list. Available IDs:", servers.map(server => server.id));
        return;
    }
    DebugLog(`Server found: ${srv.name} | Type: ${srv.type}`);

    window.editingServerId = srv.id;
    const type = srv.type || 'other';
    window.selectedType = type;
    DebugLog(`State set--editingServerId: ${window.editingServerId} | type: ${type}`);

    DebugLog(`Calling selectServerType...`);
    if (typeof window.selectServerType === 'function') {
        window.selectServerType(type);
    } else {
        console.warn("[RSM-WARN] window.selectServerType is not defined!");
    }

    try {
        document.getElementById('newName').value = srv.name || "";
        document.getElementById('exePath').value = srv.path || "";

        const extraFields = ['customArgs', 'workingDir', 'logPath', 'mcRam', 'seInstance', 'portId', 'portPass'];
        extraFields.forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                const dataKey = (id === 'customArgs') ? 'args' : (id === 'portId') ? 'apiPort' : (id === 'portPass') ? 'apiPass' : id;
                el.value = srv[dataKey] || "";
            } else {
                DebugLog(`Field '${id}' not found in DOM (normal if not shown for this server type)`);
            }
        });
        // Pre-fill wizard fw port inputs with server's saved overrides (if any)
        if (srv.firewallPorts) {
            const fwRows = document.getElementById('wizard-fw-ports-rows');
            if (fwRows) {
                Object.entries(srv.firewallPorts).forEach(([id, ov]) => {
                    const input = fwRows.querySelector(`.wizard-fw-input[data-id="${id}"]`);
                    if (input && ov.port) input.value = ov.port;
                });
            }
        }

        checkPorts();
        DebugLog(`All form fields populated.`);
    } catch (err) {
        console.error("[RSM-ERROR] Failed to fill form fields:", err);
    }

    const modalEl = document.getElementById('modal');
    if (modalEl) {
        DebugLog(`Modal element found, setting display to flex...`);
        modalEl.style.display = 'flex';

        if (typeof window.showWizardStep === 'function') {
            DebugLog(`Switching to Wizard Step 2...`);
            window.showWizardStep(2);
        } else {
            console.error("[RSM-ERROR] window.showWizardStep is not a function!");
        }
    } else {
        console.error("[RSM-ERROR] CRITICAL: Element with ID 'modal' was not found in the HTML!");
    }
};

window.browse = async () => {
    const filePath = await window.api.invoke('open-dialog');
    if (filePath) { document.getElementById('exePath').value = filePath; checkPorts(); }
};

window.browseLogFolder = async () => {
    const folderPath = await window.api.invoke('select-folder');
    if (folderPath) document.getElementById('logPath').value = folderPath;
};

window.browseWorkingFolder = async () => {
    const folderPath = await window.api.invoke('select-folder');
    if (folderPath) { document.getElementById('workingDir').value = folderPath; checkPorts(); }
};

window.openServerFolder = (targetId) => {
    if (!targetId) return;
    const srv = servers.find(server => server.id === targetId);
    if (!srv) return;

    const folderToOpen = srv.workingDir || srv.exePath || srv.path;

    if (folderToOpen) {
        window.updateSystemLog(`Opening folder for server "${srv.name}": ${folderToOpen}`);
        window.api.send('open-folder', folderToOpen);
    } else {
        window.updateSystemLog(`No valid folder path found for server "${srv.name}".`);
    }
};

// Close gear menu when clicking anywhere outside it
window.addEventListener('mousedown', (event) => {
    const menu = document.getElementById("options-dropdown");
    if (menu && !event.target.closest('.item-options-gear') && !event.target.closest('#options-dropdown')) {
        menu.classList.remove('show');
    }
});


//      ____  _____ ______     _______ ____     ___ ___  _   _ _____ ____   ___  _     ____
//     / ___|| ____|  _ \ \   / / ____|  _ \   / __/ _ \| \ | |_   _| __ ) / _ \| |   / ___|
//     \___ \|  _| | |_) \ \ / /|  _| | |_) | | (_| | | |  \| | | | |  _ \| | | | |   \___ \
//      ___) | |___|  _ < \ V / | |___|  _ <   \__ | |_| | |\  | | | | |_) | |_| | |___ ___) |
//     |____/|_____|_| \_\ \_/  |_____|_| \_\  |___/\___/|_| \_| |_| |____/ \___/|_____|____/
//

window.startServer = () => {
    const srv = servers.find(server => server.id === activeId);
    if (srv && srv.status !== 'Online') {
        console.log(`[RSM] startServer--"${srv.name}" (id: ${srv.id} | type: ${srv.type})`);
        window.updateSystemLog(`Attempting to start server "${srv.name}"...`);
        srv.status = 'Online'; // Optimistic UI update
        renderSidebar();
        document.getElementById('crash-alert').style.display = 'none';
        window.api.send('start-server', srv);
    }
};

window.stopServer = async () => {
    const srv = servers.find(server => server.id === activeId);

    if (srv) {
        if (!(await window.api.invoke('server:confirm-stop', [srv.id]))) return;
        console.log(`[RSM] stopServer--"${srv.name}" (id: ${srv.id} | pid: ${srv.pid || 'none'})`);
        window.updateSystemLog(`Attempting to stop server "${srv.name}"...`);
        window.api.send('stop-server', srv.id);
    } else {
        console.error("[RSM] Stop failed: No active server selected or found.");
    }
};

window.rescanServers = () => {
    console.log('[RSM] rescanServers -- manual re-scan triggered');
    SystemLog('Re-scanning for running server processes...');
    window.api.send('resync-servers');
};

window.killServer = () => {
    const srv = servers.find(server => server.id === activeId);
    if (srv && srv.pid) {
        if (confirm(`FORCE KILL "${srv.name}"?`)) {
            console.log(`[RSM] killServer--"${srv.name}" | PID: ${srv.pid}`);
            window.updateSystemLog(`Force killing server "${srv.name}"...`);
            window.api.send('kill-server', srv.pid);
        }
    }
};

// Starts or stops ALL servers from the sidebar global action buttons
window.globalAction = async (action) => {
    const targets = servers.filter(server => action === 'start' ? server.status !== 'Online' : server.status === 'Online');
    console.log(`[RSM] globalAction--action: "${action}" | targets: ${targets.length}`);
    if (action === 'stop' && !(await window.api.invoke('server:confirm-stop', targets.map(server => server.id)))) return;
    servers.forEach(srv => {
        if (action === 'start' && srv.status !== 'Online') {
            window.api.send('start-server', srv);
        } else if (action === 'stop' && srv.status === 'Online') {
            window.api.send('stop-server', srv.id);
        }
    });
    window.updateSystemLog(`Global ${action} triggered for all servers.`);
};


//      ___ ___  _   _ ____   ___  _     _____
//     / __/ _ \| \ | / ___| / _ \| |   | ____|
//    | (_| | | |  \| \___ \| | | | |   |  _|
//     \__ | |_| | |\  |___) | |_| | |___| |___
//     |___/\___/|_| \_|____/ \___/|_____|_____|
//

window.sendConsoleCommand = (event) => {
    if (event.key === 'Enter') {
        const inputEl = document.getElementById('console-input');
        const command = inputEl.value.trim();

        if (command && activeId) {
            const srv = servers.find(server => server.id === activeId);
            console.log(`[RSM] sendConsoleCommand--srv: "${srv?.name || activeId}" | command: "${command}"`);
            const consoleEl = document.getElementById('console');

            if (consoleEl) {
                const echoLine = document.createElement('div');
                echoLine.style.color = '#888';
                echoLine.style.whiteSpace = 'pre-wrap';
                echoLine.textContent = `> ${command}`;
                consoleEl.appendChild(echoLine);
                consoleEl.scrollTop = consoleEl.scrollHeight;
            }

            window.api.send('send-command', {
                srvId: activeId,
                command: command
            });

            inputEl.value = '';
            window.updateSystemLog(`Command sent to ${srv ? srv.name : 'Unknown'}: ${command}`);
        }
    }
};

// Fires a predefined command without needing the console input field
window.sendQuickAction = (command) => {
    if (!activeId) return;
    const srv = servers.find(server => server.id === activeId);
    console.log(`[RSM] sendQuickAction--srv: "${srv?.name || activeId}" | command: "${command}"`);
    const consoleEl = document.getElementById('console');

    if (consoleEl) {
        const echoLine = document.createElement('div');
        echoLine.style.color = '#888';
        echoLine.style.whiteSpace = 'pre-wrap';
        echoLine.textContent = `> ${command}`;
        consoleEl.appendChild(echoLine);
        consoleEl.scrollTop = consoleEl.scrollHeight;
    }

    window.api.send('send-command', { srvId: activeId, command });
    window.updateSystemLog(`Quick action sent to ${srv ? srv.name : 'Unknown'}: ${command}`);
};


//      ____  _____  _  _____ _   _ ____    ____    _    ____  _   _  ____   ___    _    ____  ____
//     / ___||_   _|/ \|_   _| | | / ___|  |  _ \  / \  / ___|| | | | __ ) / _ \  / \  |  _ \|  _ \
//     \___ \ | | / _ \ | | | | | \___ \  | | | |/ _ \ \___ \| |_| |  _ \| | | |/ _ \ | |_) | | | |
//      ___) || |/ ___ \| | | |_| |___) | | |_| / ___ \ ___) |  _  | |_) | |_| / ___ \|  _ <| |_| |
//     |____/ |_/_/   \_|_|  \___/|____/  |____/_/   \_|____/|_| |_|____/ \___/_/   \_|_| \_|____/
//

function formatUptime(ms) {
    const totalSeconds = Math.floor(ms / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
    if (minutes > 0) return `${minutes}m ${seconds}s`;
    return `${seconds}s`;
}

function startStatusDashboard(srvId) {
    console.log(`[RSM] startStatusDashboard--srvId: ${srvId}`);
    uptimeStart = servers.find(server => server.id === srvId)?.startedAt || Date.now();
    if (uptimeInterval) clearInterval(uptimeInterval);
    uptimeInterval = setInterval(() => {
        document.getElementById('stat-uptime').innerText = formatUptime(Date.now() - uptimeStart);
    }, 1000);

    window.api.send('get-player-count', srvId);
    if (playerPollInterval) clearInterval(playerPollInterval);
    playerPollInterval = setInterval(() => {
        window.api.send('get-player-count', srvId);
    }, 30000);
}

function stopStatusDashboard() {
    console.log('[RSM] stopStatusDashboard--clearing uptime and player poll intervals');
    if (uptimeInterval) { clearInterval(uptimeInterval); uptimeInterval = null; }
    if (playerPollInterval) { clearInterval(playerPollInterval); playerPollInterval = null; }
    uptimeStart = null;

    document.getElementById('stat-players').innerText = '-- / --';
    document.getElementById('stat-uptime').innerText = '--';
    document.getElementById('stat-connections').innerText = '--';
    connHistory = new Array(CONN_HISTORY_LEN).fill(null);
}


//      ___ ____   ____   _     ___ ____ _____ ___ _   _ _____ ____  ____
//     |_ _|  _ \ / ___| | |   |_ _/ ___|_   _| __| \ | | ____|  _ \/ ___|
//      | || |_) | |     | |    | |\___ \ | | | _||  \| |  _| | |_) \___ \
//      | ||  __/| |___  | |___ | | ___) || | | |__| |\  | |___|  _ < ___) |
//     |___|_|    \____| |_____|___|____/ |_| |____|_| \_|_____|_| \_|____/
//

// Syncs the server list when a 3rd-party tool writes directly to servers.json
window.api.receive('auto-restart-changed', ({ id, enabled }) => {
    const server = servers.find(candidate => candidate.id === id);
    if (server) server.autoRestart = enabled;
    const box = document.getElementById('auto-restart-chk');
    if (box && activeId === id) box.checked = enabled;
});

window.api.receive('servers-updated', (updatedList) => {
    if (!Array.isArray(updatedList)) return;
    servers = updatedList;
    renderSidebar();
    console.log(`[RSM] servers-updated — refreshed sidebar with ${servers.length} server(s)`);
});

// Appends new text from the server's console to the UI
window.api.receive('console-out', (data) => {
    const srv = servers.find(server => server.id === data.id);
    if (!srv) { console.warn(`[RSM] console-out--unknown server id: ${data.id}`); return; }

    if (srv) {
        srv.logs = (srv.logs || "") + data.msg;
        // Keep memory usage low: only store the last 50,000 characters
        if (srv.logs.length > 50000) {
            srv.logs = srv.logs.substring(srv.logs.length - 50000);
        }
    }

    if (activeId === data.id) {
        const consoleElement = document.getElementById('console');
        if (consoleElement) {
            const logLine = document.createElement('div');
            logLine.style.whiteSpace = 'pre-wrap';
            logLine.style.wordBreak = 'break-all';
            logLine.textContent = data.msg;

            consoleElement.appendChild(logLine);
            consoleElement.scrollTop = consoleElement.scrollHeight;

            if (consoleElement.childNodes.length > 500) {
                consoleElement.removeChild(consoleElement.firstChild);
            }
        }

        // A game that answers player counts on its console reads its own reply.
        const srv = servers.find(server => server.id === data.id);
        const players = ServerTypeRegistry[srv?.type]?.backend.playersFromConsole?.(data.msg);
        if (players) document.getElementById('stat-players').innerText = players;
    }
});

// Updates the UI when a server starts, stops, or crashes
window.api.receive('status-change', (data) => {
    console.log(`[RSM] status-change--id: ${data.id} | status: ${data.status} | pid: ${data.pid || 'none'}`);
    const srv = servers.find(server => server.id === data.id);
    if (srv) {
        srv.status = data.status;
        srv.pid = data.pid || null;
        srv.startedAt = data.startedAt || null;
        window.updateSystemLog(`Server "${srv.name}" is now ${data.status}.`);
        renderSidebar();
    }

    if (activeId === data.id) {
        if (data.status === 'Online') document.getElementById('crash-alert').style.display = 'none';
        // Keep whichever view is open; selectServer() would switch to the server view.
        if (document.getElementById('active-name')?.offsetParent) selectServer(activeId);
        else stopStatusDashboard();
    }

    if (data.crash && srv) handleCrash(srv, data.crash);
});

const AUTO_RESTART_LIMIT = 3;
const AUTO_RESTART_WINDOW_MILLISECONDS = 10 * 60 * 1000;
const recentAutoRestarts = {}; // { [srvId]: [timestamp] }

function handleCrash(srv, crash) {
    window.updateSystemLog(`Server "${srv.name}" crashed at ${crash.time}.`);
    if (activeId === srv.id) {
        document.getElementById('crash-alert').style.display = 'block';
        document.getElementById('crash-msg').innerText = `Crash at ${crash.time}`;
    }
    if (!servers.find(server => server.id === srv.id)?.autoRestart) return;

    const now = Date.now();
    const recent = (recentAutoRestarts[srv.id] || []).filter(time => now - time < AUTO_RESTART_WINDOW_MILLISECONDS);
    if (recent.length >= AUTO_RESTART_LIMIT) {
        window.updateSystemLog(`[RSM-WARN] "${srv.name}" crashed ${recent.length + 1} times in 10 minutes. Auto-restart has stopped trying.`);
        window.api.send('history:crash-restart', { id: srv.id, gaveUp: true });
        return;
    }
    recentAutoRestarts[srv.id] = [...recent, now];
    window.updateSystemLog(`Auto-restart is enabled. Restarting "${srv.name}" in 5 seconds...`);
    setTimeout(() => {
        const current = servers.find(server => server.id === srv.id);
        if (current && current.status !== 'Online') {
            window.api.send('start-server', current);
            window.api.send('history:crash-restart', { id: srv.id });
        }
    }, 5000);
}

// Receives player count + session name from main; updates the status bar pills
window.api.receive('player-count-update', (data) => {
    if (data.id !== activeId) return;
    if (data.players !== null) document.getElementById('stat-players').innerText = data.players;
});

// Receives per-server CPU/RAM data every 2 seconds; updates circular gauges
window.api.receive('server-perf-update', (data) => {
    const srv = servers.find(server => server.id === data.id);
    if (!srv) return;

    srv.ramMB = data.ramRaw;

    if (activeId === data.id) {
        updateGauge('cpu', data.cpu || 0);
        updateGauge('ram', data.ramPercent, data.ramDisplay);
    }
});

// Receives total machine usage for the home screen gauges
window.api.receive('total-performance-update', (data) => {
    updateGauge('total-cpu', data.cpu);
    updateGauge('total-ram', data.ram);
});

window.api.receive('system-error', (errorMsg) => window.updateSystemLog(`ERROR: ${errorMsg}`));
window.api.receive('system-info', (infoMsg) => window.updateSystemLog(`INFO: ${infoMsg}`));

window.api.receive('elevation-required', ({ srvName }) => {
    const msgEl = document.getElementById('elevation-modal-msg');
    if (msgEl) {
        msgEl.textContent = `"${srvName}" is running with elevated permissions that Ronin Server Manager does not have. Restart RSM as Administrator to start, stop, or manage this server.`;
    }
    const modal = document.getElementById('elevation-modal');
    if (modal) modal.style.display = 'flex';
});

window.closeElevationModal = () => {
    const modal = document.getElementById('elevation-modal');
    if (modal) modal.style.display = 'none';
};

// Frameless window -- swap the custom maximize/restore icon to match real state.
window.api.receive('window-state-changed', ({ maximized }) => {
    const btn = document.getElementById('window-maximize-btn');
    if (!btn) return;
    btn.textContent = maximized ? '❐' : '▢';
    btn.title = maximized ? 'Restore' : 'Maximize';
});

// Init overlay waits on both the relink scan AND the startup update check
// before dismissing, so a slow/unreachable update server doesn't just get
// silently skipped -- but a safety timeout keeps a hung check from blocking
// startup forever.
let _scanDone = false;
let _updateCheckDone = false;

function _hideInitOverlayIfReady() {
    if (!_scanDone || !_updateCheckDone) return;
    const overlay = document.getElementById('init-overlay');
    if (overlay) {
        overlay.classList.add('fade-out');
        setTimeout(() => {
            overlay.style.display = 'none';
            showWhatsNew();
        }, 450);
    }
}

// --- WHAT'S NEW ---
let _news = null;
let _newsShown = false;

// Opens by itself once, and only for something not seen; the button always opens it.
async function showWhatsNew({ always = false } = {}) {
    if (!always && _newsShown) return;
    _newsShown = true;
    _news = await window.api.invoke('news:get');
    if (!always && !_news.show) return;
    const dialog = document.getElementById('news-dialog');
    if (dialog.open) return;
    document.getElementById('news-version').textContent = `Version ${_news.version}`;
    document.getElementById('news-ad').hidden = _news.connected;
    dialog.classList.toggle('no-ad', _news.connected);
    showNewsTab('manager');
    dialog.showModal();
    document.getElementById('news-done').focus();
}
window.showWhatsNew = showWhatsNew;

// Citadel's entries come from a website, so they are only ever put in as text.
function showNewsTab(name) {
    for (const tab of document.querySelectorAll('#news-dialog [data-news]')) {
        tab.setAttribute('aria-selected', String(tab.dataset.news === name));
    }
    const list = document.getElementById('news-list');
    list.replaceChildren(..._news[name].map(({ title, text }) => {
        const row = document.createElement('li');
        const heading = document.createElement('strong');
        const detail = document.createElement('span');
        heading.textContent = title;
        detail.textContent = text;
        row.append(heading, detail);
        return row;
    }));
    if (!_news[name].length) list.textContent = 'Could not reach ronincitadel.com.';
}

(() => {
    const dialog = document.getElementById('news-dialog');
    for (const tab of dialog.querySelectorAll('[data-news]')) tab.addEventListener('click', () => showNewsTab(tab.dataset.news));
    document.getElementById('news-done').addEventListener('click', () => dialog.close());
    // Closing it any way, Escape included, counts as seen.
    dialog.addEventListener('close', () => window.api.invoke('news:seen', _news));
    document.getElementById('news-setup').addEventListener('click', () => {
        dialog.close();
        window.showView('settings');
        window.api.send('open-docs', 'citadel');
    });
})();

setTimeout(() => {
    if (_updateCheckDone) return;
    console.warn('[RSM] Startup update check timed out -- continuing without it.');
    _updateCheckDone = true;
    _hideInitOverlayIfReady();
}, 8000);

window.api.receive('startup-scan-complete', ({ linked, total }) => {
    const msg = total === 0
        ? 'No servers configured.'
        : linked === 0
            ? `Scan complete--no servers were running.`
            : `Scan complete--${linked} of ${total} server(s) running.`;
    setInitStatus(msg);
    console.log(`[RSM] startup-scan-complete--${msg}`);
    _scanDone = true;
    _hideInitOverlayIfReady();
});

//      _   _ ____  ____    _  _____ _____ ____
//     | | | |  _ \|  _ \  / \|_   _| ____|  _ \
//     | | | | |_) | | | |/ _ \ | | |  _| | |_) |
//     | |_| |  __/| |_| / ___ \| | | |___|  _ <
//      \___/|_|   |____/_/   \_\_| |_____|_| \_\
//

let _appVersion = null;

async function loadVersionInfo() {
    try {
        _appVersion = await window.api.invoke('get-app-version');
    } catch { _appVersion = null; }
    _renderUpdateStatus('idle');
}

// One button that changes behavior depending on the current update state --
// dispatches to check/download/install rather than always just checking.
window.checkForUpdates = async () => {
    const state = document.getElementById('check-updates-btn')?.dataset.state;
    if (state === 'available') { window.api.send('download-update'); return; }
    if (state === 'downloaded') {
        if (window.confirm('Server Manager will close to install the update, then reopen. Install now?')) window.api.send('install-update');
        return;
    }

    _renderUpdateStatus('checking');
    const result = await window.api.invoke('check-for-updates');
    if (!result?.success) {
        _renderUpdateStatus('error', { message: result?.error || 'Update check failed.' });
    }
    // Success path resolves via the update-status IPC events below --
    // autoUpdater fires checking-for-update/update-available/etc. asynchronously.
};

function _renderSidebarUpdate(status, extra) {
    const button = document.getElementById('sidebar-update');
    const notice = updateNotice(status, extra, !button.hidden);
    button.hidden = !notice;
    button.textContent = notice?.label || '';
    button.disabled = Boolean(notice?.busy);
}

function _renderUpdateStatus(status, extra = {}) {
    _renderSidebarUpdate(status, extra);
    const textEl = document.getElementById('update-status-text');
    const btn    = document.getElementById('check-updates-btn');
    if (!textEl || !btn) return;

    const versionLabel = _appVersion ? `v${_appVersion}` : '';
    btn.dataset.state = status;
    btn.disabled = false;

    switch (status) {
        case 'idle':
            textEl.textContent = versionLabel ? `Current version: ${versionLabel}` : 'Checking version…';
            btn.textContent = 'Check for Updates';
            break;
        case 'checking':
            textEl.textContent = 'Checking for updates…';
            btn.textContent = 'Checking…';
            btn.disabled = true;
            break;
        case 'not-available':
            textEl.textContent = `You're up to date${versionLabel ? ` (${versionLabel})` : ''}.`;
            btn.textContent = 'Check for Updates';
            break;
        case 'available':
            textEl.textContent = `Update available: v${extra.version}`;
            btn.textContent = `Download v${extra.version}`;
            break;
        case 'downloading':
            textEl.textContent = `Downloading update… ${extra.percent ?? 0}%`;
            btn.textContent = 'Downloading…';
            btn.disabled = true;
            break;
        case 'downloaded':
            textEl.textContent = `Update v${extra.version} ready to install.`;
            btn.textContent = 'Restart && Install';
            break;
        case 'error':
            textEl.textContent = `Update check failed: ${extra.message || 'Unknown error'}`;
            btn.textContent = 'Check for Updates';
            break;
    }
}

window.api.receive('update-status', ({ status, ...extra }) => {
    console.log(`[RSM] update-status--${status}`, extra);

    if (status === 'checking') {
        setInitStatus('Checking for updates…');
        window.updateSystemLog('[RSM] Checking for updates…');
    } else if (status === 'available') {
        setInitStatus(`Update available: v${extra.version}`);
        window.updateSystemLog(`[RSM] Update available: v${extra.version}`);
    } else if (status === 'not-available') {
        setInitStatus('Ronin Server Manager is up to date.');
        window.updateSystemLog('[RSM] Ronin Server Manager is up to date.');
    } else if (status === 'error') {
        window.updateSystemLog(`[RSM-WARN] Update check failed: ${extra.message || 'Unknown error'}`);
    } else if (status === 'downloading') {
        window.updateSystemLog(`[RSM] Downloading update… ${extra.percent ?? 0}%`);
    } else if (status === 'downloaded') {
        window.updateSystemLog(`[RSM] Update v${extra.version} downloaded and ready to install.`);
    }

    // The very first checking-for-update fires at startup; everything after
    // it (available/not-available/error) resolves that same check.
    if (['available', 'not-available', 'error'].includes(status) && !_updateCheckDone) {
        _updateCheckDone = true;
        _hideInitOverlayIfReady();
    }

    _renderUpdateStatus(status, extra);
});

window.api.receive('server-connections-update', ({ id, connections }) => {
    if (id !== activeId) return;
    connHistory.push(connections);
    connHistory.shift();
    drawConnectionsGraph();
});

function drawConnectionsGraph() {
    const canvas = document.getElementById('connections-graph');
    if (!canvas) return;

    const canvasWidth = canvas.offsetWidth;
    const canvasHeight = canvas.offsetHeight;
    if (canvasWidth === 0 || canvasHeight === 0) return;

    canvas.width = canvasWidth;
    canvas.height = canvasHeight;

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvasWidth, canvasHeight);

    // Only draw points that have data (non-null)
    const known = connHistory.filter(value => value !== null);
    const maxVal = known.length > 0 ? Math.max(...known, 1) : 1;

    const accentColor = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#007bff';

    // Build point list--skip leading nulls
    const pts = [];
    for (let index = 0; index < connHistory.length; index++) {
        if (connHistory[index] === null) continue;
        pts.push({
            x: (index / (connHistory.length - 1)) * canvasWidth,
            y: canvasHeight - (connHistory[index] / maxVal) * (canvasHeight - 8) - 4
        });
    }

    const current = [...connHistory].reverse().find(value => value !== null);
    const el = document.getElementById('stat-connections');
    if (el) el.textContent = current ?? '--';

    if (pts.length < 2) return;

    // Filled area--strong alpha; CSS opacity on the canvas element fades it overall
    ctx.beginPath();
    ctx.moveTo(pts[0].x, canvasHeight);
    pts.forEach(point => ctx.lineTo(point.x, point.y));
    ctx.lineTo(pts[pts.length - 1].x, canvasHeight);
    ctx.closePath();
    ctx.fillStyle = 'rgba(0,123,255,0.55)';
    ctx.fill();

    // Line
    ctx.beginPath();
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    pts.forEach((point, index) => index === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y));
    ctx.stroke();
}

window.api.receive('network-stats-update', ({ rxSec, txSec }) => {
    netRxHistory.push(rxSec);
    netRxHistory.shift();
    netTxHistory.push(txSec);
    netTxHistory.shift();
    drawNetworkGraph();
});

function formatBytesPerSec(bps) {
    if (bps < 1024) return `${Math.round(bps)} B/s`;
    if (bps < 1024 * 1024) return `${(bps / 1024).toFixed(1)} KB/s`;
    return `${(bps / 1048576).toFixed(2)} MB/s`;
}

function drawNetworkGraph() {
    const canvas = document.getElementById('network-graph');
    if (!canvas) return;

    const canvasWidth = canvas.offsetWidth;
    const canvasHeight = canvas.offsetHeight;
    if (canvasWidth === 0 || canvasHeight === 0) return;

    canvas.width = canvasWidth;
    canvas.height = canvasHeight;

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvasWidth, canvasHeight);

    // Faint horizontal grid lines
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let index = 1; index < 4; index++) {
        const gridLineY = Math.round((canvasHeight * index) / 4) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, gridLineY);
        ctx.lineTo(canvasWidth, gridLineY);
        ctx.stroke();
    }

    const maxVal = Math.max(...netRxHistory, ...netTxHistory, 1024);
    const accentColor = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#007bff';

    const drawLine = (history, color, fill) => {
        if (history.length < 2) return;
        const pts = history.map((value, index) => ({
            x: (index / (history.length - 1)) * canvasWidth,
            y: canvasHeight - (value / maxVal) * (canvasHeight - 4) - 2
        }));

        // Filled area under line
        ctx.beginPath();
        ctx.moveTo(pts[0].x, canvasHeight);
        pts.forEach(point => ctx.lineTo(point.x, point.y));
        ctx.lineTo(pts[pts.length - 1].x, canvasHeight);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();

        // Line stroke
        ctx.beginPath();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.lineJoin = 'round';
        pts.forEach((point, index) => index === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y));
        ctx.stroke();
    };

    drawLine(netTxHistory, '#4a9eff', 'rgba(74,158,255,0.08)');
    drawLine(netRxHistory, accentColor, 'rgba(0,123,255,0.10)');

    const rxEl = document.getElementById('net-rx-val');
    const txEl = document.getElementById('net-tx-val');
    if (rxEl) rxEl.textContent = formatBytesPerSec(netRxHistory[netRxHistory.length - 1]);
    if (txEl) txEl.textContent = formatBytesPerSec(netTxHistory[netTxHistory.length - 1]);
}


//       ____    _   _   _  ____ ___ ____
//      / ___|  / \ | | | |/ ___| __/ ___|
//     | |  _  / _ \| | | | |  _| _\___ \
//     | |_| |/ ___ | |_| | |_| | |_ ___) |
//      \____/_/   \_\___/ \____|___|____/
//

function updateGauge(type, percent, label) {
    const el = document.getElementById(`${type}-gauge`);
    const valEl = document.getElementById(`${type}-val`);

    if (!el) return;

    let cleanPercent = typeof percent === 'string' ? parseFloat(percent.replace('%', '')) : percent;

    if (isNaN(cleanPercent)) return;

    const val = Math.min(Math.max(cleanPercent, 0), 100);
    const GAUGE_LENGTH = 173;
    const offset = GAUGE_LENGTH - (val / 100 * GAUGE_LENGTH);

    el.style.strokeDashoffset = offset;

    if (valEl) {
        valEl.textContent = label ? label : Math.round(val) + "%";
    }
}


//      _    ____  ____    ____  _____ ______     _______ ____    __        _____ _____   _    ____  ____
//     / \  |  _ \|  _ \  / ___|| ____|  _ \ \   / / ____|  _ \   \ \      / |_ _|__  |  / \  |  _ \|  _ \
//    / _ \ | | | | | | | \___ \|  _| | |_) \ \ / /|  _| | |_) |   \ \ /\ / / | |  / /| / _ \ | |_) | | | |
//   / ___ \| |_| | |_| |  ___) | |___|  _ < \ V / | |___|  _ <     \ V  V /  | | / /_|/  __ \|  _ <| |_| |
//  /_/   \_|____/|____/  |____/|_____|_| \_\ \_/  |_____|_| \_\     \_/\_/  |___|____|\_/  \_/\_|_|\_____/
//

function resetWizardSaveBtn() {
    const btn = document.getElementById('wizard-save-btn');
    if (btn) { btn.textContent = 'Save Configuration'; btn.onclick = () => saveNewServer(); }
}

window.openModal = () => {
    document.getElementById('modal').style.display = 'flex';
};

window.openAddModal = () => {
    window.editingServerId = null;
    window.selectedType = null;

    const form = document.querySelector('#wizard-step-2 form');
    if (form) form.reset();

    window.showWizardStep(0);
    window.openModal();
};

window.closeModal = () => {
    document.getElementById('modal').style.display = 'none';
    window.editingServerId = null;
    window._fwConflictsAcknowledged = false;
    const fwBlock = document.getElementById('wizard-fw-ports-block');
    if (fwBlock) fwBlock.style.display = 'none';
    const fwBanner = document.getElementById('wizard-fw-conflict-banner');
    if (fwBanner) fwBanner.style.display = 'none';
    resetWizardSaveBtn();
    window.showWizardStep(0);
};

// showWizardStep and selectAddMethod are defined in the WIZARD section below

// Triggered when a user clicks a game type card; configures the form for that game
window.selectServerType = (type) => {
    window.selectedType = type;
    const config = ServerTypeRegistry[type];

    if (!config) {
        document.querySelectorAll('.platform-specific').forEach(element => element.style.display = 'block');
        document.getElementById('path-label').innerText = "EXECUTABLE PATH";
        document.getElementById('port-label').innerText = "PORT";
        document.getElementById('portpass-label').innerText = "PASSWORD";

        const neutralFields = ['newName', 'exePath', 'workingDir', 'customArgs', 'portId', 'logPath', 'portPass'];
        neutralFields.forEach(id => {
            const el = document.getElementById(id);
            if (el) { el.value = ""; el.placeholder = ""; }
        });

        document.getElementById('customArgs').placeholder = "-flag1 -flag2 -config 'path/to/file'";
        document.getElementById('launch-advanced').open = true;
        showPortWarnings([]);
        window.showWizardStep(2);
        return;
    }

    const labelEl = document.getElementById('path-label');
    if (labelEl) labelEl.innerText = config.label || "EXECUTABLE PATH";

    const portLabelEl = document.getElementById('port-label');
    if (portLabelEl) portLabelEl.innerText = (config.defaults?.portId || "PORT").toUpperCase();

    const portPassLabelEl = document.getElementById('portpass-label');
    if (portPassLabelEl) portPassLabelEl.innerText = (config.defaults?.portPass || "PASSWORD").toUpperCase();

    const blockMap = {
        'path-block': config.blocks.path,
        'working-dir-block': config.blocks.workingDir,
        'log-block': config.blocks.log,
        'port-block': config.blocks.port,
        'portpass-block': config.blocks.portPass,
        'args-block': config.blocks.args
    };

    Object.entries(blockMap).forEach(([id, displayValue]) => {
        const el = document.getElementById(id);
        if (el) {
            el.style.display = displayValue || 'none';
        }
    });

    const fieldsToUpdate = ['newName', 'exePath', 'workingDir', 'logPath', 'portId', 'portPass', 'customArgs'];

    fieldsToUpdate.forEach(field => {
        const inputEl = document.getElementById(field);
        if (!inputEl) return;

        inputEl.value = "";
        inputEl.placeholder = "";

        const mode = config.varInputs?.[field] || "placeholder";
        const defaultValue = config.defaults?.[field] || "";

        if (defaultValue) {
            inputEl[mode] = defaultValue;
        }
    });

    // Populate wizard firewall ports section
    const fwBlock = document.getElementById('wizard-fw-ports-block');
    const fwRows  = document.getElementById('wizard-fw-ports-rows');
    const fwBanner = document.getElementById('wizard-fw-conflict-banner');
    if (fwBlock && fwRows) {
        const portDefs = config.firewallPorts;
        if (portDefs?.length) {
            fwRows.innerHTML = '';
            // A remote console port is set by its own box above and stays closed.
            portDefs.filter(def => def.tcp || def.udp).forEach(def => {
                const protos = [def.tcp && 'TCP', def.udp && 'UDP'].filter(Boolean).join(' / ');
                const row = document.createElement('div');
                row.className = 'wizard-fw-row';
                row.innerHTML = `
                    <span class="fw-port-label">${def.label}</span>
                    <input class="fw-port-input wizard-fw-input" type="number" min="1" max="65535"
                           value="${def.default}" data-id="${def.id}" />
                    <span class="wizard-fw-proto">${protos}</span>
                    <span class="fw-port-desc">${def.description || ''}</span>`;
                fwRows.appendChild(row);
            });
            fwBlock.style.display = fwRows.children.length ? 'block' : 'none';
        } else {
            fwBlock.style.display = 'none';
        }
    }
    if (fwBanner) fwBanner.style.display = 'none';
    resetWizardSaveBtn();
    // A new server has nothing filled in yet, so show it all.
    document.getElementById('launch-advanced').open = !window.editingServerId;
    showPortWarnings([]);

    window.showWizardStep(2);
};

window.goBackToStep1 = () => {
    window.showWizardStep(1);
};

window.goBackToStep0 = () => {
    window.showWizardStep(0);
};

window.openActiveFolder = () => {
    window.openServerFolder(activeId);
};

// The server as the Launch Settings form has it, for the port check.
function launchDraft() {
    const value = id => document.getElementById(id)?.value || '';
    const saved = servers.find(server => server.id.toString() === String(window.editingServerId));
    const config = ServerTypeRegistry[window.selectedType] || {};
    const rcon = syncRcon(config, { apiPort: value('portId'), apiPass: value('portPass'), args: value('customArgs') }, saved);
    const firewallPorts = { ...saved?.firewallPorts };
    document.querySelectorAll('#wizard-fw-ports-rows .wizard-fw-input').forEach(input => {
        firewallPorts[input.dataset.id] = { port: Number(input.value) };
    });
    return {
        id: window.editingServerId || '', type: window.selectedType, path: value('exePath'), workingDir: value('workingDir'),
        apiPort: rcon.error ? value('portId') : rcon.apiPort, args: rcon.error ? value('customArgs') : rcon.args, firewallPorts,
    };
}

function showPortWarnings(warnings, fixes = [], note = '') {
    const box = document.getElementById('launch-port-warnings');
    box.innerHTML = warnings.length
        ? `<strong>⚠ Check the ports</strong><ul>${warnings.map(warning => `<li>${escapeHtml(warning)}</li>`).join('')}</ul>`
        : '';
    for (const fix of fixes) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn port-fix';
        button.textContent = `Change ${fix.label} from ${fix.from} to ${fix.port} in ${fix.where}`
            + (fix.also.length ? ` (also changes ${fix.also.join(', ')})` : '');
        button.addEventListener('click', () => writePort(fix.id));
        box.appendChild(button);
    }
    if (note) {
        const line = document.createElement('p');
        line.textContent = note;
        box.appendChild(line);
    }
    box.style.display = box.childElementCount ? 'block' : 'none';
}

async function writePort(id) {
    const result = await window.api.invoke('launch:write-port', { draft: launchDraft(), id });
    // A start line change goes in the box, and is kept when the server is saved.
    if (result.success && result.args !== undefined) document.getElementById('customArgs').value = result.args;
    const note = !result.success ? result.error
        : result.file ? `Saved in ${result.file}.` : 'Start line changed. Press Save to keep it.';
    await refreshPorts(note);
}

async function refreshPorts(note) {
    const { warnings, fixes } = await window.api.invoke('launch:port-warnings', launchDraft());
    showPortWarnings(warnings, fixes, note);
}

let portCheckTimer = null;
function checkPorts() {
    clearTimeout(portCheckTimer);
    portCheckTimer = setTimeout(() => refreshPorts(), 300);
}
document.getElementById('wizard-step-2')?.addEventListener('input', checkPorts);

// Adds a new server or updates an existing one in the servers list
window.saveNewServer = async () => {
    const name = document.getElementById('newName').value;
    const path = document.getElementById('exePath').value;
    const type = window.selectedType || "other";
    console.log(`[RSM] saveNewServer--name: "${name}" | type: "${type}" | editingId: ${window.editingServerId || 'new'}`);
    const config = ServerTypeRegistry[type] || {};
    const category = config.backend?.category ?? "POWERSHELL_BRIDGE";
    const playerListCommand = config.backend?.playerListCommand ?? null;
    const logNoisePatterns = config.backend?.logNoisePatterns ?? [];

    const rcon = syncRcon(config, {
        apiPort: document.getElementById('portId').value || "",
        apiPass: document.getElementById('portPass').value || "",
        args: document.getElementById('customArgs').value || "",
    }, servers.find(server => server.id.toString() === String(window.editingServerId)));
    if (rcon.error) return alert(rcon.error);
    const { apiPort, apiPass, args } = rcon;
    const workingDir = document.getElementById('workingDir').value || "";
    const logPath = document.getElementById('logPath').value || "";
    const mcRam = document.getElementById('mcRam')?.value || "";
    const seInstance = document.getElementById('seInstance')?.value || "";

    if (!name || !path) return alert("Please provide a name and select an executable.");

    // Collect wizard firewall port overrides
    const portDefs = config.firewallPorts || [];
    let firewallPorts = undefined;
    if (portDefs.length) {
        firewallPorts = {};
        portDefs.forEach(def => {
            const input = document.querySelector(`#wizard-fw-ports-rows .wizard-fw-input[data-id="${def.id}"]`);
            const previous = servers.find(server => server.id.toString() === String(window.editingServerId))?.firewallPorts?.[def.id];
            firewallPorts[def.id] = {
                port: parseInt(input?.value, 10) || previous?.port || def.default,
                tcp: previous?.tcp ?? def.tcp,
                udp: previous?.udp ?? def.udp
            };
        });
    }

    // Port conflict check--skip if user has already acknowledged the warning
    if (!window._fwConflictsAcknowledged && firewallPorts) {
        const portsToCheck = Object.values(firewallPorts).map(firewallPort => firewallPort.port);
        // When editing an existing server, exclude its own rules (they'll be replaced on apply)
        const existingName = window.editingServerId
            ? servers.find(server => server.id.toString() === window.editingServerId.toString())?.name
            : null;
        const conflicts = await window.api.invoke('check-port-conflicts', { ports: portsToCheck, excludeServerName: existingName });
        console.log(`[RSM] saveNewServer--conflicts:`, conflicts);
        if (conflicts?.length) {
            const banner = document.getElementById('wizard-fw-conflict-banner');
            if (banner) {
                // ruleName belongs to ANY firewall rule on the machine, not just ours.
                const items = conflicts.map(conflict => `<li>Port ${escapeHtml(conflict.port)} (${escapeHtml(conflict.protocol)})--already used by: <em>${escapeHtml(conflict.ruleName)}</em></li>`).join('');
                banner.innerHTML = `<strong>⚠ Port Conflict Detected</strong><br>
                    The following ports are already claimed by existing Windows Firewall rules. Opening them may conflict with another service:<ul>${items}</ul>
                    <span style="opacity:0.75;font-size:11px;">Adjust the ports above, or click <strong>Save Anyway</strong> to proceed.</span>`;
                banner.style.display = 'block';
            }
            const btn = document.getElementById('wizard-save-btn');
            if (btn) { btn.textContent = 'Save Anyway'; btn.onclick = () => { window._fwConflictsAcknowledged = true; window.saveNewServer(); }; }
            return;
        }
    }

    // Reset conflict state for next open
    window._fwConflictsAcknowledged = false;

    if (window.editingServerId) {
        const index = servers.findIndex(server => server.id.toString() === window.editingServerId.toString());
        if (index !== -1) {
            const existing = servers[index];
            servers[index] = {
                ...existing,
                name, path, apiPort, apiPass, args, logPath, workingDir, mcRam, seInstance, type, category, playerListCommand, logNoisePatterns,
                ...(firewallPorts && { firewallPorts })
            };
            if (DebugActive) {
                window.updateSystemLog(`---Saving server ${name} with the following settings---`);
                window.updateSystemLog(`Name: ${name}\nType: ${type}\nPath: ${path}\nPort: ${apiPort}\nAPI Pass: ${apiPass}\nLogPath: ${logPath}\nWorking Directory: ${workingDir}\nArgs: ${args}`);
            }
        }
    } else {
        servers.push({
            id: Date.now().toString(),
            type, category, playerListCommand, logNoisePatterns, name, path, apiPort, apiPass, mcRam, seInstance,
            args, logPath, workingDir,
            status: 'Offline', logs: '', pid: null, autoRestart: true,
            ...(firewallPorts && { firewallPorts })
        });
    }

    window.api.send('save-servers', servers);
    console.log(`[RSM] saveNewServer--server saved: "${name}"`);
    renderSidebar();

    const fieldsToClear = ['newName', 'exePath', 'portId', 'portPass', 'workingDir', 'customArgs', 'logPath', 'mcRam', 'seInstance'];
    fieldsToClear.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = "";
    });

    window.selectedType = null;
    window.editingServerId = null;
    window.updateSystemLog(`Saving server ${name} successful as ${category}`);
    closeModal();
};


//      ____  _____ _____ _____ ___ _   _  ____ ____      _   _____ _   _ ___ __  __ _____
//     / ___|| ____|_   _|_   _|_ _| \ | |/ ___/ ___|    / \ |_   _| | | | __||  \/  | ____|
//     \___ \|  _|  | |   | |  | ||  \| | |  _\___ \   / _ \  | | | |_| | _| | |\/| |  _|
//      ___) | |___ | |   | |  | || |\  | |_| |___) | / ___ \ | | |  _  | |___| |  | | |___
//     |____/|_____||_|   |_| |___|_| \_|\____|____/ /_/   \_\|_| |_| |_|_____|_|  |_|_____|
//

window.updateAccent = (color) => {
    document.documentElement.style.setProperty('--accent', color);
    localStorage.setItem('preferred-accent', color);

    if (document.getElementById('accent-wrapper')) document.getElementById('accent-wrapper').style.backgroundColor = color;
    if (document.getElementById('hex-display')) document.getElementById('hex-display').innerText = color.toUpperCase();
    if (document.getElementById('accent-picker')) document.getElementById('accent-picker').value = color;

    const accentGrid = document.querySelector('.card:nth-child(2) .swatch-grid');
    updateActiveSwatches(accentGrid, color);
};

window.updateBgColor = (hex) => {
    const rgb = hexToRgb(hex);
    document.documentElement.style.setProperty('--bg-color', rgb);
    localStorage.setItem('preferred-bg-color', hex);
    if (document.getElementById('bg-wrapper')) document.getElementById('bg-wrapper').style.backgroundColor = hex;

    if (document.getElementById('bg-hex-display')) document.getElementById('bg-hex-display').innerText = hex.toUpperCase();
    if (document.getElementById('bg-color-picker')) document.getElementById('bg-color-picker').value = hex;

    const bgGrid = document.querySelector('.card:nth-child(3) .swatch-grid');
    updateActiveSwatches(bgGrid, hex);
};

function updateTextColor(hex) {
    const rgb = hexToRgb(hex);
    document.documentElement.style.setProperty('--text-color', rgb);
    if (document.getElementById('text-wrapper')) document.getElementById('text-wrapper').style.backgroundColor = hex;

    const hexDisplay = document.getElementById('text-hex-display');
    if (hexDisplay) hexDisplay.innerText = hex.toUpperCase();

    localStorage.setItem('preferred-text-color', hex);
}

window.updateOpacity = (type, value) => {
    if (type === 'bg') {
        document.documentElement.style.setProperty('--bg-opacity', value);

        const label = document.getElementById('bg-opacity-label');
        if (label) label.innerText = Math.round(value * 100) + "%";

        localStorage.setItem('preferred-bg-opacity', value);
        window.updateSystemLog(`Background opacity adjusted to ${Math.round(value * 100)}%`);
    }
};

window.updateWindowOpacity = (value) => {
    const parsed = parseFloat(value);
    window.api.send('update-window-opacity', parsed);

    const label = document.getElementById('win-opacity-label');
    if (label) label.innerText = Math.round(parsed * 100) + '%';

    localStorage.setItem('preferred-win-opacity', value);
    window.updateSystemLog(`Window opacity adjusted to ${Math.round(parsed * 100)}%`);
};

// Updates the 'active' white border/glow on color swatches
function updateActiveSwatches(container, color) {
    if (!container) return;
    container.querySelectorAll('.color-swatch').forEach(swatch => {
        swatch.classList.remove('active');
        if (swatch.style.backgroundColor && rgbToHex(swatch.style.backgroundColor) === color.toLowerCase()) {
            swatch.classList.add('active');
        }
    });
}

function hexToRgb(hex) {
    const red = parseInt(hex.slice(1, 3), 16);
    const green = parseInt(hex.slice(3, 5), 16);
    const blue = parseInt(hex.slice(5, 7), 16);
    return `${red}, ${green}, ${blue}`;
}

function rgbToHex(rgb) {
    if (!rgb) return "";
    let channels = rgb.split("(")[1].split(")")[0].split(",");
    return "#" + channels.map(channel => {
        channel = parseInt(channel).toString(16);
        return (channel.length == 1) ? "0" + channel : channel;
    }).join("");
}

// Preset 1: Internal Fire
window.applyFireTheme = () => {
    window.updateSystemLog(`Applying "Internal Fire" theme preset with Accent: #ff4500, Background: #0a0a0a, Text: #ffffff.`);
    applyPreset({ accent: "#ff4500", bg: "#0a0a0a", text: "#ffffff" }, "Internal Fire");
};

// Preset 2: Ronin Classic
window.applyDefaultTheme = () => {
    applyPreset({ accent: "#007bff", bg: "#0f111a", text: "#ffffff" }, "Ronin Classic");
    window.updateSystemLog(`Applying "Ronin Classic" theme preset with Accent: #007bff, Background: #0f111a, Text: #ffffff.`);
};

function applyPreset(theme, name) {
    if (window.updateAccent) window.updateAccent(theme.accent);
    if (window.updateBgColor) window.updateBgColor(theme.bg);
    if (window.updateTextColor) window.updateTextColor(theme.text);
    window.updateSystemLog(`Applying theme preset: "${name}" with Accent: ${theme.accent}, Background: ${theme.bg}, Text: ${theme.text}.`);

    const pickerMap = {
        'accent-picker': theme.accent,
        'bg-color-picker': theme.bg,
        'text-color-picker': theme.text
    };

    for (const [id, value] of Object.entries(pickerMap)) {
        const input = document.getElementById(id);
        if (input) input.value = value;
    }

    if (window.updateSystemLog) {
        window.updateSystemLog(`[Theme] Preset "${name}" applied.`);
    }
}

// Saves or clears the Windows startup entry based on the toggle setting
window.toggleStartup = (isEnabled) => {
    window.api.send('update-startup-settings', isEnabled);
    localStorage.setItem('launch-on-startup', isEnabled);
    window.updateSystemLog(`Launch on startup: ${isEnabled ? 'enabled' : 'disabled'}.`);
};


//      ____ ___  _   _ _____ ___ ____      _____ ____  ___ _____ ___  ____
//     / ___/ _ \| \ | |  ___|_ _/ ___|    | ____|  _ \|_ _|_   _/ _ \|  _ \
//    | |  | | | |  \| | |_   | | |  _     |  _| | | | || |  | || | | | |_) |
//    | |__| |_| | |\  |  _|  | | |_| |    | |___| |_| || |  | || |_| |  _ <
//     \____\___/|_| \_|_|   |___\____|    |_____|____/|___| |_| \___/|_| \_\
//

let cfgActiveTabIndex = 0;
let cfgOriginalContent = '';
let cfgCurrentFilePath = '';
let cfgBackupDir = '';
let cfgIsDirty = false;

function updateCfgDirtyState() {
    const btn = document.getElementById('cfg-discard-btn');
    if (btn) btn.disabled = !cfgIsDirty;
    const activeTab = document.querySelector('.cfg-tab.active');
    if (activeTab) activeTab.classList.toggle('cfg-tab-dirty', cfgIsDirty);
}

function updateCfgCursorPos() {
    const editor = document.getElementById('cfg-editor');
    const posEl = document.getElementById('cfg-cursor-pos');
    if (!editor || !posEl) return;
    const text = editor.value.substring(0, editor.selectionStart);
    const lines = text.split('\n');
    posEl.textContent = `Ln ${lines.length}, Col ${lines[lines.length - 1].length + 1}`;
}

window.openConfigFileFolder = () => {
    if (!cfgCurrentFilePath) return;
    window.api.send('open-folder', cfgCurrentFilePath.replace(/[^/\\]+$/, ''));
};

window.openConfigEditor = async () => {
    const srv = servers.find(server => server.id === activeId);
    if (!srv) return;
    SystemLog(`Config editor opened for "${srv.name}" (${srv.type})`);
    const config = ServerTypeRegistry[srv.type];
    const configs = config?.gameFiles?.configs;
    if (!configs?.length) return;

    document.getElementById('cfg-modal-icon').textContent = config.meta?.icon?.startsWith('logos/') ? '' : (config.meta?.icon || '');
    document.getElementById('cfg-modal-server-name').textContent = srv.name;

    const warnBanner = document.getElementById('cfg-warn-banner');
    warnBanner.style.display = srv.status === 'Online' ? 'block' : 'none';

    const tabsEl = document.getElementById('cfg-tabs');
    tabsEl.innerHTML = '';
    configs.forEach((entry, index) => {
        const tab = document.createElement('button');
        tab.className = 'cfg-tab' + (index === 0 ? ' active' : '');
        tab.textContent = entry.label || entry.file;
        tab.onclick = () => switchCfgTab(index);
        tabsEl.appendChild(tab);
    });

    tabsEl.style.display = configs.length > 1 ? 'flex' : 'none';

    cfgActiveTabIndex = 0;
    await loadCfgTab(srv, 0);

    const modal = document.getElementById('config-modal');
    modal.style.display = 'flex';
};

async function switchCfgTab(index) {
    const srv = servers.find(server => server.id === activeId);
    if (!srv) return;

    if (cfgIsDirty && !confirm('You have unsaved changes. Discard them and switch tabs?')) return;

    const tabs = document.querySelectorAll('.cfg-tab');
    tabs.forEach((tab, tabIndex) => tab.classList.toggle('active', tabIndex === index));

    cfgActiveTabIndex = index;
    await loadCfgTab(srv, index);
}

async function loadCfgTab(srv, index) {
    console.log(`[RSM] loadCfgTab--srv: "${srv.name}" | index: ${index}`);
    const config = ServerTypeRegistry[srv.type];
    const fileEntry = config.gameFiles.configs[index];
    cfgCurrentFilePath = settingsFilePath(srv, fileEntry);

    document.getElementById('cfg-file-path').textContent = cfgCurrentFilePath;
    document.getElementById('cfg-save-status').textContent = '';
    document.getElementById('cfg-save-status').classList.remove('visible');

    const result = await window.api.invoke('read-config-file', cfgCurrentFilePath);
    console.log(`[RSM] loadCfgTab--read result: success=${result.success}`);
    const editor = document.getElementById('cfg-editor');

    if (result.success) {
        editor.value = result.content;
        cfgOriginalContent = result.content;
    } else {
        editor.value = `// Could not read file:\n// ${result.error}`;
        cfgOriginalContent = '';
    }

    cfgIsDirty = false;
    updateCfgDirtyState();
    updateCfgLineNumbers();
    editor.scrollTop = 0;
    document.getElementById('cfg-line-numbers').scrollTop = 0;
}

function updateCfgLineNumbers() {
    const editor = document.getElementById('cfg-editor');
    const lineNumbers = document.getElementById('cfg-line-numbers');
    const count = editor.value.split('\n').length;
    lineNumbers.textContent = Array.from({ length: count }, (unusedElement, index) => index + 1).join('\n');
}

window.saveConfigFile = async () => {
    const srv = servers.find(server => server.id === activeId);
    const editor = document.getElementById('cfg-editor');
    const content = editor.value;
    const statusEl = document.getElementById('cfg-save-status');
    console.log(`[RSM] saveConfigFile--filePath: "${cfgCurrentFilePath}"`);

    const result = await window.api.invoke('write-config-file', {
        filePath: cfgCurrentFilePath,
        content,
        backupDir: cfgBackupDir || null,
        serverType: srv?.type || null,
        serverName: srv?.name || null
    });

    console.log(`[RSM] saveConfigFile--result: success=${result.success} | backedUp=${result.backedUp}`);
    if (result.success) {
        cfgOriginalContent = content;
        cfgIsDirty = false;
        updateCfgDirtyState();
        if (result.backedUp) {
            statusEl.textContent = '✓ Saved  ·  backup created';
            statusEl.style.color = 'var(--success)';
            SystemLog(`Config saved for "${srv?.name}"--backup created.`);
        } else if (result.backupError) {
            statusEl.textContent = `✓ Saved  ·  backup failed: ${result.backupError}`;
            statusEl.style.color = '#f59e0b';
            SystemLog(`Config saved for "${srv?.name}"--backup failed: ${result.backupError}`);
        } else {
            statusEl.textContent = '✓ Saved';
            statusEl.style.color = 'var(--success)';
            SystemLog(`Config saved for "${srv?.name}".`);
        }
        statusEl.classList.add('visible');
        setTimeout(() => statusEl.classList.remove('visible'), 2500);
    } else {
        statusEl.textContent = `✗ Save failed: ${result.error}`;
        statusEl.style.color = 'var(--danger)';
        statusEl.classList.add('visible');
        SystemLog(`Config save failed for "${srv?.name}": ${result.error}`);
    }
};

window.discardConfigChanges = () => {
    SystemLog('Config changes discarded--reverted to last saved content.');
    const editor = document.getElementById('cfg-editor');
    editor.value = cfgOriginalContent;
    cfgIsDirty = false;
    updateCfgDirtyState();
    updateCfgLineNumbers();
    const statusEl = document.getElementById('cfg-save-status');
    statusEl.classList.remove('visible');
};

window.closeConfigEditor = () => {
    console.log(`[RSM] closeConfigEditor--dirty: ${cfgIsDirty}`);
    if (cfgIsDirty && !confirm('You have unsaved changes. Close without saving?')) return;
    cfgIsDirty = false;
    updateCfgDirtyState();
    document.getElementById('config-modal').style.display = 'none';
};

window.browseBackupFolder = async () => {
    console.log('[RSM] browseBackupFolder--opening folder picker');
    const selected = await window.api.invoke('select-folder');
    if (!selected) { console.log('[RSM] browseBackupFolder--cancelled'); return; }
    console.log(`[RSM] browseBackupFolder--selected: "${selected}"`);
    cfgBackupDir = await window.api.invoke('config-backup-folder', selected);
    const el = document.getElementById('backup-folder-input');
    if (el) el.value = cfgBackupDir;
};

window.openRestoreBackup = async () => {
    const srv = servers.find(server => server.id === activeId);
    if (!srv || !cfgCurrentFilePath || !cfgBackupDir) return;

    const fileName = cfgCurrentFilePath.split(/[/\\]/).pop();
    SystemLog(`Restore dialog opened for "${srv.name}"--file: ${fileName}`);

    const result = await window.api.invoke('list-backups', {
        backupDir: cfgBackupDir,
        serverType: srv.type,
        serverName: srv.name,
        fileName
    });

    const listEl  = document.getElementById('restore-backup-list');
    const emptyEl = document.getElementById('restore-backup-empty');
    listEl.innerHTML = '';

    if (!result.backups?.length) {
        emptyEl.style.display = 'block';
        listEl.style.display  = 'none';
    } else {
        emptyEl.style.display = 'none';
        listEl.style.display  = 'block';
        result.backups.forEach(backup => {
            const item = document.createElement('button');
            item.className = 'restore-backup-item';
            const ts = backup.name.match(/(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})\.bak$/);
            item.textContent = ts ? `${ts[1]}  ${ts[2]}:${ts[3]}:${ts[4]}` : backup.name;
            item.onclick = () => window.loadBackupIntoEditor(backup.path);
            listEl.appendChild(item);
        });
    }

    document.getElementById('restore-backup-modal').style.display = 'flex';
};

window.loadBackupIntoEditor = async (backupPath) => {
    console.log(`[RSM] loadBackupIntoEditor--path: "${backupPath}"`);
    const result = await window.api.invoke('read-config-file', backupPath);
    if (!result.success) {
        console.error(`[RSM] loadBackupIntoEditor--failed to read backup: ${result.error}`);
        SystemLog(`Backup load failed: ${result.error}`);
        alert(`Could not read backup: ${result.error}`);
        return;
    }
    SystemLog(`Backup loaded into editor--review and save to apply.`);
    const editor = document.getElementById('cfg-editor');
    editor.value = result.content;
    cfgIsDirty = true;
    updateCfgDirtyState();
    updateCfgLineNumbers();
    const statusEl = document.getElementById('cfg-save-status');
    statusEl.textContent = '↩ Backup loaded--review and Save to apply';
    statusEl.style.color = '#f59e0b';
    statusEl.classList.add('visible');
    document.getElementById('restore-backup-modal').style.display = 'none';
};

window.closeRestoreBackup = () => {
    document.getElementById('restore-backup-modal').style.display = 'none';
};


//        _    ____  ___   ____  _____ _____ _____ ___ _   _  ____ ____
//       / \  |  _ \|_ _| / ___|| ____|_   _|_   _|_ _| \ | |/ ___/ ___|
//      / _ \ | |_) || |  \___ \|  _|   | |   | |  | ||  \| | |  _\___ \
//     / ___ \|  __/ | |   ___) | |___  | |   | |  | || |\  | |_| |___) |
//    /_/   \_\_|   |___| |____/|_____| |_|   |_| |___|_| \_|\____|____/
//

let _apiConfig = { enabled: false, port: 3002, apiKey: '', lanAccess: false };

async function loadApiSettings() {
    console.log('[RSM] loadApiSettings--loading...');
    try {
        _apiConfig = await window.api.invoke('get-api-config');
        console.log('[RSM] loadApiSettings--loaded:', { enabled: _apiConfig.enabled, port: _apiConfig.port });
    } catch (error) {
        _apiConfig = { enabled: false, port: 3002, apiKey: '', lanAccess: false };
    }
    const enabledChk = document.getElementById('api-enabled-chk');
    const portInput  = document.getElementById('api-port-input');
    const keyDisplay = document.getElementById('api-key-display');
    const lanChk     = document.getElementById('api-lan-chk');
    if (enabledChk) enabledChk.checked   = !!_apiConfig.enabled;
    if (portInput)  portInput.value       = String(_apiConfig.port || 3002);
    if (keyDisplay) keyDisplay.value      = _apiConfig.apiKey || '(none--click Regenerate)';
    if (lanChk)     lanChk.checked        = !!_apiConfig.lanAccess;
    _updateApiBodyOpacity(_apiConfig.enabled);
}

function _updateApiBodyOpacity(enabled) {
    const body = document.getElementById('api-settings-body');
    if (body) {
        body.style.opacity       = enabled ? '1' : '0.5';
        body.style.pointerEvents = enabled ? '' : 'none';
    }
}

window.toggleApiEnabled = (enabled) => {
    console.log(`[RSM] toggleApiEnabled--enabled: ${enabled}`);
    _apiConfig.enabled = enabled;
    window.api.send('save-api-config', _apiConfig);
    _updateApiBodyOpacity(enabled);
    window.updateSystemLog(`Remote API ${enabled ? 'enabled on port ' + (_apiConfig.port || 3002) : 'disabled'}.`);
};

window.saveApiPort = () => {
    const input = document.getElementById('api-port-input');
    const port  = parseInt(input?.value) || 3002;
    console.log(`[RSM] saveApiPort--port: ${port}`);
    _apiConfig.port = port;
    window.api.send('save-api-config', _apiConfig);
    window.updateSystemLog(`API port set to ${port}.`);
};

// LAN access opt-in. Off = loopback only (127.0.0.1); on = bind 0.0.0.0 so other
// machines on the network (e.g. ArkenBot) can reach the API. Restarts the server.
window.toggleApiLanAccess = (lan) => {
    _apiConfig.lanAccess = !!lan;
    window.api.send('save-api-config', _apiConfig);
    window.updateSystemLog(
        lan ? 'Remote API exposed to the LAN (0.0.0.0). Ensure your firewall is configured.'
            : 'Remote API restricted to this machine (127.0.0.1).'
    );
};

window.copyApiKey = () => {
    const key = _apiConfig.apiKey;
    if (!key) return;
    navigator.clipboard.writeText(key).catch(() => {
        const el = document.getElementById('api-key-display');
        if (el) { el.select(); document.execCommand('copy'); }
    });
    window.updateSystemLog('API key copied to clipboard.');
};

window.regenerateApiKey = async () => {
    console.log('[RSM] regenerateApiKey--requesting...');
    const newConfig = await window.api.invoke('regenerate-api-key');
    console.log('[RSM] regenerateApiKey--done');
    _apiConfig = newConfig;
    const keyDisplay = document.getElementById('api-key-display');
    if (keyDisplay) keyDisplay.value = newConfig.apiKey;
    window.updateSystemLog('API key regenerated. Update your external tools with the new key.');
};


//       ____ ___ _____  _    ____  _____ _
//      / ___|_ _|_   _|/ \  |  _ \| ____| |
//     | |    | |  | | / _ \ | | | |  _| | |
//     | |___ | |  | |/ ___ \| |_| | |___| |___
//      \____|___| |_/_/   \_\____/|_____|_____|
//

let _citadelConfig = { enabled: false, hasToken: false };
let _citadelStatus = { status: 'disconnected', reason: '' };

const citadelField = id => document.getElementById(`citadel-${id}-input`);
const CITADEL_FIELDS = { portalUrl: 'url', citadelApiUrl: 'api-url', orgSlug: 'org', machSlug: 'mach' };

// Puts the saved settings on screen. The token itself never reaches the window.
function _showCitadelConfig(config) {
    _citadelConfig = config;
    for (const [key, id] of Object.entries(CITADEL_FIELDS)) {
        const input = citadelField(id);
        if (input) input.value = config[key] || '';
    }
    const token = citadelField('token');
    if (token) {
        token.value = '';
        token.placeholder = config.hasToken ? 'Saved. Type here only to replace it' : 'Not saved yet';
    }
    const badge = document.getElementById('citadel-badge');
    if (badge && (config.enabled || config.portalUrl)) badge.style.display = 'inline-block';
    const allowSettings = document.getElementById('citadel-allow-settings');
    if (allowSettings) allowSettings.checked = config.allowSettingsEdit === true;
    const allowServers = document.getElementById('citadel-allow-servers');
    if (allowServers) allowServers.checked = config.allowServerChanges === true;
    const allowUpkeep = document.getElementById('citadel-allow-upkeep');
    if (allowUpkeep) allowUpkeep.checked = config.allowUpkeepChanges === true;
    const allowHealth = document.getElementById('citadel-allow-health');
    if (allowHealth) allowHealth.checked = config.allowHealthReport === true;
    _applyCitadelStatus(_citadelStatus.status, _citadelStatus.reason);
}

async function loadCitadelSettings() {
    try {
        _showCitadelConfig(await window.api.invoke('get-citadel-config'));
        // Pull the current status too: the agent can connect before this script
        // starts listening, and that push would be missed.
        const current = await window.api.invoke('get-citadel-status');
        if (current) _applyCitadelStatus(current.status, current.reason);
    } catch (error) { /* main process not ready yet -- the next status push will catch up */ }
}

// Runs one settings change and shows what came of it.
async function _changeCitadel(channel, value, done) {
    const result = await window.api.invoke(channel, value);
    if (result.cancelled) return false;
    if (!result.success) {
        window.updateSystemLog(`Citadel Portal: ${result.error}`);
        const line = document.getElementById('citadel-status-text');
        if (line) { line.textContent = result.error; line.style.color = '#e6a817'; }
        return false;
    }
    _showCitadelConfig(result.config);
    window.updateSystemLog(done);
    return true;
}

window.connectWithCode = async () => {
    const input = citadelField('code');
    if (await _changeCitadel('citadel:connect-code', input.value, 'Citadel Portal connecting…')) input.value = '';
};

window.toggleCitadelLink = () => {
    const enabled = !_citadelConfig.enabled;
    return _changeCitadel('citadel:set-enabled', enabled, `Citadel Portal ${enabled ? 'connecting…' : 'disconnected.'}`);
};

window.setCitadelAllow = (permission, allowed, what) =>
    _changeCitadel('citadel:set-allow', { permission, allowed }, `Citadel ${allowed ? 'may now' : 'may no longer'} ${what}.`);

window.saveCitadelSettings = () => {
    const typed = { agentToken: citadelField('token').value };
    for (const [key, id] of Object.entries(CITADEL_FIELDS)) typed[key] = citadelField(id).value;
    return _changeCitadel('citadel:save-advanced', typed, 'Citadel Portal settings saved.');
};

function _citadelStatusLine(status, reason) {
    const { orgName, orgSlug, machineName, machSlug, enabled, hasToken } = _citadelConfig;
    if (status === 'connected') return `Connected to ${orgName || orgSlug} / ${machineName || machSlug}`;
    if (status === 'connecting') return 'Connecting…';
    if (reason === 'refused') return 'The portal refused this code. Make a new one in the portal.';
    if (reason === 'unknown-machine') return 'The portal does not know this organisation or machine. Make a new code.';
    if (reason === 'replaced') return 'Another Server Manager is using this machine. Trying again shortly.';
    if (reason === 'unreachable') return 'Cannot reach the portal. Trying again.';
    if (!enabled && hasToken) return 'Disconnected. Your settings are saved.';
    return 'Not connected';
}

// Shared by the initial pull (get-citadel-status, in loadCitadelSettings)
// and the live push listener below, so both paths render identically.
function _applyCitadelStatus(status, reason = '') {
    _citadelStatus = { status, reason };
    const badge      = document.getElementById('citadel-badge');
    const statusText = document.getElementById('citadel-status-text');
    const toggle     = document.getElementById('citadel-toggle-btn');

    if (badge) {
        badge.classList.remove('citadel-connecting', 'citadel-connected');
        if (status === 'connected') {
            badge.classList.add('citadel-connected');
            badge.title = 'Ronin Citadel Portal — Connected';
        } else if (status === 'connecting') {
            badge.classList.add('citadel-connecting');
            badge.title = 'Ronin Citadel Portal — Connecting…';
        } else {
            badge.title = 'Ronin Citadel Portal — Disconnected (click to configure)';
        }
    }

    if (statusText) {
        statusText.textContent = _citadelStatusLine(status, reason);
        statusText.style.color = status === 'connected' ? 'var(--success)' : status === 'connecting' ? '#e6a817' : 'var(--dim)';
    }
    if (toggle) {
        toggle.style.display = _citadelConfig.hasToken ? 'inline-block' : 'none';
        toggle.textContent = _citadelConfig.enabled ? 'Disconnect' : 'Connect';
    }
}

// IPC listener: main.js → renderer whenever connection state changes
window.api.receive('citadel-status', (status, reason) => _applyCitadelStatus(status, reason));

// Badge click → open settings view
document.addEventListener('DOMContentLoaded', () => {
    const badge = document.getElementById('citadel-badge');
    if (badge) badge.addEventListener('click', () => showView('settings'));
});


//      ____  __   ____  _____ _______  __  _     ___   ____
//     / ___| \ \ / / /_|_   _| ____| \/ / | |   / _ \ / ___|
//     \___ \  \ V /  ___|| | |  _|  /  /  | |  | | | | |  _
//      ___) |  | |  |___ | | | |___/  \   | |__| |_| | |_| |
//     |____/   |_|      \|_| |_____/_/\_\ |_____\___/ \____|
//

window.updateSystemLog = (msg) => {
    const homeConsole = document.getElementById('system-console');
    if (!homeConsole) return;

    const time = new Date().toLocaleTimeString([], { hour12: false });

    const logEntry = document.createElement('div');
    logEntry.style.cssText = "text-align: left; margin-bottom: 2px; width: 100%;";
    logEntry.innerHTML = `
        <span style="color: var(--dim);">[${time}]</span>
        <span style="color: var(--accent);">[System/INFO]:</span>
        <span>${escapeHtml(msg)}</span>`;

    homeConsole.appendChild(logEntry);
    homeConsole.scrollTop = homeConsole.scrollHeight;

    if (homeConsole.childNodes.length > 500) {
        homeConsole.removeChild(homeConsole.firstChild);
    }
};

// Wire up the console command input field
document.addEventListener('DOMContentLoaded', () => {
    const consoleInput = document.getElementById('console-input');
    if (consoleInput) {
        consoleInput.addEventListener('keydown', (event) => {
            if (event.key === 'Enter') {
                window.sendConsoleCommand(event);
            }
        });
    }
});

// Wire up config editor: line numbers, dirty tracking, Ctrl+S, cursor pos, Esc, scroll sync
document.addEventListener('DOMContentLoaded', () => {
    const editor = document.getElementById('cfg-editor');
    const lineNumbers = document.getElementById('cfg-line-numbers');
    if (!editor || !lineNumbers) return;

    editor.addEventListener('input', () => {
        updateCfgLineNumbers();
        if (!cfgIsDirty) {
            cfgIsDirty = true;
            updateCfgDirtyState();
        }
    });
    editor.addEventListener('scroll', () => {
        lineNumbers.scrollTop = editor.scrollTop;
    });
    editor.addEventListener('keydown', (event) => {
        if (event.ctrlKey && event.key === 's') {
            event.preventDefault();
            window.saveConfigFile();
        }
    });
    editor.addEventListener('click', updateCfgCursorPos);
    editor.addEventListener('keyup', updateCfgCursorPos);

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
            const restoreModal = document.getElementById('restore-backup-modal');
            if (restoreModal && restoreModal.style.display === 'flex') { window.closeRestoreBackup(); return; }
            const modal = document.getElementById('config-modal');
            if (modal && modal.style.display === 'flex') window.closeConfigEditor();
        }
    });
});


//      __        _____ _____    _    ____  ____
//      \ \      / /_ _|__  /   / \  |  _ \|  _ \
//       \ \ /\ / / | |  / /   / _ \ | |_) | | | |
//        \ V  V /  | | / /_  / ___ \|  _ <| |_| |
//         \_/\_/  |___/____\/_/   \_\_| \_\____/
//
//  Unified add-server wizard (Install New + Add Existing share the same modal)
// ─────────────────────────────────────────────────────────────────────────────

let wizardInstallMode  = false;   // true = Install New, false = Add Existing
let wizardSelectedSlug = null;
let wizardInstallRoot  = '';
let wizardInstallDir   = null;    // set after install or after browsing existing folder
let wizardStep4Data    = null;    // { configFiles, gameSlug, serverName }
let wizardInstalling   = false;

// Install progress callbacks -- registered once here, set per-install below to avoid listener accumulation
let _wizLogCb      = null;
let _wizPhaseCb    = null;
let _wizProgressCb = null;
window.api.receive('forge:log',      (...callbackArguments) => _wizLogCb      && _wizLogCb(...callbackArguments));
window.api.receive('forge:phase',    (...callbackArguments) => _wizPhaseCb    && _wizPhaseCb(...callbackArguments));
window.api.receive('forge:progress', (...callbackArguments) => _wizProgressCb && _wizProgressCb(...callbackArguments));

// ── Init ─────────────────────────────────────────────────────────────────────

(async () => {
    wizardInstallRoot = localStorage.getItem('forge-install-root')
        || await window.api.invoke('forge:get-install-root')
        || '';
    const el = document.getElementById('install-folder-input');
    if (el) el.value = wizardInstallRoot;
})();

// ── Settings panel browse button ─────────────────────────────────────────────

window.browseInstallFolder = async () => {
    const selected = await window.api.invoke('select-folder');
    if (!selected) return;
    wizardInstallRoot = selected;
    localStorage.setItem('forge-install-root', wizardInstallRoot);
    const el = document.getElementById('install-folder-input');
    if (el) el.value = wizardInstallRoot;
};

// ── showWizardStep -- handles all steps 0/1/2/2a/2b/3/4 ─────────────────────

window.showWizardStep = (step) => {
    const all = ['0','1','2','2a','2b','3','4','q'];
    for (const stepId of all) {
        const el = document.getElementById(`wizard-step-${stepId}`);
        if (el) el.style.display = 'none';
    }
    const target = document.getElementById(`wizard-step-${step}`);
    if (target) target.style.display = 'block';
};

// ── Step 0: method choice ────────────────────────────────────────────────────

window.selectAddMethod = async (method) => {
    wizardInstallMode  = (method === 'install');
    wizardSelectedSlug = null;
    wizardInstallDir   = null;

    const games = await window.api.invoke('forge:get-games', { mode: wizardInstallMode ? 'install' : 'existing' });
    renderWizardGameGrid(games);

    const titleEl    = document.getElementById('wizard-step1-title');
    const subtitleEl = document.getElementById('wizard-step1-subtitle');
    const customEl   = document.getElementById('wizard-step1-custom');

    if (titleEl)    titleEl.textContent    = wizardInstallMode ? 'Select Game to Install' : 'Select Game Type';
    if (subtitleEl) subtitleEl.textContent = wizardInstallMode
        ? 'RSM will download and install the server files automatically using SteamCMD.'
        : 'Select the game type that matches your existing server installation.';
    if (customEl)   customEl.style.display = wizardInstallMode ? 'none' : 'block';

    window.showWizardStep(1);
};

// ── Step 1: game picker ───────────────────────────────────────────────────────

function renderWizardGameGrid (games) {
    const grid = document.getElementById('wizard-game-grid');
    if (!grid) return;
    grid.innerHTML = '';
    for (const game of games) {
        const card = document.createElement('div');
        card.className = 'wizard-game-card';
        const icon = game.icon && game.icon.includes('/')
            ? `<img src="${game.icon}" class="wizard-game-icon-img">`
            : `<span class="wizard-game-icon">${game.icon || '🎮'}</span>`;
        card.innerHTML = `${icon}<span class="wizard-game-name">${escapeHtml(game.displayName)}</span>`;
        card.onclick = () => window.selectWizardGame(game.slug);
        grid.appendChild(card);
    }
}

// Today's install screen, which "More settings" also leads to.
function showInstallScreen (slug, serverName) {
    const nameEl = document.getElementById('step2a-server-name');
    if (nameEl) nameEl.value = serverName;
    window.updateStep2aPath();
    const titleEl = document.getElementById('wizard-2a-title');
    if (titleEl) titleEl.textContent = `Install: ${ServerTypeRegistry[slug]?.meta.displayName || slug}`;
    document.getElementById('step2a-begin-btn').disabled = false;
    window.showWizardStep('2a');
}

window.quickSetupBack = quickSetupBack;
window.quickSetupMoreSettings = quickSetupMoreSettings;
window.runQuickSetup = () => runQuickSetup((created) => {
    window.closeModal();
    selectServer(created.entry.id);
});

window.selectWizardGame = (slug) => {
    wizardSelectedSlug = slug;
    if (wizardInstallMode && ServerTypeRegistry[slug]?.quickSetup) {
        openQuickSetup({ slug, mode: 'install', onMoreSettings: (name) => showInstallScreen(slug, name) });
    } else if (wizardInstallMode) {
        showInstallScreen(slug, '');
    } else {
        document.getElementById('step2b-server-name').value = '';
        document.getElementById('step2b-folder-path').value = '';
        document.getElementById('step2b-exe-path').value    = '';
        window.showWizardStep('2b');
    }
};

// ── Step 2a: install mode ─────────────────────────────────────────────────────

window.updateStep2aPath = () => {
    const name = (document.getElementById('step2a-server-name') || {}).value || '';
    const safe = name.trim().replace(/\s+/g, '-') || 'My-Server';
    const pathEl = document.getElementById('step2a-install-path');
    if (pathEl) pathEl.value = wizardInstallRoot ? `${wizardInstallRoot}\\${safe}` : '';
};

window.browseStep2aRoot = async () => {
    const selected = await window.api.invoke('select-folder');
    if (!selected) return;
    wizardInstallRoot = selected;
    localStorage.setItem('forge-install-root', wizardInstallRoot);
    const settingsEl = document.getElementById('install-folder-input');
    if (settingsEl) settingsEl.value = wizardInstallRoot;
    window.updateStep2aPath();
};

window.beginWizardInstall = async () => {
    const serverName = (document.getElementById('step2a-server-name') || {}).value.trim();
    if (!serverName) { alert('Enter a server name.'); return; }

    wizardInstalling = true;
    document.getElementById('step2a-begin-btn').disabled = true;

    const logEl  = document.getElementById('wizard-log');
    const errEl  = document.getElementById('wizard-install-error');
    const fillEl = document.getElementById('wizard-progress-fill');
    const lblEl  = document.getElementById('wizard-progress-label');

    if (logEl)  logEl.innerHTML = '';
    if (errEl)  errEl.style.display = 'none';
    if (fillEl) fillEl.style.width = '0%';
    if (lblEl)  lblEl.textContent = '0%';

    const stepper = document.getElementById('wizard-stepper');
    const progBar = document.getElementById('wizard-progress-bar-wrap');
    if (stepper) stepper.querySelectorAll('.forge-step').forEach(stepElement => {
        stepElement.classList.remove('forge-step-active', 'forge-step-done');
    });
    window.showWizardStep(3);
    document.getElementById('wizard-3-cancel-btn').disabled = true;

    // Wire module-level callbacks (registered once at load -- avoids listener accumulation)
    _wizLogCb = (line) => {
        if (!logEl) return;
        const logLine = document.createElement('div');
        logLine.textContent = line;
        logEl.appendChild(logLine);
        logEl.scrollTop = logEl.scrollHeight;
    };
    _wizPhaseCb = (phase) => {
        const steps = { validate: 0, install: 1, done: 2 };
        const cur = steps[phase] ?? -1;
        ['wiz-step-validate','wiz-step-install','wiz-step-done'].forEach((id, index) => {
            const el = document.getElementById(id);
            if (!el) return;
            el.classList.remove('forge-step-active', 'forge-step-done');
            if (index < cur)        el.classList.add('forge-step-done');
            else if (index === cur) el.classList.add('forge-step-active');
        });
        if (phase === 'install' && progBar) progBar.style.display = 'flex';
    };
    _wizProgressCb = (prog) => {
        const pct = typeof prog.percent === 'number' ? prog.percent.toFixed(1) : 0;
        if (fillEl) fillEl.style.width = `${pct}%`;
        if (lblEl)  lblEl.textContent  = `${pct}%`;
    };

    const result = await window.api.invoke('forge:install', {
        gameSlug:    wizardSelectedSlug,
        serverName,
        installRoot: wizardInstallRoot,
    });

    // Clear callbacks so stale events after install don't update a different wizard session
    _wizLogCb = _wizPhaseCb = _wizProgressCb = null;

    wizardInstalling = false;
    document.getElementById('wizard-3-cancel-btn').disabled = false;

    if (!result.success) {
        if (errEl) { errEl.textContent = `Install failed: ${result.error}`; errEl.style.display = 'block'; }
        return;
    }

    wizardInstallDir = result.installDir;
    await loadStep4(wizardSelectedSlug, result.installDir, serverName);
};

// ── Step 2b: existing mode ────────────────────────────────────────────────────

window.browseExistingFolder = async () => {
    const selected = await window.api.invoke('select-folder');
    if (!selected) return;
    const pathEl = document.getElementById('step2b-folder-path');
    if (pathEl) pathEl.value = selected;
};

window.browseStep2bExe = async () => {
    const selected = await window.api.invoke('open-dialog');
    if (selected) document.getElementById('step2b-exe-path').value = selected;
};

window.proceedStep2b = async () => {
    const serverName = (document.getElementById('step2b-server-name') || {}).value.trim();
    const folder     = (document.getElementById('step2b-folder-path') || {}).value.trim();
    if (!serverName) { alert('Enter a server name.'); return; }
    if (!folder)     { alert('Browse to your server folder.'); return; }
    wizardInstallDir = folder;
    const slug = wizardSelectedSlug;
    const quick = ServerTypeRegistry[slug]?.quickSetup;
    if (quick && !quick.installOnly) {
        await openQuickSetup({
            slug, mode: 'existing', installDir: folder, name: serverName,
            exePath: document.getElementById('step2b-exe-path')?.value.trim() || '',
            onMoreSettings: (name) => loadStep4(slug, folder, name || serverName),
        });
        return;
    }
    await loadStep4(slug, folder, serverName);
};

// ── Step 4: config editor + launch args + firewall ports ─────────────────────

async function loadStep4 (gameSlug, installDir, serverName) {
    const titleEl = document.getElementById('wizard-4-title');
    const lblEl   = document.getElementById('wizard-4-game-label');
    if (titleEl) titleEl.textContent = serverName;

    const parsed = await window.api.invoke('forge:parse-config', { gameSlug, installDir });
    if (!parsed || !parsed.success) {
        console.warn('[Wizard] forge:parse-config failed:', parsed && parsed.error);
    }

    const configFiles   = (parsed && parsed.configFiles)  || [];
    const defaultArgs   = (parsed && parsed.defaults && parsed.defaults.args)          || '';
    const defaultPorts  = (parsed && parsed.defaults && parsed.defaults.firewallPorts) || [];
    const parsedArgs    = (parsed && parsed.parsed  && parsed.parsed.args)             || '';
    const parsedPort    = (parsed && parsed.parsed  && parsed.parsed.apiPort)          || '';
    const parsedPass    = (parsed && parsed.parsed  && parsed.parsed.apiPass)          || '';
    const parsedLogPath = (parsed && parsed.parsed  && parsed.parsed.logPath)          || '';

    // Log path / RCON port / RCON password -- shown per-game via the same
    // config.blocks declaration the legacy Edit Launch Settings modal already
    // uses (selectServerType), so both modals stay consistent. Pre-filled from
    // parseForRsm's auto-detection when available, else the game's own
    // defaults (e.g. a placeholder log path pattern).
    const gameConfig = ServerTypeRegistry[gameSlug] || {};
    const blocks     = gameConfig.blocks || {};

    const logBlock  = document.getElementById('step4-log-block');
    const logInput  = document.getElementById('step4-log-path');
    if (logBlock) logBlock.style.display = blocks.log || 'none';
    if (logInput) logInput.value = parsedLogPath || gameConfig.defaults?.logPath || '';

    const portBlock = document.getElementById('step4-port-block');
    const portLabel = document.getElementById('step4-port-label');
    const portInput = document.getElementById('step4-port-id');
    if (portBlock) portBlock.style.display = blocks.port || 'none';
    if (portLabel) portLabel.textContent = (gameConfig.defaults?.portId || 'PORT').toUpperCase();
    if (portInput) portInput.value = parsedPort || '';

    const portPassBlock = document.getElementById('step4-portpass-block');
    const portPassLabel = document.getElementById('step4-portpass-label');
    const portPassInput = document.getElementById('step4-port-pass');
    if (portPassBlock) portPassBlock.style.display = blocks.portPass || 'none';
    if (portPassLabel) portPassLabel.textContent = (gameConfig.defaults?.portPass || 'PASSWORD').toUpperCase();
    if (portPassInput) portPassInput.value = parsedPass || '';

    if (lblEl) lblEl.textContent = gameConfig.meta?.displayName || gameSlug || '';

    // Store for register step
    wizardStep4Data = { gameSlug, installDir, serverName, configFiles };

    // Config tabs
    const cfgSection = document.getElementById('step4-configs-section');
    const noConfigs  = document.getElementById('step4-no-configs');
    const tabsEl     = document.getElementById('step4-cfg-tabs');
    const editorEl   = document.getElementById('step4-cfg-editor');
    const pathLbl    = document.getElementById('step4-cfg-path');

    if (configFiles.length > 0) {
        if (cfgSection) cfgSection.style.display = 'block';
        if (noConfigs)  noConfigs.style.display  = 'none';
        tabsEl.innerHTML = '';
        configFiles.forEach((cf, index) => {
            const btn = document.createElement('button');
            btn.className = 'cfg-tab' + (index === 0 ? ' cfg-tab-active' : '');
            btn.textContent = cf.label;
            btn.onclick = () => {
                editorEl.value = cf.content || '';
                if (pathLbl) pathLbl.textContent = cf.filePath;
                tabsEl.querySelectorAll('.cfg-tab').forEach((tab, ti) => tab.classList.toggle('cfg-tab-active', ti === index));
                // Keep content in sync when switching tabs
                configFiles[index].content = editorEl.value;
            };
            tabsEl.appendChild(btn);
        });
        editorEl.value = configFiles[0].content || '';
        // Track edits back into configFiles array so saves work
        editorEl.oninput = () => {
            const activeIdx = [...tabsEl.querySelectorAll('.cfg-tab')].findIndex(tab => tab.classList.contains('cfg-tab-active'));
            if (activeIdx >= 0) configFiles[activeIdx].content = editorEl.value;
        };
        if (pathLbl) pathLbl.textContent = configFiles[0].filePath;
    } else {
        if (cfgSection) cfgSection.style.display = 'none';
        if (noConfigs)  noConfigs.style.display  = 'block';
    }

    // Launch args (prefer parsed from actual config, fall back to game defaults)
    const argsEl = document.getElementById('step4-launch-args');
    if (argsEl) argsEl.value = parsedArgs || defaultArgs;

    // External exe block (Java games etc.)
    const exeBlock = document.getElementById('step4-exe-block');
    const exeLabel = document.getElementById('step4-exe-label');
    // If the 2b flow already has an exe path, pre-fill it
    const existingExe = (document.getElementById('step2b-exe-path') || {}).value || '';
    const exePathEl = document.getElementById('step4-exe-path');
    if (exePathEl) exePathEl.value = existingExe;
    // Also offer Browse when the expected executable is not in the folder.
    if (exeBlock) exeBlock.style.display = (existingExe || !parsed?.exeExists) ? 'block' : 'none';

    // Firewall ports
    const fwBlock = document.getElementById('step4-fw-ports-block');
    const fwRows  = document.getElementById('step4-fw-ports-rows');
    if (defaultPorts.length > 0 && fwRows) {
        if (fwBlock) fwBlock.style.display = 'block';
        fwRows.innerHTML = '';
        for (const port of defaultPorts) {
            const row = document.createElement('div');
            row.className = 'wizard-fw-row';
            row.dataset.portId = port.id;
            row.innerHTML =
                `<span class="wizard-fw-label">${port.label}</span>` +
                `<input type="number" class="wizard-fw-input" value="${port.default}" min="1" max="65535">` +
                `<span class="wizard-fw-proto">${[port.tcp && 'TCP', port.udp && 'UDP'].filter(Boolean).join('/')}</span>`;
            fwRows.appendChild(row);
        }
    } else {
        if (fwBlock) fwBlock.style.display = 'none';
    }

    window.showWizardStep(4);
}

window.browseStep4Exe = async () => {
    const selected = await window.api.invoke('open-dialog');
    if (selected) document.getElementById('step4-exe-path').value = selected;
};

window.browseStep4LogFolder = async () => {
    const selected = await window.api.invoke('select-folder');
    if (selected) document.getElementById('step4-log-path').value = selected;
};

// Save edited config files before registering
async function saveStep4Configs () {
    if (!wizardStep4Data) return;
    const editorEl = document.getElementById('step4-cfg-editor');
    const tabsEl   = document.getElementById('step4-cfg-tabs');
    if (!editorEl || !tabsEl) return;
    // Flush current tab content back into data array
    const activeIdx = [...tabsEl.querySelectorAll('.cfg-tab')].findIndex(tab => tab.classList.contains('cfg-tab-active'));
    if (activeIdx >= 0 && wizardStep4Data.configFiles[activeIdx]) {
        wizardStep4Data.configFiles[activeIdx].content = editorEl.value;
    }
    // Write each file
    for (const cf of wizardStep4Data.configFiles) {
        // An empty entry is a file the server has not generated yet; writing
        // it would leave a blank config behind.
        if (cf.filePath && cf.content) {
            const outcome = await window.api.invoke('write-config-file', { filePath: cf.filePath, content: cf.content, backupDir: null });
            if (!outcome.success) SystemLog(`[RSM-WARN] Could not save ${cf.label}: ${outcome.error}`);
        }
    }
}

window.registerWizardServer = async () => {
    if (!wizardStep4Data) return;
    const { gameSlug, installDir, serverName } = wizardStep4Data;

    await saveStep4Configs();

    const launchArgs      = (document.getElementById('step4-launch-args') || {}).value || '';
    const exePath         = (document.getElementById('step4-exe-path')    || {}).value || null;
    const apiPort         = (document.getElementById('step4-port-id')     || {}).value || '';
    const apiPass         = (document.getElementById('step4-port-pass')   || {}).value || '';
    const logPath         = (document.getElementById('step4-log-path')    || {}).value || '';
    const fwRows          = document.querySelectorAll('#step4-fw-ports-rows .wizard-fw-row');
    const userFirewallPorts = [...fwRows].map(row => ({
        id:      row.dataset.portId,
        label:   row.querySelector('.wizard-fw-label') && row.querySelector('.wizard-fw-label').textContent,
        default: parseInt(row.querySelector('.wizard-fw-input').value, 10),
    }));

    document.getElementById('step4-add-btn').disabled = true;
    document.getElementById('step4-add-btn').textContent = 'Adding...';

    const result = await window.api.invoke('forge:register', {
        gameSlug,
        installDir,
        serverName,
        exePath:         exePath || null,
        launchArgs,
        apiPort,
        apiPass,
        logPath,
        userFirewallPorts: userFirewallPorts.length ? userFirewallPorts : null,
    });

    document.getElementById('step4-add-btn').disabled = false;
    document.getElementById('step4-add-btn').textContent = 'Add to RSM';

    if (!result.success) {
        alert(`Failed to add server: ${result.error}`);
        return;
    }

    closeModal();
    SystemLog(`Server "${serverName}" added to RSM.`);
    window.showView('home');
};
