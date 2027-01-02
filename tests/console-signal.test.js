'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { sendCtrlC, ALLOW_CTRL_C_SCRIPT } = require('../src/servers/console-signal');

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const waitFor = async (check) => { for (let i = 0; i < 100 && !check(); i++) await wait(100); return check(); };

test('Ctrl+C reaches a process that has its own hidden console', { skip: process.platform !== 'win32' }, async (t) => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'rsm ctrlc '));
    const script = path.join(directory, 'game.js');
    fs.writeFileSync(script, `
const fs = require('fs'); const path = require('path');
process.on('SIGINT', () => { fs.writeFileSync(path.join(__dirname, 'saved'), 'ok'); process.exit(0); });
setInterval(() => {}, 1000);
fs.writeFileSync(path.join(__dirname, 'ready'), 'ok');`);
    // Launched the way RSM launches a game: Start-Process gives it a console of its own.
    const quote = (text) => `'${text.replace(/'/g, "''")}'`;
    const pid = Number(execFileSync('powershell.exe', ['-NoProfile', '-Command',
        `${ALLOW_CTRL_C_SCRIPT}; (Start-Process -FilePath ${quote(process.execPath)} -ArgumentList ${quote(`"${script}"`)} -WindowStyle Hidden -PassThru).Id`]).toString().trim());
    t.after(() => { try { process.kill(pid); } catch { /* already gone */ } fs.rmSync(directory, { recursive: true, force: true }); });
    assert.ok(await waitFor(() => fs.existsSync(path.join(directory, 'ready'))), 'game started');

    await sendCtrlC(pid);

    assert.ok(await waitFor(() => fs.existsSync(path.join(directory, 'saved'))), 'game saw Ctrl+C');
});

test('refuses a process id that is not a positive number', async () => {
    await assert.rejects(sendCtrlC('1; calc'), /process id/);
});
