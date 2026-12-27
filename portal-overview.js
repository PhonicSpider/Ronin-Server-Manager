'use strict';

// What the portal's dashboard shows about this PC. Whole-machine figures are
// measured as Ronin Vitals measures them: processor time between two readings,
// memory in use, and the network adapters' byte counters.

const { execFile } = require('child_process');

const SAMPLE_MILLISECONDS = 3000;
const FIRST_SAMPLE_MILLISECONDS = 500;
const IDLE_MILLISECONDS = 30_000;    // stop sampling when nobody has asked for this long
const PLAYER_MILLISECONDS = 30_000;
const DRIVE_MILLISECONDS = 60_000;
const MAX_DRIVES = 12;
const MAX_FAILURE = 200;
const MAX_QUICK_ACTIONS = 50;

// The portal's form of a command button. With `input` it puts "command " in its
// box for the person to finish, so blanks at the end are cut off.
function portalAction({ label, command, confirm }) {
    const names = (command.match(/<\w+>/g) || []).map(blank => blank.slice(1, -1));
    const start = command.replace(/(\s+<\w+>)+$/, '');
    return {
        label,
        command: /<\w+>/.test(start) ? command : start,
        ...(names.length ? { input: names.join(' ') } : {}),
        ...(confirm ? { danger: true } : {}),
    };
}
const MAX_ACTIVITY = 100;
const MAX_WARNINGS = 20;
const MAX_LINE = 500;
const MAX_WORLD = 80;
const MAX_PORTS = 8;
const PROBLEM = /RSM-WARN|RSM-ERR|\bERROR\b/;

// `netstat -e` prints total bytes received and sent as its first pair of numbers.
function parseByteTotals(output) {
    const pair = String(output).match(/^\D*?[ \t](\d+)[ \t]+(\d+)[ \t]*\r?$/m);
    if (!pair) throw new Error('No byte totals in netstat output.');
    return { rx: Number(pair[1]), tx: Number(pair[2]) };
}

const readWindowsBytes = () => new Promise((resolve, reject) => {
    execFile('netstat.exe', ['-e'], { windowsHide: true, timeout: 5000 }, (error, output) => {
        try {
            if (error) throw error;
            resolve(parseByteTotals(output));
        } catch (problem) { reject(problem); }
    });
});

// Fixed drives from the JSON PowerShell prints (one drive comes as an object).
function parseDrives(output) {
    return [JSON.parse(output || '[]')].flat()
        .filter(drive => drive?.Size > 0)
        .slice(0, MAX_DRIVES)
        .map(drive => ({ name: String(drive.DeviceID), label: String(drive.VolumeName || ''), freeBytes: Number(drive.FreeSpace), totalBytes: Number(drive.Size) }));
}

const readWindowsDrives = () => new Promise((resolve, reject) => {
    // DriveType 3 is a fixed drive, the same ones Vitals lists.
    const query = 'Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | Select-Object DeviceID,VolumeName,FreeSpace,Size | ConvertTo-Json -Compress';
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', query], { windowsHide: true, timeout: 10_000 }, (error, output) => {
        try {
            if (error) throw error;
            resolve(parseDrives(output.trim()));
        } catch (problem) { reject(problem); }
    });
});

