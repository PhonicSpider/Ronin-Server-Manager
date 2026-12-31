'use strict';

// PC health for a game host: read-only, no administrator rights, no other
// program started. Rules follow the free Ronin Vitals checks. A check that
// cannot be read is "unknown", never "ok". Summaries are fixed sentences with
// numbers and drive letters only, because they can be shown on Citadel.

const native = require('./windows-native');

const GB = 1024 ** 3;
const DAY = 86_400_000;
const SHUTDOWN_DAYS = 7;
const REPEATED_SHUTDOWNS = 5;
const SUPPORT_WARNING_DAYS = 120;
const WINDOWS_KEY = 'SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion';
const RESTART_KEYS = [
    'SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Component Based Servicing\\RebootPending',
    'SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\WindowsUpdate\\Auto Update\\RebootRequired',
];
const FIREWALL_KEY = 'SYSTEM\\CurrentControlSet\\Services\\SharedAccess\\Parameters\\FirewallPolicy';
const FIREWALL_POLICY_KEY = 'SOFTWARE\\Policies\\Microsoft\\WindowsFirewall';
// Network kind, its own key, and the group policy key that overrides it.
const FIREWALL_PROFILES = [['Domain', 'DomainProfile', 'DomainProfile'], ['Private', 'StandardProfile', 'PrivateProfile'], ['Public', 'PublicProfile', 'PublicProfile']];

// From Microsoft's lifecycle pages, read 2026-12-30: build, name, last day of
// updates for Home and Pro, and for Enterprise and Education.
const WINDOWS_RELEASES = [
    [19045, 'Windows 10 22H2', '2025-10-14', '2025-10-14'],
    [22000, 'Windows 11 21H2', '2023-10-10', '2024-10-08'],
    [22621, 'Windows 11 22H2', '2024-10-08', '2025-10-14'],
    [22631, 'Windows 11 23H2', '2025-11-11', '2026-11-10'],
    [26100, 'Windows 11 24H2', '2026-10-13', '2027-10-12'],
    [26200, 'Windows 11 25H2', '2027-10-12', '2028-10-10'],
    [28000, 'Windows 11 26H1', '2028-03-14', '2029-03-13'],
    [26300, 'Windows 11 26H2', '2028-10-10', '2029-10-09'],
];
const NEWEST_BUILD = Math.max(...WINDOWS_RELEASES.map(([build]) => build));
// Server releases share build numbers with desktop ones but not dates. Last day
// of updates, from Microsoft's Windows Server release information page
// (learn.microsoft.com/windows/release-health/windows-server-release-info), read 2026-12-30.
const SERVER_RELEASES = [
    [14393, 'Windows Server 2016', '2027-01-12'],
    [17763, 'Windows Server 2019', '2029-01-09'],
    [20348, 'Windows Server 2022', '2031-10-14'],
    [26100, 'Windows Server 2025', '2034-11-14'],
];
// Other server products (Azure Stack HCI and the like) follow other dates.
const SERVER_EDITIONS = /^Server(Standard|Datacenter|Essentials|Web|Solution|Turbine)/i;

const ok = summary => ({ state: 'ok', summary });
const warn = summary => ({ state: 'warn', summary });
const problem = summary => ({ state: 'problem', summary });
const unknown = summary => ({ state: 'unknown', summary });
const gigabytes = bytes => Math.round(bytes / GB * 10) / 10;

// Vitals' limits: a big drive that is mostly full still has room to work in.
function diskSpace(read) {
    const judged = read.fixedDrives().map(({ name, freeBytes, totalBytes }) => {
        const free = freeBytes / GB;
        const percent = 100 * freeBytes / totalBytes;
        const rank = free < 10 || (percent <= 5 && free < 50) ? 2 : percent <= 15 && free < 50 ? 1 : 0;
        return { name, free, freeBytes, rank };
    }).sort((a, b) => b.rank - a.rank || a.free - b.free);
    if (!judged.length) return unknown('No fixed drives were found to check.');
    const [worst] = judged;
    if (!worst.rank) return ok('Every drive has room to work in.');
    return (worst.rank === 2 ? problem : warn)(`${worst.name} has ${gigabytes(worst.freeBytes)} GB free. Make room before saves or updates fail.`);
}

function memory(read) {
    const { totalBytes, availableBytes, commitLimitBytes, commitAvailableBytes } = read.memoryStatus();
    const used = Math.round(100 * (totalBytes - availableBytes) / totalBytes);
    const committed = Math.round(100 * (commitLimitBytes - commitAvailableBytes) / commitLimitBytes);
    if (committed >= 90) return problem(`Windows has ${committed}% of the memory it can promise already promised. Programs may fail to start or crash.`);
    if (committed >= 80 || used >= 90) return warn(`Memory is nearly full: ${used}% in use, ${committed}% committed.`);
    return ok(`${used}% of memory is in use.`);
}

function restart(read) {
    return RESTART_KEYS.some(key => read.registryKeyExists(key))
        ? warn('Windows is waiting for a restart to finish an update.')
        : ok('Nothing is waiting for a restart.');
}

