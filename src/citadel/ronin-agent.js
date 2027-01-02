'use strict';

// Ronin Citadel Agent — maintains an outbound WSS tunnel to the portal gateway.
// Wired into RSM the same way api-server.js is: call init() with injected deps,
// then start() / stop() to connect / disconnect.

const crypto = require('crypto');
const { mask, unfinishedLength } = require('../system/secret-mask');
const { commandProblem } = require('../servers/command-limits');
const fs     = require('fs');

// ── Injected dependencies ──────────────────────────────────────────────────
let _getManagedServers;
let _getServerListState;
let _getActiveProcesses;
let _getServerStats;
let _getOverview = null;
let _remoteSettings = null;
let _getHistory = null;
let _portalServers = null;
let _portalFiles = null;
let _health          = null;
let _supportLog      = null;
let _serverChecks    = null;
let _getAnnounceFacts = () => ({});
let _portalUpkeep = null;
let _players = null;
let _usage = null;
let _startBackup = null;
let _killServer = null;
let _commandBlocked = null;
let _serverEvents = null;
let _setAutoRestart = null;
let _getMainWindow;
let _ipcMain;
let _getAppVersion;
let _app;
// Firewall helpers (shared with api-server.js) — used by the portal firewall relay.
let _getFirewallRules;
let _addFirewallRule;
let _removeFirewallRule;
let _toggleFirewallRule;

// ── Runtime state ──────────────────────────────────────────────────────────
let _ws          = null;
let _portalUrl   = '';
let _agentToken  = '';
let _orgSlug     = '';
let _machSlug    = '';
let _retryDelay  = 1000;
let _retryTimer  = null;
let _pingTimer   = null;
let _stopping    = false;
let _status      = 'disconnected'; // 'disconnected' | 'connecting' | 'connected'
let _reason = ''; // why the link is down

const MAX_RETRY  = 60_000;
// The portal gives up on a command after 15 s, so answer before that.
const COMMAND_RESULT_WAIT = 10_000;

// The gateway closes a frame over 1 MiB, which drops the whole tunnel. These
// character limits stay well under that even after JSON escaping.
const MAX_CONSOLE_CHARACTERS = 32 * 1024;
const MAX_LOG_CHARACTERS     = 48 * 1024;
const HELD_OUTPUT_MILLISECONDS = 300;
const _heldOutput    = new Map(); // serverId -> { text, timer }
const _reportedShort = new Set();
let _getServerSecrets = null;
let _report = () => {};
const MAX_FRAME_BYTES        = 1024 * 1024;

// Close codes from the portal gateway that retrying cannot fix.
const PERMANENT_CLOSE_CODES = {
    4001: 'the portal rejected the agent token. Make a new connection code in the portal and paste it in Settings.',
    4004: 'the portal does not know this organisation and machine. Make a new connection code in the portal and paste it in Settings.',
};
const REPLACED_CLOSE_CODE = 4000;
// Short names for the settings screen.
const HEALTH_OFF_MESSAGE = 'PC health for Citadel is turned off on this computer. Turn it on in Server Manager, in the Ronin Citadel Portal settings.';
const NOTHING_PRINTED = 'Nothing was printed in the last 24 hours.';
const NOTHING_WHILE_RUNNING = 'Nothing recorded. If this server was already running when Server Manager started, restart it to record its console.';
const REFUSAL_CODES = {
    'Server not found': 'not_found',
    'Server is not running': 'server_not_running',
    'Server is not running yet': 'server_not_running',
    'Server is already Offline': 'server_not_running',
};
const CLOSE_REASONS = { 4000: 'replaced', 4001: 'refused', 4004: 'unknown-machine' };
const SERVER_LIST_ERROR_MESSAGE = 'Ronin Server Manager could not read its server list on this machine.';

// ── Public interface ───────────────────────────────────────────────────────

