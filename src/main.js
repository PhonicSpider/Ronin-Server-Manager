const { app, BrowserWindow, shell, ipcMain, dialog, Tray, Menu, safeStorage } = require('electron');

// Prevent transient network errors (ECONNRESET, EPIPE) from crashing the main process.
// These are expected when a game server closes its RCON socket mid-read (e.g. on shutdown).
process.on('uncaughtException', (err) => {
    if (['ECONNRESET', 'EPIPE', 'ECONNREFUSED'].includes(err.code)) {
        console.warn(`[RSM] Suppressed transient network error: ${err.code}`);
        return;
    }
    console.error('[RSM] Uncaught exception:', err);
    dialog.showErrorBox('A JavaScript error occurred in the main process', `${err.message}\n${err.stack}`);
});
const path = require('path');
const util = require('util');
const fs = require('fs');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');
const { parseProcessId, escapePowerShellLiteral, runPowerShellScript } = require('./system/powershell-safety');
const { createNetworkSpeed } = require('./system/network-speed');
const { establishedConnections, registryText } = require('./system/windows-native');
const { createHealthChecks } = require('./system/health-checks');
const { createSupportLog } = require('./system/support-log');
const { createServerChecks } = require('./system/server-checks');
const { createCommandGuard } = require('./servers/command-guard');
const { createServerEvents } = require('./servers/server-events');
const healthChecks = createHealthChecks();
const networkSpeed = createNetworkSpeed();
const os = require('os');
const { autoUpdater } = require('electron-updater');
const apiServer  = require('./citadel/api-server');
const roninAgent = require('./citadel/ronin-agent');
const firewallService = require('./system/firewall-service');
const quickSetup = require('./servers/quick-setup-service');
const { installRelease } = require('./system/release-download');
const { createRemoteSettings } = require('./citadel/remote-settings');
const { createServerHistory } = require('./servers/server-history');
const { createPortalServers } = require('./citadel/portal-servers');
const { createPortalUpkeep } = require('./citadel/portal-upkeep');
const { createPortalFiles } = require('./citadel/portal-files');
const { createPlayerRoster } = require('./servers/player-roster');
const { createUsageHistory } = require('./servers/usage-history');
const { createUsage, createPortalUsage } = require('./servers/usage-main');
const { measureServer } = require('./servers/usage-sizes');
const { createModsService } = require('./mods/mods-service');
const { createSourcePlugins, hasSourcePlugins } = require('./mods/source-plugins');
const { createRustPlugins } = require('./mods/rust-plugins');
const { cachedFetch } = require('./mods/loader-check');
const { createCatalog } = require('./mods/minecraft-catalog');
const { createInstaller } = require('./mods/minecraft-install');
const { createMods } = require('./mods/minecraft-mods');
const { createMinecraftService } = require('./mods/minecraft-service');
const safeDownload = require('./mods/safe-download');
const { keepSettings } = require('./upkeep/keep-settings');
const { installWithRetry } = require('./upkeep/steamcmd-retry');
const { createLoadingTracker, confirmStopQuestion } = require('./servers/server-loading');
const { createPlayerChannel } = require('./servers/player-channel');
const { createWhatsNew } = require('./system/whats-new');
const { scheduleUpdateChecks, installAndReopen } = require('./upkeep/update-schedule');
const { unfilledBlank } = require('./servers/command-limits');
const { matchServers, parseNetstat, imageNames, commandLineNamesFolder } = require('./servers/server-matcher');
const { createConfigFileGuard } = require('./system/config-file-guard');
const serverProtocols = require('./servers/server-protocols');
const { createSecretStore } = require('./system/secret-store');
const { buildLaunch, isExpectedStopCommand, gameExitCode } = require('./servers/launch-command');
const { normalizeServer, newServer, readServers, writeServers, isIncomplete, clearIncomplete } = require('./servers/server-store');
const { tailLog, keepLines } = require('./servers/log-tail');
const { parseConnectionCode, mergeSettings } = require('./citadel/connection-code');
const { createPortalOverview } = require('./citadel/portal-overview');
const { ALLOW_CTRL_C_SCRIPT } = require('./servers/console-signal');
const { guardIpc } = require('./system/ipc-guard');
const { createSecretSource, mask } = require('./system/secret-mask');
const { createUpkeepApp, knownFolders } = require('./upkeep/upkeep-main');

// Before any handler is registered: only RSM's own page may call them.
guardIpc(ipcMain, path.join(__dirname, '../public/index.html'));

// Two copies would fight over servers.json, port 3002, the tray icon and the
// Citadel tunnel, so a second launch just shows the first one's window.
const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) app.quit();
else app.on('second-instance', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
});

// Encrypts the REST API key and Citadel agent token on disk (Windows DPAPI).
const secretStore = createSecretStore(safeStorage);
const { listProcessesByImageName, listChildProcesses, listRunningServices, createProcessSampler, processStartTime } = require('./system/windows-processes');

// Never download/install without an explicit user action -- checking is safe
// to do silently on startup, but replacing the running exe is not.
autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = false;

// electron-updater silently no-ops checkForUpdates() -- fires zero events,
// no error -- when running unpackaged (electron . from source) unless told
// to use the real feed anyway. Safe here since autoDownload stays off either
// way; this only affects whether the *check* itself actually runs in dev.
if (!app.isPackaged) {
    autoUpdater.forceDevUpdateConfig = true;
}

// Wire up api-server dependencies at module load time so they are always set
// before any HTTP request or IPC handler can reach the server.
// The closures capture module-level variables by reference -- always current.
// Helper functions referenced below (_apiAddServer, etc.) are function
// declarations defined near the bottom of this file and are hoisted.
apiServer.init({
    getManagedServers:  () => managedServers,
    getActiveProcesses: () => activeProcesses,
    getServerStats:     () => serverStats,
    getMainWindow:      () => mainWindow,
    findServType,
    ipcMain,
    logConsoleOut: (id, msg) => {
        const win = mainWindow;
        if (win && !win.isDestroyed()) win.webContents.send('console-out', { id, msg });
        const idx = managedServers.findIndex(managedServer => managedServer.id === id);
        if (idx === -1) return;
        const combined = (managedServers[idx].logs || '') + msg;
        const lines = combined.split('\n');
        managedServers[idx].logs = lines.slice(-MAX_LOG_LINES).join('\n');
        supportLog.add(id, msg);
    },
    // Server CRUD
    addServer:          _apiAddServer,
    updateServer:       _apiUpdateServer,
    deleteServer:       _apiDeleteServer,
    // Firewall
    getFirewallRules:   _apiGetFirewallRules,
    addFirewallRule:    _apiAddFirewallRule,
    removeFirewallRule: _apiRemoveFirewallRule,
    toggleFirewallRule: _apiToggleFirewallRule,
    // Config / backups
    readConfigFile:     _apiReadConfigFile,
    writeConfigFile:    _apiWriteConfigFile,
    listBackups:        _apiListBackups,
    // Forge proxy + app info
    getForgeConfig:     _apiGetForgeConfig,
    getAppVersion:      () => app.getVersion(),
    restartApp:         () => { app.relaunch(); app.exit(0); },
    // Same network protocol code the desktop UI uses (RCON, WebRCON, REST, VRage).
    queryPlayerCount:   serverProtocols.queryPlayerCount,
    sendNetworkCommand: serverProtocols.sendNetworkCommand,
    noteServerCommand:  noteServerCommand,
    getUpkeep:          () => upkeepApp?.api,
});

// Passwords hidden from console and log text before it goes to Citadel.
let maskRegistry = null;
const getServerSecrets = createSecretSource({
    getRegistry: () => maskRegistry,
    // Space Engineers keeps its remote key in the server's data folder.
    getExtra: (srv) => {
        if (srv.type !== 'space-engineers') return [];
        try {
            const { securityKey } = serverProtocols.resolveSpaceEngineersRemoteSettings(srv);
            return [{ name: 'Remote API key', value: securityKey || '' }];
        } catch {
            return [];
        }
    },
});

let serversRead = false;
// The last 24 hours of console text and of RSM's own warnings and errors.
const supportLog = createSupportLog({
    folder: path.join(app.getPath('userData'), 'support-logs'),
    secretsFor: (serverId) => {
        // A warning while the server list is still being read has no passwords to hide.
        if (!serversRead) return [];
        const wanted = serverId === null ? managedServers : managedServers.filter(server => server.id === serverId);
        return wanted.flatMap(server => getServerSecrets(server).secrets).sort((a, b) => b.length - a.length);
    },
});
for (const level of ['warn', 'error']) {
    const print = console[level].bind(console);
    let recording = false;
    console[level] = (...parts) => {
        print(...parts);
        // The log's own problems are only printed.
        if (recording) return;
        recording = true;
        try { supportLog.add(null, `${level.toUpperCase()} ${util.format(...parts)}\n`); }
        catch (error) { print('[RSM] support log -- a warning was not kept:', error.message); }
        finally { recording = false; }
    };
}

// A line for the SYSTEM & BOOT LOGS box.
const tellWindow = message => {
    console.log(message);
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('system-info', message);
};

// Machine figures, warnings and activity for the portal's dashboard.
// Short codes Citadel raises Discord alerts from.
const serverEvents = createServerEvents({ file: path.join(app.getPath('userData'), 'alert-events.json') });
serverEvents.noteVersion(app.getVersion());

// What Server Manager did by itself, for Citadel's activity log.
const serverHistory = createServerHistory({
    onRecord: serverEvents.recordHistory,
    file: path.join(app.getPath('userData'), 'server-history.json'),
    secretsFor: (serverId) => {
        const server = managedServers.find(candidate => candidate.id === serverId);
        return server ? getServerSecrets(server).secrets : [];
    },
});
// Players, load, events and sizes over the last 30 days, shown on the History tab.
const usageHistory = createUsageHistory({
    folder: path.join(app.getPath('userData'), 'usage'),
    memoryTotalMB: Math.floor(os.totalmem() / 1024 / 1024),
});
const noteCrash = (serverId) => {
    usageHistory.event(serverId, 'crash');
    serverHistory.record(serverId, 'crash-detected', 'noticed the server crashed.');
};
ipcMain.on('history:crash-restart', (event, { id, gaveUp } = {}) => {
    if (!managedServers.some(server => server.id === id)) return;
    if (gaveUp) serverHistory.record(id, 'crash-gave-up', 'gave up restarting the server after repeated crashes.');
    else serverHistory.record(id, 'crash-restarted', 'restarted the server after a crash.');
});

const portalOverview = createPortalOverview({
    getServers:   () => managedServers,
    getStats:     () => serverStats,
    getBackups:   () => upkeepApp?.api.overview() || [],
    getSchedule:  () => upkeepApp?.api.schedule() || { next: null, totalBytes: 0, drive: null },
    getStartedAt: id => activeProcesses[id]?.startedAt || null,
    getDetails:   server => upkeepApp.api.details(server),
    getQuickActions: async server => (await loadRegistry())[server.type]?.quickActions,
    countPlayers: server => serverProtocols.queryPlayerCount(server),
    // What the box shows, one line per entry.
    readActivity: async () => (!mainWindow || mainWindow.isDestroyed()) ? [] : mainWindow.webContents.executeJavaScript(
        "[...document.getElementById('system-console')?.children || []].map(line => line.textContent.replace(/\\s+/g, ' ').trim())"),
    secretsFor:   server => getServerSecrets(server).secrets,
    mask,
});

roninAgent.init({
    getOverview:        () => portalOverview.read(),
    health:             {
        isAllowed: async () => (await loadCitadelConfig()).allowHealthReport === true,
        // The address people on the same network use. Citadel sees the public one itself.
        report: () => ({ ...healthChecks.report(), lanAddress: quickSetup.lanAddress(os.networkInterfaces()) }),
    },
    supportLog,
    // Made further down, beside the start and stop handlers it guards.
    commandBlocked:     (...args) => commandBlocked(...args),
    serverEvents,
    serverChecks:       { run: id => serverChecks.run(id) },
    getAnnounceFacts:   () => announceFacts(),
    startBackup:        id => {
        if (!upkeepApp) throw new Error('Server Manager is still starting.');
        upkeepApp.api.startBackup(id, tellWindow);
    },
    killServer:         (id, done) => ipcMain.emit('kill-server', {
        reply: (channel, data) => {
            if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, data);
        }
    }, activeProcesses[id]?.pid, done),
    setAutoRestart,
    getManagedServers:  () => managedServers,
    getServerSecrets,
    getHistory:         serverId => serverHistory.list(serverId),
    portalUpkeep:       { handle: (type, message) => portalUpkeep.handle(type, message) },
    players:            { handle: (type, message) => portalPlayers(type, message) },
    usage:              { handle: (type, message) => portalUsage.handle(type, message) },
    portalServers:      { handle: (type, message) => portalServers.handle(type, message) },
    portalFiles:        { handle: (type, message) => portalFiles.handle(type, message) },
    // Made further down, so it is looked up when a message arrives.
    remoteSettings:     { handle: (type, message) => remoteSettings.handle(type, message) },
    report: (message) => {
        console.warn(message);
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('system-info', message);
    },
    getServerListState: () => serverListState(),
    getActiveProcesses: () => activeProcesses,
    getServerStats:     () => serverStats,
    getMainWindow:      () => mainWindow,
    findServType,
    ipcMain,
    logConsoleOut: (id, msg) => {
        const win = mainWindow;
        if (win && !win.isDestroyed()) win.webContents.send('console-out', { id, msg });
    },
    // Firewall helpers (shared with api-server.js) for the portal firewall relay.
    getFirewallRules:   _apiGetFirewallRules,
    addFirewallRule:    _apiAddFirewallRule,
    removeFirewallRule: _apiRemoveFirewallRule,
    toggleFirewallRule: _apiToggleFirewallRule,
    getAppVersion: () => app.getVersion(),
    app,
});

let mainWindow;
let upkeepApp = null; // backups, updates and schedules, set up near the end of this file
let updateChecks = null;
let tray = null;
const activeProcesses  = {};
const serverStats      = {}; // { [srvId]: { cpu, ramMB } } -- updated each heartbeat tick
const loading = createLoadingTracker({ onLoaded: (id, seconds) => usageHistory.started(id, seconds) });
const pendingRestarts  = {}; // { [srvId]: srv } -- set by restart-server, consumed by stopServerCleanup
const STARTED_WITH_WINDOWS = '--started-with-windows';
const DATA_FILE       = path.join(app.getPath('userData'), 'servers.json');
const API_CONFIG_FILE = path.join(app.getPath('userData'), 'api-config.json');
const TLS_CERT_FILE   = path.join(app.getPath('userData'), 'rsm-tls-cert.pem');
const TLS_KEY_FILE    = path.join(app.getPath('userData'), 'rsm-tls-key.pem');
const debugPrefix = "[RSM-DEBUG]";
const DebugActive = true;    // Set to true to enable verbose logging for debugging purposes
const DebugLogging = false;  // Set to true to enable debug logging for all operations
const DebugCPURAM = false;   // Set to true to enable detailed CPU/RAM logging in the perf loop

// Servers being launched, so a second click cannot start a second copy, and
// servers told to stop, so their exit is not reported as a crash.
const startingServers = new Set();
const expectedExits   = new Set();
let startupProblem = null;
let liveReadProblem = false; // servers.json was edited into something unreadable

// What the Citadel portal may conclude from the list RSM holds.
function serverListState() {
    if (startupProblem || liveReadProblem) return 'error';
    return isIncomplete(DATA_FILE) ? 'unconfirmed' : 'ok';
}

// Someone deleting a server confirms the list as it now stands.
function confirmServerList() {
    if (!startupProblem) clearIncomplete(DATA_FILE);
}

function noteServerCommand(serverId, command) {
    if (isExpectedStopCommand(command)) expectedExits.add(serverId);
}

// Keeps the window and the Citadel portal in step with a changed server list.
function publishServerList({ refreshWindow = false } = {}) {
    if (refreshWindow && mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('servers-updated', managedServers);
    roninAgent.announce();
}

function persistServers() {
    try {
        writeServers(DATA_FILE, managedServers);
    } catch (error) {
        console.error('[RSM] Could not save servers.json:', error.message);
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('system-error', `Could not save the server list: ${error.message}`);
    }
}

let managedServers = loadServers(); // hoisted from DATA section below
serversRead = true;

// Decides which files the config editor / REST API / Citadel relay may touch.
// Trusted folders: managed servers' directories, RSM's own Desktop\RSM-Files
// workspace, and folders the user picked through the folder dialog.
const configFileGuard = createConfigFileGuard({
    listManagedServers: () => managedServers,
    persistencePath: path.join(app.getPath('userData'), 'trusted-directories.json'),
    defaultTrustedDirectories: [path.join(app.getPath('desktop'), 'RSM-Files')],
});

//      _    ____  ____    ___ _   _ ___ _____
//     / \  |  _ \|  _ \  |_ _| \ | |_ _|_   _|
//    / _ \ | |_) | |_) |  | ||  \| || |  | |
//   / ___ \|  __/|  __/   | || |\  || |  | |
//  /_/   \_\_|   |_|     |___|_| \_|___| |_|
//

// --- WINDOW CREATION & CONFIGURATION ---
function createWindow() {
    if (mainWindow) return;
    console.log('[RSM] createWindow -- creating main BrowserWindow');

    mainWindow = new BrowserWindow({
        width: 1300,
        height: 1000,
        title: "Ronin Server Manager",
        icon: path.join(__dirname, '../icon.png'),
        backgroundColor: '#0f111a',
        hasShadow: true,
        frame: false,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
        }
    });

    mainWindow.loadFile(path.join(__dirname, '../public/index.html'));
    console.log('[RSM] createWindow -- window created, loading index.html');

    mainWindow.on('close', (event) => {
        if (!app.isQuiting) {
            event.preventDefault();
            mainWindow.hide();
        }
    });

    // Frameless window -- the renderer's custom titlebar controls need to know
    // the real maximize state to swap the maximize/restore icon.
    const sendWindowState = () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('window-state-changed', { maximized: mainWindow.isMaximized() });
        }
    };
    mainWindow.on('maximize', sendWindowState);
    mainWindow.on('unmaximize', sendWindowState);
}

// --- SYSTEM TRAY CREATION & LOGIC ---
function createTray() {
    console.log('[RSM] createTray -- initializing system tray icon');
    const iconPath = path.join(__dirname, '../icon.png');
    tray = new Tray(iconPath);

    const contextMenu = Menu.buildFromTemplate([
        { label: 'Show App', click: () => mainWindow.show() },
        { type: 'separator' },
        {
            label: 'Quit RoninManager', click: () => {
                app.isQuiting = true;
                app.quit();
            }
        }
    ]);

    tray.setToolTip('Ronin Server Manager');
    tray.setContextMenu(contextMenu);
    console.log('[RSM] createTray -- tray ready, context menu registered');

    tray.on('click', () => {
        mainWindow.isVisible() ? mainWindow.hide() : mainWindow.show();
    });

    // Windows does not always show setContextMenu on right-click automatically
    tray.on('right-click', () => tray.popUpContextMenu(contextMenu));
}

// --- PERFORMANCE MONITORING ---
// One shared sampler asks Windows about every monitored server in a single
// query per tick (see windows-processes.js) instead of spawning tasklist + wmic
// per server. Both a freshly started server and a re-linked one use this.
const processSampler = createProcessSampler({ logicalCoreCount: os.cpus().length });

// Streams CPU/RAM for one server to the UI and the Citadel portal. When Windows
// confirms the process no longer exists, reports it offline and calls
// onProcessGone. Returns a function that stops monitoring.
function watchServerPerformance(srv, processId, onProcessGone) {
    const totalRamMB = Math.floor(os.totalmem() / 1024 / 1024);

    return processSampler.watch(processId, (sample) => {
        if (sample === null) {
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('server-perf-update', { id: srv.id, cpu: 0, ramPercent: 0, ramDisplay: 'Offline' });
            }
            onProcessGone();
            return;
        }

        const memoryMB = Math.floor(sample.workingSetBytes / 1024 / 1024);
        const displayMemory = memoryMB > 1024 ? (memoryMB / 1024).toFixed(2) + ' GB' : memoryMB + ' MB';
        const ramPercent = Math.min(Math.floor((memoryMB / totalRamMB) * 100), 100);
        const cpuPercent = sample.cpuPercent ?? 0; // null on the very first tick (no earlier reading to diff against)

        serverStats[srv.id] = { cpu: cpuPercent, ramMB: memoryMB };
        // The connection count looks at the same processes.
        if (activeProcesses[srv.id]) activeProcesses[srv.id].treeIds = sample.processIds;
        roninAgent.notifyPerfUpdate(srv.id, cpuPercent, memoryMB);

        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('server-perf-update', { id: srv.id, cpu: cpuPercent, ramPercent, ramDisplay: displayMemory });
            DebugCpuRam(`[RSM] Sent Update for ${srv.name}: CPU ${cpuPercent}% | RAM ${ramPercent}%`);
        }
    });
}

