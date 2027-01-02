'use strict';

// main.js is only ever run by Electron, so a mistake that stops it loading passes
// every other test. This loads it with a pretend Electron behind it.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');

const loader = `
const Module = require('module');
const userData = process.argv[1];
const anything = () => new Proxy(function () {}, {
    get: (target, key) => key === 'then' || typeof key === 'symbol' ? undefined : (target[key] ??= anything()),
    apply: () => anything(),
    construct: () => anything(),
});
const electron = anything();
electron.app.getPath = () => userData;
electron.app.getAppPath = () => process.cwd();
electron.app.getVersion = () => '0.0.0';
electron.app.requestSingleInstanceLock = () => true;
electron.app.whenReady = () => new Promise(() => {});
const load = Module._load;
Module._load = function (name, ...rest) { return name === 'electron' ? electron : load.call(this, name, ...rest); };
process.on('uncaughtException', error => { console.error(error.stack); process.exit(1); });
require(require('path').resolve('src/main.js'));
process.exit(0);
`;

test('the app loads', () => {
    const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-load-'));
    try {
        const run = spawnSync(process.execPath, ['-e', loader, userData], { cwd: root, encoding: 'utf8', timeout: 30000 });
        assert.strictEqual(run.status, 0, run.stderr || run.stdout);
    } finally {
        fs.rmSync(userData, { recursive: true, force: true });
    }
});