function init(deps) {
    _getManagedServers  = deps.getManagedServers;
    _getServerSecrets   = deps.getServerSecrets || null;
    _report             = deps.report || (() => {});
    _getServerListState = deps.getServerListState || (() => 'ok');
    _getActiveProcesses = deps.getActiveProcesses;
    _getServerStats     = deps.getServerStats;
    _getOverview        = deps.getOverview || null;
    _remoteSettings     = deps.remoteSettings || null;
    _getHistory         = deps.getHistory || null;
    _portalServers      = deps.portalServers || null;
    _portalFiles        = deps.portalFiles || null;
    _portalUpkeep       = deps.portalUpkeep || null;
    _health             = deps.health || null;
    _supportLog         = deps.supportLog || null;
    _serverChecks       = deps.serverChecks || null;
    _getAnnounceFacts   = deps.getAnnounceFacts || (() => ({}));
    _players            = deps.players || null;
    _usage              = deps.usage || null;
    _startBackup        = deps.startBackup || null;
    _killServer         = deps.killServer || null;
    _commandBlocked     = deps.commandBlocked || null;
    _serverEvents       = deps.serverEvents || null;
    _setAutoRestart     = deps.setAutoRestart || null;
    _getMainWindow      = deps.getMainWindow;
    _ipcMain            = deps.ipcMain;
    _getAppVersion      = deps.getAppVersion || (() => '?');
    _app                = deps.app;
    // Optional firewall helpers — when absent, the firewall relay returns a clear error.
    _getFirewallRules   = deps.getFirewallRules    || null;
    _addFirewallRule    = deps.addFirewallRule      || null;
    _removeFirewallRule = deps.removeFirewallRule   || null;
    _toggleFirewallRule = deps.toggleFirewallRule   || null;
}

function start(portalUrl, agentToken, citadelApiUrl, orgSlug, machSlug) {
    _stopping    = false;
    // A pending reconnect timer from the previous configuration would fire a
    // second _connect() alongside the one below.
    _clearTimers();
    _portalUrl   = _withScheme(portalUrl);
    _agentToken  = (agentToken || '').trim();
    _orgSlug     = (orgSlug    || '').trim();
    _machSlug    = (machSlug   || '').trim();
    // Game-library REST calls use citadelApiUrl when provided, else the portal URL.
    setApiBase(citadelApiUrl || _portalUrl);

    const problem = _settingsProblem();
    if (problem) {
        // Retire a socket left from the previous settings.
        stop();
        console.warn(`[Citadel] Cannot start: ${problem}`);
        _tellUser(`[RSM-ERR] Citadel Portal: ${problem}`);
        return;
    }

    _stopping = false;
    _connect();
}

// People type "portal.example.com"; that means the secure address.
function _withScheme(url) {
    const text = String(url || '').trim();
    return text && !text.includes('://') ? `https://${text}` : text;
}

// What stops these settings from ever connecting, in words the user can act on.
function _settingsProblem() {
    if (!_portalUrl || !_agentToken || !_orgSlug || !_machSlug) {
        return 'fill in the portal address, agent token, organisation and machine names in Settings.';
    }
    try { new URL(_portalUrl); } catch { return 'the portal address is not a valid web address.'; }
    if (!_isSecureOrLoopback(_portalUrl)) return 'the portal address must start with https:// (plain http is only allowed for this computer).';
    // A token pasted across two lines cannot be sent as a header.
    if (!/^[\x21-\x7E]+$/.test(_agentToken)) return 'the agent token has a space or line break in it. Copy it again from the portal.';
    return null;
}

function stop() {
    _stopping = true;
    _clearTimers();
    if (_ws) {
        try { _ws.close(1000, 'RSM shutdown'); } catch {}
        _ws = null;
    }
    _setStatus('disconnected');
}

function isConnected() {
    return _status === 'connected';
}

// Lets the renderer pull the current status on demand -- covers the case
// where it registers its 'citadel-status' listener after _connect() has
// already pushed one or more status changes (the agent starts synchronously
// in app.whenReady(), well before the renderer's script has finished loading
// and attached its IPC listener, so early pushes are simply missed).
function getStatus() {
    return _status;
}

// Why the link is down: a CLOSE_REASONS name, 'unreachable', or ''.
function getStatusReason() {
    return _reason;
}

// Called by main.js whenever a server's status changes (Online / Offline).
// Pushes the update to the portal immediately if connected.
function notifyStatusChange(serverId, status, pid) {
    _send({ type: 'status_update', serverId, status, pid: pid || null });
}

// Called by main.js on every perf tick so the portal gets live CPU/RAM.
function notifyPerfUpdate(serverId, cpu, ramMB) {
    _send({ type: 'perf_update', serverId, cpu, ramMB });
}

// Called by main.js for each line of server console output so the portal's SSE
// console panel can stream it live. No-op when disconnected.
function notifyConsoleOutput(serverId, line) {
    if (!_ws || _ws.readyState !== _ws.OPEN) return;
    const secrets = _secretsFor(serverId);
    const earlier = _heldOutput.get(serverId);
    if (earlier) { clearTimeout(earlier.timer); _heldOutput.delete(serverId); }
    let text = mask((earlier ? earlier.text : '') + String(line), secrets);
    // Output arrives in pieces: keep back an ending that may be half a password.
    const unfinished = unfinishedLength(text, secrets);
    if (unfinished) {
        const held = text.slice(-unfinished);
        const timer = setTimeout(() => { _heldOutput.delete(serverId); _sendConsoleText(serverId, held); }, HELD_OUTPUT_MILLISECONDS);
        _heldOutput.set(serverId, { text: held, timer });
        text = text.slice(0, -unfinished);
    }
    if (text) _sendConsoleText(serverId, text);
}

