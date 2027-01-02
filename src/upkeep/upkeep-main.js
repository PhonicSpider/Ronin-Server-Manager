'use strict';

// Connects the upkeep jobs to the running app: processes, windows, dialogs and
// the files RSM keeps. The rules themselves are in upkeep-service.js.

const fs = require('fs');
const os = require('os');
const path = require('path');

const zipStore = require('./zip-store');
const { createBackupService, holds } = require('./backup-service');
const { createGameUpdates } = require('./game-updates');
const { createAutoUpdate, checkedChoice, modeOf, DEFAULT_MINUTES } = require('../system/auto-update');
const { SIX_HOURS } = require('./update-schedule');
const { installedRelease } = require('../system/release-download');
const { createUpkeep, upkeepSettings } = require('./upkeep-service');
const { createCountdowns } = require('./countdowns');
const { checkedSchedules, savedSchedules } = require('./schedules');
const { readText } = require('../servers/quick-setup-service');
const { exportApp, importApp } = require('./app-backup');

const TICK_MILLISECONDS = 30_000;
const COUNTDOWN_TICK_MILLISECONDS = 5_000;
const START_TIMEOUT = 5 * 60_000;
const STOP_TIMEOUT = 6 * 60_000;
const READY_TIMEOUT = 10 * 60_000;
const QUIET_GAME_SETTLE = 90_000; // for games with no "ready" line

const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

async function until(done, timeout, message) {
    const deadline = Date.now() + timeout;
    while (!done()) {
        if (Date.now() > deadline) throw new Error(message);
        await sleep(500);
    }
}