// --- STARTUP SYNC AND PROCESS RE-LINKING ---

// A server found already running may still be loading; its log says. The line is
// near the top, and a log that cannot be read counts as loaded.
async function noteIfStillLoading(srv) {
    try {
        const pattern = (await loadRegistry())[srv.type]?.backend?.loadedText;
        if (!pattern) return;
        const file = await fs.promises.open(srv.logPath, 'r');
        try {
            const { bytesRead, buffer } = await file.read(Buffer.alloc(1024 * 1024), 0, 1024 * 1024, 0);
            if (!pattern.test(buffer.toString('utf8', 0, bytesRead))) loading.started(srv.id, pattern);
        } finally {
            await file.close();
        }
    } catch (error) {
        DebugLog(`loading check for ${srv.name}: ${error.message}`);
    }
}

// Attaches RSM monitoring to a server process that was already running before RSM started.
// Sets up the same heartbeat + log watcher that a normal start-server would create.
function relinkServer(srv, pid, serviceName = null) {
    const index = managedServers.findIndex(managedServer => managedServer.id === srv.id);
    if (index === -1) {
        console.warn(`[RSM] relinkServer -- server "${srv.name}" not found in managedServers`);
        return;
    }

    let stopPerformanceMonitoring = null;
    let logWatcher = null;

    const fakeEvent = {
        reply: (ch, data) => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(ch, data); }
    };

    const stopServerCleanup = () => {
        if (stopPerformanceMonitoring) { stopPerformanceMonitoring(); stopPerformanceMonitoring = null; }
        if (logWatcher) { logWatcher.stop(); logWatcher = null; }
        if (!activeProcesses[srv.id]) return; // already cleaned up
        loading.ended(srv.id);

        const wasExpected = expectedExits.delete(srv.id);
        const restartSrv = pendingRestarts[srv.id];
        delete pendingRestarts[srv.id];
        delete activeProcesses[srv.id];
        delete serverStats[srv.id];
        upkeepApp?.serverExited(srv.id);
        const offlineIdx = managedServers.findIndex(managedServer => managedServer.id === srv.id);
        if (offlineIdx !== -1) {
            managedServers[offlineIdx].status = 'Offline';
            managedServers[offlineIdx].pid = null;
        }

        if (!wasExpected && !restartSrv) noteCrash(srv.id);
        else serverEvents.record(srv.id, 'server-stopped');
        if (mainWindow && !mainWindow.isDestroyed()) {
            const crash = (!wasExpected && !restartSrv) ? { time: new Date().toLocaleTimeString() } : undefined;
            mainWindow.webContents.send('status-change', { id: srv.id, status: 'Offline', crash, asked: wasExpected || Boolean(restartSrv) });
            mainWindow.webContents.send('system-info', `[RSM] ${srv.name} has stopped and is now Offline.`);
        }
        roninAgent.notifyStatusChange(srv.id, 'Offline', null);

        if (restartSrv) {
            console.log(`[RSM] relinkServer cleanup -- restarting "${restartSrv.name}"`);
            setTimeout(() => ipcMain.emit('start-server', fakeEvent, restartSrv), 1500);
        }
    };

    // Update in-memory state
    managedServers[index].pid = pid;
    managedServers[index].status = 'Online';
    activeProcesses[srv.id] = { pid, shell: null, cleanup: stopServerCleanup, startedAt: Date.now(), serviceName: serviceName || null };
    // It was running before RSM found it: ask Windows when it really started.
    processStartTime(pid).then(started => {
        if (started && activeProcesses[srv.id]?.pid === pid) activeProcesses[srv.id].startedAt = started;
    }).catch(() => {});

    // Persist Online status so it survives a second app restart
    persistServers();

    // Notify renderer
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('status-change', { id: srv.id, status: 'Online', pid, startedAt: activeProcesses[srv.id].startedAt });
        mainWindow.webContents.send('system-info', `[RSM] Re-linked "${srv.name}" to existing process (PID ${pid}).`);
    }
    // The Citadel agent connects immediately on app startup, but the relink
    // pass that runs this function is deliberately delayed 3s (see
    // app.whenReady()) to let the UI load first. The agent's very first
    // announce can easily fire before this relink completes, going out with
    // this server still marked Offline -- push the real state so Citadel
    // doesn't stay stuck on that stale snapshot.
    roninAgent.notifyStatusChange(srv.id, 'Online', pid);

    // Start log file watcher for POWERSHELL_BRIDGE servers (DIRECT_CONSOLE uses shell pipe, unavailable here)
    const serverCategory = findServType(srv);
    if (serverCategory !== 'DIRECT_CONSOLE' && srv.logPath) {
        logWatcher = startLogging(srv.logPath, fakeEvent, srv);
        noteIfStillLoading(srv);
    }

    stopPerformanceMonitoring = watchServerPerformance(srv, pid, stopServerCleanup);

    console.log(`[RSM] relinkServer -- "${srv.name}" linked to PID ${pid}, monitoring started`);
}

// Finds servers that were already running when RSM started (or when Rescan is
// pressed). server-matcher.js decides which process is which server.
async function syncActiveServers(isRescan = false) {
    console.log("[RSM] syncActiveServers -- scanning for pre-existing server processes...");
    const send = (channel, data) => {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, data);
    };

    const unlinked = managedServers.filter(server => server.path && !activeProcesses[server.id]);
    if (unlinked.length > 0) {
        const names = [...new Set(unlinked.flatMap(imageNames))];
        // A failed query yields an empty list, exactly like "nothing running".
        const [lists, serviceList, netstat] = await Promise.all([
            Promise.all(names.map(name => listProcessesByImageName(name).then(list => (list || []).map(found => ({ ...found, name, pid: found.processId }))))),
            listRunningServices(),
            runExecutable('netstat.exe', ['-ano']),
        ]);
        const claimed = new Set(Object.values(activeProcesses).map(processInfo => processInfo.pid));
        const { matches, unsure } = matchServers({
            servers: unlinked.map(server => ({
                ...server,
                workingDir: server.workingDir || path.dirname(server.path),
                // server.properties is what a Minecraft server really uses.
                ports: quickSetup.matchPorts(server, server.type === 'minecraft' ? quickSetup.portsFromProperties(server.workingDir || path.dirname(server.path)) : []),
            })),
            processes: lists.flat().filter(found => found.pid > 0 && !claimed.has(found.pid)),
            services: (serviceList || [])
                .filter(service => service.processId > 0)
                .map(service => ({ serviceName: service.serviceName || '', pathName: service.pathName || '', pid: service.processId })),
            listening: parseNetstat(netstat.stdout),
        });
        for (const match of matches) {
            const server = managedServers.find(candidate => candidate.id === match.serverId);
            // A start pressed while the scan was running wins.
            if (server && !activeProcesses[server.id]) relinkServer(server, match.pid, match.serviceName);
        }
        if (unsure.length > 0) {
            const unsureNames = managedServers.filter(server => unsure.includes(server.id)).map(server => `"${server.name}"`).join(', ');
            send('system-info', `[RSM-WARN] Something is running for ${unsureNames}, but RSM cannot tell which program belongs to which, so none was linked. Close those server programs and start the servers from RSM.`);
        }
    }

    // Servers already running on one control port get each other's commands.
    const running = managedServers.filter(server => activeProcesses[server.id]);
    const warned = new Set();
    for (const server of running) {
        const clashes = quickSetup.sharedControlPort(server, running);
        if (clashes.length === 0 || warned.has(String(server.apiPort))) continue;
        warned.add(String(server.apiPort));
        send('system-info', `[RSM-WARN] ${[server.name, ...clashes].map(name => `"${name}"`).join(' and ')} are set to the same control port (${server.apiPort}), so only one of them receives commands. Give each server its own port and restart it.`);
    }

    const offline = managedServers.filter(server => !activeProcesses[server.id]);
    if (offline.length > 0) send('system-info', `Startup scan: ${offline.length} server(s) not running -- ${offline.map(server => server.name).join(', ')}`);
    console.log("[RSM] syncActiveServers -- scan complete");

    const report = () => {
        send('system-info', 'Startup scan complete.');
        if (!isRescan) send('startup-scan-complete', { linked: managedServers.length - offline.length, total: managedServers.length });
    };
    // Defer if the renderer has not finished loading (possible on slow machines).
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents.isLoading()) {
        mainWindow.webContents.once('did-finish-load', report);
    } else {
        report();
    }
}

// --- APP LIFECYCLE EVENTS ---
// The window only ever shows RSM's own page. Anything that tries to open another
// window or move this one is refused; web links go out through open-docs.
app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (event) => event.preventDefault());
    contents.on('will-attach-webview', (event) => event.preventDefault());
});

app.whenReady().then(async () => {
    if (!hasSingleInstanceLock) return;
    // Names each game's settings files, where its passwords are.
    loadRegistry().then(registry => { maskRegistry = registry; }).catch(error => console.warn(`[RSM] Game list not loaded for password hiding: ${error.message}`));
    console.log('[RSM] app.whenReady -- Electron app is ready, starting up...');
    createWindow();
    createTray();
    if (startupProblem) dialog.showErrorBox('Server list could not be loaded', startupProblem);

    // Give the UI 3 seconds to load before reporting re-linked processes
    // Schedules start once it is known which servers are already running.
    setTimeout(async () => {
        await syncActiveServers();
        upkeepApp.begin(process.argv.includes(STARTED_WITH_WINDOWS));
        usage.begin();
    }, 3000);

    // Startup update check -- runs concurrently with the relink scan above so
    // it doesn't add extra wait on top in the common case. The renderer's init
    // overlay waits on both this and startup-scan-complete before dismissing.
    autoUpdater.checkForUpdates().catch(err => {
        console.error('[RSM] Startup update check failed:', err.message);
        _sendUpdateStatus('error', { message: err.message });
    });
    updateChecks = scheduleUpdateChecks(autoUpdater);

    // Boot the REST API if the user has it enabled
    const apiCfg = await loadApiConfig();
    if (apiCfg.enabled && apiCfg.apiKey) {
        const tls = ensureTlsCert();
        apiServer.start(apiCfg.port || 3002, apiCfg.apiKey, { key: tls.key, cert: tls.cert }, apiBindHost(apiCfg));
        console.log(`[RSM] REST API started on port ${apiCfg.port || 3002} (${apiBindHost(apiCfg)})`);
    } else {
        console.log('[RSM] REST API is disabled -- skipping startup');
    }

    // Boot the Citadel agent if configured
    const citadelCfg = await loadCitadelConfig();
    if (citadelCfg.enabled && citadelCfg.portalUrl && citadelCfg.agentToken && citadelCfg.orgSlug && citadelCfg.machSlug) {
        roninAgent.start(citadelCfg.portalUrl, citadelCfg.agentToken, citadelCfg.citadelApiUrl, citadelCfg.orgSlug, citadelCfg.machSlug);
        console.log('[RSM] Citadel agent started');
    } else {
        console.log('[RSM] Citadel agent disabled -- skipping startup');
    }
});

app.on('window-all-closed', () => {
    console.log('[RSM] window-all-closed -- quitting app');
    if (process.platform !== 'darwin') app.quit();
});

app.on('will-quit', () => {
    console.log('[RSM] will-quit -- stopping API server and shutting down');
    upkeepApp?.end();
    apiServer.stop();
    roninAgent.stop();
    supportLog.flush();
});


//      ____    _  _____  _       _        _ __   ____  ____
//     |  _ \  / \|_   _|/ \     | |      / \\ \ / /  _\ |  _ \
//     | | | |/ _ \ | | / _ \    | |     / _ \\ V /| |_) | |_) |
//     | |_| / ___ \| |/ ___ \   | |___ / ___ \| | |  __/|  __/
//     |____/_/   \_\_/_/   \_\  |_____/_/   \_\_| |_|   |_|
//

// --- SERVER LIST LOADING ---
function loadServers() {
    console.log('[RSM] loadServers -- reading servers.json from', DATA_FILE);
    const { servers, problem } = readServers(DATA_FILE);
    if (problem) {
        console.error('[RSM] loadServers --', problem);
        startupProblem = problem;
    }
    // Always start with every server Offline -- syncActiveServers() will
    // re-link any that are genuinely still running after the app loads.
    const result = servers.map(server => ({ ...normalizeServer(server), status: 'Offline', pid: null }));
    console.log(`[RSM] loadServers -- loaded ${result.length} server(s)`);
    return result;
}

// --- LIVE RELOAD WHEN servers.json IS EDITED EXTERNALLY ---
// Detects when a 3rd-party tool injects or removes servers by writing directly
// to servers.json, then pushes the updated list to the renderer without requiring
// a restart. Only fires when the set of server IDs actually changes.
(function watchServersFile() {
    const dataDir      = path.dirname(DATA_FILE);
    const dataBasename = path.basename(DATA_FILE);
    let debounce       = null;

    const reloadIfChanged = () => {
        if (!fs.existsSync(DATA_FILE)) return;
        try {
            const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
            if (!Array.isArray(raw)) throw new Error('the file does not contain a list');
            if (liveReadProblem || startupProblem) {
                // A readable file was put in place from outside RSM.
                liveReadProblem = false;
                startupProblem = null;
                clearIncomplete(DATA_FILE);
                roninAgent.announce();
            }

            const currentIds = new Set(managedServers.map(managedServer => managedServer.id));
            const fileIds    = new Set(raw.map(fileServer => fileServer.id));
            const hasNew     = raw.some(fileServer => !currentIds.has(fileServer.id));
            const hasRemoved = managedServers.some(managedServer => !fileIds.has(managedServer.id));
            if (!hasNew && !hasRemoved) return;

            managedServers = raw.map(normalizeServer).map(fileServer => {
                const existing = managedServers.find(existingServer => existingServer.id === fileServer.id);
                if (existing) return { ...fileServer, status: existing.status, pid: existing.pid, logs: existing.logs || fileServer.logs };
                return { ...fileServer, status: 'Offline', pid: null };
            });

            publishServerList({ refreshWindow: true });
            console.log(`[RSM] servers.json changed externally — reloaded ${managedServers.length} server(s)`);
        } catch (error) {
            console.error('[RSM] Failed to reload servers.json after external edit:', error);
            liveReadProblem = true;
            roninAgent.announce();
        }
    }

    fs.watch(dataDir, (event, filename) => {
        if (filename !== dataBasename) return;
        clearTimeout(debounce);
        debounce = setTimeout(reloadIfChanged, 300);
    });
})();

// --- API CONFIG LOAD / SAVE ---
// Secrets are encrypted through safeStorage's async API, so config reads and
// writes are async too. Writes go through one queue so two quick saves cannot
// land on disk out of order.
let _configWriteQueue = Promise.resolve();
function enqueueConfigWrite(writeTask) {
    const queuedWrite = _configWriteQueue.then(writeTask);
    _configWriteQueue = queuedWrite.catch(() => {});
    return queuedWrite;
}

async function loadApiConfig() {
    if (fs.existsSync(API_CONFIG_FILE)) {
        try {
            const cfg = JSON.parse(fs.readFileSync(API_CONFIG_FILE, 'utf8'));
            const { secret, shouldRewrite } = await secretStore.reveal(cfg.apiKey);
            cfg.apiKey = secret;
            console.log('[RSM] loadApiConfig -- loaded:', { enabled: cfg.enabled, port: cfg.port });
            // Upgrade a plaintext key written by an older version.
            if (cfg.apiKey && shouldRewrite) {
                try {
                    await enqueueConfigWrite(async () => {
                        fs.writeFileSync(API_CONFIG_FILE, JSON.stringify({ ...cfg, apiKey: await secretStore.protect(cfg.apiKey) }, null, 2));
                    });
                } catch (error) { console.warn('[RSM] Could not encrypt api-config.json:', error.message); }
            }
            return cfg;
        } catch (error) {
            console.error('[RSM] Failed to load api-config.json:', error);
        }
    }
    return { enabled: false, port: 3002, apiKey: '', lanAccess: false };
}

// Resolve the interface the REST API binds to. Loopback by default; only expose
// to the LAN (0.0.0.0) when the operator has explicitly enabled lanAccess.
function apiBindHost(cfg) {
    return cfg && cfg.lanAccess ? '0.0.0.0' : '127.0.0.1';
}

async function saveApiConfig(config) {
    console.log('[RSM] saveApiConfig -- saving:', { enabled: config.enabled, port: config.port });
    await enqueueConfigWrite(async () => {
        fs.writeFileSync(API_CONFIG_FILE, JSON.stringify({ ...config, apiKey: await secretStore.protect(config.apiKey) }, null, 2));
    });
    // Write a convenience file ArkenBot / external tools can read to get the key and cert fingerprint
    try {
        const tls        = ensureTlsCert();
        const rsmApiPath = path.join(app.getPath('appData'), 'rsm-api.json');
        fs.writeFileSync(rsmApiPath, JSON.stringify({
            url:         `https://localhost:${config.port || 3002}`,
            apiKey:      config.apiKey || '',
            port:        config.port || 3002,
            fingerprint: tls.fingerprint
        }, null, 2));
    } catch (error) {
        console.warn('[RSM] Could not write rsm-api.json:', error.message);
    }
}

// Generates (or loads from cache) a self-signed TLS cert for the REST API.
// Returns { key, cert, fingerprint } -- fingerprint is SHA-256 in AA:BB:CC format.
function ensureTlsCert() {
    if (fs.existsSync(TLS_CERT_FILE) && fs.existsSync(TLS_KEY_FILE)) {
        try {
            const cert = fs.readFileSync(TLS_CERT_FILE, 'utf8');
            const key  = fs.readFileSync(TLS_KEY_FILE,  'utf8');
            const x509 = new crypto.X509Certificate(cert);
            return { key, cert, fingerprint: x509.fingerprint256 };
        } catch (error) {
            console.warn('[RSM-TLS] Could not read existing cert, regenerating:', error.message);
        }
    }

    const selfsigned = require('selfsigned');
    const attrs = [{ name: 'commonName', value: 'ronin-server-manager' }];
    const pems  = selfsigned.generate(attrs, { days: 3650, algorithm: 'sha256', keySize: 2048 });

    fs.writeFileSync(TLS_CERT_FILE, pems.cert, { mode: 0o600 });
    fs.writeFileSync(TLS_KEY_FILE,  pems.private, { mode: 0o600 });

    const x509 = new crypto.X509Certificate(pems.cert);
    console.log(`[RSM-TLS] Generated new TLS cert. Fingerprint: ${x509.fingerprint256}`);
    return { key: pems.private, cert: pems.cert, fingerprint: x509.fingerprint256 };
}

// --- GET SERVER LIST ---
ipcMain.handle('get-servers', () => {
    console.log(`[RSM] get-servers -- returning ${managedServers.length} server(s)`);
    return managedServers;
});

// --- SAVE SERVER LIST (with persistence logic for running servers) ---
ipcMain.on('save-servers', (event, updatedList) => {
    if (!Array.isArray(updatedList)) return;
    console.log(`[RSM] save-servers -- merging ${updatedList.length} server(s) and persisting`);
    if (managedServers.some(existing => !updatedList.some(kept => kept.id === existing.id))) confirmServerList();
    managedServers = updatedList.map(newSrv => {
        const existing = managedServers.find(managedServer => managedServer.id === newSrv.id);
        return {
            ...newSrv,
            // Kept by the main process; the window's copy may be older.
            upkeep: existing?.upkeep,
            schedules: existing?.schedules,
            autoUpdate: existing?.autoUpdate,
            oxide: existing?.oxide,
            backupPaths: existing?.backupPaths,
            lastMemoryMB: existing?.lastMemoryMB,
            autoRestart: existing ? existing.autoRestart : newServer(newSrv).autoRestart,
            installedFolder: existing?.installedFolder,
            pid: existing ? existing.pid : null,
            status: existing ? existing.status : 'Offline',
            logs: existing ? existing.logs : ""
        };
    });

    persistServers();
    publishServerList();
    console.log("[RSM] Server list saved (Persistence maintained for active servers).");
});