// Cut to size only after masking, so no password is ever cut in half.
function _sendConsoleText(serverId, text) {
    _send({ type: 'console_output', serverId, line: text.slice(-MAX_CONSOLE_CHARACTERS) });
}

// The passwords to hide for a server. Ones too short to hide are named once.
function _secretsFor(serverId) {
    const server = _getManagedServers().find(managedServer => managedServer.id === serverId);
    if (!server || !_getServerSecrets) return [];
    const { secrets, skipped } = _getServerSecrets(server);
    for (const name of skipped) {
        const notice = `[RSM-WARN] "${server.name}": ${name} is too short to hide in text sent to Citadel (use 4 characters or more).`;
        if (!_reportedShort.has(notice)) { _reportedShort.add(notice); _report(notice); }
    }
    return secrets;
}

// Sent on connect and whenever the list changes. The portal removes servers a
// message does not name only when listOk says the list is confirmed; 'error' and
// 'unconfirmed' states keep every record there.
function announce() {
    const listState = _getServerListState();
    const message = { type: 'announce', version: _getAppVersion(), ..._getAnnounceFacts() };
    if (listState === 'error') {
        // Fixed text: the local reason names file paths, which stay on this machine.
        message.listError = SERVER_LIST_ERROR_MESSAGE;
    } else {
        message.servers = _getManagedServers().map(_formatServer);
        if (listState === 'ok') message.listOk = true;
    }
    _send(message);
}

// ── Connection logic ───────────────────────────────────────────────────────

// The agent token is a bearer credential sent on every handshake and every
// game-library request, so it must never travel in cleartext. Plain http/ws is
// only tolerated for a loopback portal (local development).
function _isSecureOrLoopback(urlText) {
    let parsedUrl;
    try { parsedUrl = new URL(urlText); } catch { return false; }
    if (parsedUrl.protocol === 'https:' || parsedUrl.protocol === 'wss:') return true;
    const hostname = parsedUrl.hostname.replace(/^\[|\]$/g, '');
    const isLoopback = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
    return isLoopback && (parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'ws:');
}

function _connect() {
    if (_stopping) return;

    // Resolve the WSS URL: normalise http(s):// → ws(s)://
    // The gateway only accepts /{orgSlug}/machines/{machSlug} — any other path is
    // rejected with 4004 Invalid connection path.
    const base  = _portalUrl.replace(/^http/, 'ws').replace(/\/+$/, '');
    const wsUrl = `${base}/${encodeURIComponent(_orgSlug)}/machines/${encodeURIComponent(_machSlug)}`;

    _setStatus('connecting');
    console.log(`[Citadel] Connecting to ${wsUrl}…`);

    let WebSocket;
    try {
        WebSocket = require('ws');
    } catch {
        console.error('[Citadel] ws package not installed — run npm install in the RSM directory');
        _setStatus('disconnected');
        return;
    }

    // start() can be called again while a socket is live (settings re-saved).
    // Retire the old one first; otherwise both sockets exist, the gateway
    // displaces one, and its close event would tear down the survivor.
    if (_ws) {
        const previousSocket = _ws;
        _ws = null;
        _clearTimers();
        previousSocket.removeAllListeners();
        previousSocket.on('error', () => {});
        try { previousSocket.close(1000, 'Reconfigured'); } catch {}
    }

    const ws = new WebSocket(wsUrl, {
        headers: { Authorization: `Bearer ${_agentToken}` },
        handshakeTimeout: 10_000,
    });

    _ws = ws;

    ws.on('open', () => {
        console.log('[Citadel] Connected to portal');
        _serverEvents?.connect((alert) => {
            if (ws !== _ws || ws.readyState !== ws.OPEN) return false;
            _send({ type: 'server_event', ...alert });
            return true;
        });
        _setStatus('connected');

        // Announce ourselves with the current server list
        announce();

        // The gateway pings us too, but a half-open link only shows up when WE
        // stop hearing back: terminate after one unanswered ping so the close
        // handler can reconnect instead of sitting "connected" forever.
        let awaitingPong = false;
        ws.on('pong', () => { awaitingPong = false; });
        _pingTimer = setInterval(() => {
            if (ws.readyState !== ws.OPEN) return;
            if (awaitingPong) { ws.terminate(); return; }
            awaitingPong = true;
            ws.ping();
        }, 30_000);
    });

    ws.on('message', (data) => {
        let msg;
        try { msg = JSON.parse(data.toString()); } catch { return; }
        // Valid JSON is not necessarily an object (null, 5, "x", [...]);
        // destructuring those in _handleMessage would throw in this listener.
        if (msg === null || typeof msg !== 'object' || Array.isArray(msg)) return;
        _handleMessage(msg);
    });

    ws.on('close', (code) => {
        // Ignore the close of a socket we already replaced or stopped.
        if (ws !== _ws) return;
        _clearTimers();
        _serverEvents?.disconnect();
        _ws = null;
        if (!_stopping) {
            const permanentReason = PERMANENT_CLOSE_CODES[code];
            if (permanentReason) {
                console.error(`[Citadel] Not reconnecting (${code}): ${permanentReason}`);
                _setStatus('rejected', CLOSE_REASONS[code]);
                _tellUser(`[RSM-ERR] Citadel Portal: ${permanentReason}`);
                return;
            }
            // Another agent is using this machine's token. Reconnecting at once
            // would make the two replace each other without end.
            if (code === REPLACED_CLOSE_CODE) _retryDelay = MAX_RETRY;
            console.log(`[Citadel] Disconnected (${code}). Reconnecting in ${_retryDelay / 1000}s…`);
            _setStatus('disconnected', CLOSE_REASONS[code] || 'unreachable');
            _scheduleReconnect();
        }
    });

    ws.on('error', (err) => {
        console.error('[Citadel] WebSocket error:', err.message);
        // 'close' will fire after this and handle reconnect
    });
}