function sleep(read) {
    const { sleepSeconds, hibernateSeconds } = read.powerTimeouts();
    const first = [[sleepSeconds, 'sleeps'], [hibernateSeconds, 'hibernates']].filter(([seconds]) => seconds > 0).sort((a, b) => a[0] - b[0])[0];
    return first
        ? warn(`This PC ${first[1]} after ${Math.max(1, Math.round(first[0] / 60))} minutes on mains power. Game servers drop when it does.`)
        : ok('This PC does not sleep on mains power.');
}

function firewall(read) {
    const profiles = FIREWALL_PROFILES.map(([name, own, policy]) => ({
        name,
        on: read.registryNumber(`${FIREWALL_POLICY_KEY}\\${policy}`, 'EnableFirewall') ?? read.registryNumber(`${FIREWALL_KEY}\\${own}`, 'EnableFirewall'),
    }));
    const off = profiles.filter(profile => profile.on === 0).map(profile => profile.name);
    if (off.length) return warn(`Windows Firewall is off for ${off.join(', ')} networks. Turn it on unless another firewall protects this PC.`);
    return profiles.some(profile => profile.on === undefined) ? unknown('The firewall setting could not be read.') : ok('Windows Firewall is on.');
}

const eventNumber = (xml, name) => Number(xml.match(new RegExp(`Name=['"]${name}['"]>(\\d+)<`))?.[1] ?? 0);

// Kernel-Power event 41: Windows stopped without shutting down. A held power
// button records its time, and is not a fault.
function unexpectedShutdown(read) {
    const count = read.powerLossEvents(SHUTDOWN_DAYS)
        .filter(xml => eventNumber(xml, 'BugcheckCode') > 0 || eventNumber(xml, 'PowerButtonTimestamp') === 0).length;
    if (!count) return ok(`No unexpected shutdowns in the last ${SHUTDOWN_DAYS} days.`);
    const summary = `This PC stopped without shutting down ${count} ${count === 1 ? 'time' : 'times'} in the last ${SHUTDOWN_DAYS} days.`;
    return (count >= REPEATED_SHUTDOWNS ? problem : warn)(summary);
}

function windowsSupport(read, today) {
    const build = Number(read.registryText(WINDOWS_KEY, 'CurrentBuildNumber'));
    const edition = read.registryText(WINDOWS_KEY, 'EditionID') || '';
    if (!build || !edition) return unknown('The Windows version could not be read.');
    if (/^Server/i.test(edition)) {
        const server = SERVER_EDITIONS.test(edition) && SERVER_RELEASES.find(([number]) => number === build);
        if (!server) return unknown('This Windows Server version is not on the support list.');
        // Only 2016 has extended updates for sale.
        return supportUntil(server[1], server[2], today, build === 14393);
    }
    if (/EnterpriseSN?$/i.test(edition)) return unknown('Long-term editions of Windows have their own support dates.');
    const release = WINDOWS_RELEASES.find(([number]) => number === build);
    if (!release) {
        return build > NEWEST_BUILD ? ok('This is a newer Windows than the support list.') : problem('This version of Windows no longer gets security updates.');
    }
    const [, name, home, business] = release;
    return supportUntil(name, /Enterprise|Education/i.test(edition) ? business : home, today, build < 22000);
}

function supportUntil(name, until, today, extendedSold) {
    const daysLeft = (Date.parse(until) - today) / DAY;
    const month = new Date(until).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    if (daysLeft < 0) {
        const extended = extendedSold ? ' Extended Security Updates, if bought, still apply.' : '';
        return problem(`${name} stopped getting security updates in ${month}.${extended}`);
    }
    return daysLeft <= SUPPORT_WARNING_DAYS ? warn(`${name} stops getting security updates in ${month}.`) : ok(`${name} gets security updates until ${month}.`);
}

const SLOW_LINK_BITS = 100e6;

function networkLink(read) {
    const up = read.adapters().filter(adapter => adapter.up);
    if (!up.length) return problem('This PC has no connected network adapter.');
    const speeds = up.map(adapter => adapter.linkBits).filter(bits => bits > 0);
    const fastest = Math.max(0, ...speeds);
    return fastest && fastest < SLOW_LINK_BITS
        ? warn(`The network link is only ${Math.round(fastest / 1e6)} Mbps. Players may lag.`)
        : ok('The network connection is up.');
}

const CHECKS = [
    ['disk-space', diskSpace], ['memory', memory], ['restart', restart], ['sleep', sleep],
    ['firewall', firewall], ['unexpected-shutdown', unexpectedShutdown], ['windows-support', windowsSupport],
    ['network-link', networkLink],
];

function createHealthChecks({ read = native, now = Date.now } = {}) {
    function report() {
        const at = now();
        const checks = CHECKS.map(([id, judge]) => {
            try {
                return { id, ...judge(read, at) };
            } catch (error) {
                console.warn(`[RSM] health -- ${id} could not be read:`, error.message);
                return { id, ...unknown('This could not be checked.') };
            }
        });
        return { version: 1, checkedAt: new Date(at).toISOString(), checks };
    }
    return { report };
}

module.exports = { createHealthChecks };