function createUpkeepApp(deps) {
    const {
        app, ipcMain, dialog, getServers, addServers, persist, getStats, processInfo, isStarting,
        replyToWindow, writeConsole, loadRegistry, runExecutable, rescan, canStop, updateInstall, claimInstaller, afterUpdate,
        trustDirectory, readAppSettings, applyAppSettings, getMainWindow, record, askSteam, fetchJson,
        isLoading, raise, nobodyOn, isInstalling, note,
    } = deps;

    const settingsFile = path.join(app.getPath('userData'), 'upkeep-settings.json');
    const readSettings = () => {
        try { return JSON.parse(fs.readFileSync(settingsFile, 'utf8')); }
        catch { return {}; }
    };
    const writeSettings = changes => fs.writeFileSync(settingsFile, JSON.stringify({ ...readSettings(), ...changes }, null, 2));
    const backupFolder = () => readSettings().backupFolder || path.join(app.getPath('desktop'), 'RSM-Files', 'Servers', 'Backups');

    const dirs = () => knownFolders(app);

    async function locate(server) {
        const { saveLocations } = await import('../../public/configs/save-locations.js');
        return saveLocations(server, {
            dirs: dirs(),
            readText: file => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } },
            exists: file => fs.existsSync(file),
        });
    }

    const commandsFor = async server => (await loadRegistry())[server.type]?.upkeep || {};
    const isRunning = id => Boolean(processInfo(id));
    const log = (id, message) => writeConsole(id, `[RSM] ${message}\n`);

    // ---- starting and stopping ----
    const allowedStarts = new Set();
    const stoppedServices = new Map(); // id -> Windows service to start again
    const readyWaits = new Map();      // id -> { pattern, done, promise }

    function watchForReady(id, pattern) {
        let done;
        const promise = new Promise(resolve => { done = resolve; });
        readyWaits.set(id, { pattern, done, promise, buffer: '' });
    }

    function consoleLine(id, text) {
        const wait = readyWaits.get(id);
        if (!wait?.pattern) return;
        wait.buffer = (wait.buffer + text).slice(-4000);
        if (wait.pattern.test(wait.buffer)) wait.done();
    }

    async function startServer(server) {
        if (isRunning(server.id)) return;
        const registry = await loadRegistry();
        watchForReady(server.id, registry[server.type]?.quickSetup?.readyText || null);

        const service = stoppedServices.get(server.id);
        if (service) {
            const started = await runExecutable('sc.exe', ['start', service]);
            if (started.error) throw new Error(`Windows service "${service}" did not start. RSM may need to run as Administrator.`);
            const deadline = Date.now() + START_TIMEOUT;
            while (!isRunning(server.id)) {
                if (Date.now() > deadline) throw new Error(`"${server.name}" did not appear after its service started.`);
                await sleep(10_000);
                await rescan();
            }
            stoppedServices.delete(server.id);
            return;
        }

        allowedStarts.add(server.id);
        try {
            ipcMain.emit('start-server', replyToWindow(), { ...server });
        } finally {
            allowedStarts.delete(server.id);
        }
        await until(() => isRunning(server.id) || !isStarting(server.id), START_TIMEOUT, `"${server.name}" is taking too long to start.`);
        if (!isRunning(server.id)) throw new Error(`"${server.name}" did not start. See its console.`);
    }

    async function stopServer(server) {
        const running = processInfo(server.id);
        if (!running) return;
        if (!(await canStop(running.pid))) {
            throw new Error(`"${server.name}" runs with Administrator rights RSM does not have. Restart RSM as Administrator.`);
        }
        if (running.serviceName) stoppedServices.set(server.id, running.serviceName);
        ipcMain.emit('stop-server', replyToWindow(), server.id);
        await until(() => !isRunning(server.id), STOP_TIMEOUT, `"${server.name}" did not stop.`);
    }

    async function waitReady(server) {
        const wait = readyWaits.get(server.id);
        if (!wait) return;
        const patience = wait.pattern ? READY_TIMEOUT : QUIET_GAME_SETTLE;
        await Promise.race([wait.promise, sleep(patience)]);
        readyWaits.delete(server.id);
    }

    const sendCommand = (server, command) => new Promise((resolve, reject) => {
        ipcMain.emit('send-command', replyToWindow(), {
            srvId: server.id, command, done: error => error ? reject(new Error(error)) : resolve(),
        });
    });

    // ---- updating ----
    async function updatePlan(server) {
        const game = (await loadRegistry())[server.type];
        const { appId, release, relExe, autoInstall } = game?.forge || {};
        if (!(appId || release) || !relExe || autoInstall === false) {
            throw new Error(server.type === 'minecraft'
                ? 'Minecraft is updated by replacing server.jar with the new one from minecraft.net.'
                : `RSM cannot download updates for ${game?.meta.displayName || 'this game'}.`);
        }
        const tail = path.sep + path.normalize(relExe);
        const exe = path.normalize(server.path || '');
        let root = exe.toLowerCase().endsWith(tail.toLowerCase()) ? exe.slice(0, -tail.length) : '';
        for (let folder = server.workingDir; !root && folder && folder !== path.dirname(folder); folder = path.dirname(folder)) {
            if (fs.existsSync(path.join(folder, relExe))) root = folder;
        }
        if (!root) throw new Error('RSM cannot tell where this game is installed, so it will not update it.');
        if (/[\\/]steamapps[\\/]common([\\/]|$)/i.test(root)) throw new Error('This copy belongs to Steam, which updates it itself.');
        return { root: path.resolve(root), appId, release };
    }

    const backups = createBackupService({ archive: zipStore, locate, destinationRoot: backupFolder });
    // Every backup, asked for or not, is marked on the history graphs.
    const createBackup = backups.create;
    backups.create = async (server, ...rest) => {
        const made = await createBackup(server, ...rest);
        note(server.id, 'backup', made?.bytes);
        return made;
    };
    const upkeep = createUpkeep({
        getServers, backups, isRunning, startServer, stopServer, sendCommand, commandsFor, waitReady, log,
        updatePlan, claimInstaller,
        updateGame: async (root, server, { restore, sharing }) => {
            const { appId, release } = await updatePlan(server);
            trustDirectory(root);
            const onLog = line => writeConsole(server.id, `${line}\n`);
            await updateInstall({ root, appId, release, onLog, validate: restore === true });
            // Before the server is started again: a failure leaves it stopped.
            await afterUpdate(root, sharing);
            note(server.id, 'update');
            gameUpdates.check(); // not awaited: the update itself is done
        },
        freeMemory: () => os.freemem(),
        record, persist,
    });

    const countdownFile = path.join(app.getPath('userData'), 'countdowns.json');
    const countdowns = createCountdowns({
        getServers, isRunning, isLoading, persist, log, raise,
        busy: (id, what) => upkeep.busy(id) || (what === 'update' && isInstalling() ? 'installing' : null),
        needsAdmin: async server => {
            const running = processInfo(server.id);
            return running ? !(await canStop(running.pid)) : false;
        },
        tell: (server, text) => upkeep.tell(server, text),
        run: async (server, what, scheduled) => {
            if (what === 'restart') return upkeep.restart(server.id, { scheduled });
            await upkeep.update(server.id);
        },
        store: {
            read: () => {
                try { return JSON.parse(fs.readFileSync(countdownFile, 'utf8')); }
                catch { return {}; } // None yet, or unreadable: nothing to report.
            },
            write: running => {
                try { fs.writeFileSync(countdownFile, JSON.stringify(running)); }
                catch (error) { console.warn(`[RSM] Countdowns could not be saved: ${error.message}`); }
            },
        },
        changed: (id, countdown) => {
            const window = getMainWindow();
            if (window && !window.isDestroyed()) window.webContents.send('countdown-changed', { id, countdown });
        },
    });

    // Remembered for the after-reboot queue, which must not overfill the PC.
    function noteMemory() {
        let changed = false;
        for (const server of getServers()) {
            const used = isRunning(server.id) ? getStats()[server.id]?.ramMB : 0;
            if (used && Math.abs(used - (server.lastMemoryMB || 0)) > (server.lastMemoryMB || 0) * 0.15) {
                server.lastMemoryMB = used;
                changed = true;
            }
        }
        if (changed) persist();
    }

    // Whether this game's replies can state that no one is on.
    const canTellEmpty = async server => Boolean((await loadRegistry())[server.type]?.nobodyOn);

    // ---- what the window and the local API can ask for ----
    const lastBackup = server => backups.list(server).find(entry => entry.reason !== 'before-restore') || null;

    const overview = () => getServers().map(server => ({
        id: server.id,
        name: server.name,
        lastBackup: lastBackup(server)?.created || null,
        restartAt: upkeepSettings(server).restartAt,
        busy: upkeep.busy(server.id),
        failure: upkeep.failure(server.id),
    }));

    const find = id => {
        const server = getServers().find(candidate => candidate.id === id);
        if (!server) throw new Error('That server no longer exists.');
        return server;
    };

    async function describe(id) {
        const server = find(id);
        let updateProblem = '';
        try { await updatePlan(server); } catch (error) { updateProblem = error.message; }
        // Left out for a game RSM cannot update.
        const automatic = !updateProblem && {
            autoUpdate: { mode: modeOf(server), minutes: server.autoUpdate?.minutes || DEFAULT_MINUTES },
            autoUpdateChoices: await canTellEmpty(server) ? ['off', 'empty', 'countdown'] : ['off', 'countdown'],
        };
        return {
            ...automatic,
            settings: upkeepSettings(server),
            backups: backups.list(server),
            places: (await locate(server)).map(entry => ({ label: entry.label, path: entry.path, exists: fs.existsSync(entry.path) })),
            chosenFolders: Boolean(server.backupPaths?.length),
            ownBackups: (await commandsFor(server)).ownBackups || '',
            updateProblem,
            backupFolder: backupFolder(),
            busy: upkeep.busy(id),
            failure: upkeep.failure(id),
            schedules: savedSchedules(server),
            countdown: countdowns.current(id),
            canMessage: await upkeep.canMessage(server),
            canCommand: Boolean((await loadRegistry())[server.type]?.quickActions?.length),
        };
    }

    // Checked before anything is saved, so a refusal changes nothing.
    async function automaticChoice(server, given) {
        const choice = checkedChoice(given.mode, given.minutes ?? server.autoUpdate?.minutes);
        if (choice.mode === 'off') return choice;
        await updatePlan(server);
        if (choice.mode === 'empty' && !await canTellEmpty(server)) {
            throw new Error('This game does not report who is on, so it cannot wait for an empty server.');
        }
        // Choosing something else lets the waiting version be tried again.
        return modeOf(server) === choice.mode ? { ...choice, tried: server.autoUpdate?.tried } : choice;
    }

    // No schedules or choice means leave the saved ones alone.
    async function save(id, settings, schedules, choice) {
        const server = find(id);
        const automatic = choice !== undefined && await automaticChoice(server, choice);
        if (schedules !== undefined) server.schedules = checkedSchedules(schedules);
        if (automatic) server.autoUpdate = automatic;
        server.upkeep = upkeepSettings({ upkeep: settings });
        persist();
        return {
            settings: server.upkeep, schedules: savedSchedules(server),
            ...(server.autoUpdate && { autoUpdate: { mode: modeOf(server), minutes: server.autoUpdate.minutes } }),
        };
    }

    async function pickFolder(title) {
        const picked = await dialog.showOpenDialog(getMainWindow(), { title, properties: ['openDirectory', 'createDirectory'] });
        return picked.canceled ? '' : picked.filePaths[0];
    }

    // The window may only say "choose" or "forget"; the folder itself comes from
    // the Windows dialog.
    async function chooseSaveFolder({ id, reset }) {
        const server = find(id);
        if (reset) delete server.backupPaths;
        else {
            const folder = await pickFolder(`Where does "${server.name}" keep its world?`);
            if (!folder) return {};
            if (holds(folder, backupFolder())) throw new Error('That folder holds your backups. Choose the folder the world is in.');
            server.backupPaths = [folder];
        }
        persist();
        return {};
    }

    async function chooseBackupFolder() {
        const folder = await pickFolder('Where should backups go?');
        if (folder) {
            for (const server of getServers()) {
                if ((await locate(server)).some(entry => holds(entry.path, folder))) {
                    throw new Error(`That folder is inside the world of "${server.name}". Choose another one.`);
                }
            }
            writeSettings({ backupFolder: folder });
        }
        return { backupFolder: backupFolder() };
    }

    async function exportEverything({ includeWorlds = true, windowSettings = {} } = {}) {
        const picked = await dialog.showSaveDialog(getMainWindow(), {
            title: 'Back up everything',
            defaultPath: path.join(backupFolder(), `RSM-everything-${new Date().toISOString().slice(0, 10)}.zip`),
            filters: [{ name: 'Zip file', extensions: ['zip'] }],
        });
        if (picked.canceled) return { canceled: true };
        fs.mkdirSync(path.dirname(picked.filePath), { recursive: true });
        // A running server is asked to save, so the copy is as fresh as it can be.
        if (includeWorlds) {
            for (const server of getServers().filter(one => isRunning(one.id))) await upkeep.askToSave(server);
        }
        const made = await exportApp({
            archive: zipStore, file: picked.filePath, servers: getServers(), locate, includeWorlds,
            settings: { ...(await readAppSettings()), upkeep: readSettings(), window: windowSettings },
        });
        return { file: made.file, servers: made.servers, unreadable: made.skipped.length };
    }

    async function importEverything() {
        const picked = await dialog.showOpenDialog(getMainWindow(), {
            title: 'Bring back an RSM backup', properties: ['openFile'], filters: [{ name: 'Zip file', extensions: ['zip'] }],
        });
        if (picked.canceled) return { canceled: true };
        // Server entries name programs RSM will run, so the file must be the owner's.
        const sure = await dialog.showMessageBox(getMainWindow(), {
            type: 'warning', buttons: ['Cancel', 'Bring it in'], defaultId: 0, cancelId: 0,
            message: 'Only bring in a backup you made yourself.',
            detail: 'It adds servers, including the programs they start. Nothing already here is replaced.',
        });
        if (sure.response !== 1) return { canceled: true };
        const confirmFolders = async folders => (await dialog.showMessageBox(getMainWindow(), {
            type: 'warning', buttons: ['Leave the worlds out', 'Put the worlds there'], defaultId: 0, cancelId: 0,
            message: 'World files will be written to these folders.',
            detail: folders.join('\n'),
        })).response === 1;
        const result = await importApp({ archive: zipStore, file: picked.filePaths[0], servers: getServers(), locate, confirmFolders });
        addServers(result.added);
        if (result.settings.upkeep?.backupFolder && !readSettings().backupFolder && fs.existsSync(result.settings.upkeep.backupFolder)) {
            writeSettings({ backupFolder: result.settings.upkeep.backupFolder });
        }
        await applyAppSettings(result.settings);
        return {
            added: result.added.map(server => server.name), skipped: result.skipped,
            keptFiles: result.keptFiles, windowSettings: result.settings.window || {},
        };
    }

    const actions = {
        overview: async () => ({ servers: overview() }),
        get: ({ id }) => describe(id),
        save: ({ id, settings, schedules, autoUpdate, autoUpdateMinutes }) => save(id, settings, schedules,
            autoUpdate === undefined ? undefined : { mode: autoUpdate, minutes: autoUpdateMinutes }),
        countdown: async ({ id }) => {
            const server = find(id);
            return {
                countdown: countdowns.current(id), canMessage: await upkeep.canMessage(server),
                name: server.name, gameName: (await loadRegistry())[server.type]?.name || 'this game',
            };
        },
        'countdown-start': async ({ id, what, minutes, at, warnings }) => ({
            countdown: await countdowns.start(id, { what, minutes, at, warnings, startedBy: 'pc' }),
        }),
        'countdown-delay': async ({ id, minutes }) => ({ countdown: await countdowns.delay(id, minutes) }),
        'countdown-cancel': async ({ id }) => { await countdowns.cancel(id); return {}; },
        backup: async ({ id }) => ({ backup: (await upkeep.backup(id)).name }),
        'backup-all': async () => {
            const failed = [];
            for (const server of getServers()) {
                await upkeep.backup(server.id).catch(error => failed.push(`${server.name}: ${error.message}`));
            }
            return { failed };
        },
        restore: ({ id, name }) => upkeep.restore(id, name),
        'game-versions': async () => gameUpdates.state(),
        'save-folder': chooseSaveFolder,
        'backup-folder': chooseBackupFolder,
        'export': exportEverything,
        'import': importEverything,
    };

    // Every answer is { success, ... } so the window can show the reason.
    for (const [name, action] of Object.entries(actions)) {
        ipcMain.handle(`upkeep:${name}`, async (_event, request = {}) => {
            try { return { success: true, ...(await action(request)) }; }
            catch (error) { return { success: false, error: error.message }; }
        });
    }

    const gameUpdates = createGameUpdates({
        getServers, updatePlan, askSteam,
        readManifest: (root, appId) => {
            try { return fs.readFileSync(path.join(root, 'steamapps', `appmanifest_${appId}.acf`), 'utf8'); }
            catch { return ''; } // Not installed by SteamCMD, so there is no version to compare.
        },
        readRelease: installedRelease,
        latestRelease: async repository => (await fetchJson(`https://api.github.com/repos/${repository}/releases/latest`)).tag_name,
        onChange: state => {
            replyToWindow().reply('game-updates', state);
            deps.onGameUpdates?.(state.updates);
        },
    });

    const autoUpdate = createAutoUpdate({
        getServers, isRunning, isLoading, canTellEmpty, nobodyOn, countdowns, persist, record, log,
        getUpdates: () => gameUpdates.state().updates,
        rootOf: async server => (await updatePlan(server)).root,
        // One SteamCMD run at a time, so an update waits for an install.
        busy: id => upkeep.busy(id) || (isInstalling() ? 'installing' : null),
        update: id => upkeep.update(id),
    });

    let timer = null;

    let countdownTimer = null;
    return {
        consoleLine,
        // Start is refused while files are being swapped under a server.
        startBlocked: id => {
            const doing = upkeep.busy(id);
            return !allowedStarts.has(id) && (doing === 'being updated' || doing === 'being restored') ? doing : null;
        },
        begin(startedWithWindows) {
            gameUpdates.check();
            setInterval(() => gameUpdates.check(), SIX_HOURS);
            timer = setInterval(() => {
                noteMemory();
                upkeep.tick().catch(error => console.error('[RSM] upkeep:', error.message));
                autoUpdate.tick().catch(error => console.error('[RSM] automatic updates:', error.message));
            }, TICK_MILLISECONDS);
            countdownTimer = setInterval(() => {
                countdowns.tick().catch(error => console.error('[RSM] countdowns:', error.message));
            }, COUNTDOWN_TICK_MILLISECONDS);
            if (startedWithWindows) upkeep.startAfterBoot().catch(error => console.error('[RSM] start after reboot:', error.message));
        },
        end: () => { clearInterval(timer); clearInterval(countdownTimer); },
        // Every exit, so a stop by hand or a crash cancels a countdown.
        serverExited: id => countdowns.serverExited(id),
        countdowns,
        update: (id, options) => upkeep.update(id, options),
        hold: (servers, work) => upkeep.hold(servers, work),
        api: {
            list: id => backups.list(find(id)),
            backup: id => upkeep.backup(id),
            // For Citadel adding and removing servers.
            start: id => startServer(find(id)),
            busy: id => upkeep.busy(id),
            backupFolder,
            describe,
            save,
            restore: (id, name) => upkeep.restore(id, name),
            update: id => upkeep.update(id),
            // What the history measures: the server's folder, world and backups.
            sizeInfo: async (id) => {
                const server = find(id);
                const root = server.installedFolder
                    || await updatePlan(server).then(plan => plan.root, () => (server.path ? path.dirname(server.path) : null));
                const worlds = await locate(server).then(found => found.map(one => one.path), () => []);
                return { root, worlds, backups: backups.list(server) };
            },
            backupBeforeRemoval: id => upkeep.backup(id, 'before-removal'),
            overview,
            // For the portal's server page: the schedule and how players join.
            async details(server) {
                const { connectionDetails } = await import('../../public/configs/connection-details.js');
                const { restartAt, backupEveryHours, keep, startAfterBoot } = upkeepSettings(server);
                // The safety copy made before a restore is not one of the copies "kept".
                const copies = backups.list(server).filter(entry => entry.reason !== 'before-restore');
                return {
                    schedule: {
                        restartAt, backupEveryHours, keep, startAfterBoot,
                        backupCount: copies.length,
                        backupBytes: copies.reduce((sum, entry) => sum + (entry.bytes || 0), 0),
                    },
                    connection: connectionDetails(server, {
                        dirs: dirs(),
                        readText: file => { try { return readText(file); } catch { return ''; } },
                        exists: file => fs.existsSync(file),
                    }),
                };
            },
            // For the portal: when the next backup is due, and what the kept ones take up.
            schedule: () => ({
                next: upkeep.nextBackup(),
                totalBytes: getServers().reduce((sum, server) => sum + backups.list(server).reduce((part, entry) => part + (entry.bytes || 0), 0), 0),
                drive: backupFolder().match(/^[a-z]:/i)?.[0].toUpperCase() || null,
            }),
            // For the portal: refused at once if busy, otherwise left running.
            startBackup(id, report) {
                const server = find(id);
                const doing = upkeep.busy(id);
                if (doing) throw new Error(`"${server.name}" is busy ${doing}. Try again when that has finished.`);
                upkeep.backup(id).then(
                    () => report(`Backup of "${server.name}" made, asked for from the portal.`),
                    error => report(`[RSM-WARN] Backup of "${server.name}" failed: ${error.message}`));
            },
            restore: (id, name) => upkeep.restore(id, name),
            update: id => upkeep.update(id),
        },
    };
}

// The folders games keep saves and settings in, for the current user.
function knownFolders(app) {
    const home = app.getPath('home');
    return {
        documents: app.getPath('documents'),
        appData: app.getPath('appData'),
        localAppData: process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'),
        localLow: path.join(home, 'AppData', 'LocalLow'),
        home,
    };
}

module.exports = { createUpkeepApp, knownFolders };