function _scheduleReconnect() {
    if (_stopping) return;
    _retryTimer = setTimeout(() => {
        _retryDelay = Math.min(_retryDelay * 2, MAX_RETRY);
        _connect();
    }, _retryDelay);
}

function _clearTimers() {
    if (_pingTimer)  { clearInterval(_pingTimer);  _pingTimer  = null; }
    if (_retryTimer) { clearTimeout(_retryTimer);  _retryTimer = null; }
}

// ── Command handling ───────────────────────────────────────────────────────

function _handleMessage(msg) {
    const { type, msgId, serverId } = msg;
    console.log(`[Citadel] Received command: ${type}${serverId ? ' server=' + serverId : ''}`);

    // Citadel shows staff the code only, never the text, which can name things on this PC.
    const respond = (data, error, reason) => {
        const code = error ? reason || REFUSAL_CODES[error] || 'failed' : undefined;
        _send({ type: 'response', msgId, success: !error, data, error: error || undefined, code });
    };
    const answer = work => work.then(data => respond(data), error => respond(null, error.message, error.reason));

    const event = _makeReplyEvent();
    // Runs `send` unless Server Manager knows the command would be dropped.
    const unlessBlocked = send => answer((async () => {
        const blocked = await _commandBlocked?.(type, serverId, { force: msg.force === true });
        if (blocked) throw Object.assign(new Error(blocked.message), { reason: blocked.reason });
        return send();
    })());

    switch (type) {
        // Sent by the gateway once the token is accepted. The backoff resets here,
        // not on socket open, which also happens for a connection about to be refused.
        case 'welcome':
            _retryDelay = 1000;
            break;

        case 'events-since': {
            if (!_serverEvents) { respond(null, 'Alerts are not available', 'unavailable'); break; }
            const missed = _serverEvents.since({ stream: msg.stream, after: msg.after });
            respond(missed);
            if (!missed.more) _serverEvents.live(missed.next);
            break;
        }

        case 'status': {
            respond({ servers: _getManagedServers().map(_formatServer) });
            break;
        }

        case 'start': {
            const srv = _getManagedServers().find(managedServer => managedServer.id === serverId);
            if (!srv) { respond(null, 'Server not found'); break; }
            if (srv.status === 'Online' || srv.status === 'Starting') {
                respond(null, `Server is already ${srv.status}`); break;
            }
            unlessBlocked(() => {
                _ipcMain.emit('start-server', event, { ...srv });
                return { message: `Start signal sent to ${srv.name}` };
            });
            break;
        }

        case 'stop': {
            const srv = _getManagedServers().find(managedServer => managedServer.id === serverId);
            if (!srv) { respond(null, 'Server not found'); break; }
            if (srv.status === 'Offline') { respond(null, 'Server is already Offline'); break; }
            if (!_getActiveProcesses()[serverId]) { respond(null, 'Server is not running yet'); break; }
            unlessBlocked(() => {
                _ipcMain.emit('stop-server', event, serverId);
                return { message: `Stop signal sent to ${srv.name}` };
            });
            break;
        }

        case 'restart': {
            const srv = _getManagedServers().find(managedServer => managedServer.id === serverId);
            if (!srv) { respond(null, 'Server not found'); break; }
            if (srv.status !== 'Offline' && !_getActiveProcesses()[serverId]) {
                respond(null, 'Server is not running yet'); break;
            }
            unlessBlocked(() => {
                _ipcMain.emit('restart-server', event, serverId);
                return { message: `Restart signal sent to ${srv.name}` };
            });
            break;
        }

        case 'command': {
            const srv = _getManagedServers().find(managedServer => managedServer.id === serverId);
            if (!srv) { respond(null, 'Server not found'); break; }
            const command = typeof msg.command === 'string' ? msg.command.trim() : '';
            if (!command) { respond(null, 'command field is required'); break; }
            if (commandProblem(command)) { respond(null, commandProblem(command)); break; }
            if (!_getActiveProcesses()[serverId]) { respond(null, 'Server is not running'); break; }
            _sendConsoleCommand(event, serverId, command, respond);
            break;
        }

        case 'backup': {
            const srv = _getManagedServers().find(managedServer => managedServer.id === serverId);
            if (!srv) { respond(null, 'Server not found'); break; }
            if (!_startBackup) { respond(null, 'Backups are not available'); break; }
            // Answers once the backup is accepted; its result shows in the overview.
            try {
                _startBackup(srv.id);
                respond({ message: `Backup of ${srv.name} started` });
            } catch (error) {
                respond(null, error.message);
            }
            break;
        }

        case 'kill': {
            const srv = _getManagedServers().find(managedServer => managedServer.id === serverId);
            if (!srv) { respond(null, 'Server not found'); break; }
            if (!_killServer) { respond(null, 'Force kill is not available'); break; }
            if (!_getActiveProcesses()[srv.id]) { respond(null, 'Server is not running'); break; }
            _killServer(srv.id, error => respond({ message: `${srv.name} was force killed` }, error));
            break;
        }

        case 'autorestart': {
            const srv = _getManagedServers().find(managedServer => managedServer.id === serverId);
            if (!srv) { respond(null, 'Server not found'); break; }
            if (typeof msg.enabled !== 'boolean') { respond(null, 'enabled must be true or false'); break; }
            if (!_setAutoRestart) { respond(null, 'Auto-restart is not available'); break; }
            _setAutoRestart(srv.id, msg.enabled);
            respond({ message: `Auto-restart ${msg.enabled ? 'on' : 'off'} for ${srv.name}` });
            break;
        }

        case 'logs': {
            const srv = _getManagedServers().find(managedServer => managedServer.id === serverId);
            if (!srv) { respond(null, 'Server not found'); break; }
            const raw   = mask(srv.logs || '', _secretsFor(srv.id));
            const lines = raw.split('\n');
            respond({ log: lines.slice(-200).join('\n').slice(-MAX_LOG_CHARACTERS), totalLines: lines.length });
            break;
        }

        // The last 24 hours of one server's console, or (serverId null) of Server Manager itself.
        case 'support-logs': {
            if (!_supportLog) { respond(null, 'Logs are not available', 'unavailable'); break; }
            const srv = serverId === null ? null : _getManagedServers().find(managedServer => managedServer.id === serverId);
            if (serverId !== null && !srv) { respond(null, 'Server not found'); break; }
            const { before } = msg;
            if (before !== undefined && !(typeof before === 'string' && /^\d{1,20}$/.test(before))) { respond(null, 'before is not a cursor'); break; }
            try {
                const page = _supportLog.page(serverId, before);
                if (srv && !before && !page.lines.length) page.note = _getActiveProcesses()[serverId] ? NOTHING_WHILE_RUNNING : NOTHING_PRINTED;
                respond(page);
            } catch (error) {
                _report(`[Citadel] The log could not be read: ${error.message}`);
                respond(null, 'The log could not be read');
            }
            break;
        }

        case 'firewall': {
            // Async — respond is called from inside the handler.
            _handleFirewall(msg.firewall || {}, respond);
            break;
        }

        case 'system': {
            _handleSystem(msg.system || {}, respond);
            break;
        }

        case 'server-events': {
            const srv = _getManagedServers().find(managedServer => managedServer.id === serverId);
            if (!srv) { respond(null, 'Server not found'); break; }
            if (!_getHistory) { respond(null, 'Activity history is not available'); break; }
            respond({ events: _getHistory(srv.id) });
            break;
        }

        case 'install-games':
        case 'install-describe':
        case 'install-start':
        case 'install-status':
        case 'server-remove': {
            if (!_portalServers) { respond(null, 'Adding and removing servers is not available'); break; }
            answer(_portalServers.handle(type, msg));
            break;
        }

        case 'files-list':
        case 'files-read-start':
        case 'files-read-piece':
        case 'files-read-end':
        case 'files-write-start':
        case 'files-write-piece':
        case 'files-write-finish':
        case 'files-write-cancel':
        case 'files-make-folder':
        case 'files-rename':
        case 'files-delete': {
            if (!_portalFiles) { respond(null, 'File access is not available', 'unavailable'); break; }
            answer(_portalFiles.handle(type, msg));
            break;
        }

        case 'upkeep-get':
        case 'upkeep-save':
        case 'upkeep-restore':
        case 'upkeep-update':
        case 'countdown-start':
        case 'countdown-delay':
        case 'countdown-cancel': {
            if (!_portalUpkeep) { respond(null, 'Upkeep is not available'); break; }
            answer(_portalUpkeep.handle(type, msg));
            break;
        }

        case 'player-list':
        case 'player-detail':
        case 'player-action': {
            if (!_players) { respond(null, 'The player list is not available'); break; }
            answer(_players.handle(type, msg));
            break;
        }

        // 30 days of players and load, kept on this PC. Citadel drops the names
        // for anyone who may not see them.
        case 'usage-get':
        case 'usage-clear': {
            if (!_usage) { respond(null, 'History is not available', 'unavailable'); break; }
            answer(_usage.handle(type, msg));
            break;
        }

        case 'health-get': {
            if (!_health) { respond(null, 'PC health is not available', 'unavailable'); break; }
            answer(_health.isAllowed().then(allowed => {
                if (!allowed) throw Object.assign(new Error(HEALTH_OFF_MESSAGE), { reason: 'switch_off' });
                return _health.report();
            }));
            break;
        }

        // Why one server will not load. Behind the same switch as the PC health report.
        case 'server-checks': {
            if (!_health || !_serverChecks) { respond(null, 'Server checks are not available', 'unavailable'); break; }
            answer(_health.isAllowed().then(async (allowed) => {
                if (!allowed) throw Object.assign(new Error(HEALTH_OFF_MESSAGE), { reason: 'switch_off' });
                const report = await _serverChecks.run(serverId);
                if (!report) throw Object.assign(new Error('Server not found'), { reason: 'not_found' });
                return report;
            }));
            break;
        }

        case 'config-list':
        case 'config-read':
        case 'config-save': {
            if (!_remoteSettings) { respond(null, 'Settings editing is not available'); break; }
            answer(_remoteSettings.handle(type, msg));
            break;
        }

        default:
            console.warn(`[Citadel] Unknown command type: ${type}`);
    }
}