// --- CONSOLE OUTPUT HELPER ---
// Sends console output to the renderer AND appends to the managedServer log buffer
// so the REST API /logs endpoint always has current content.
const MAX_LOG_LINES = 500;
const consoleListeners = new Set(); // player-channel.js reading a console reply

function sendConsoleOut(event, id, msg) {
    event.reply('console-out', { id, msg });
    for (const listener of consoleListeners) listener(id, msg);
    // Forward to the Citadel portal SSE stream (no-op if the agent is offline).
    roninAgent.notifyConsoleOutput(id, msg);
    upkeepApp?.consoleLine(id, msg);
    supportLog.add(id, msg);
    const idx = managedServers.findIndex(managedServer => managedServer.id === id);
    if (idx === -1) return;
    const current = managedServers[idx].logs || '';
    const combined = current + msg;
    const lines = combined.split('\n');
    managedServers[idx].logs = lines.slice(-MAX_LOG_LINES).join('\n');
}

// --- LAUNCH ON STARTUP TOGGLE ---
// Tells a launch by Windows apart from the owner opening RSM.
ipcMain.on('update-startup-settings', (event, isEnabled) => {
    // From source the "app" is electron.exe, which must not be registered.
    if (!app.isPackaged) return;
    app.setLoginItemSettings({
        openAtLogin: !!isEnabled,
        path: app.getPath('exe'),
        args: [STARTED_WITH_WINDOWS],
    });
    console.log(`[RSM] Launch on startup set to: ${isEnabled}`);
});

// --- API SERVER SETTINGS ---
ipcMain.handle('get-api-config', () => loadApiConfig());

ipcMain.on('save-api-config', async (event, config) => {
    console.log(`[RSM] save-api-config -- enabled: ${config.enabled} | port: ${config.port}`);
    try {
        await saveApiConfig(config);
    } catch (error) {
        console.error('[RSM] save-api-config -- could not save, leaving the API server as it was:', error.message);
        return;
    }
    if (config.enabled && config.apiKey) {
        const tls = ensureTlsCert();
        apiServer.start(config.port || 3002, config.apiKey, { key: tls.key, cert: tls.cert }, apiBindHost(config));
    } else {
        apiServer.stop();
    }
    console.log(`[RSM] API server ${config.enabled ? `started on port ${config.port}` : 'stopped'}.`);
});

ipcMain.handle('regenerate-api-key', async () => {
    console.log('[RSM] regenerate-api-key -- generating new API key');
    const config = await loadApiConfig();
    config.apiKey = apiServer.generateApiKey();
    if (!config.port) config.port = 3002;
    await saveApiConfig(config);
    if (config.enabled) {
        const tls = ensureTlsCert();
        apiServer.start(config.port, config.apiKey, { key: tls.key, cert: tls.cert }, apiBindHost(config));
    }
    console.log('[RSM] API key regenerated.');
    return config;
});

// --- ADMIN CHECK ---
// fltmc.exe (filter manager control) only succeeds for an elevated process and,
// unlike the old `net session`, does not depend on the Server service running --
// `net session` reported "not Administrator" whenever that service was stopped.
function _isElevated() {
    return new Promise((resolve) => {
        execFile('fltmc.exe', [], { windowsHide: true }, (error) => resolve(!error));
    });
}

ipcMain.handle('check-admin', async () => {
    console.log('[RSM] check-admin -- checking for Administrator privileges');
    const isAdmin = await _isElevated();
    console.log(`[RSM] check-admin -- result: ${isAdmin ? 'Administrator' : 'Standard user'}`);
    return isAdmin;
});

// Tests whether this (possibly unelevated) process can actually terminate the
// target PID, via a direct OpenProcess(PROCESS_TERMINATE) probe -- the same check
// Windows itself performs. This catches servers running at a higher integrity
// level (e.g. started elevated) that Stop-Process/taskkill would silently fail
// against, so the UI can tell the user to restart RSM as Administrator instead
// of pretending the stop worked.
async function _canTerminateProcess(rawProcessId) {
    const processId = parseProcessId(rawProcessId);
    // Fail-open on diagnostic problems -- never block a stop attempt that might
    // otherwise have worked just because this probe itself couldn't run.
    if (processId === null) return true;

    const probeResult = await runPowerShellScript(`
Add-Type @'
using System;
using System.Runtime.InteropServices;
public class RsmProcAccess {
    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, int dwProcessId);
    [DllImport("kernel32.dll")]
    public static extern bool CloseHandle(IntPtr hObject);
}
'@
$handle = [RsmProcAccess]::OpenProcess(0x0001, $false, ${processId})
if ($handle -ne [IntPtr]::Zero) { [RsmProcAccess]::CloseHandle($handle) | Out-Null; Write-Output 'YES' } else { Write-Output 'NO' }`.trim());

    if (probeResult.error || !probeResult.stdout) return true;
    return probeResult.stdout.trim().includes('YES');
}


//      _        _   _   _ _   _  ____ _   _   ____  _____ ______     _______ ____
//     | |      / \ | | | | \ | |/ ___| | | | / ___|| ____|  _ \ \   / / ____|  _ \
//     | |     / _ \| | | |  \| | |   | |_| | \___ \|  _| | |_) \ \ / /|  _| | |_) |
//     | |___ / ___ \ |_| | |\  | |___|  _  |  ___) | |___|  _ < \ V / | |___|  _ <
//     |_____/_/   \_\___/|_| \_|\____|_| |_| |____/|_____|_| \_\ \_/  |_____|_| \_\
//

// --- SERVER START LOGIC ---
// An exit sooner than this is a failed start, not a crash worth auto-restarting.
const CRASH_MINIMUM_UPTIME_MILLISECONDS = 20_000;
const LOG_WARNING_DELAY_MILLISECONDS = 5 * 60_000;
const WRAPPER_CHECK_DELAY_MILLISECONDS = 10_000;

function replyToWindow() {
    return { reply: (channel, data) => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, data); } };
}

function setStoredStatus(serverId, status, pid = null) {
    const stored = managedServers.find(managedServer => managedServer.id === serverId);
    if (!stored) return;
    stored.status = status;
    stored.pid = pid;
}

ipcMain.on('start-server', (event, requested) => {
    const srv = { ...requested, status: 'Starting', pid: null };
    console.log(`[RSM] start-server -- name: "${srv.name}" | type: ${srv.type} | category: ${findServType(srv)}`);

    const running = activeProcesses[srv.id];
    if (running || startingServers.has(srv.id)) {
        event.reply('system-info', `[RSM-WARN] "${srv.name}" is already running or starting.`);
        if (running) event.reply('status-change', { id: srv.id, status: 'Online', pid: running.pid, startedAt: running.startedAt });
        return;
    }
    const doing = upkeepApp?.startBlocked(srv.id);
    if (doing) {
        event.reply('system-info', `[RSM-WARN] "${srv.name}" is ${doing}. Start it when that has finished.`);
        return;
    }
    event.reply('system-info', `[RSM] Gathering information for: ${srv.name}`);
    const clashes = quickSetup.sharedControlPort(srv, managedServers);
    if (clashes.length) {
        event.reply('system-info', `[RSM-WARN] "${srv.name}" and ${clashes.map(name => `"${name}"`).join(', ')} are set to the same control port (${srv.apiPort}). Commands may reach the wrong server. Give each server its own port.`);
    }

    let child = null;
    let launch = null;
    let isOnline = false;
    let isFinished = false;
    let onlineAt = 0;
    let gameVanished = false; // a batch file's game ended while the batch kept waiting
    let searchRetry = null;
    let stopPerformanceMonitoring = null;
    let logWatcher = null;
    const timers = [];

    function stopWatching() {
        if (stopPerformanceMonitoring) { stopPerformanceMonitoring(); stopPerformanceMonitoring = null; }
        if (logWatcher) { logWatcher.stop(); logWatcher = null; }
        if (searchRetry) { clearInterval(searchRetry); searchRetry = null; }
        timers.forEach(clearTimeout);
    }

    function goOffline(crash, asked = false) {
        isFinished = true;
        stopWatching();
        startingServers.delete(srv.id);
        loading.ended(srv.id);
        setStoredStatus(srv.id, 'Offline');
        if (crash) noteCrash(srv.id);
        event.reply('status-change', { id: srv.id, status: 'Offline', crash, asked });
        roninAgent.notifyStatusChange(srv.id, 'Offline', null);
    }

    function failStart(reason) {
        if (isFinished) return;
        event.reply('system-info', `[RSM-ERR] "${srv.name}" did not start: ${reason}`);
        serverEvents.record(srv.id, expectedExits.has(srv.id) ? 'server-stopped' : 'start-failed');
        goOffline();
    }

    function stopServerCleanup(exitCode = null) {
        if (isFinished) return;
        const wasExpected = expectedExits.delete(srv.id);
        const restartSrv = pendingRestarts[srv.id];
        delete pendingRestarts[srv.id];
        delete activeProcesses[srv.id];
        delete serverStats[srv.id];
        upkeepApp?.serverExited(srv.id);

        const uptime = Date.now() - onlineAt;
        const failedExit = !wasExpected && !restartSrv && exitCode !== 0;
        if (failedExit && uptime < CRASH_MINIMUM_UPTIME_MILLISECONDS) {
            event.reply('system-info', `[RSM-ERR] "${srv.name}" exited during startup${exitCode === null ? '' : ` (code ${exitCode})`}. Check its console output and launch settings.`);
        }
        const crashed = failedExit && uptime >= CRASH_MINIMUM_UPTIME_MILLISECONDS;
        // A crash is raised where it goes into the history.
        if (!crashed) serverEvents.record(srv.id, failedExit ? 'start-failed' : 'server-stopped');
        goOffline(crashed ? { time: new Date().toLocaleTimeString() } : undefined, wasExpected || Boolean(restartSrv));
        event.reply('system-info', `[RSM] ${srv.name} is now Offline.`);

        if (restartSrv) {
            console.log(`[RSM] restart-server -- restarting "${restartSrv.name}" after cleanup`);
            setTimeout(() => ipcMain.emit('start-server', replyToWindow(), restartSrv), 1500);
        }
    }

    // Monitors statsPid; when it is only a wrapper's child, falls back to the wrapper.
    function startHeartbeat(statsPid, ownerPid) {
        if (stopPerformanceMonitoring) stopPerformanceMonitoring();
        if (activeProcesses[srv.id]) activeProcesses[srv.id].statsPid = statsPid;
        stopPerformanceMonitoring = watchServerPerformance(srv, statsPid, () => {
            // A direct child tells us its exit code, which separates a clean stop from a crash.
            if (statsPid === ownerPid) {
                stopServerCleanup(gameExitCode({ directLaunch: useDirectLaunch, gameVanished, childExitCode: child.exitCode }));
                return;
            }
            startHeartbeat(ownerPid, ownerPid);
            if (launch?.isBatch) timers.push(setTimeout(() => followWrappedProcess(ownerPid), 3000));
        });
    }

    // Batch files (Project Zomboid) and Unreal launchers (PalServer.exe,
    // FactoryServer.exe) run the game as a child, which is what uses CPU and RAM.
    async function followWrappedProcess(ownerPid) {
        const wrapperPrefix = path.basename(srv.path, path.extname(srv.path)).toLowerCase() + '-';
        const children = await listChildProcesses(ownerPid);
        const game = (children || []).find(childProcess => {
            const name = childProcess.name.toLowerCase();
            return launch?.isBatch ? name !== 'conhost.exe' : name.startsWith(wrapperPrefix);
        });
        if (isFinished || !children) return;
        if (game) {
            startHeartbeat(game.processId, ownerPid);
        } else if (launch?.isBatch && child.stdin.writable) {
            // Nothing left running: the batch is sitting at PAUSE.
            gameVanished = true;
            child.stdin.write('\r\n');
        }
    }

    function finalizeProcess(pid) {
        if (isOnline || isFinished) return;
        isOnline = true;
        onlineAt = Date.now();
        if (searchRetry) { clearInterval(searchRetry); searchRetry = null; }
        startingServers.delete(srv.id);
        srv.pid = pid;
        srv.status = 'Online';
        setStoredStatus(srv.id, 'Online', pid);
        activeProcesses[srv.id] = { pid, statsPid: pid, shell: child, cleanup: stopServerCleanup, startedAt: onlineAt, isBatch: !!launch?.isBatch };

        event.reply('system-info', `[RSM] ${srv.name} is now Online with PID ${pid}.`);
        event.reply('status-change', { id: srv.id, status: 'Online', pid, startedAt: onlineAt });
        roninAgent.notifyStatusChange(srv.id, 'Online', pid);
        serverEvents.record(srv.id, 'server-started');
        usage.serverStarted(srv).catch(error => console.warn(`[RSM] History: ${error.message}`));

        startHeartbeat(pid, pid);
        timers.push(setTimeout(() => followWrappedProcess(pid), WRAPPER_CHECK_DELAY_MILLISECONDS));
    }

    startingServers.add(srv.id);
    expectedExits.delete(srv.id);
    setStoredStatus(srv.id, 'Starting');
    // A slow game can take minutes; the portal should not show it as Offline meanwhile.
    roninAgent.notifyStatusChange(srv.id, 'Starting', null);

    if (!srv.path || !fs.existsSync(srv.path)) {
        failStart(`the executable was not found at "${srv.path || ''}".`);
        return;
    }

    const workingDir = srv.workingDir || path.dirname(srv.path);
    const exeName = path.basename(srv.path);
    const extension = path.extname(srv.path).toLowerCase();
    // .jar and .ps1 cannot be started by the PowerShell bridge.
    const useDirectLaunch = findServType(srv) === 'DIRECT_CONSOLE' || extension === '.jar' || extension === '.ps1';

    try {
        if (useDirectLaunch) {
            launch = buildLaunch({ exePath: srv.path, args: srv.args, type: srv.type });
            child = spawn(launch.command, launch.args, { cwd: workingDir, shell: false, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: launch.isBatch, ...launch.options });
        } else {
            // Start-Process passes this string through as the command line, so
            // the user's own quoting is preserved.
            const argumentText = String(srv.args || '').replace(/[\r\n]+/g, ' ').trim();
            const argumentListClause = argumentText === '' ? '' : ` -ArgumentList '${escapePowerShellLiteral(argumentText)}'`;
            const psScript = `${ALLOW_CTRL_C_SCRIPT}; $p = Start-Process -FilePath '${escapePowerShellLiteral(srv.path)}'${argumentListClause} -WorkingDirectory '${escapePowerShellLiteral(workingDir)}' -WindowStyle Hidden -PassThru; Write-Output "PID_MARKER:$($p.Id)"; while($null -ne (Get-Process -Id $p.Id -ErrorAction SilentlyContinue)) { Start-Sleep -Seconds 5 }`;
            const encodedCmd = Buffer.from(psScript, 'utf16le').toString('base64');
            child = spawn('powershell.exe', [
                '-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encodedCmd
            ], { cwd: workingDir, shell: false, stdio: ['pipe', 'pipe', 'pipe'] });
        }
    } catch (error) {
        failStart(error.message);
        return;
    }

    child.on('error', (error) => {
        const hint = error.code === 'ENOENT' && launch?.command === 'java' ? ' Java is not installed or not on PATH.' : '';
        failStart(`${error.message}.${hint}`);
    });
    child.stdin.on('error', (error) => DebugLog(`stdin for ${srv.name}: ${error.message}`));
    // Some games read their console as two-byte text; every later write follows.
    loadRegistry()
        .then(registry => {
            child.stdin.setDefaultEncoding(registry[srv.type]?.backend?.consoleEncoding || 'utf8');
            const backend = registry[srv.type]?.backend;
            if (srv.logPath && !isFinished) loading.started(srv.id, backend?.loadedText, backend?.startFailures);
        })
        .catch(error => DebugLog(`console encoding for ${srv.name}: ${error.message}`));

    if (useDirectLaunch) {
        child.once('spawn', () => finalizeProcess(child.pid));
    } else {
        if (srv.logPath) {
            // The game may not have replaced the last run's log yet.
            logWatcher = startLogging(srv.logPath, event, srv, { since: Date.now() - 5000 });
            timers.push(setTimeout(() => {
                if (logWatcher && !logWatcher.hasFile()) {
                    event.reply('system-info', `[RSM-WARN] "${srv.name}" -- no log file has appeared at ${srv.logPath}. Console output will stay empty until it does.`);
                }
            }, LOG_WARNING_DELAY_MILLISECONDS));
        }
        // Fallback if the bridge never reports the PID.
        timers.push(setTimeout(() => {
            if (isOnline || !child.pid) return;
            searchRetry = setInterval(() => performSearch(child.pid, exeName, workingDir, finalizeProcess), 3000);
        }, 5000));
    }

    child.stdout.on('data', (data) => {
        let msg = data.toString();
        if (!msg.endsWith('\n')) msg += '\n';
        DebugConsoleLogs(`[STDOUT][${srv.name}]: ${msg.trim()}`);

        if (useDirectLaunch) {
            sendConsoleOut(event, srv.id, msg);
            return;
        }
        const pidMatch = msg.match(/PID_MARKER:(\d+)/);
        if (pidMatch) finalizeProcess(parseInt(pidMatch[1], 10));
    });

    let inCliXml = false;
    let warnedAboutJava = false;
    child.stderr.on('data', (data) => {
        const msg = data.toString();
        if (DebugActive) console.log(`[STDERR][${srv.name}]: ${msg.trim()}`);

        // PowerShell serializes its Error/Warning/Progress/Verbose streams as
        // CliXml whenever stderr is redirected to a pipe. A payload can span
        // several 'data' events, so track the block across chunks.
        if (!inCliXml && msg.trim().startsWith('#< CLIXML')) inCliXml = true;
        if (inCliXml) {
            if (msg.includes('</Objs>')) inCliXml = false;
            return;
        }

        sendConsoleOut(event, srv.id, `[WARN] ${msg}`);
        if (!warnedAboutJava && msg.includes('UnsupportedClassVersionError')) {
            warnedAboutJava = true;
            event.reply('system-info', `[RSM-ERR] "${srv.name}" needs a newer Java than the one that ran it. Minecraft 26.1 and later need Java 25.`);
        }
    });

    child.on('close', (code) => {
        DebugLog(`Process for ${srv.name} closed with code ${code}.`);
        if (!isOnline) failStart(`it exited immediately (code ${code}). Check the path and try running RSM as Administrator.`);
        // The bridge can die while the game lives on; the performance monitor covers it.
        else if (useDirectLaunch) stopServerCleanup(gameVanished ? null : code);
    });
});


//      ____  _____ ___  ____    ____  _____ ______     _______ ____
//     / ___|_   _/ _ \|  _ \  / ___|| ____|  _ \ \   / / ____|  _ \
//     \___ \ | || | | | |_) | \___ \|  _| | |_) \ \ / /|  _| | |_) |
//      ___) || || |_| |  __/   ___) | |___|  _ < \ V / | |___|  _ <
//     |____/ |_| \___/|_|     |____/|_____|_| \_\ \_/  |_____|_| \_\
//

// --- SERVER STOP LOGIC ---

const DEFAULT_GRACEFUL_STOP_SECONDS = 60;

// Runs a Windows tool directly (no shell, so no quoting/injection concerns).
// Resolves { error, stdout, stderr } and never rejects.
function runExecutable(executableName, argumentList) {
    return new Promise((resolve) => {
        execFile(executableName, argumentList, { windowsHide: true, timeout: 60_000 }, (error, stdout, stderr) => {
            resolve({ error, stdout: stdout || '', stderr: stderr || '' });
        });
    });
}

// signal 0 tests for existence without touching the process. EPERM means it
// exists but belongs to someone we may not signal -- still running.
function isProcessRunning(processId) {
    try {
        process.kill(processId, 0);
        return true;
    } catch (error) {
        return error.code === 'EPERM';
    }
}

async function waitForProcessExit(processId, timeoutMilliseconds, onWait = null) {
    const deadline = Date.now() + timeoutMilliseconds;
    while (Date.now() < deadline) {
        if (!isProcessRunning(processId)) return true;
        if (onWait) onWait();
        await new Promise(resolve => setTimeout(resolve, 1000));
    }
    return !isProcessRunning(processId);
}

