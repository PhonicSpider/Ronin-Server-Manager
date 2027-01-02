'use strict';

// PC health: read-only checks a game host cares about. The rules follow the free
// Ronin Vitals checks; a value that cannot be read is "unknown", never "ok".

const test = require('node:test');
const assert = require('node:assert');
const { createHealthChecks } = require('../src/system/health-checks');

const GB = 1024 ** 3;
const drive = (name, freeGB, totalGB) => ({ name, label: 'Secret label', freeBytes: freeGB * GB, totalBytes: totalGB * GB });
const event = data => `<Event><EventData>${Object.entries(data).map(([name, value]) => `<Data Name='${name}'>${value}</Data>`).join('')}</EventData></Event>`;

function healthy(overrides = {}) {
    return {
        fixedDrives: () => [drive('C:', 200, 500)],
        memoryStatus: () => ({ totalBytes: 32 * GB, availableBytes: 16 * GB, commitLimitBytes: 40 * GB, commitAvailableBytes: 20 * GB }),
        registryKeyExists: () => false,
        registryNumber: () => 1,
        registryText: (key, name) => ({ CurrentBuildNumber: '26200', EditionID: 'Professional' })[name],
        powerTimeouts: () => ({ sleepSeconds: 0, hibernateSeconds: 0 }),
        powerLossEvents: () => [],
        adapters: () => [{ up: true, linkBits: 1e9 }],
        ...overrides,
    };
}

const run = (overrides, today = '2026-12-30') => createHealthChecks({ read: healthy(overrides), now: () => Date.parse(today) }).report();
const check = (id, overrides, today) => run(overrides, today).checks.find(entry => entry.id === id);
const state = (id, overrides, today) => check(id, overrides, today).state;
const fail = () => { throw new Error('C:\\Users\\someone denied'); };

test('a healthy PC reports eight checks, all ok, in the shape Citadel expects', () => {
    const report = run();
    assert.strictEqual(report.version, 1);
    assert.strictEqual(report.checkedAt, '2026-12-30T00:00:00.000Z');
    assert.deepStrictEqual(report.checks.map(entry => entry.id), ['disk-space', 'memory', 'restart', 'sleep', 'firewall', 'unexpected-shutdown', 'windows-support', 'network-link']);
    assert.ok(report.checks.every(entry => entry.state === 'ok' && entry.summary.length <= 200), JSON.stringify(report.checks));
});

test('a check that cannot be read is unknown, says nothing of the error, and does not stop the others', () => {
    const report = run({ fixedDrives: fail, memoryStatus: fail, registryKeyExists: fail, powerTimeouts: fail, registryNumber: fail, powerLossEvents: fail, registryText: fail, adapters: fail });
    assert.deepStrictEqual(report.checks.map(entry => entry.state), Array(8).fill('unknown'));
    assert.ok(!JSON.stringify(report).includes('someone'));
});

test('disk space: a big drive with room is fine, a small or nearly full one is not', () => {
    const space = (...drives) => state('disk-space', { fixedDrives: () => drives });
    assert.strictEqual(space(drive('D:', 360, 4000)), 'ok');
    assert.strictEqual(space(drive('C:', 40, 500)), 'warn');
    assert.strictEqual(space(drive('C:', 20, 500)), 'problem');
    assert.strictEqual(space(drive('C:', 9, 20)), 'problem');
    assert.strictEqual(space(), 'unknown');
    const worst = check('disk-space', { fixedDrives: () => [drive('C:', 200, 500), drive('E:', 4, 500)] });
    assert.match(worst.summary, /^E: has 4 GB free/);
    assert.ok(!worst.summary.includes('Secret'), 'a drive label is not sent');
});

test('memory: high use warns, and committed memory near its limit is a problem', () => {
    const memory = (availableGB, commitAvailableGB) => state('memory', { memoryStatus: () => ({ totalBytes: 100 * GB, availableBytes: availableGB * GB, commitLimitBytes: 100 * GB, commitAvailableBytes: commitAvailableGB * GB }) });
    assert.strictEqual(memory(11, 30), 'ok');
    assert.strictEqual(memory(10, 30), 'warn');
    assert.strictEqual(memory(50, 20), 'warn');
    assert.strictEqual(memory(50, 10), 'problem');
});

test('a waiting restart, a sleep or hibernate time and a firewall profile that is off each warn', () => {
    assert.strictEqual(state('restart', { registryKeyExists: key => key.includes('RebootPending') }), 'warn');
    assert.strictEqual(state('restart', { registryKeyExists: key => key.includes('RebootRequired') }), 'warn');
    assert.match(check('sleep', { powerTimeouts: () => ({ sleepSeconds: 1800, hibernateSeconds: 0 }) }).summary, /sleeps after 30 minutes/);
    assert.strictEqual(state('sleep', { powerTimeouts: () => ({ sleepSeconds: 0, hibernateSeconds: 60 }) }), 'warn');
    const off = check('firewall', { registryNumber: key => (key.includes('PublicProfile') ? 0 : 1) });
    assert.strictEqual(off.state, 'warn');
    assert.match(off.summary, /Public/);
});