// Waits to hear whether the command reached the game, so the portal can say when it did not.
function _sendConsoleCommand(event, serverId, command, respond) {
    let answered = false;
    const done = (error) => {
        if (answered) return;
        answered = true;
        clearTimeout(wait);
        respond({ message: `Command sent: ${command}` }, error);
    };
    const wait = setTimeout(done, COMMAND_RESULT_WAIT);
    _ipcMain.emit('send-command', event, { srvId: serverId, command, done });
}

// Relay firewall operations to the shared Windows Firewall helpers.
async function _handleFirewall({ op, rule = {} }, respond) {
    if (!_getFirewallRules) { respond(null, 'Firewall control is not available on this machine'); return; }
    try {
        switch (op) {
            case 'list': {
                const rules = await _getFirewallRules();
                respond({ rules });
                break;
            }
            case 'add': {
                const result = await _addFirewallRule({
                    displayName: rule.displayName,
                    port:        rule.port,
                    tcp:         !!rule.tcp,
                    udp:         !!rule.udp,
                });
                if (result && result.success) respond({ message: 'Rule added', rule: rule.displayName });
                else respond(null, (result && result.error) || 'Failed to add rule');
                break;
            }
            case 'remove': {
                const name   = rule.displayName || rule.name;
                const result = await _removeFirewallRule(name);
                if (result && result.success) respond({ message: 'Rule removed', rule: name });
                else respond(null, (result && result.error) || 'Failed to remove rule');
                break;
            }
            case 'toggle': {
                const name   = rule.displayName || rule.name;
                const result = await _toggleFirewallRule(name, !!rule.enabled);
                if (result && result.success) respond({ message: 'Rule updated', rule: name, enabled: !!rule.enabled });
                else respond(null, (result && result.error) || 'Failed to update rule');
                break;
            }
            default:
                respond(null, `Unknown firewall op: ${op}`);
        }
    } catch (err) {
        respond(null, err.message || 'Firewall operation failed');
    }
}