// The game's own config says how to ask it to save and quit (backend.gracefulStop).
// Looked up at stop time so a config fix applies to servers saved long ago.
async function lookupGracefulStopPlan(srv) {
    try {
        const registry = await loadRegistry();
        return (registry[srv.type] && registry[srv.type].backend && registry[srv.type].backend.gracefulStop) || null;
    } catch {
        return null;
    }
}

ipcMain.on('stop-server', async (event, srvId) => {
    console.log(`[RSM] stop-server -- srvId: ${srvId}`);
    DebugLog(`Received stop-server request for ID: ${srvId}`);
    event.reply('system-info', `[RSM] Stop signal received for: ${srvId}`);

    let processInfo = activeProcesses[srvId] || activeProcesses[String(srvId)];
    DebugLog(`Initial lookup for ${srvId}:`, processInfo ? `PID ${processInfo.pid}` : "Not found");

    if (!processInfo) {
        const foundKey = Object.keys(activeProcesses).find(key =>
            String(activeProcesses[key].pid) === String(srvId)
        );
        if (foundKey) processInfo = activeProcesses[foundKey];
        DebugLog(`Attempted alternative lookup for ${srvId}. Found key: ${foundKey || "None"}`);
    }

    if (!processInfo || !processInfo.pid) {
        event.reply('system-info', `[RSM-WARN] Stop failed: No active process found for ${srvId}`);
        DebugLog(`No process info found for ${srvId}. Active processes:`, activeProcesses);
        return;
    }

    const { shell, cleanup, serviceName } = processInfo;
    const pid = parseProcessId(processInfo.pid);
    if (pid === null) {
        event.reply('system-info', `[RSM-WARN] Stop failed: invalid process id for ${srvId}`);
        return;
    }
    const resolvedServerId = Object.keys(activeProcesses).find(key => activeProcesses[key] === processInfo);
    const srv = managedServers.find(managedServer => managedServer.id === resolvedServerId);
    const srvName = srv ? srv.name : srvId;
    let unsaved = loading.isLoading(resolvedServerId);
    const noteUnsaved = () => { if (unsaved && resolvedServerId) serverEvents.record(resolvedServerId, 'stopped-without-save'); };
    if (unsaved) {
        event.reply('system-info', `[RSM-WARN] "${srvName}" is still loading and cannot save yet. Shutting it down closes it without saving.`);
    }

    // Some servers end up running at a higher integrity level than RSM (e.g.
    // launched elevated by something else). Stop-Process/taskkill silently fail
    // against those, so probe first and tell the user why instead of pretending.
    if (!(await _canTerminateProcess(pid)) && !(await _isElevated())) {
        console.log(`[RSM] stop-server -- PID ${pid} requires elevation, RSM is not elevated. Aborting.`);
        event.reply('elevation-required', { srvId, srvName, pid });
        event.reply('system-info', `[RSM-WARN] "${srvName}" is running with elevated permissions RSM does not have. Restart RSM as Administrator to manage it.`);
        // restart-server sets pendingRestarts before calling stop-server, expecting
        // cleanup() to consume it once the process actually exits. Since cleanup()
        // never runs on this early-return path, clear it here too -- otherwise a
        // blocked restart silently fires later, whenever this server is next
        // stopped through some other path (e.g. after RSM is relaunched elevated).
        if (pendingRestarts[srvId]) {
            delete pendingRestarts[srvId];
            event.reply('system-info', `[RSM] Restart for "${srvName}" cancelled -- elevation required.`);
        }
        return;
    }

    if (resolvedServerId) expectedExits.add(resolvedServerId);
    event.reply('system-info', `[RSM] Identifying PID ${pid}. Sending graceful shutdown sequence...`);
    DebugLog(`Preparing to stop PID ${pid} -- shell: ${!!shell}, service: ${serviceName || 'none'}`);

    // Step 1: ask the game to save and exit using the method its config declares.
    // This replaces a fixed "/save-all /stop /exit" that was written to EVERY
    // console server (wrong for all but Minecraft) followed by a 2-second wait
    // and a hard kill -- too short for any real world save. Servers started as
    // Windows services are left to the service manager (step 2) so its recovery
    // settings don't restart them behind our back.
    const stopPlan = (!serviceName && srv) ? await lookupGracefulStopPlan(srv) : null;
    if (stopPlan) {
        event.reply('system-info', `[RSM] Asking "${srvName}" to save and shut down (${stopPlan.transport})...`);
        try {
            await serverProtocols.requestGracefulStop(srv, stopPlan, { standardInput: shell && shell.stdin, pid });
            const gracePeriodSeconds = stopPlan.timeoutSeconds || DEFAULT_GRACEFUL_STOP_SECONDS;
            event.reply('system-info', `[RSM] Stop request delivered. Waiting up to ${gracePeriodSeconds}s for PID ${pid} to exit...`);
            // Batch files often end with PAUSE, which waits for a key press.
            const releasePause = processInfo.isBatch ? () => { if (shell?.stdin?.writable) shell.stdin.write('\r\n'); } : null;
            if (await waitForProcessExit(pid, gracePeriodSeconds * 1000, releasePause)) {
                event.reply('system-info', `[RSM] PID ${pid} exited cleanly.`);
                noteUnsaved();
                if (typeof cleanup === 'function') cleanup();
                return;
            }
            event.reply('system-info', `[RSM-WARN] "${srvName}" did not exit within ${gracePeriodSeconds}s -- closing it now.`);
            unsaved = true;
        } catch (error) {
            event.reply('system-info', `[RSM-WARN] Graceful stop request failed (${error.message}) -- closing the server now. The world may not have been saved, so check the last autosave.`);
            unsaved = true;
        }
    }

    // Confirms the process has actually exited before declaring it Offline. A stop
    // command succeeding only means the signal was accepted -- SCM stop is async,
    // and a stale/wrong PID (e.g. from a Pass 3 order-based relink match) silently
    // no-ops. If it is still alive here, leave cleanup to the performance monitor
    // (which sees the process disappear) instead of lying about the state.
    const confirmAndCleanup = async (waitSeconds) => {
        if (await waitForProcessExit(pid, waitSeconds * 1000)) {
            event.reply('system-info', `[RSM] PID ${pid} confirmed stopped.`);
            noteUnsaved();
            if (typeof cleanup === 'function') cleanup();
        } else {
            event.reply('system-info', `[RSM-WARN] PID ${pid} is still running after the stop request -- it may still be shutting down, or Force Kill may be needed.`);
        }
    };

    // Step 2: Service stop (servers re-linked from a Windows service) or a polite
    // window close followed by a forced stop (servers started directly by RSM).
    if (serviceName) {
        // Proper SCM stop -- prevents the service from auto-restarting
        event.reply('system-info', `[RSM] Stopping Windows service "${serviceName}"...`);
        const serviceStop = await runExecutable('sc.exe', ['stop', serviceName]);
        if (serviceStop.error) {
            event.reply('system-info', `[RSM-WARN] sc stop failed, falling back to Stop-Process: ${serviceStop.stderr || serviceStop.stdout || serviceStop.error.message}`);
            await runPowerShellScript(`Stop-Process -Id ${pid} -Force -ErrorAction SilentlyContinue`);
            await confirmAndCleanup(10);
        } else {
            event.reply('system-info', `[RSM] Service "${serviceName}" stop signal sent.`);
            await confirmAndCleanup(30);
        }
    } else {
        // CloseMainWindow only works for processes that have a window; give those
        // up to 15 s to save and exit before forcing. Headless servers have no
        // window, so go straight to the forced stop rather than waiting for nothing.
        const closeOutcome = await runPowerShellScript(
            `$target = Get-Process -Id ${pid} -ErrorAction SilentlyContinue\n` +
            `if ($target -and $target.CloseMainWindow()) { [void]$target.WaitForExit(15000) }`
        );
        if (closeOutcome.error) {
            event.reply('system-info', `[RSM-DEBUG] OS Signal Feedback: ${closeOutcome.stderr.trim() || "Process may have already closed."}`);
        }
        // /T takes the child processes too: killing only a launcher or batch
        // shell leaves the game itself running and holding its ports.
        if (isProcessRunning(pid)) await runExecutable('taskkill.exe', ['/F', '/T', '/PID', String(pid)]);
        await confirmAndCleanup(10);
    }
});

// --- FORCE KILL LOGIC ---
// `done` tells the Citadel relay how it went.
ipcMain.on('kill-server', async (event, rawProcessId, done = () => {}) => {
    console.log(`[RSM] kill-server -- PID: ${rawProcessId}`);
    const pid = parseProcessId(rawProcessId);
    if (pid === null) {
        event.reply('system-info', '[RSM-WARN] Force kill ignored: invalid process id.');
        done('Server is not running');
        return;
    }

    // Look up service name in case this process is a Windows service --
    // sc stop prevents SCM from auto-restarting it after taskkill
    const processEntry = Object.entries(activeProcesses).find(([, processInfo]) => processInfo.pid === pid);
    const serviceName = processEntry?.[1]?.serviceName || null;

    // Same elevation boundary as stop-server -- taskkill fails silently (non-zero
    // exit, already surfaced above) against a higher-integrity process, so tell
    // the user why up front instead of leaving them with a generic error.
    if (!(await _canTerminateProcess(pid)) && !(await _isElevated())) {
        const srvId   = processEntry?.[0];
        const srvName = managedServers.find(managedServer => managedServer.id === srvId)?.name || `PID ${pid}`;
        console.log(`[RSM] kill-server -- PID ${pid} requires elevation, RSM is not elevated. Aborting.`);
        event.reply('elevation-required', { srvId, srvName, pid });
        event.reply('system-info', `[RSM-WARN] "${srvName}" is running with elevated permissions RSM does not have. Restart RSM as Administrator to manage it.`);
        done('Server Manager needs to run as Administrator to stop this server');
        return;
    }

    if (processEntry) {
        expectedExits.add(processEntry[0]);
        delete pendingRestarts[processEntry[0]]; // killed means stay stopped
    }

    if (serviceName) {
        event.reply('system-info', `[RSM] Stopping service "${serviceName}" before force kill...`);
        await runExecutable('sc.exe', ['stop', serviceName]);
    } else {
        event.reply('system-info', `[RSM] Sending force kill to PID ${pid}...`);
    }

    const killOutcome = await runExecutable('taskkill.exe', ['/F', '/T', '/PID', String(pid)]);
    if (killOutcome.error) {
        console.error(`[RSM] kill-server -- taskkill failed for PID ${pid}:`, killOutcome.error.message);
        event.reply('system-info', `[RSM-WARN] Force kill failed for PID ${pid}: ${killOutcome.stderr.trim() || killOutcome.error.message}`);
        if (processEntry) expectedExits.delete(processEntry[0]);
        done(`Force kill failed: ${killOutcome.stderr.trim() || killOutcome.error.message}`);
    } else {
        console.log(`[RSM] kill-server -- process tree ${pid} force terminated`);
        const killedEntry = Object.entries(activeProcesses).find(([, processInfo]) => processInfo.pid === pid);
        if (killedEntry) killedEntry[1].cleanup();
        done();
    }
});

// --- AUTO-RESTART AFTER A CRASH, set per server ---
function setAutoRestart(serverId, enabled) {
    const srv = managedServers.find(managedServer => managedServer.id === serverId);
    if (!srv) return;
    srv.autoRestart = enabled === true;
    persistServers();
    if (mainWindow && !mainWindow.isDestroyed())
        mainWindow.webContents.send('auto-restart-changed', { id: serverId, enabled: srv.autoRestart });
}
ipcMain.on('set-auto-restart', (event, { id, enabled } = {}) => setAutoRestart(id, enabled));
// Older versions had one tick box for every server: hand it on to each, once.
ipcMain.on('adopt-auto-restart', () => {
    for (const srv of managedServers) srv.autoRestart ??= true;
    persistServers();
});

// --- MANUAL RE-SCAN ---
ipcMain.on('resync-servers', () => {
    console.log('[RSM] resync-servers -- manual re-scan triggered');
    if (mainWindow && !mainWindow.isDestroyed())
        mainWindow.webContents.send('system-info', '[RSM] Manual re-scan started...');
    syncActiveServers(true);
});

// Asked by the window before Shutdown and Stop All. Answers whether to go ahead.
ipcMain.handle('server:confirm-stop', async (event, ids) => {
    const names = managedServers.filter(server => Array.isArray(ids) && ids.includes(server.id) && loading.isLoading(server.id)).map(server => server.name);
    const question = confirmStopQuestion(names);
    return !question || (await dialog.showMessageBox(mainWindow, question)).response === 1;
});

// --- RESTART LOGIC ---
// Sets a pendingRestarts flag on the server, then fires stop-server.
// stopServerCleanup (in the start-server closure) detects the flag on process exit
// and re-emits start-server after a short delay -- no polling required.
ipcMain.on('restart-server', (event, srvId) => {
    console.log(`[RSM] restart-server -- srvId: ${srvId}`);
    const srv = managedServers.find(managedServer => managedServer.id === srvId);
    if (!srv) {
        console.warn(`[RSM] restart-server -- server ${srvId} not found`);
        event.reply('system-info', `[RSM-WARN] Restart failed: server not found`);
        return;
    }
    if (srv.status === 'Offline') {
        // Already stopped -- skip the stop step and start directly
        console.log(`[RSM] restart-server -- "${srv.name}" is Offline, starting directly`);
        ipcMain.emit('start-server', event, { ...srv });
        return;
    }
    // A flag left behind by a stop that cannot happen would restart it later.
    if (!activeProcesses[srvId]) {
        event.reply('system-info', `[RSM-WARN] Restart ignored: "${srv.name}" is not running yet.`);
        return;
    }
    pendingRestarts[srvId] = { ...srv };
    ipcMain.emit('stop-server', event, srvId);
    event.reply('system-info', `[RSM] Restart initiated for "${srv.name}" -- stopping first...`);
});


//      ___ ___  _   _ ____  ___  _     _____     ____  ___  __  __ __  __    _    _   _ ____  ____
//     / __/ _ \| \ | / ___||_ _|| |   | ____|   / ___/ _ \|  \/  |  \/  |  / \  | \ | |  _ \/ ___|
//    | (_| | | |  \| \___ \ | | | |   |  _|    | |  | | | | |\/| | |\/| | / _ \ |  \| | | | \___ \
//    \__ | |_| | |\  |___) || | | |___| |___   | |__| |_| | |  | | |  | |/ ___ \| |\  | |_| |___) |
//    |___/\___/|_| \_|____/|___||_____|_____|   \____\___/|_|  |_|_|  |_/_/   \_|_| \_|____/|____/
//

// --- LOG TAILING FUNCTION ---
const startLogging = (logPath, event, srv, { since } = {}) => {
    // Per-game noise patterns are declared in that game's own config
    // (backend.logNoisePatterns): lowercase substrings checked against the raw line.
    const cleanAndFormat = (incomingText) => keepLines(incomingText, srv, maskRegistry?.[srv.type])
        .split('\n')
        .map(line => line.replace(/Thread:\s+\d+\s+->\s+/, '| '))
        .join('\n');

    return tailLog({
        logPath,
        since,
        onFile: (filePath) => {
            const startedMsg = `[RSM] "${srv.name}" -- console readout started, tailing ${path.basename(filePath)}`;
            console.log(startedMsg);
            if (event) event.reply('system-info', startedMsg);
        },
        onText: (text) => {
            const why = loading.output(srv.id, text);
            const formatted = cleanAndFormat(text);
            if (formatted.trim()) sendConsoleOut(event, srv.id, formatted + '\n');
            if (why) sendConsoleOut(event, srv.id, `[RSM-ERR] ${why}\n`);
        },
    });
};

// --- COMMAND INJECTION LOGIC ---
// DIRECT_CONSOLE servers take commands on stdin; everything else is reached over
// the network (RCON, WebRCON, ...) through server-protocols.js -- the same code
// the REST API uses. Network commands do not need RSM to own the process's
// stdin, so they also work for servers re-linked after an RSM restart.
ipcMain.on('send-command', async (event, { srvId, command, done = () => {} } = {}) => {
    // `done` tells the Citadel relay whether the command got through.
    const fail = (message) => {
        sendConsoleOut(event, srvId, `[RSM-ERROR] ${message}\n`);
        done(message);
    };

    console.log(`[RSM] send-command -- srvId: ${srvId} | command: "${command}"`);
    const processInfo = activeProcesses[srvId];
    const srv = managedServers.find(managedServer => managedServer.id === srvId);
    if (!processInfo || !srv) {
        event.reply('console-out', { id: srvId, msg: `[RSM-ERROR] Server is not active. Cannot send command.\n` });
        done('Server is not active.');
        return;
    }

    const cleanCommand = String(command || '').trim();
    if (!cleanCommand) { done('The command is empty.'); return; }
    const blank = unfilledBlank((await loadRegistry())[srv.type]?.quickActions, cleanCommand);
    if (blank) { fail(`Fill in ${blank} before sending that command.`); return; }
    noteServerCommand(srvId, cleanCommand);

    if (findServType(srv) === 'DIRECT_CONSOLE') {
        const consoleInput = processInfo.shell && processInfo.shell.stdin;
        if (consoleInput && consoleInput.writable) {
            try {
                consoleInput.write(cleanCommand + '\n');
                sendConsoleOut(event, srvId, `> ${cleanCommand}\n`);
                done();
            } catch (error) {
                fail(`Failed to write to console: ${error.message}`);
            }
        } else {
            fail('Console input is not available (a server re-linked after an RSM restart has no stdin -- restart it from RSM).');
        }
        return;
    }

    try {
        const reply = await serverProtocols.sendNetworkCommand(srv, cleanCommand);
        sendConsoleOut(event, srvId, `> ${cleanCommand}\n${reply ? reply + '\n' : ''}`);
        done();
    } catch (error) {
        fail(`Command failed: ${error.message}`);
    }
});

// --- PLAYER COUNT & SESSION INFO ---
// A game with `playersFromConsole` answers on its own console: the reply arrives
// as an ordinary console-out line and the window reads it with that function.
// Everything else is asked over the network by server-protocols.js, which the
// REST API shares.

ipcMain.on('get-player-count', async (event, srvId) => {
    const srv = managedServers.find(managedServer => managedServer.id === srvId);
    const processInfo = activeProcesses[srvId];
    if (!srv || !processInfo) return;

    const gameType = String(srv.type || '').toLowerCase();
    DebugConsoleLogs(`[RSM] get-player-count -- srvId: ${srvId} | type: ${gameType}`);

    const registry = await loadRegistry();
    if (registry[gameType]?.backend?.playersFromConsole) {
        const consoleInput = processInfo.shell && processInfo.shell.stdin;
        if (consoleInput && consoleInput.writable) consoleInput.write((srv.playerListCommand || 'list') + '\n');
        return;
    }

    let playersLabel = null;
    let worldName = null;
    try {
        const playerCount = await serverProtocols.queryPlayerCount(srv);
        if (playerCount && playerCount.online !== null) {
            playersLabel = playerCount.max !== null ? `${playerCount.online} / ${playerCount.max}` : `${playerCount.online} connected`;
            worldName = playerCount.world || null;
        }
    } catch (error) {
        // Polled every few seconds -- an unreachable server is normal while it boots, so stay quiet.
        DebugConsoleLogs(`[RSM] get-player-count -- ${srv.name}: ${error.message}`);
    }
    event.reply('player-count-update', { id: srvId, players: playersLabel, world: worldName });
});


//      _____ ___  _     ____  _____ ____    _   _    _    _   _ ____  _     ___ _   _  ____
//     |  ___/ _ \| |   |  _ \| ____|  _ \  | | | |  / \  | \ | |  _ \| |   |_ _| \ | |/ ___|
//     | |_ | | | | |   | | | |  _| | |_) | | |_| | / _ \ |  \| | | | | |    | ||  \| | |  _
//     |  _|| |_| | |___| |_| | |___|  _ <  |  _  |/ ___ \| |\  | |_| | |___ | || |\  | |_| |
//     |_|   \___/|_____|____/|_____|_| \_\ |_| |_/_/   \_\_| \_|____/|_____|___|_| \_|\____|
//

// Electron 36+ opens every native file dialog in Downloads instead of letting
// Windows remember the last folder. Remember it here so adding several servers in
// a row keeps starting where the previous pick ended.
let _lastDialogDirectory;