test('a group policy setting for the firewall wins over the local one', () => {
    assert.strictEqual(state('firewall', { registryNumber: key => (key.includes('Policies') ? 0 : 1) }), 'warn');
    assert.strictEqual(state('firewall', { registryNumber: key => (key.includes('Policies') ? undefined : 1) }), 'ok');
    assert.strictEqual(state('firewall', { registryNumber: () => undefined }), 'unknown');
});

test('unexpected shutdowns count power cuts and crashes, not a held power button', () => {
    const shutdowns = (...events) => state('unexpected-shutdown', { powerLossEvents: () => events });
    assert.strictEqual(shutdowns(event({ BugcheckCode: 0, PowerButtonTimestamp: 133 })), 'ok');
    assert.strictEqual(shutdowns(event({ BugcheckCode: 0, PowerButtonTimestamp: 0 })), 'warn');
    assert.strictEqual(shutdowns(event({ BugcheckCode: 122, PowerButtonTimestamp: 0 })), 'warn');
    assert.strictEqual(shutdowns(...Array(5).fill(event({ BugcheckCode: 0, PowerButtonTimestamp: 0 }))), 'problem');
});

test('Windows support follows the edition, and never guesses a long-term date', () => {
    const windows = (build, edition, today) => check('windows-support', { registryText: (key, name) => ({ CurrentBuildNumber: build, EditionID: edition })[name] }, today);
    assert.strictEqual(windows('26100', 'Professional').state, 'problem');
    assert.strictEqual(windows('26100', 'Enterprise').state, 'ok');
    assert.strictEqual(windows('26200', 'Professional', '2027-07-01').state, 'warn');
    assert.strictEqual(windows('19044', 'EnterpriseS').state, 'unknown');
    assert.strictEqual(windows('26300', 'Professional').state, 'ok');
    assert.strictEqual(windows('19041', 'Core').state, 'problem');
    assert.match(windows('19045', 'Professional').summary, /Extended Security Updates/);
});

test('Windows Server is judged by the server dates, not the desktop ones', () => {
    const windows = (build, edition, today) => check('windows-support', { registryText: (key, name) => ({ CurrentBuildNumber: build, EditionID: edition })[name] }, today);
    // 26100 is also Windows 11 24H2, whose Home and Pro updates ended in 2026.
    assert.deepStrictEqual(windows('26100', 'ServerStandard', '2026-12-30'), { id: 'windows-support', state: 'ok', summary: 'Windows Server 2025 gets security updates until November 2034.' });
    assert.strictEqual(windows('20348', 'ServerDatacenter', '2026-12-30').summary, 'Windows Server 2022 gets security updates until October 2031.');
    assert.strictEqual(windows('17763', 'ServerStandardEval', '2026-12-30').summary, 'Windows Server 2019 gets security updates until January 2029.');
    assert.strictEqual(windows('14393', 'ServerDatacenter', '2026-12-30').state, 'warn');
    const ended = windows('14393', 'ServerStandard', '2027-02-01');
    assert.strictEqual(ended.state, 'problem');
    assert.match(ended.summary, /January 2027\. Extended Security Updates/);
    // A release or edition with no confirmed date is not guessed.
    assert.strictEqual(windows('25398', 'ServerDatacenter', '2026-12-30').state, 'unknown');
    assert.strictEqual(windows('20348', 'ServerAzureStackHCI', '2026-12-30').state, 'unknown');
});

test('on this PC every check answers without starting any program', { skip: process.platform !== 'win32' }, () => {
    const childProcess = require('child_process');
    const started = [];
    const originals = {};
    for (const name of ['spawn', 'exec', 'execFile', 'execSync', 'execFileSync', 'spawnSync']) {
        originals[name] = childProcess[name];
        childProcess[name] = (...args) => { started.push(args[0]); return originals[name](...args); };
    }
    try {
        const report = createHealthChecks().report();
        assert.deepStrictEqual(report.checks.filter(entry => entry.state === 'unknown'), []);
        assert.deepStrictEqual(started, []);
    } finally {
        Object.assign(childProcess, originals);
    }
});

test('network: no connected adapter is a problem and a slow link warns', () => {
    const link = (...adapters) => state('network-link', { adapters: () => adapters });
    assert.strictEqual(link({ up: true, linkBits: 1e9 }, { up: false, linkBits: 0 }), 'ok');
    assert.strictEqual(link({ up: false, linkBits: 1e9 }), 'problem');
    assert.strictEqual(link(), 'problem');
    assert.strictEqual(link({ up: true, linkBits: 54e6 }), 'warn');
    assert.strictEqual(link({ up: true, linkBits: 54e6 }, { up: true, linkBits: 1e9 }), 'ok');
    // An adapter that does not say its speed is not called slow.
    assert.strictEqual(link({ up: true, linkBits: 0 }), 'ok');
    assert.strictEqual(state('network-link', { adapters: fail }), 'unknown');
});