// Relay system-level operations (RSM process status / restart).
function _handleSystem({ op }, respond) {
    switch (op) {
        case 'overview': {
            if (!_getOverview) { respond(null, 'Overview is not available'); break; }
            _getOverview().then(data => respond(data), error => respond(null, error.message));
            break;
        }
        case 'status': {
            const servers = _getManagedServers();
            respond({
                version:  _getAppVersion(),
                platform: process.platform,
                servers:  servers.length,
                online:   servers.filter(server => server.status === 'Online').length,
            });
            break;
        }
        case 'restart': {
            if (!_app) { respond(null, 'Restart is not available'); return; }
            // Acknowledge before relaunching — the WSS connection drops on exit.
            respond({ message: 'RSM is restarting…' });
            setTimeout(() => { try { _app.relaunch(); _app.exit(0); } catch (error) { console.error('[Citadel] Restart failed:', error.message); } }, 500);
            break;
        }
        default:
            respond(null, `Unknown system op: ${op}`);
    }
}

// ── Helpers ────────────────────────────────────────────────────────────────

function _send(msg) {
    if (!_ws || _ws.readyState !== _ws.OPEN) return;
    try {
        const payload = JSON.stringify(msg);
        if (Buffer.byteLength(payload) > MAX_FRAME_BYTES) {
            console.error(`[Citadel] Dropped an oversize "${msg.type}" message`);
            return;
        }
        _ws.send(payload);
    } catch (error) {
        console.error('[Citadel] Send error:', error.message);
    }
}