// --- OPENING FILE DIALOGS ---
ipcMain.handle('open-dialog', async (event, kind) => {
    console.log('[RSM] open-dialog -- showing file picker');
    const result = await dialog.showOpenDialog(mainWindow, {
        defaultPath: _lastDialogDirectory,
        properties: ['openFile'],
        filters: [
            kind === 'modpack'
                ? { name: 'Modpacks and server files', extensions: ['mrpack', 'zip'] }
                : { name: 'Game Servers', extensions: ['exe', 'bat', 'cmd', 'jar', 'ps1', 'ps', 'sh'] },
            { name: 'All Files', extensions: ['*'] }
        ]
    });
    const selected = result.canceled ? null : result.filePaths[0];
    if (selected) _lastDialogDirectory = path.dirname(selected);
    console.log(`[RSM] open-dialog -- result: ${selected || 'cancelled'}`);
    return selected;
});

// --- OPENING FOLDER DIALOGS ---
ipcMain.handle('select-folder', async () => {
    console.log('[RSM] select-folder -- showing folder picker');
    const result = await dialog.showOpenDialog(mainWindow, {
        defaultPath: _lastDialogDirectory,
        properties: ['openDirectory']
    });
    const selected = result.canceled ? null : result.filePaths[0];
    // The user just chose this folder in a native dialog the renderer cannot
    // forge, so it is safe to let config files / backups live there.
    if (selected) {
        configFileGuard.trustDirectory(selected);
        _lastDialogDirectory = path.dirname(selected);
    }
    console.log(`[RSM] select-folder -- result: ${selected || 'cancelled'}`);
    return selected;
});

// --- CONFIG FILE READ/WRITE ---
ipcMain.handle('get-desktop-path', () => app.getPath('desktop'));

// --- FIREWALL RULE MANAGEMENT (Portier integration) ---
// All logic lives in firewall-service.js (validated inputs, escaped scripts,
// rules scoped to RSM's own group) and is shared with the REST API and the
// Citadel relay. These handlers only adapt the IPC argument shapes.
ipcMain.handle('check-firewall-rules', async (event, { serverName } = {}) => {
    console.log(`[RSM] check-firewall-rules -- serverName: "${serverName}"`);
    const hasRules = await firewallService.serverHasRules(serverName);
    console.log(`[RSM] check-firewall-rules -- result: ${hasRules}`);
    return hasRules;
});

ipcMain.handle('apply-firewall-rules', async (event, { serverName, ports } = {}) => {
    console.log(`[RSM] apply-firewall-rules -- serverName: "${serverName}" | ports: ${ports?.length || 0}`);
    const outcome = await firewallService.applyServerRules(serverName, ports);
    console.log(`[RSM] apply-firewall-rules -- success: ${outcome.success}${outcome.error ? ' | error: ' + outcome.error : ''}`);
    return outcome;
});

ipcMain.handle('remove-firewall-rules', async (event, { serverName } = {}) => {
    console.log(`[RSM] remove-firewall-rules -- serverName: "${serverName}"`);
    const outcome = await firewallService.removeServerRules(serverName);
    console.log(`[RSM] remove-firewall-rules -- success: ${outcome.success}${outcome.error ? ' | error: ' + outcome.error : ''}`);
    return outcome;
});

// --- PORTIER MANAGEMENT VIEW ---
ipcMain.handle('get-firewall-rules', async () => {
    console.log('[RSM] get-firewall-rules -- fetching all Portier managed rules');
    const rules = await firewallService.listManagedRules();
    console.log(`[RSM] get-firewall-rules -- returned ${rules.length} rule(s)`);
    return rules;
});

ipcMain.handle('add-firewall-rule', async (event, { displayName, port, tcp, udp } = {}) => {
    console.log(`[RSM] add-firewall-rule -- displayName: "${displayName}" | port: ${port} | tcp: ${tcp} | udp: ${udp}`);
    const outcome = await firewallService.addRule({ displayName, port, tcp, udp });
    console.log(`[RSM] add-firewall-rule -- success: ${outcome.success}${outcome.error ? ' | error: ' + outcome.error : ''}`);
    return outcome;
});

ipcMain.handle('check-port-conflicts', async (event, { ports, excludeServerName } = {}) => {
    console.log(`[RSM] check-port-conflicts -- ports: ${JSON.stringify(ports)} | exclude: ${excludeServerName || 'none'}`);
    const conflicts = await firewallService.findPortConflicts(ports, excludeServerName);
    console.log(`[RSM] check-port-conflicts -- found ${conflicts.length} conflict(s)`);
    return conflicts;
});

ipcMain.handle('remove-firewall-rule', async (event, { displayName } = {}) => {
    console.log(`[RSM] remove-firewall-rule -- displayName: "${displayName}"`);
    const outcome = await firewallService.removeRule(displayName);
    console.log(`[RSM] remove-firewall-rule -- success: ${outcome.success}${outcome.error ? ' | error: ' + outcome.error : ''}`);
    return outcome;
});

ipcMain.handle('toggle-firewall-rule', async (event, { displayName, enabled } = {}) => {
    console.log(`[RSM] toggle-firewall-rule -- displayName: "${displayName}" | enabled: ${enabled}`);
    const outcome = await firewallService.setRuleEnabled(displayName, !!enabled);
    console.log(`[RSM] toggle-firewall-rule -- success: ${outcome.success}${outcome.error ? ' | error: ' + outcome.error : ''}`);
    return outcome;
});

// Shared by the renderer (IPC), the REST API and the Citadel relay. Every path
// is vetted by configFileGuard first -- see config-file-guard.js for the rules.
const MAXIMUM_CONFIG_FILE_BYTES = 5 * 1024 * 1024;

function readConfigFileSafely(filePath) {
    try {
        const authorizedPath = configFileGuard.authorizeConfigFile(filePath);
        if (fs.statSync(authorizedPath).size > MAXIMUM_CONFIG_FILE_BYTES) {
            throw new Error('File is too large to edit (limit 5 MB).');
        }
        return { success: true, content: fs.readFileSync(authorizedPath, 'utf8') };
    } catch (error) {
        return { success: false, error: error.message };
    }
}

// Kept beside the other backups, where the editor's Restore button looks.
function backupSettingsFile(authorizedPath, backupDir, serverType, serverName) {
    const folder = configFileGuard.authorizeBackupFolder(backupDir, serverType, serverName);
    fs.mkdirSync(folder, { recursive: true });
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    fs.copyFileSync(authorizedPath, path.join(folder, `${path.basename(authorizedPath)}-${timestamp}.bak`));
}

// The editor's backup folder. Held here, not in the window, so Citadel saves use it too.
const EDITOR_SETTINGS_FILE = path.join(app.getPath('userData'), 'editor-settings.json');

function settingsBackupFolder() {
    try {
        const { backupFolder } = JSON.parse(fs.readFileSync(EDITOR_SETTINGS_FILE, 'utf8'));
        if (backupFolder) return backupFolder;
    } catch { /* none chosen yet */ }
    return path.join(app.getPath('desktop'), 'RSM-Files', 'Backups');
}

// Why one server will not load, for Citadel.
const serverChecks = createServerChecks({
    getServer: id => managedServers.find(server => server.id === id),
    portsFor:  async (server) => (await import('../public/configs/port-check.js')).serverPorts(server, portFiles()),
    isRunning: id => Boolean(activeProcesses[id]),
    isLoading: id => loading.isLoading(id),
    startedAt: id => activeProcesses[id]?.startedAt || null,
});

// Why a start, stop or restart from Citadel cannot happen.
const commandBlocked = createCommandGuard({
    pidFor:       id => activeProcesses[id]?.pid,
    canStop:      async pid => (await _canTerminateProcess(pid)) || _isElevated(),
    isLoading:    id => loading.isLoading(id),
    startBlocked: id => upkeepApp?.startBlocked(id) || null,
});

// Port warnings for Launch Settings, for the server as typed and not yet saved.
const portFiles = () => ({
    dirs: knownFolders(app),
    readText: (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } },
    exists: file => fs.existsSync(file),
});

ipcMain.handle('launch:port-warnings', async (event, draft) => {
    try {
        const { portWarnings } = await import('../public/configs/port-check.js');
        const { portFixes } = await import('../public/configs/port-write.js');
        const io = portFiles();
        return { warnings: portWarnings(draft, managedServers, io), fixes: portFixes(draft, io) };
    } catch (error) {
        console.warn(`[RSM] Ports not checked: ${error.message}`);
        return { warnings: [], fixes: [] };
    }
});

// Writes one typed port into the game's settings. The window names only the
// port; what to change is worked out again here from the game's config.
ipcMain.handle('launch:write-port', async (event, { draft, id } = {}) => {
    try {
        const saved = managedServers.find(server => String(server.id) === String(draft?.id));
        if (saved && saved.status !== 'Offline') throw new Error('Stop the server first. A running server can write its old settings back.');
        const { portFixes, portFix } = await import('../public/configs/port-write.js');
        const io = portFiles();
        const offer = portFixes(draft, io).find(entry => entry.id === id);
        if (!offer) throw new Error('There is nothing to change for that port.');
        const change = portFix(draft, id, offer.port, io);
        if (change.file) fs.writeFileSync(change.file, change.content, 'utf8');
        return { success: true, args: change.args, file: change.file };
    } catch (error) {
        return { success: false, error: error.message };
    }
});

// With a folder, remembers it. Answers the folder in use.
ipcMain.handle('config-backup-folder', (event, folder) => {
    if (typeof folder === 'string' && folder && folder !== settingsBackupFolder()) {
        try {
            configFileGuard.authorizeBackupFolder(folder, 'type', 'name');
            fs.writeFileSync(EDITOR_SETTINGS_FILE, JSON.stringify({ backupFolder: folder }, null, 2));
        } catch (error) {
            console.warn(`[RSM] Backup folder not kept: ${error.message}`);
        }
    }
    return settingsBackupFolder();
});

// Every settings file of a saved server, as the editor and Citadel see them.
async function serverSettingsFiles(server) {
    const { settingsFiles } = await import('../public/configs/settings-files.js');
    maskRegistry = await loadRegistry();
    return settingsFiles(server, {
        read: (filePath) => {
            try { return fs.readFileSync(configFileGuard.authorizeConfigFile(filePath), 'utf8'); }
            catch { return ''; } // not there, or not a file RSM may open
        },
    });
}

const remoteSettings = createRemoteSettings({
    isAllowed:  async () => (await loadCitadelConfig()).allowSettingsEdit === true,
    findServer: id => managedServers.find(server => server.id === id),
    listFiles:  serverSettingsFiles,
    authorize:  filePath => configFileGuard.authorizeConfigFile(filePath),
    backup:     (filePath, server) => backupSettingsFile(filePath, settingsBackupFolder(), server.type, server.name),
    isRunning:  id => Boolean(activeProcesses[id]),
    secretsFor: server => getServerSecrets(server).secrets,
    onSaved:    (server, label) => tellWindow(`[RSM] Citadel saved "${label}" for ${server.name}.`),
});

// The games Citadel can install: downloaded by RSM and set up by the short form.
async function portalGames() {
    const registry = await loadRegistry();
    return Object.fromEntries(Object.entries(registry).filter(([, game]) => game.quickSetup && canAutoInstall(game)));
}

const portalUpkeep = createPortalUpkeep({
    isAllowed:  async () => (await loadCitadelConfig()).allowUpkeepChanges === true,
    findServer: id => managedServers.find(server => server.id === id),
    describe:   id => upkeepApp.api.describe(id),
    save:       (id, settings, schedules, choice) => upkeepApp.api.save(id, settings, schedules, choice),
    countdowns: {
        start:   (id, options) => upkeepApp.countdowns.start(id, options),
        delay:   (id, minutes) => upkeepApp.countdowns.delay(id, minutes),
        cancel:  id => upkeepApp.countdowns.cancel(id),
        current: id => upkeepApp.countdowns.current(id),
    },
    clock: () => ({ offsetMinutes: -new Date().getTimezoneOffset(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
    restore:    (id, name) => {
        tellWindow('[RSM] Citadel is restoring a backup.');
        return upkeepApp.api.restore(id, name);
    },
    update:     id => upkeepApp.api.update(id),
    clean:      (serverId, text) => serverHistory.clean(serverId, text),
});

ipcMain.handle('server:remove', async (event, { serverId, deleteFiles } = {}) => {
    try { return { success: true, ...(await portalServers.remove({ serverId, deleteFiles })) }; }
    catch (error) { return { success: false, error: error.message }; }
});

const portalServers = createPortalServers({
    isAllowed:    async () => (await loadCitadelConfig()).allowServerChanges === true,
    loadGames:    portalGames,
    rules:        () => import('../public/configs/quick-setup.js'),
    contextFor:   game => quickSetupContext(game, path.join(defaultInstallRoot(), '.new-server'), { fresh: true }),
    newPassword:  quickSetup.newPassword,
    servers:      () => managedServers,
    installRoot:  defaultInstallRoot,
    backupFolder: () => upkeepApp.api.backupFolder(),
    install:      ({ slug, name, onProgress }) => {
        tellWindow(`[RSM] Citadel is installing "${name}".`);
        return installGame({ gameSlug: slug, serverName: name, resume: true }, (channel, data) => {
            if (channel === 'forge:progress') onProgress(data.percent);
        });
    },
    setup:        createQuickServer,
    start:        id => upkeepApp.api.start(id),
    isBusy:       id => Boolean(activeProcesses[id]) || startingServers.has(id) || Boolean(upkeepApp.api.busy(id)),
    backup:       server => upkeepApp.api.backupBeforeRemoval(server.id),
    worldFiles:   async server => (await loadRegistry())[server.type]?.worldFiles || null,
    removeRules:  async (name) => {
        const outcome = await firewallService.removeServerRules(name);
        if (!outcome.success) tellWindow(`[RSM] The firewall rules for "${name}" were not removed: ${outcome.error}`);
    },
    drop:         (server) => {
        managedServers = managedServers.filter(candidate => candidate.id !== server.id);
        confirmServerList();
        persistServers();
        serverHistory.forget(server.id);
        usageHistory.clear(server.id);
        publishServerList({ refreshWindow: true });
        tellWindow(`[RSM] "${server.name}" was removed.`);
    },
});

// Citadel's file manager. Both switches are set only in this window.
const portalFiles = createPortalFiles({
    isAllowed:        async () => (await loadCitadelConfig()).allowFileAccess === true,
    programsAllowed:  async () => (await loadCitadelConfig()).allowFilePrograms === true,
    servers:          () => managedServers,
    protectedFolders: () => ({
        data:   [app.getPath('userData'), path.join(app.getPath('desktop'), 'RSM-Files', 'SteamCMD')],
        hidden: [settingsBackupFolder(), upkeepApp.api.backupFolder()].filter(Boolean),
    }),
    secretsFor:       server => getServerSecrets(server).secrets,
    trash:            file => shell.trashItem(file),
    busy:             id => upkeepApp.api.busy(id),
    record:           (id, kind, message) => serverHistory.record(id, kind, message),
    tempDir:          () => app.getPath('temp'),
});
app.on('will-quit', () => portalFiles.close());

function writeConfigFileSafely({ filePath, content, backupDir, serverType, serverName }) {
    let backedUp = false;
    let backupError = null;
    try {
        const authorizedPath = configFileGuard.authorizeConfigFile(filePath);
        if (typeof content !== 'string') throw new Error('content must be a string.');
        if (Buffer.byteLength(content, 'utf8') > MAXIMUM_CONFIG_FILE_BYTES) {
            throw new Error('Content is too large (limit 5 MB).');
        }

        if (backupDir && serverName) {
            // A failed backup is reported but does not block the save.
            try {
                backupSettingsFile(authorizedPath, backupDir, serverType, serverName);
                backedUp = true;
            } catch (backupFailure) {
                backupError = backupFailure.message;
            }
        }
        fs.mkdirSync(path.dirname(authorizedPath), { recursive: true });
        fs.writeFileSync(authorizedPath, content, 'utf8');
        return { success: true, backedUp, backupError };
    } catch (error) {
        return { success: false, backedUp, backupError, error: error.message };
    }
}

function listBackupFilesSafely({ backupDir, serverType, serverName, fileName }) {
    try {
        if (typeof fileName !== 'string' || fileName === '' || path.basename(fileName) !== fileName) {
            throw new Error('fileName must be a plain file name.');
        }
        const serverBackupDir = configFileGuard.authorizeBackupFolder(backupDir, serverType, serverName);
        if (!fs.existsSync(serverBackupDir)) return { success: true, backups: [] };
        const backups = fs.readdirSync(serverBackupDir)
            .filter(entryName => entryName.startsWith(fileName + '-') && entryName.endsWith('.bak'))
            .map(entryName => ({ name: entryName, path: path.join(serverBackupDir, entryName), modifiedMilliseconds: fs.statSync(path.join(serverBackupDir, entryName)).mtimeMs }))
            .sort((firstBackup, secondBackup) => secondBackup.modifiedMilliseconds - firstBackup.modifiedMilliseconds)
            .map(({ name, path: backupPath }) => ({ name, path: backupPath }));
        return { success: true, backups };
    } catch (error) {
        return { success: false, error: error.message, backups: [] };
    }
}

ipcMain.handle('read-config-file', (event, filePath) => {
    console.log(`[RSM] read-config-file -- filePath: "${filePath}"`);
    const outcome = readConfigFileSafely(filePath);
    console.log(outcome.success ? `[RSM] read-config-file -- success, ${outcome.content.length} chars` : `[RSM] read-config-file -- failed: ${outcome.error}`);
    return outcome;
});

ipcMain.handle('write-config-file', (event, request = {}) => {
    console.log(`[RSM] write-config-file -- filePath: "${request.filePath}" | backupDir: ${request.backupDir || 'none'}`);
    const outcome = writeConfigFileSafely(request);
    console.log(outcome.success ? `[RSM] write-config-file -- success | backedUp: ${outcome.backedUp}` : `[RSM] write-config-file -- failed: ${outcome.error}`);
    return outcome;
});

ipcMain.handle('list-backups', (event, request = {}) => {
    console.log(`[RSM] list-backups -- ${request.serverType}/${request.serverName} | file: ${request.fileName}`);
    const outcome = listBackupFilesSafely(request);
    console.log(outcome.success ? `[RSM] list-backups -- found ${outcome.backups.length} backup(s)` : `[RSM] list-backups -- error: ${outcome.error}`);
    return outcome;
});

// --- OPEN DOCS IN BROWSER ---
ipcMain.on('open-docs', (event, page) => {
    console.log('[RSM] open-docs -- opening documentation in browser');
    // Only known pages: the renderer never chooses the address.
    const docs = 'https://phonicspider.github.io/Ronin-Server-Manager/';
    const pages = {
        connect: `${docs}getting-started/#letting-friends-connect`,
        eula: 'https://aka.ms/MinecraftEULA',
        java: 'https://adoptium.net/',
        steamtoken: 'https://steamcommunity.com/dev/managegameservers',
        citadel: 'https://ronincitadel.com/',
        changelog: 'https://github.com/PhonicSpider/Ronin-Server-Manager/releases',
        kleitoken: 'https://accounts.klei.com/account/game/servers?game=DontStarveTogether',
    };
    shell.openExternal(Object.hasOwn(pages, page) ? pages[page] : docs);
});

// --- WINDOW OPACITY ---
ipcMain.on('update-window-opacity', (event, value) => {
    console.log(`[RSM] update-window-opacity -- setting to ${parseFloat(value).toFixed(2)}`);
    mainWindow.setOpacity(parseFloat(value));
});

// --- CUSTOM TITLEBAR CONTROLS (frameless window) ---
ipcMain.on('window-minimize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
});

ipcMain.on('window-maximize-toggle', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
});

// Actually quits -- distinct from window-hide-to-tray, which keeps RSM running.
ipcMain.on('window-close', () => {
    app.isQuiting = true;
    app.quit();
});

// Keeps RSM running in the background, same as the pre-existing default close
// behavior. A separate action from window-close now that Close actually quits.
ipcMain.on('window-hide-to-tray', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.hide();
});

// --- APP UPDATER ---
function _sendUpdateStatus(status, extra = {}) {
    if (updateChecks?.isQuiet()) return;
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('update-status', { status, ...extra });
    }
}

