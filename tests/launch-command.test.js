'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { splitArguments, buildLaunch, isExpectedStopCommand } = require('../src/servers/launch-command');

test('splitArguments keeps quoted values with spaces together', () => {
    assert.deepStrictEqual(
        splitArguments('-configfile="C:\\Users\\John Smith\\serverconfig.xml" -name "My Server"  -x'),
        ['-configfile=C:\\Users\\John Smith\\serverconfig.xml', '-name', 'My Server', '-x']
    );
    assert.deepStrictEqual(splitArguments('-password "" -a'), ['-password', '', '-a']);
    assert.deepStrictEqual(splitArguments(''), []);
});

test('jar launches through java, and only adds --nogui when missing', () => {
    const added = buildLaunch({ exePath: 'C:\\mc\\server.jar', args: '-x', type: 'minecraft' });
    assert.strictEqual(added.command, 'java');
    assert.deepStrictEqual(added.args, ['-jar', 'C:\\mc\\server.jar', '-x', '--nogui']);
    const kept = buildLaunch({ exePath: 'C:\\java\\java.exe', args: '-jar server.jar nogui', type: 'minecraft' });
    assert.deepStrictEqual(kept.args, ['-jar', 'server.jar', 'nogui']);
});

test('batch launch rejects arguments cmd.exe would execute', () => {
    for (const args of ['a & calc', 'a | more', 'x > out.txt', '%TEMP%', 'a ^ b']) {
        assert.throws(() => buildLaunch({ exePath: 'C:\\s\\start.bat', args, type: 'other' }), /cannot contain/);
    }
    assert.doesNotThrow(() => buildLaunch({ exePath: 'C:\\s\\start.bat', args: '-name "Tom & Jerry"', type: 'other' }));
});

test('a .bat in a folder with spaces really runs and receives its arguments', { skip: process.platform !== 'win32' }, async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rsm batch (x) '));
    const batchPath = path.join(folder, 'start server.bat');
    fs.writeFileSync(batchPath, '@echo off\r\necho GOT:%~1:%~2\r\n');
    const launch = buildLaunch({ exePath: batchPath, args: '-name "My Server"', type: 'other' });
    assert.strictEqual(launch.isBatch, true);
    const output = await new Promise((resolve, reject) => {
        const child = spawn(launch.command, launch.args, { cwd: folder, ...launch.options });
        let text = '';
        child.stdout.on('data', chunk => { text += chunk; });
        child.on('error', reject);
        child.on('close', () => resolve(text));
    });
    fs.rmSync(folder, { recursive: true, force: true });
    assert.match(output, /GOT:-name:My Server/);
});

test('recognises console commands that stop a server', () => {
    for (const command of ['stop', '/stop', 'quit', 'shutdown', 'exit', 'saveandexit', 'DoExit']) {
        assert.ok(isExpectedStopCommand(command), command);
    }
    for (const command of ['say stop', 'stopwatch', 'save', 'list']) {
        assert.ok(!isExpectedStopCommand(command), command);
    }
});

// A bridge launch's child is the PowerShell helper, which exits 0 even when the game crashed.
test('only a direct launch can report the game\'s exit code', () => {
    const { gameExitCode } = require('../src/servers/launch-command');
    assert.strictEqual(gameExitCode({ directLaunch: true, gameVanished: false, childExitCode: 0 }), 0);
    assert.strictEqual(gameExitCode({ directLaunch: false, gameVanished: false, childExitCode: 0 }), null);
    assert.strictEqual(gameExitCode({ directLaunch: true, gameVanished: true, childExitCode: 0 }), null);
});