function _setStatus(status, reason = '') {
    _status = status;
    _reason = reason;
    const win = _getMainWindow ? _getMainWindow() : null;
    if (win && !win.isDestroyed()) {
        win.webContents.send('citadel-status', status, reason);
    }
}

function _tellUser(message) {
    const win = _getMainWindow ? _getMainWindow() : null;
    if (win && !win.isDestroyed()) win.webContents.send('system-info', message);
}

// Turns a failed game-library response into a message the user can act on.
async function _apiError(response, fallback) {
    if (response.status === 401) return new Error('Citadel rejected the agent token. Create a new token for this machine in the portal.');
    const body = await response.json().catch(() => ({}));
    return new Error(body.error || `${fallback} (${response.status})`);
}

function _formatServer(srv) {
    const stats = _getServerStats()[srv.id]     || {};
    const proc  = _getActiveProcesses()[srv.id] || {};
    return {
        id:            srv.id,
        name:          srv.name,
        type:          srv.type,
        status:        srv.status,
        pid:           srv.pid     || null,
        cpu:           stats.cpu   ?? null,
        ramMB:         stats.ramMB ?? null,
        uptimeSeconds: proc.startedAt ? Math.floor((Date.now() - proc.startedAt) / 1000) : null,
    };
}

function _makeReplyEvent() {
    return {
        reply: (channel, data) => {
            const win = _getMainWindow();
            if (win && !win.isDestroyed()) win.webContents.send(channel, data);
        }
    };
}

// ── Citadel game-library client ──────────────────────────────────────────────
// Reads the published game-server file repository over HTTPS. citadelApiUrl (or
// portalUrl as fallback) + the agent token authorise these calls. Designed so a
// Game/Version/Variant picker UI can call fetchGameLibrary() / fetchGameVersions()
// and downloadGameVersion() — the latter verifies SHA-256 before returning.

let _apiBase = '';

const API_REQUEST_TIMEOUT_MILLISECONDS = 15_000;
const DOWNLOAD_IDLE_TIMEOUT_MILLISECONDS = 60_000;

function setApiBase(url) {
    _apiBase = _withScheme(url).replace(/\/+$/, '');
}

function _apiUrl(apiPath) {
    const base = _apiBase || _portalUrl.replace(/\/+$/, '');
    const fullUrl = base + apiPath;
    // The agent token travels as a Bearer credential on every one of these calls.
    if (!_isSecureOrLoopback(fullUrl)) {
        throw new Error('Refusing to send the agent token over an insecure connection: the Citadel URL must use https:// (plain http is only allowed for localhost).');
    }
    return fullUrl;
}