function createPortalOverview(deps) {
    const {
        os = require('os'), readBytes = readWindowsBytes, now = Date.now,
        pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds)),
        getServers, getStats, countPlayers, getBackups, readActivity, secretsFor, mask,
        readDrives = readWindowsDrives, getStartedAt, getSchedule, getQuickActions, getDetails,
    } = deps;

    let previous = null;
    let machine = { cpu: 0, net: { rxSec: 0, txSec: 0 } };
    let timer = null;
    let starting = null;
    let askedAt = 0;
    let countedAt = -PLAYER_MILLISECONDS;
    const players = new Map(); // server id -> number
    let drives = [];
    let drivesAt = null;
    let drivesReading = null;

    // Slow to read and slow to change: only the first answer waits for them.
    function refreshDrives() {
        if (drivesReading || (drivesAt !== null && now() - drivesAt < DRIVE_MILLISECONDS)) return drivesReading;
        const first = drivesAt === null;
        drivesReading = readDrives()
            .then(found => { drives = found; }, () => { /* keep the last list */ })
            .finally(() => { drivesAt = now(); drivesReading = null; });
        return first ? drivesReading : null;
    }

    async function reading() {
        const cpu = os.cpus().reduce((sum, { times }) => ({
            idle: sum.idle + times.idle,
            total: sum.total + times.user + times.nice + times.sys + times.irq + times.idle,
        }), { idle: 0, total: 0 });
        let bytes = null;
        try { bytes = await readBytes(); } catch { /* shown as no traffic */ }
        return { cpu, bytes, at: now() };
    }

    async function sample() {
        const current = await reading();
        const total = current.cpu.total - previous.cpu.total;
        const idle = current.cpu.idle - previous.cpu.idle;
        const seconds = (current.at - previous.at) / 1000;
        const rate = key => current.bytes && previous.bytes && seconds > 0
            ? Math.max(0, Math.round((current.bytes[key] - previous.bytes[key]) / seconds)) : 0;
        machine = {
            cpu: total > 0 ? Math.min(100, Math.max(0, Math.round(100 * (total - idle) / total))) : machine.cpu,
            net: { rxSec: rate('rx'), txSec: rate('tx') },
        };
        previous = current;
    }

    async function count() {
        countedAt = now();
        for (const server of getServers()) {
            let online = null;
            if (server.status === 'Online') {
                try { online = (await countPlayers(server))?.online ?? null; } catch { /* still booting */ }
            }
            if (Number.isFinite(online)) players.set(server.id, online);
            else players.delete(server.id);
        }
    }

    function stop() {
        clearInterval(timer);
        timer = null;
        previous = null;
    }

    async function start() {
        previous = await reading();
        await pause(FIRST_SAMPLE_MILLISECONDS);
        await sample();
        timer = setInterval(() => {
            if (now() - askedAt > IDLE_MILLISECONDS) return stop();
            sample().catch(() => {});
        }, SAMPLE_MILLISECONDS);
        timer.unref?.();
    }

    function text(servers) {
        const secrets = [...new Set(servers.flatMap(server => secretsFor(server)))];
        // Hidden first, cut second, so no password is ever cut in half.
        return (line, longest = MAX_LINE) => mask(String(line), secrets).slice(0, longest);
    }

    // Each server's schedule and how to join it. One that cannot be read is left
    // out, and the portal shows dashes for it.
    async function details(servers, clean) {
        return new Map(await Promise.all(servers.map(async server => {
            try {
                const { schedule, connection } = await getDetails(server);
                const { ports, world, maxPlayers } = connection;
                return [server.id, { schedule, connection: { ports: ports.slice(0, MAX_PORTS), world: world ? clean(world, MAX_WORLD) : null, maxPlayers } }];
            } catch {
                return [server.id, {}];
            }
        })));
    }

    async function read() {
        askedAt = now();
        if (!timer) {
            starting ||= start().finally(() => { starting = null; });
            await starting;
        }
        if (now() - countedAt >= PLAYER_MILLISECONDS) count().catch(() => {});
        await refreshDrives();

        const servers = getServers();
        const stats = getStats();
        const backups = new Map(getBackups().map(entry => [entry.id, entry]));
        let lines = [];
        try { lines = await readActivity(); } catch { /* the window is not ready */ }

        const clean = text(servers);
        const actions = new Map(await Promise.all(servers.map(async server => {
            const list = await getQuickActions(server).catch(() => []);
            return [server.id, (list || []).slice(0, MAX_QUICK_ACTIONS).map(portalAction)];
        })));
        const activity = lines.slice(-MAX_ACTIVITY).map(line => clean(line));
        const extra = await details(servers, clean);
        const needsAttention = [];
        for (const server of servers) {
            const backup = backups.get(server.id);
            if (backup?.failure) needsAttention.push(clean(`"${server.name}": ${backup.failure.message || backup.failure}`));
            else if (backup && !backup.lastBackup) needsAttention.push(clean(`"${server.name}" has never been backed up.`));
        }
        const recent = [...new Set(activity.filter(line => PROBLEM.test(line)).reverse())];
        const upSeconds = server => {
            const started = server.status === 'Online' ? getStartedAt(server.id) : null;
            return started ? Math.max(0, Math.floor((now() - started) / 1000)) : null;
        };
        const failure = server => {
            const problem = backups.get(server.id)?.failure;
            return problem ? clean(problem.message || problem).slice(0, MAX_FAILURE) : null;
        };

        const totalMB = Math.round(os.totalmem() / 1024 / 1024);
        return {
            cpu: machine.cpu,
            ram: { usedMB: totalMB - Math.round(os.freemem() / 1024 / 1024), totalMB },
            net: machine.net,
            servers: servers.map(server => ({
                id: server.id,
                cpu: stats[server.id]?.cpu ?? 0,
                ramMB: stats[server.id]?.ramMB ?? 0,
                players: players.get(server.id) ?? null,
                lastBackup: backups.get(server.id)?.lastBackup ?? null,
                upSeconds: upSeconds(server),
                backupFailed: failure(server),
                quickActions: actions.get(server.id),
                autoRestart: server.autoRestart === true,
                ...extra.get(server.id),
            })),
            warnings: [...needsAttention, ...recent].slice(0, MAX_WARNINGS),
            activity,
            drives,
            backups: getSchedule(),
        };
    }

    return { read, stop };
}

module.exports = { createPortalOverview, parseByteTotals, parseDrives, portalAction };