autoUpdater.on('checking-for-update', () => {
    console.log('[RSM] Checking for updates...');
    _sendUpdateStatus('checking');
});
autoUpdater.on('update-available', (info) => {
    console.log(`[RSM] Update available: v${info.version}`);
    serverEvents.once('manager', info.version, null, 'manager-update-available', { version: info.version });
    _sendUpdateStatus('available', { version: info.version });
});
autoUpdater.on('update-not-available', () => {
    console.log('[RSM] No update available -- running the latest version.');
    _sendUpdateStatus('not-available');
});
autoUpdater.on('error', (err) => {
    console.error('[RSM] Update check failed:', err.message);
    _sendUpdateStatus('error', { message: err.message });
});
autoUpdater.on('download-progress', (progress) => {
    _sendUpdateStatus('downloading', { percent: Math.round(progress.percent) });
});
autoUpdater.on('update-downloaded', (info) => {
    console.log(`[RSM] Update downloaded: v${info.version}`);
    _sendUpdateStatus('downloaded', { version: info.version });
});

ipcMain.handle('get-app-version', () => app.getVersion());

ipcMain.handle('check-for-updates', async () => {
    try {
        const result = await autoUpdater.checkForUpdates();
        return { success: true, version: result?.updateInfo?.version || null };
    } catch (error) {
        return { success: false, error: error.message };
    }
});

ipcMain.on('download-update', () => {
    autoUpdater.downloadUpdate().catch(error => {
        console.error('[RSM] Update download failed:', error.message);
        _sendUpdateStatus('error', { message: error.message });
    });
});

ipcMain.on('install-update', () => {
    app.isQuiting = true;
    installAndReopen(autoUpdater);
});