async function _apiGet(apiPath) {
    if (typeof fetch !== 'function') throw new Error('fetch is unavailable in this runtime.');
    const response = await fetch(_apiUrl(apiPath), {
        headers: { Authorization: `Bearer ${_agentToken}` },
        // Without a timeout an unreachable portal would leave the UI waiting forever.
        signal: AbortSignal.timeout(API_REQUEST_TIMEOUT_MILLISECONDS),
    });
    if (!response.ok) throw await _apiError(response, 'Citadel API error');
    return response.json();
}

// GET /api/games — published builds grouped by game type.
async function fetchGameLibrary() {
    const data = await _apiGet('/api/games');
    return data.games || [];
}

// GET /api/games/:game/versions — published versions for one game.
async function fetchGameVersions(game) {
    const data = await _apiGet(`/api/games/${encodeURIComponent(game)}/versions`);
    return data.versions || [];
}

// POST /api/games/:game/versions/:id/download → presigned URL + sha256, then
// download to destPath and verify integrity. Deletes the file + throws on mismatch.
async function downloadGameVersion(game, versionId, destPath, onProgress = () => {}) {
    if (typeof fetch !== 'function') throw new Error('fetch is unavailable in this runtime.');
    const response = await fetch(
        _apiUrl(`/api/games/${encodeURIComponent(game)}/versions/${encodeURIComponent(versionId)}/download`),
        { method: 'POST', headers: { Authorization: `Bearer ${_agentToken}` }, signal: AbortSignal.timeout(API_REQUEST_TIMEOUT_MILLISECONDS) }
    );
    if (!response.ok) throw await _apiError(response, 'Citadel download request failed');
    const { url, sha256 } = await response.json();
    if (!url || !sha256) throw new Error('Citadel download response missing url or sha256.');
    if (!_isSecureOrLoopback(url)) throw new Error('Refusing to download from a non-https URL.');

    await _downloadToFile(url, destPath, onProgress);

    const actual = await _sha256File(destPath);
    if (actual.toLowerCase() !== String(sha256).toLowerCase()) {
        try { fs.unlinkSync(destPath); } catch {}
        throw new Error(`SHA-256 mismatch — expected ${sha256}, got ${actual}. Download deleted.`);
    }
    return { destPath, sha256: actual };
}

// The presigned URL is fetched WITHOUT the agent token (it authorises itself).
function _downloadToFile(fileUrl, destPath, onProgress) {
    return new Promise((resolve, reject) => {
        const protocolModule = fileUrl.startsWith('https') ? require('https') : require('http');
        const outputFile = fs.createWriteStream(destPath);
        const removePartialFile = (error) => {
            outputFile.destroy();
            try { fs.unlinkSync(destPath); } catch {}
            reject(error);
        };

        const request = protocolModule.get(fileUrl, (response) => {
            if ((response.statusCode || 0) >= 300) {
                removePartialFile(new Error(`Download failed: HTTP ${response.statusCode}`));
                return;
            }
            const totalBytes = parseInt(response.headers['content-length'] || '0', 10);
            let receivedBytes = 0;
            response.on('data', (chunk) => {
                receivedBytes += chunk.length;
                if (totalBytes) { try { onProgress(receivedBytes / totalBytes); } catch {} }
            });
            response.on('error', removePartialFile);
            response.on('aborted', () => removePartialFile(new Error('Download was interrupted.')));
            response.pipe(outputFile);
            outputFile.on('finish', () => outputFile.close(() => resolve()));
            outputFile.on('error', removePartialFile);
        });
        // Abort a stalled transfer instead of hanging the install wizard forever.
        request.setTimeout(DOWNLOAD_IDLE_TIMEOUT_MILLISECONDS, () => request.destroy(new Error('Download timed out (no data received).')));
        request.on('error', removePartialFile);
    });
}

function _sha256File(filePath) {
    return new Promise((resolve, reject) => {
        const hash = crypto.createHash('sha256');
        const stream = fs.createReadStream(filePath);
        stream.on('data', (chunk) => hash.update(chunk));
        stream.on('end', () => resolve(hash.digest('hex')));
        stream.on('error', reject);
    });
}

module.exports = {
    init, start, stop, isConnected, getStatus, getStatusReason, notifyStatusChange, notifyPerfUpdate,
    notifyConsoleOutput, announce,
    setApiBase, fetchGameLibrary, fetchGameVersions, downloadGameVersion,
};