// --- OPEN FOLDER IN EXPLORER ---
ipcMain.on('open-folder', (event, rawData) => {
    console.log('[RSM] open-folder -- requested for:', typeof rawData === 'string' ? rawData : JSON.stringify(rawData));
    let targetPath = (typeof rawData === 'object') ? (rawData.workingDir || rawData.exePath || rawData.path) : rawData;

    if (!targetPath) return;
    targetPath = path.resolve(targetPath.replace(/["]+/g, '').trim());

    if (fs.existsSync(targetPath)) {
        const isFile = fs.lstatSync(targetPath).isFile();
        const args = isFile ? ['/select,', targetPath] : [targetPath];

        spawn('explorer.exe', args, {
            detached: true,
            stdio: 'ignore'
        }).unref();

        event.reply('system-info', `[RSM] Explorer opened at: ${targetPath}`);
    } else {
        event.reply('system-error', `Path not found: ${targetPath}`);
    }
});

// --- OPENING SERVER GUI (e.g. Space Engineers dedicated server GUI) ---
ipcMain.on('show-server-gui', (event, srv) => {
    console.log(`[RSM] show-server-gui -- path: ${typeof srv === 'object' ? srv.path : srv}`);
    let exePath = '';
    let instancePath = '';

    if (srv && typeof srv === 'object') {
        exePath = srv.path;
        instancePath = srv.logPath;
    } else {
        exePath = srv;
    }

    if (!exePath || typeof exePath !== 'string') {
        console.error(`[RSM] Cannot open GUI: Invalid path received.`);
        return;
    }

    const exeName = path.basename(exePath);
    const isSpaceEngineers = exeName.toLowerCase().includes('spaceengineers');
    // Spawned directly with an argument array -- the old version built a
    // `start "" "exe" -path "dir"` string for cmd.exe, so a quote in either path
    // ended the quoting and ran the rest as commands.
    const launchArguments = (instancePath && isSpaceEngineers) ? ['-path', instancePath] : [];

    try {
        const guiProcess = spawn(exePath, launchArguments, { cwd: path.dirname(exePath), detached: true, stdio: 'ignore' });
        guiProcess.on('error', (error) => {
            console.error(`[RSM] Failed to launch GUI: ${error}`);
            event.reply('system-info', `[RSM] Error launching GUI: ${error.message}`);
        });
        guiProcess.unref();
        event.reply('system-info', `[RSM] Opening GUI for ${exeName}...`);
    } catch (error) {
        console.error(`[RSM] Failed to launch GUI: ${error}`);
        event.reply('system-info', `[RSM] Error launching GUI: ${error.message}`);
    }
});


//      ____  _____ ____  __     _______ ____      _    ____  _     _____
//     |  _ \| ____/ ___|\ \   / / ____|  _ \    / \  |  _ \| |   | ____|
//     | | | |  _| \___ \ \ \ / /|  _| | |_) |  / _ \ | |_) | |   |  _|
//     | |_| | |___ ___) | \ V / | |___|  _ <  / ___ \|  _ <| |___| |___
//     |____/|_____|____/   \_/  |_____|_| \_\/_/   \_\_| \_\_____|_____|
//
//  SteamCMD inlined -- no external module needed.
//  Covers every game in the catalog (anonymous installs only).
//  Authenticated installs are a future addition.
// ─────────────────────────────────────────────────────────────────────────────

const https         = require('https');

const STEAMCMD_ZIP_URL = 'https://steamcdn-a.akamaihd.net/client/installer/steamcmd.zip';
const STEAMCMD_MAXIMUM_REDIRECTS = 5;

// Downloads over HTTPS only. Redirects are followed (a few, to https targets)
// so a redirect loop or a downgrade to plain http cannot be used to hang or
// intercept the install.
function downloadFile (url, destination, remainingRedirects = STEAMCMD_MAXIMUM_REDIRECTS) {
    return new Promise((resolve, reject) => {
        if (!url.startsWith('https://')) {
            reject(new Error(`Refusing to download over an insecure URL: ${url}`));
            return;
        }
        const outputFile = fs.createWriteStream(destination);
        const abandon = (error) => { outputFile.destroy(); fs.unlink(destination, () => {}); reject(error); };

        const request = https.get(url, response => {
            if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
                response.resume();
                outputFile.destroy();
                fs.unlink(destination, () => {});
                if (remainingRedirects <= 0) { reject(new Error('Too many redirects while downloading.')); return; }
                const redirectUrl = new URL(response.headers.location, url).toString();
                downloadFile(redirectUrl, destination, remainingRedirects - 1).then(resolve, reject);
                return;
            }
            if (response.statusCode !== 200) {
                response.resume();
                abandon(new Error(`Download failed: HTTP ${response.statusCode}`));
                return;
            }
            response.pipe(outputFile);
            outputFile.on('finish', () => outputFile.close(resolve));
            outputFile.on('error', abandon);
        });
        request.setTimeout(60_000, () => request.destroy(new Error('The download timed out.')));
        request.on('error', abandon);
    });
}

// Windows' own Expand-Archive replaces the extract-zip package, which has
// unfixed advisories about archive entries writing outside the target folder.
async function unzip (zipPath, folder) {
    const extraction = await runPowerShellScript(
        `Expand-Archive -LiteralPath '${escapePowerShellLiteral(zipPath)}' -DestinationPath '${escapePowerShellLiteral(folder)}' -Force`
    );
    if (extraction.error) throw new Error(`Could not unpack ${path.basename(zipPath)}: ${extraction.stderr.trim() || extraction.error.message}`);
}

async function fetchJson (url) {
    const response = await fetch(url, {
        headers: { 'User-Agent': 'RoninServerManager', Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`Could not reach GitHub: HTTP ${response.status}`);
    return response.json();
}

async function steamcmdEnsure (steamcmdDir) {
    const exePath = path.join(steamcmdDir, 'steamcmd.exe');
    if (fs.existsSync(exePath)) return { exePath, alreadyInstalled: true };
    fs.mkdirSync(steamcmdDir, { recursive: true });
    const zipPath = path.join(steamcmdDir, 'steamcmd.zip');
    await downloadFile(STEAMCMD_ZIP_URL, zipPath);

    await unzip(zipPath, steamcmdDir);
    fs.unlinkSync(zipPath);
    if (!fs.existsSync(exePath)) throw new Error('SteamCMD zip extracted but steamcmd.exe is missing.');
    return { exePath, alreadyInstalled: false };
}

function steamcmdBufferLines (stream, onLine) {
    let buf = '';
    stream.setEncoding('utf8');
    stream.on('data', chunk => {
        buf += chunk;
        let idx;
        while ((idx = buf.indexOf('\n')) !== -1) {
            const line = buf.slice(0, idx).replace(/\r$/, '');
            buf = buf.slice(idx + 1);
            if (line.length) onLine(line);
        }
    });
    stream.on('end', () => { if (buf.length) onLine(buf); });
}

// The version check also runs SteamCMD; installs wait for it, so only one runs at once.
let steamQuery = Promise.resolve();

// Asks Steam what the latest build of each app is. Never downloads SteamCMD:
// without it there is nothing RSM installed to compare.
function steamcmdAppInfo(appIds) {
    const exePath = path.join(app.getPath('desktop'), 'RSM-Files', 'SteamCMD', 'steamcmd.exe');
    if (installBusy) return Promise.reject(new Error('A game is being installed.'));
    if (!fs.existsSync(exePath)) return Promise.reject(new Error('SteamCMD is not here yet.'));
    const args = ['+login', 'anonymous', '+app_info_update', '1', ...appIds.flatMap(id => ['+app_info_print', String(id)]), '+quit'];
    const query = new Promise((resolve, reject) => {
        const child = spawn(exePath, args, { windowsHide: true, timeout: 180_000 });
        let output = '';
        child.stdout.setEncoding('utf8');
        child.stdout.on('data', chunk => { output += chunk; });
        child.stderr.resume();
        child.on('error', reject);
        child.on('close', () => resolve(output));
    });
    steamQuery = query.catch(() => {}); // the caller reports a failure
    return query;
}

// validate is left out for updates, because it can replace files the owner changed.
function steamcmdInstallApp ({ exePath, appId, installDir, onLog = () => {}, onProgress = () => {}, extraArgs = [], validate = true }) {
    if (!fs.existsSync(exePath)) return Promise.reject(new Error(`steamcmd.exe not found at ${exePath}`));
    fs.mkdirSync(installDir, { recursive: true });
    const args = ['+force_install_dir', installDir, '+login', 'anonymous', '+app_update', String(appId), ...(validate ? ['validate'] : []), ...extraArgs, '+quit'];
    onLog(`[steamcmd] ${exePath} ${args.join(' ')}`);

    function attempt () {
        return new Promise((resolve, reject) => {
            const child = spawn(exePath, args, { windowsHide: true });
            let sawSelfUpdate = false;
            let missingConfig = false;
            let needsOwnedAccount = false;
            const handleLine = line => {
                onLog(line);
                if (/No subscription/i.test(line)) needsOwnedAccount = true;
                if (/Missing configuration/i.test(line)) missingConfig = true;
                if (/Update complete, launching|Installing update|Extracting package/.test(line)) sawSelfUpdate = true;
                const progressMatch = line.match(/progress:\s+([\d.]+)\s+\((\d+)\s+\/\s+(\d+)\)/i);
                if (progressMatch) onProgress({ percent: parseFloat(progressMatch[1]), downloadedBytes: parseInt(progressMatch[2], 10), totalBytes: parseInt(progressMatch[3], 10) });
            };
            steamcmdBufferLines(child.stdout, handleLine);
            steamcmdBufferLines(child.stderr, handleLine);
            child.on('error', reject);
            child.on('close', code => {
                if (code !== 0 && needsOwnedAccount) reject(new Error('Steam will not give this download to an anonymous login. Install it with an account that owns the game (or from the publisher), then add it as an existing server.'));
                else resolve({ code, sawSelfUpdate, missingConfig });
            });
        });
    }

    return steamQuery.then(() => installWithRetry(attempt, onLog));
}

// ─────────────────────────────────────────────────────────────────────────────
//  Shared helper: load the registry via dynamic import (ES module)
// ─────────────────────────────────────────────────────────────────────────────

async function loadRegistry () {
    const mod = await import('../public/configs/index.js');
    return mod.ServerTypeRegistry;
}

function readConfigFiles (game, installDir) {
    const configDir = (game.gameFiles && game.gameFiles.configPath)
        ? path.join(installDir, game.gameFiles.configPath)
        : installDir;
    const fileContentsMap = {};
    const configFiles     = [];
    for (const cf of (game.gameFiles && game.gameFiles.configs) || []) {
        const overridePath = cf.overrideFile ? path.join(installDir, cf.overrideFile) : '';
        const fullPath = overridePath && fs.existsSync(overridePath) ? overridePath : path.join(configDir, cf.file);
        const content  = fs.existsSync(fullPath) ? fs.readFileSync(fullPath, 'utf8') : '';
        fileContentsMap[cf.file] = content;
        configFiles.push({ label: cf.label, filePath: fullPath, content });
    }
    return { fileContentsMap, configFiles };
}

// ─────────────────────────────────────────────────────────────────────────────
//  IPC: INSTALL INTEGRATION
// ─────────────────────────────────────────────────────────────────────────────

// Downloaded from Steam, or from the release its makers publish.
const canAutoInstall = game => Boolean(game.forge && (game.forge.appId || game.forge.release) && game.forge.autoInstall !== false);

// --- LIST INSTALLABLE GAMES ---
ipcMain.handle('forge:get-games', async (event, { mode } = {}) => {
    const registry = await loadRegistry();
    return Object.entries(registry)
        // Minecraft is set up by its own screens, and is not offered to Citadel.
        .filter(([slug, game]) => mode === 'install' ? canAutoInstall(game) || slug === 'minecraft' : !!game.forge)
        .map(([slug, game]) => ({
            slug,
            displayName: game.meta.displayName,
            icon:        game.meta.icon,
            forge:       game.forge || null,
        }));
});

// --- GET DEFAULT INSTALL ROOT ---
ipcMain.handle('forge:get-install-root', () => {
    return path.join(app.getPath('desktop'), 'RSM-Files', 'Servers');
});

// --- INSTALL SERVER (streams forge:log / forge:phase / forge:progress) ---
// Folders this run of RSM created, so a failed download can be tried again.
const createdInstallFolders = new Map(); // folder -> game downloaded into it

function defaultInstallRoot() {
    return path.join(app.getPath('desktop'), 'RSM-Files', 'Servers');
}
let installBusy = false; // SteamCMD cannot run two installs at once

// serverName is free text from the renderer: strip path separators and other
// characters that could climb out of (or break) the install root.
function installFolderName(serverName) {
    return String(serverName || '').replace(/\s+/g, '-').replace(/[\\/:*?"<>|\u0000-\u001F]/g, '-').replace(/^\.+/, '').slice(0, 100) || 'server';
}

ipcMain.handle('forge:install', (event, request) => installGame(request, (channel, data) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, data);
}));

async function installGame({ gameSlug, serverName, installRoot, resume }, send) {
    console.log(`[RSM] forge:install -- game: ${gameSlug} | name: "${serverName}" | root: ${installRoot}`);

    const desktop     = app.getPath('desktop');
    const steamcmdDir = path.join(desktop, 'RSM-Files', 'SteamCMD');
    const root        = installRoot || defaultInstallRoot();
    const installDir  = path.join(root, installFolderName(serverName));

    if (installBusy) return { success: false, error: 'Another game is being installed. Try again when it has finished.' };
    installBusy = true;
    try {
        const registry = await loadRegistry();
        const game     = registry[gameSlug];
        if (!game) throw new Error(`Unknown game slug: ${gameSlug}`);
        if (!canAutoInstall(game)) throw new Error(`${game.meta.displayName} does not support auto-install.`);

        send('forge:phase', 'validate');
        const clash = quickSetup.installClash(serverName, installDir, managedServers);
        if (clash) throw new Error(clash);
        if (!quickSetup.canInstallInto(installDir, resume, createdInstallFolders, gameSlug)) {
            throw new Error(`Install folder already exists and is not empty: ${installDir}`);
        }
        createdInstallFolders.set(installDir, gameSlug);
        configFileGuard.trustDirectory(installDir);
        send('forge:log', `[RSM] Installing ${game.meta.displayName} to ${installDir}`);

        send('forge:phase', 'install');
        if (game.forge.release) {
            await installRelease({
                ...game.forge.release, installDir, fetchJson, download: downloadFile, extract: unzip,
                onLog: line => send('forge:log', line),
            });
        } else {
            const sc = await steamcmdEnsure(steamcmdDir);
            send('forge:log', sc.alreadyInstalled
                ? `[steamcmd] Using existing install at ${sc.exePath}`
                : `[steamcmd] Bootstrapped SteamCMD at ${sc.exePath}`);

            await steamcmdInstallApp({
                exePath:    sc.exePath,
                appId:      game.forge.appId,
                installDir,
                onLog:      line => send('forge:log',      line),
                onProgress: prog => send('forge:progress', prog),
            });
        }

        send('forge:phase', 'done');
        send('forge:log', `[RSM] Install complete.`);
        console.log(`[RSM] forge:install -- done, installDir: ${installDir}`);
        return { success: true, installDir };

    } catch (err) {
        console.error(`[RSM] forge:install -- failed: ${err.message}`);
        send('forge:log', `[ERROR] ${err.message}`);
        return { success: false, error: err.message };
    } finally {
        installBusy = false;
    }
}

// --- PARSE CONFIG FILES (called before step 4) ---
ipcMain.handle('forge:parse-config', async (event, { gameSlug, installDir }) => {
    console.log(`[RSM] forge:parse-config -- game: ${gameSlug} | dir: ${installDir}`);
    try {
        const registry = await loadRegistry();
        const game     = registry[gameSlug];
        if (!game) throw new Error(`Unknown game: ${gameSlug}`);

        const { fileContentsMap, configFiles } = readConfigFiles(game, installDir);

        const exePath = (game.forge && game.forge.relExe)
            ? path.join(installDir, game.forge.relExe)
            : null;

        let parsed = {};
        if (typeof game.parseForRsm === 'function') {
            try { parsed = game.parseForRsm(fileContentsMap, { installDir, exePath }); }
            catch (error) { console.error(`[RSM] parseForRsm error for ${gameSlug}: ${error.message}`); }
        }

        return {
            success: true,
            configFiles,
            parsed,
            exeExists: !!exePath && fs.existsSync(exePath),
            defaults: {
                args:          game.defaults && game.defaults.customArgs || '',
                firewallPorts: game.firewallPorts || [],
            },
        };
    } catch (err) {
        console.error(`[RSM] forge:parse-config -- error: ${err.message}`);
        return { success: false, error: err.message };
    }
});

// Adds an installed server to the list. Shared by the Add screen and quick setup.
function addManagedServer(game, { gameSlug, serverName, installDir, exePath, args, apiPort, apiPass, logPath, firewallPorts, workingDir }) {
    const entry = normalizeServer(newServer({
        id:                `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name:              serverName,
        type:              gameSlug,
        category:          (game.backend && game.backend.category) || 'POWERSHELL_BRIDGE',
        playerListCommand: (game.backend && game.backend.playerListCommand) || null,
        logNoisePatterns:  (game.backend && game.backend.logNoisePatterns) || [],
        path:              exePath,
        workingDir:        workingDir || installDir,
        args,
        apiPort,
        apiPass,
        logPath,
        firewallPorts,
        // Only a folder RSM filled itself may later be deleted from Citadel.
        installedFolder:   createdInstallFolders.has(installDir) ? installDir : undefined,
    }));

    managedServers.push(entry);
    writeServers(DATA_FILE, managedServers);
    publishServerList({ refreshWindow: true });
    console.log(`[RSM] addManagedServer -- registered "${entry.name}" (id: ${entry.id})`);
    return entry;
}

// ─────────────────────────────────────────────────────────────────────────────
//  IPC: QUICK SETUP
// ─────────────────────────────────────────────────────────────────────────────

async function quickSetupGame (gameSlug) {
    const game = (await loadRegistry())[gameSlug];
    if (!game || !game.quickSetup) throw new Error(`Quick setup is not available for ${gameSlug}.`);
    return game;
}

function quickSetupContext (game, installDir, extra) {
    const documentsDir = app.getPath('documents');
    return {
        installDir, documentsDir, ...quickSetup.readFolder(installDir, game.quickSetup, documentsDir), newPassword: quickSetup.newPassword,
        newKey: quickSetup.newKey, hashPassword: quickSetup.hashPassword,
        memoryGB: Math.floor(os.totalmem() / 2 ** 30), ...extra,
    };
}

ipcMain.handle('quick-setup:describe', async (event, { gameSlug, installDir, mode } = {}) => {
    try {
        const game = await quickSetupGame(gameSlug);
        const { currentValues, describeFields } = await import('../public/configs/quick-setup.js');
        const context = quickSetupContext(game, installDir || '', { fresh: mode === 'install' });
        const values = currentValues(game, context);
        values.name = quickSetup.uniqueName(values.name, managedServers);
        return { success: true, fields: describeFields(game, context), values };
    } catch (err) {
        console.error(`[RSM] quick-setup:describe -- ${err.message}`);
        return { success: false, error: err.message };
    }
});

ipcMain.handle('quick-setup:create', (event, request) => createQuickServer(request));

async function createQuickServer({ gameSlug, installDir, serverName, answers, mode, exePath: chosenExe } = {}) {
    console.log(`[RSM] quick-setup:create -- game: ${gameSlug} | name: "${serverName}" | dir: ${installDir}`);
    try {
        const game = await quickSetupGame(gameSlug);
        const registry = await loadRegistry();
        const { validate, buildSetup } = await import('../public/configs/quick-setup.js');

        const errors = validate(game, answers);
        if (errors.length) return { success: false, error: errors.join(' ') };
        if (!String(serverName || '').trim()) return { success: false, error: 'The server needs a name.' };
        if (managedServers.some(server => server.name.toLowerCase() === serverName.toLowerCase())) {
            return { success: false, error: `A server named "${serverName}" already exists. Pick another name.` };
        }
        const owner = quickSetup.folderOwner(installDir, managedServers);
        if (owner) return { success: false, error: `"${owner}" already uses this folder. Each server needs a folder of its own.` };
        let exePath;
        if (game.quickSetup.exe === 'java') {
            // The wizard's program box may hold server.jar: only a Java program counts.
            // A server Server Manager installed says which Java it needs.
            exePath = /[\\/]javaw?\.exe$/i.test(chosenExe || '') && fs.existsSync(chosenExe) ? chosenExe
                : quickSetup.javaFor(minecraftMods.kind(installDir).marker?.java);
            if (!exePath) return { success: false, error: 'Java is not installed. Install it from adoptium.net, then try again.' };
        } else {
            exePath = path.join(installDir, game.forge.relExe);
            if (!fs.existsSync(exePath)) return { success: false, error: `The server files are missing (${game.forge.relExe} was not found in ${installDir}).` };
        }

        // Ports the folder already uses are kept, unless another server has them.
        const context = quickSetupContext(game, installDir, { fresh: mode === 'install' });
        const found = game.quickSetup.ports ? game.quickSetup.ports(context) : {};
        const portDefs = game.firewallPorts.map(def => ({ ...def, default: Number(found[def.id]) || def.default }));
        const others = managedServers.map(server => Object.keys(server.firewallPorts || {}).length ? server : {
            ...server,
            firewallPorts: Object.fromEntries((registry[server.type]?.firewallPorts || []).map(def => [def.id, { port: def.default }])),
        });
        // Ports any program on this computer holds are taken too.
        const held = parseNetstat((await runExecutable('netstat.exe', ['-ano'])).stdout);
        others.push({ firewallPorts: held.map(entry => ({ port: entry.port })) });
        context.ports = quickSetup.pickPorts(portDefs, others);

        const setup = buildSetup(game, answers, context);
        configFileGuard.trustDirectory(installDir);
        quickSetup.applyWrites(installDir, setup.writes);
        const ports = portDefs.map(def => ({ ...def, default: context.ports[def.id] }));
        const entry = addManagedServer(game, {
            gameSlug, serverName, installDir, exePath,
            args: setup.args, apiPort: setup.apiPort, apiPass: setup.apiPass, logPath: setup.logPath,
            firewallPorts: ports, workingDir: setup.workingDir,
        });
        createdInstallFolders.delete(installDir);

        // A refused firewall step does not undo the setup.
        const rules = ports.map(def => ({ id: def.id, label: def.label, port: def.default, tcp: def.tcp, udp: def.udp }));
        const firewall = await _isElevated()
            ? await firewallService.applyServerRules(serverName, rules)
            : { success: false, error: 'RSM is not running as administrator.' };

        return { success: true, entry, values: setup.values, ports: context.ports, firewall: { ...firewall, rules }, address: quickSetup.lanAddress(os.networkInterfaces()) };
    } catch (err) {
        console.error(`[RSM] quick-setup:create -- error: ${err.message}`);
        return { success: false, error: err.message };
    }
}

// --- REGISTER SERVER (step 4 "Add to RSM") ---
ipcMain.handle('forge:register', async (event, { gameSlug, installDir, serverName, exePath, launchArgs, apiPort, apiPass, logPath, userFirewallPorts }) => {
    console.log(`[RSM] forge:register -- game: ${gameSlug} | name: "${serverName}" | dir: ${installDir}`);
    try {
        const registry = await loadRegistry();
        const game     = registry[gameSlug];
        if (!game) throw new Error(`Unknown game: ${gameSlug}`);

        const duplicate = managedServers.find(managedServer => managedServer.name === serverName && managedServer.type === gameSlug);
        if (duplicate) return { success: false, error: `A server named "${serverName}" (${gameSlug}) already exists in RSM.` };

        const { fileContentsMap } = readConfigFiles(game, installDir);
        const resolvedExe = exePath || ((game.forge && game.forge.relExe) ? path.join(installDir, game.forge.relExe) : '');

        let parsed = {};
        if (typeof game.parseForRsm === 'function') {
            try { parsed = game.parseForRsm(fileContentsMap, { installDir, exePath: resolvedExe }); }
            catch (error) { console.error(`[RSM] parseForRsm error: ${error.message}`); }
        }

        if (!resolvedExe || !fs.existsSync(resolvedExe)) {
            return { success: false, error: `Server executable not found${resolvedExe ? ` at ${resolvedExe}` : ''}. Use Browse to select it.` };
        }

        const { syncRcon } = await import('../public/configs/rcon-args.js');
        const rcon = syncRcon(game, {
            args:    launchArgs !== undefined ? launchArgs : (parsed.args || (game.defaults && game.defaults.customArgs) || ''),
            // Step 4's Port/Password fields (when the game's config shows them
            // via blocks.port/portPass) take priority over the auto-parsed
            // values -- the user may have corrected them.
            apiPort: apiPort || parsed.apiPort || '',
            apiPass: apiPass || parsed.apiPass || '',
        });
        if (rcon.error) return { success: false, error: rcon.error };

        const entry = addManagedServer(game, {
            gameSlug, serverName, installDir,
            exePath:       resolvedExe,
            args:          rcon.args,
            apiPort:       rcon.apiPort,
            apiPass:       rcon.apiPass,
            logPath:       logPath || parsed.logPath || '',
            firewallPorts: userFirewallPorts || game.firewallPorts || [],
        });
        return { success: true, entry };

    } catch (err) {
        console.error(`[RSM] forge:register -- error: ${err.message}`);
        return { success: false, error: err.message };
    }
});


//      ____  _____ ____  _____ ___  ____  __  __    _    _   _  ____ _____
//     |  _ \| ____|  _ \|  ___/ _ \|  _ \|  \/  |  / \  | \ | |/ ___| ____|
//     | |_) |  _| | |_) | |_ | | | | |_) | |\/| | / _ \ |  \| | |   |  _|
//     |  __/| |___|  _ <|  _|| |_| |  _ <| |  | |/ ___ \| |\  | |___| |___
//     |_|   |_____|_| \_\_|   \___/|_| \_|_|  |_/_/   \_|_| \_|\____|_____|
//

setInterval(() => {
    if (mainWindow && !mainWindow.isDestroyed()) {
        const entries = Object.values(serverStats);

        const cpuTotal = Math.min(
            entries.reduce((sum, statsEntry) => sum + (statsEntry.cpu || 0), 0),
            100
        );

        const totalSystemRamMB = Math.floor(os.totalmem() / 1024 / 1024);
        const serverRamMB = entries.reduce((sum, statsEntry) => sum + (statsEntry.ramMB || 0), 0);
        const ramTotal = Math.min(Math.round((serverRamMB / totalSystemRamMB) * 100), 100);

        mainWindow.webContents.send('total-performance-update', {
            cpu: cpuTotal,
            ram: ramTotal
        });
        DebugCpuRam(`Server Totals: CPU ${cpuTotal}% | RAM ${serverRamMB} MB (${ramTotal}%)`);

        mainWindow.webContents.send('network-stats-update', networkSpeed.latest());

        // Read the connections once and count each server's
        const activeEntries = Object.entries(activeProcesses);
        if (activeEntries.length > 0) {
            try {
                const owners = establishedConnections();
                for (const [srvId, info] of activeEntries) {
                    const pids = new Set((info.treeIds || [info.statsPid || info.pid]).map(Number));
                    const count = owners.filter(owner => pids.has(owner)).length;
                    mainWindow.webContents.send('server-connections-update', { id: srvId, connections: count });
                }
            } catch (error) {
                console.warn('[RSM] connection count failed:', error.message);
            }
        }
    }
}, 2000);


//      _   _ _____ _     ____  _____ ____  ____
//     | | | | ____| |   |  _ \| ____|  _ \/ ___|
//     | |_| |  _| | |   | |_) |  _| | |_) \___ \
//     |  _  | |___| |___|  __/| |___|  _ < ___) |
//     |_| |_|_____|_____|_|   |_____|_| \_\____/
//

// --- SERVER TYPE HELPER ---
// Determines how RSM interacts with a server process (direct stdin vs. PowerShell bridge).
function findServType(srv) {
    // srv.category is set directly from the game's own config (backend.category)
    // at save time -- see the Forge-install path and saveNewServer in
    // renderer.js. Trust it; it's always correct for whatever game the config
    // actually declares. Only guess from srv.type below for legacy server
    // entries saved before this field existed. This used to be a hardcoded
    // switch statement that silently defaulted 10 of 17 games to the wrong
    // category (anything not explicitly listed fell through to
    // DIRECT_CONSOLE, even for games whose config says POWERSHELL_BRIDGE) --
    // that broke log watching, RCON command dispatch, and player-count for
    // all of them at once.
    if (srv.category === 'DIRECT_CONSOLE' || srv.category === 'POWERSHELL_BRIDGE') {
        return srv.category;
    }

    const type = (srv.type || '').toLowerCase();
    DebugLog(`findServType -- no category on server, guessing from legacy type: '${type}'`);

    switch (type) {
        case 'minecraft':
        case 'terraria':
        case 'project-zomboid':
            return 'DIRECT_CONSOLE';
        default:
            return 'POWERSHELL_BRIDGE';
    }
}

// --- UNIVERSAL PROCESS SEARCH (finds the real game PID after PowerShell bridge launches it) ---
async function performSearch(bridgeProcessId, exeName, workingDir, finalizeCallback) {
    const searchExeName = exeName.toLowerCase();
    const searchDirectory = workingDir.toLowerCase().replace(/\\/g, '/');

    // PIDs already assigned to other servers -- never steal them for a second instance
    const claimedProcessIds = new Set(
        Object.values(activeProcesses).map(processInfo => processInfo.pid).filter(Boolean)
    );

    // Step 1: children of the PowerShell bridge whose image name is the game's.
    // Matched by image name rather than command line: Windows hides the command
    // line of processes running at a higher integrity level.
    const bridgeChildren = await listChildProcesses(bridgeProcessId);
    for (const childProcess of (bridgeChildren || [])) {
        if (childProcess.name.toLowerCase() !== searchExeName) continue;
        if (claimedProcessIds.has(childProcess.processId)) continue;
        DebugLog(`Deep Search: Found via Parent Link: ${childProcess.processId}`);
        finalizeCallback(childProcess.processId);
        return;
    }

    // Step 2: every process with this image name, matched by working directory in its
    // command line (games that relaunch themselves break the parent link).
    const sameImageProcesses = await listProcessesByImageName(exeName);
    if (!sameImageProcesses) return;

    DebugLog(`Performing instance search for EXE: '${searchExeName}' in DIR: '${searchDirectory}'`);
    for (const candidateProcess of sameImageProcesses) {
        if (candidateProcess.processId === bridgeProcessId || claimedProcessIds.has(candidateProcess.processId)) continue;

        const normalizedCommandLine = candidateProcess.commandLine.toLowerCase().replace(/\\/g, '/');
        if (commandLineNamesFolder(normalizedCommandLine, searchDirectory)) {
            DebugLog(`Deep Search: Found via Instance Match (EXE + dir): ${candidateProcess.processId}`);
            finalizeCallback(candidateProcess.processId);
            return;
        }
    }

    DebugLog(`Deep Search: No unclaimed instance found yet, will retry...`);
}

// --- DEBUG HELPERS ---
function DebugLog(message) {
    if (DebugActive) console.log(`${debugPrefix} ${message}`);
}

function DebugConsoleLogs(message) {
    if (DebugLogging) console.log(`${debugPrefix} ${message}`);
}

function DebugCpuRam(message) {
    if (DebugCPURAM) console.log(`${debugPrefix} ${message}`);
}


//      _    ____ ___   _   _ _____ _     ____  _____ ____  ____
//     / \  |  _ \_ _| | | | | ____| |   |  _ \| ____|  _ \/ ___|
//    / _ \ | |_) | |  | |_| |  _| | |   | |_) |  _| | |_) \___ \
//   / ___ \|  __/| |  |  _  | |___| |___|  __/| |___|  _ < ___) |
//  /_/   \_\_|  |___| |_| |_|_____|_____|_|   |_____|_| \_\____/
//
// These functions are injected into api-server.js via apiServer.init() at the
// top of this file.  They are function declarations so they are hoisted and
// visible at the call site even though they are defined here.

// ── Server CRUD ──────────────────────────────────────────────────────────────

function _apiAddServer(srv) {
    const { id: _id, pid, status, logs, ...safeProps } = srv;
    const newSrv = newServer({
        ...safeProps,
        id:     crypto.randomBytes(8).toString('hex'),
        pid:    null,
        status: 'Offline',
        logs:   '',
    });
    managedServers.push(newSrv);
    writeServers(DATA_FILE, managedServers);
    publishServerList({ refreshWindow: true });
    return newSrv;
}

function _apiUpdateServer(id, updates) {
    const idx = managedServers.findIndex(managedServer => managedServer.id === id);
    if (idx === -1) return null;
    // Never let the API overwrite runtime-only fields
    const { id: _id, pid, status, logs, ...safeUpdates } = updates;
    managedServers[idx] = { ...managedServers[idx], ...safeUpdates };
    writeServers(DATA_FILE, managedServers);
    publishServerList({ refreshWindow: true });
    return managedServers[idx];
}

function _apiDeleteServer(id) {
    const idx = managedServers.findIndex(managedServer => managedServer.id === id);
    if (idx === -1) return false;
    managedServers.splice(idx, 1);
    writeServers(DATA_FILE, managedServers);
    confirmServerList();
    serverHistory.forget(id);
    usageHistory.clear(id);
    publishServerList({ refreshWindow: true });
    return true;
}

// ── Firewall ─────────────────────────────────────────────────────────────────
// Thin adapters over firewall-service.js so the REST API and the Citadel relay
// run exactly the same validated code as the desktop UI.

function _apiGetFirewallRules() {
    return firewallService.listManagedRules();
}

function _apiAddFirewallRule(ruleRequest) {
    return firewallService.addRule(ruleRequest || {});
}

function _apiRemoveFirewallRule(displayName) {
    return firewallService.removeRule(displayName);
}

function _apiToggleFirewallRule(displayName, isEnabled) {
    return firewallService.setRuleEnabled(displayName, !!isEnabled);
}

// ── Config / backups ──────────────────────────────────────────────────────────
// Same guarded implementations as the desktop UI (see readConfigFileSafely above).

function _apiReadConfigFile(filePath) {
    return Promise.resolve(readConfigFileSafely(filePath));
}

function _apiWriteConfigFile(request) {
    return Promise.resolve(writeConfigFileSafely(request));
}

function _apiListBackups(request) {
    return Promise.resolve(listBackupFilesSafely(request));
}

// ── Forge proxy config ────────────────────────────────────────────────────────
// Reads forge-connection.json from RSM's userData directory.
// Schema: { "url": "http://127.0.0.1:3003", "apiKey": "<key>" }

function _apiGetForgeConfig() {
    try {
        const connectionFilePath = path.join(app.getPath('userData'), 'forge-connection.json');
        if (!fs.existsSync(connectionFilePath)) return null;
        return JSON.parse(fs.readFileSync(connectionFilePath, 'utf8'));
    } catch { return null; }
}

// ── Citadel agent config ──────────────────────────────────────────────────────

const CITADEL_CONFIG_FILE = path.join(app.getPath('userData'), 'citadel-agent.json');

const CITADEL_PERMISSIONS = new Set(['allowSettingsEdit', 'allowServerChanges', 'allowUpkeepChanges', 'allowHealthReport', 'allowFileAccess', 'allowFilePrograms']);

// The last read switches, for the announce message, which cannot wait for the file.
let citadelSwitches = {};
function rememberCitadelSwitches(config) {
    citadelSwitches = Object.fromEntries([...CITADEL_PERMISSIONS].map(permission => [permission, config[permission] === true]));
}

// The Windows version Citadel's staff need when something goes wrong.
function announceFacts() {
    // `features` tells Citadel what to offer without comparing versions.
    const facts = { switches: citadelSwitches, features: ['schedules', 'auto-update', 'usage', 'usage-clear', 'typed-schedules', 'files'] };
    try {
        const key = 'SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion';
        facts.windows = { build: Number(registryText(key, 'CurrentBuildNumber')), release: registryText(key, 'DisplayVersion') };
    } catch (error) {
        console.warn('[RSM] Windows version could not be read:', error.message);
    }
    return facts;
}

async function loadCitadelConfig() {
    if (fs.existsSync(CITADEL_CONFIG_FILE)) {
        try {
            const cfg = JSON.parse(fs.readFileSync(CITADEL_CONFIG_FILE, 'utf8'));
            const { secret, shouldRewrite } = await secretStore.reveal(cfg.agentToken);
            cfg.agentToken = secret;
            console.log('[RSM] loadCitadelConfig -- loaded:', { enabled: cfg.enabled, portalUrl: cfg.portalUrl });
            // Upgrade a plaintext token written by an older version.
            if (cfg.agentToken && shouldRewrite) {
                try { await saveCitadelConfig(cfg); } catch (error) { console.warn('[RSM] Could not encrypt citadel-agent.json:', error.message); }
            }
            rememberCitadelSwitches(cfg);
            return cfg;
        } catch (error) {
            console.error('[RSM] Failed to load citadel-agent.json:', error);
        }
    }
    return { enabled: false, portalUrl: '', agentToken: '', citadelApiUrl: '', orgSlug: '', machSlug: '' };
}

async function saveCitadelConfig(config) {
    rememberCitadelSwitches(config);
    console.log('[RSM] saveCitadelConfig -- saving:', { enabled: config.enabled, portalUrl: config.portalUrl });
    await enqueueConfigWrite(async () => {
        fs.writeFileSync(CITADEL_CONFIG_FILE, JSON.stringify({ ...config, agentToken: await secretStore.protect(config.agentToken) }, null, 2));
    });
}

// The window is told whether a token is saved, never what it is.
const citadelView = ({ agentToken, ...config }) => ({ ...config, hasToken: !!agentToken });
const citadelComplete = config => !!(config.portalUrl && config.agentToken && config.orgSlug && config.machSlug);

// Saves the portal settings and brings the link in line with them.
async function applyCitadelConfig(config) {
    await saveCitadelConfig(config);
    if (config.enabled && citadelComplete(config)) {
        roninAgent.start(config.portalUrl, config.agentToken, config.citadelApiUrl, config.orgSlug, config.machSlug);
    } else {
        roninAgent.stop();
    }
    return { success: true, config: citadelView(config) };
}

const citadelAction = work => async (event, value) => {
    try {
        return await work(value);
    } catch (error) {
        console.error('[RSM] Citadel settings not saved:', error.message);
        return { success: false, error: `Could not save: ${error.message}` };
    }
};

ipcMain.handle('get-citadel-config', async () => citadelView(await loadCitadelConfig()));

// What's new popup. Built when first asked, once the app is ready.
let _whatsNew = null;
const whatsNew = () => (_whatsNew ??= createWhatsNew({
    file: path.join(app.getPath('userData'), 'news-seen.json'),
    version: app.getVersion(),
    bundled: () => require('../public/news.json'),
    connected: async () => citadelComplete(await loadCitadelConfig()),
}));
ipcMain.handle('health:get', () => ({ success: true, report: healthChecks.report() }));
ipcMain.handle('news:get', () => whatsNew().get());
ipcMain.handle('news:seen', (event, news) => {
    whatsNew().seen(news);
    return { success: true };
});

ipcMain.handle('citadel:connect-code', citadelAction(async code => {
    const parsed = parseConnectionCode(code);
    if (parsed.error) return { success: false, error: parsed.error };
    // A code from someone else would give their portal control of these servers.
    const { response } = await dialog.showMessageBox(mainWindow, {
        type: 'question', buttons: ['Connect', 'Cancel'], defaultId: 1, cancelId: 1,
        message: `Connect to ${parsed.host}?`,
        detail: 'That site will be able to start, stop and send commands to your servers. Only continue if you made this code yourself.',
    });
    if (response !== 0) return { success: false, cancelled: true };
    return applyCitadelConfig({ ...parsed.settings, enabled: true });
}));

// The Connect and Disconnect buttons: the saved values stay either way.
ipcMain.handle('citadel:set-enabled', citadelAction(async enabled => {
    const config = { ...await loadCitadelConfig(), enabled: !!enabled };
    if (config.enabled && !citadelComplete(config)) return { success: false, error: 'Paste a connection code first.' };
    return applyCitadelConfig(config);
}));

// What Citadel may do on this PC. Only this window can turn these on.
ipcMain.handle('citadel:set-allow', citadelAction(async ({ permission, allowed } = {}) => {
    if (!CITADEL_PERMISSIONS.has(permission)) return { success: false, error: 'Unknown setting.' };
    const config = { ...await loadCitadelConfig(), [permission]: allowed === true };
    await saveCitadelConfig(config);
    roninAgent.announce();
    return { success: true, config: citadelView(config) };
}));

// "Advanced": the settings typed one by one.
ipcMain.handle('citadel:save-advanced', citadelAction(async typed => {
    const stored = await loadCitadelConfig();
    const merged = mergeSettings(stored, typed || {});
    if (stored.agentToken && !merged.agentToken) return { success: false, error: 'The address changed, so type the agent token again.' };
    return applyCitadelConfig(merged);
}));

// Lets the renderer sync its badge/status-text to the agent's real current
// state on load, rather than relying solely on the 'citadel-status' push --
// the agent connects synchronously during app.whenReady(), which can (and
// often does) complete before the renderer's script has attached that
// listener, leaving the UI stuck showing its default disconnected state.
ipcMain.handle('get-citadel-status', () => ({ status: roninAgent.getStatus(), reason: roninAgent.getStatusReason() }));

// ── Citadel game-library (file repository) ─────────────────────────────────────
// These expose the published game-server build catalog to the renderer. If the
// portal is unreachable they resolve with { ok: false, error } so the UI can fall
// back to manual mode instead of throwing.

ipcMain.handle('citadel-game-library', async () => {
    try {
        const cfg = await loadCitadelConfig();
        roninAgent.setApiBase(cfg.citadelApiUrl || cfg.portalUrl);
        const games = await roninAgent.fetchGameLibrary();
        return { ok: true, games };
    } catch (err) {
        return { ok: false, error: err.message };
    }
});

ipcMain.handle('citadel-game-versions', async (_event, game) => {
    try {
        const cfg = await loadCitadelConfig();
        roninAgent.setApiBase(cfg.citadelApiUrl || cfg.portalUrl);
        const versions = await roninAgent.fetchGameVersions(game);
        return { ok: true, versions };
    } catch (err) {
        return { ok: false, error: err.message };
    }
});

ipcMain.handle('citadel-download-version', async (event, { game, versionId, destPath }) => {
    try {
        // destPath comes from the renderer; without this check a script there could
        // make the download overwrite any file RSM can write to.
        const authorizedDestination = configFileGuard.authorizeDownloadTarget(destPath);
        const cfg = await loadCitadelConfig();
        roninAgent.setApiBase(cfg.citadelApiUrl || cfg.portalUrl);
        const result = await roninAgent.downloadGameVersion(game, versionId, authorizedDestination, (pct) => {
            if (!event.sender.isDestroyed()) event.sender.send('citadel-download-progress', { game, versionId, pct });
        });
        return { ok: true, ...result };
    } catch (err) {
        return { ok: false, error: err.message };
    }
});

// ─────────────────────────────────────────────────────────────────────────────
//  UPKEEP: backups, game updates, daily restarts, start after reboot
// ─────────────────────────────────────────────────────────────────────────────

// --- PLAYERS ---
const playerRoster = createPlayerRoster({
    findServer: id => managedServers.find(server => server.id === id),
    getSpec:    async server => (await loadRegistry())[server.type]?.players,
    getNobody:  async server => (await loadRegistry())[server.type]?.nobodyOn,
    getConsoleCount: async server => {
        const backend = (await loadRegistry())[server.type]?.backend;
        return backend?.playersFromConsole ? { command: server.playerListCommand || backend.playerListCommand, read: backend.playersFromConsole } : null;
    },
    countOnline: serverProtocols.playersOnline,
    isRunning:  id => Boolean(activeProcesses[id]),
    ask:        createPlayerChannel({
        protocols: serverProtocols,
        getStdin:  id => activeProcesses[id]?.shell?.stdin,
        listen:    listener => { consoleListeners.add(listener); return () => consoleListeners.delete(listener); },
        show:      (id, text) => sendConsoleOut(replyToWindow(), id, text),
    }),
});

// Anything an action prints is cleaned before it leaves this computer.
async function portalPlayers(type, message) {
    const answer = await playerRoster.handle(type, message);
    if (answer.output) answer.output = serverHistory.clean(message.serverId, answer.output);
    delete answer.command;
    return answer;
}

const playerAnswer = async (work) => {
    try {
        return { success: true, ...(await work()) };
    } catch (error) {
        return { success: false, error: error.message };
    }
};
ipcMain.handle('players:list', (event, { serverId } = {}) => playerAnswer(() => playerRoster.list(serverId)));
ipcMain.handle('players:detail', (event, { serverId, playerId } = {}) => playerAnswer(() => playerRoster.detail(serverId, playerId)));
// --- HISTORY ---
const usage = createUsage({
    history:       usageHistory,
    getServers:    () => managedServers,
    stats:         () => serverStats,
    isRunning:     id => Boolean(activeProcesses[id]),
    isLoading:     id => loading.isLoading(id),
    players:       id => playerRoster.sample(id),
    // Also how a start is timed, so it asks nothing that prints into a console.
    countOnline:   async server => (await playerRoster.sample(server.id, { quiet: true })).players,
    hasLoadedLine: async server => Boolean(server.logPath && (await loadRegistry())[server.type]?.backend?.loadedText),
    measure:       async server => measureServer({ ...await upkeepApp.api.sizeInfo(server.id), logPath: server.logPath }),
});

const portalUsage = createPortalUsage({
    findServer: id => managedServers.find(server => server.id === id),
    history:    usageHistory,
    isAllowed:  async () => (await loadCitadelConfig()).allowUpkeepChanges === true,
    onCleared:  server => tellWindow(`[RSM] Citadel cleared the history of ${server.name}.`),
});
// Citadel takes only its four kinds of event in this data, so what was not sent
// is added for this window alone. Citadel gets it with the server's activity.
ipcMain.handle('usage:get', (event, request = {}) => playerAnswer(async () => ({
    ...await portalUsage.handle('usage-get', request),
    notSent: serverHistory.list(request.serverId).filter(entry => entry.kind === 'schedule-failed'),
})));
ipcMain.handle('usage:clear', (event, { serverId } = {}) => playerAnswer(async () => {
    if (!managedServers.some(server => server.id === serverId)) throw new Error('Server not found');
    usageHistory.clear(serverId);
    return {};
}));

// The Mods tab. What to change is in public/configs/mods.js.
const modsService = createModsService({
    findServer: id => managedServers.find(server => String(server.id) === String(id)),
    isRunning:  server => Boolean(activeProcesses[server.id]) || (server.status || 'Offline') !== 'Offline',
    // Only a file that is not there reads as empty: anything else must not be written over.
    readFile:   (filePath) => {
        if (!fs.existsSync(filePath)) return null;
        const read = readConfigFileSafely(filePath);
        if (!read.success) throw new Error(read.error);
        return read.content;
    },
    writeFile:  (filePath, content, server) => {
        try {
            // No change is made without its backup.
            if (fs.existsSync(filePath)) backupSettingsFile(configFileGuard.authorizeConfigFile(filePath), settingsBackupFolder(), server.type, server.name);
        } catch (error) {
            return { success: false, error: `no backup could be made (${error.message})` };
        }
        return writeConfigFileSafely({ filePath, content });
    },
    saveArgs:   (server, args) => { server.args = args; persistServers(); publishServerList({ refreshWindow: true }); },
    dirs:       () => knownFolders(app),
});
ipcMain.handle('mods:list', (event, request) => modsService.list(request));
ipcMain.handle('mods:change', (event, request) => modsService.change(request));

const pickPluginFiles = async (name, extension) => {
    const picked = await dialog.showOpenDialog(mainWindow, {
        title: 'Choose plugin files', properties: ['openFile', 'multiSelections'], filters: [{ name, extensions: [extension] }],
    });
    return picked.canceled ? [] : picked.filePaths;
};

// Remembered for an hour, shared by every server.
const loaderReleases = cachedFetch(url => fetchJson(url));

// Rust's Mods tab: Oxide and the owner's plugin files.
const rustFolderOf = async (server) => {
    const start = server.workingDir || (server.path ? path.dirname(server.path) : '');
    for (let folder = start; folder && folder !== path.dirname(folder); folder = path.dirname(folder)) {
        if (fs.existsSync(path.join(folder, 'RustDedicated.exe'))) return folder;
    }
    throw new Error('RustDedicated.exe was not found. Set the server folder in Launch Settings first.');
};
const rustPlugins = createRustPlugins({
    findServer: id => managedServers.find(server => String(server.id) === String(id)),
    isRunning:  server => Boolean(activeProcesses[server.id]) || (server.status || 'Offline') !== 'Offline',
    rootOf:     rustFolderOf,
    sharing:    async (server) => {
        const root = (await rustFolderOf(server)).toLowerCase();
        const roots = await Promise.all(managedServers.map(one => (one.type === 'rust' ? rustFolderOf(one).catch(() => '') : '')));
        return managedServers.filter((one, index) => roots[index].toLowerCase() === root);
    },
    hold:       (servers, work) => upkeepApp.hold(servers, work),
    record:     (id, kind, message) => serverHistory.record(id, kind, message),
    fetchJson, download: downloadFile, unzip, checkJson: loaderReleases,
    pickFiles: () => pickPluginFiles('Rust plugins', 'cs'),
    trash:   file => shell.trashItem(file),
    persist: () => persistServers(),
    update:  (id, options) => upkeepApp.update(id, options),
    tempDir: () => app.getPath('temp'),
});
const sameRoot = async (rootOf, server, sameKind) => {
    const root = (await rootOf(server)).toLowerCase();
    const roots = await Promise.all(managedServers.map(one => (sameKind(one) ? Promise.resolve().then(() => rootOf(one)).catch(() => '') : '')));
    return managedServers.filter((one, index) => String(roots[index]).toLowerCase() === root);
};
const sourcePlugins = createSourcePlugins({
    findServer: id => managedServers.find(server => String(server.id) === String(id)),
    isRunning:  server => Boolean(activeProcesses[server.id]) || (server.status || 'Offline') !== 'Offline',
    sharing:    server => sameRoot(one => sourcePlugins.gameFolder(one), server, one => hasSourcePlugins(one.type)),
    hold:       (servers, work) => upkeepApp.hold(servers, work),
    record:     (id, kind, message) => serverHistory.record(id, kind, message),
    fetchJson, download: downloadFile, unzip, checkJson: loaderReleases,
    pickFiles:  extension => pickPluginFiles(extension === 'zip' ? 'Plugin zips' : 'SourceMod plugins', extension),
    trash:      file => shell.trashItem(file),
    tempDir:    () => app.getPath('temp'),
});
const pluginsFor = (id) => {
    const server = managedServers.find(one => String(one.id) === String(id));
    return hasSourcePlugins(server?.type) ? sourcePlugins : rustPlugins;
};
const pluginAnswer = (work, what) => playerAnswer(async () => {
    const state = await work();
    if (what) tellWindow(`[RSM] ${what}`);
    return state;
});
ipcMain.handle('plugins:get', (event, { id } = {}) => pluginAnswer(() => pluginsFor(id).state(id)));
ipcMain.handle('plugins:check', (event, { id } = {}) => pluginAnswer(() => pluginsFor(id).check(id)));
ipcMain.handle('plugins:add-loader', (event, { id } = {}) => pluginAnswer(() => {
    const plugins = pluginsFor(id);
    return plugins === rustPlugins ? plugins.addOxide(id) : plugins.addLoader(id);
}, 'The plugin loader on the server is set up.'));
ipcMain.handle('plugins:remove-loader', (event, { id } = {}) => pluginAnswer(() => {
    const plugins = pluginsFor(id);
    return plugins === rustPlugins ? plugins.removeOxide(id) : plugins.removeLoader(id);
}, 'The plugin loader was removed from the server.'));
ipcMain.handle('plugins:add', (event, { id } = {}) => pluginAnswer(() => pluginsFor(id).addFiles(id)));
ipcMain.handle('plugins:remove', (event, { id, name } = {}) => pluginAnswer(() => pluginsFor(id).remove(id, name), 'A plugin was removed.'));

// Minecraft: new servers from scratch or from a modpack, and the Mods tab's tiles.
const minecraftUserAgent = `Ronin-Server-Manager/${app.getVersion()}`;
const minecraftCatalog = createCatalog({ userAgent: minecraftUserAgent });
const minecraftDownload = request => safeDownload.download({ ...request, userAgent: minecraftUserAgent });
const minecraftMods = createMods({ catalog: minecraftCatalog, download: minecraftDownload });

// NeoForge's own installer is the only supported way to put it in a folder.
function runJava(javaPath, args, cwd) {
    return new Promise((resolve, reject) => {
        execFile(javaPath, args, { cwd, windowsHide: true, timeout: 15 * 60_000, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => {
            if (!error) return resolve();
            const last = `${stdout}\n${stderr}`.trim().split(/\r?\n/).slice(-3).join(' ');
            reject(new Error(`NeoForge could not be set up. ${last || error.message}`));
        });
    });
}

const minecraftService = createMinecraftService({
    findServer: id => managedServers.find(server => String(server.id) === String(id)),
    isRunning:  server => Boolean(activeProcesses[server.id]) || (server.status || 'Offline') !== 'Offline',
    memoryGB:   Math.floor(os.totalmem() / 2 ** 30),
    catalog:    minecraftCatalog,
    installer:  createInstaller({ catalog: minecraftCatalog, download: minecraftDownload, javaFor: quickSetup.javaFor, runJava }),
    mods:       minecraftMods,
    installFolder: name => path.join(defaultInstallRoot(), installFolderName(name)),
    checkFolder:   (name, folder) => {
        const clash = quickSetup.installClash(name, folder, managedServers);
        if (clash) return clash;
        if (!quickSetup.canInstallInto(folder, true, createdInstallFolders, 'minecraft')) return `Install folder already exists and is not empty: ${folder}`;
        createdInstallFolders.set(folder, 'minecraft');
        configFileGuard.trustDirectory(folder);
        return null;
    },
    createServer: createQuickServer,
});
ipcMain.handle('minecraft:versions',    () => minecraftService.versions());
ipcMain.handle('minecraft:packs',       (event, request) => minecraftService.searchPacks(request));
ipcMain.handle('minecraft:describe',    (event, request) => minecraftService.describe(request));
ipcMain.handle('minecraft:create',      (event, request) => minecraftService.create(request, progress => event.sender.send('minecraft:progress', progress)));
ipcMain.handle('minecraft:mods',        (event, request) => minecraftService.list(request));
ipcMain.handle('minecraft:mods-search', (event, request) => minecraftService.searchMods(request));
ipcMain.handle('minecraft:mods-plan',   (event, request) => minecraftService.plan(request));
ipcMain.handle('minecraft:mods-add',    (event, request) => minecraftService.addMod(request));
ipcMain.handle('minecraft:mods-remove', (event, request) => minecraftService.removeMod(request));
ipcMain.handle('minecraft:mods-update', (event, request) => minecraftService.updateMod(request));

ipcMain.handle('players:action', (event, { serverId, playerId, actionId, inputs } = {}) => playerAnswer(() => playerRoster.act(serverId, playerId, actionId, inputs)));

upkeepApp = createUpkeepApp({
    afterUpdate: async (root, servers) => {
        await rustPlugins.afterUpdate(root, servers);
        await sourcePlugins.afterUpdate(root, servers.filter(one => hasSourcePlugins(one.type)).map(one => one.id));
    },
    onGameUpdates: (updates) => {
        for (const [id, { latest }] of Object.entries(updates)) serverEvents.once(`game:${id}`, latest, id, 'update-available');
    },
    app, ipcMain, dialog, replyToWindow, loadRegistry, runExecutable,
    nobodyOn:       id => playerRoster.nobody(id),
    isInstalling:   () => installBusy,
    record:         serverHistory.record,
    note:           usageHistory.event,
    raise:          (id, code, ends) => serverEvents.record(id, code, { ends }),
    isLoading:      id => loading.isLoading(id),
    getServers:     () => managedServers,
    getStats:       () => serverStats,
    getMainWindow:  () => mainWindow,
    processInfo:    (id) => activeProcesses[id],
    isStarting:     (id) => startingServers.has(id),
    persist:        persistServers,
    writeConsole:   (id, text) => sendConsoleOut(replyToWindow(), id, text),
    rescan:         () => syncActiveServers(true),
    canStop:        async (pid) => (await _canTerminateProcess(pid)) || _isElevated(),
    trustDirectory: (folder) => configFileGuard.trustDirectory(folder),
    askSteam:       steamcmdAppInfo,
    fetchJson,
    // Shares SteamCMD with installs, from the window or Citadel. An update takes
    // it before stopping anything and gives it back when it is over.
    claimInstaller: () => {
        if (installBusy) throw Object.assign(new Error('Another game is being installed or updated. Try again when it has finished.'), { reason: 'busy' });
        installBusy = true;
        return () => { installBusy = false; };
    },
    updateInstall:  async ({ root, appId, release, onLog, validate = false }) => {
        // Every server in this folder keeps its own settings through the update.
        const listed = await Promise.all(managedServers.map(serverSettingsFiles));
        const kept = await keepSettings({
            root,
            files: listed.flat().map(entry => path.resolve(entry.path)),
            run: async () => {
                if (release) {
                    await installRelease({ ...release, installDir: root, fetchJson, download: downloadFile, extract: unzip, onLog });
                    return;
                }
                const { exePath } = await steamcmdEnsure(path.join(app.getPath('desktop'), 'RSM-Files', 'SteamCMD'));
                await steamcmdInstallApp({ exePath, appId, installDir: root, onLog, validate });
            },
        });
        if (kept.length) onLog(`[RSM] Kept your settings: ${kept.join(', ')}.`);
    },
    addServers: (added) => {
        if (!added.length) return;
        // A file from another PC cannot say which folders may be deleted here.
        for (const { installedFolder, ...server } of added) {
            managedServers.push(normalizeServer(server));
            if (server.workingDir) configFileGuard.trustDirectory(server.workingDir);
        }
        persistServers();
        publishServerList({ refreshWindow: true });
    },
    // Keys and tokens are encrypted for this PC, so they are never exported.
    readAppSettings: async () => {
        const { apiKey, ...api } = await loadApiConfig();
        const { agentToken, ...citadel } = await loadCitadelConfig();
        return { api, citadel };
    },
    // Only fills in what this PC does not have yet, switched off until the key
    // or token is entered again.
    applyAppSettings: async ({ api, citadel }) => {
        if (api && !fs.existsSync(API_CONFIG_FILE)) await saveApiConfig({ ...api, enabled: false, apiKey: '' });
        if (citadel?.portalUrl && !(await loadCitadelConfig()).portalUrl) await saveCitadelConfig({ ...citadel, enabled: false, agentToken: '' });
    },
});
