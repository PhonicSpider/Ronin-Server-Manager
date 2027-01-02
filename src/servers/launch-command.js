'use strict';

// Turns a server's "executable + launch arguments" settings into the exact
// spawn() call for a direct-console server.

const path = require('path');

// Splits an argument string the way a user expects: spaces separate arguments,
// double quotes keep a value together (and are removed, spawn() re-quotes).
function splitArguments(argumentText) {
    const tokens = [];
    let current = '';
    let inQuotes = false;
    let hasToken = false;
    for (const character of String(argumentText || '')) {
        if (character === '"') {
            inQuotes = !inQuotes;
            hasToken = true;
        } else if (!inQuotes && /\s/.test(character)) {
            if (hasToken) tokens.push(current);
            current = '';
            hasToken = false;
        } else {
            current += character;
            hasToken = true;
        }
    }
    if (hasToken) tokens.push(current);
    return tokens;
}

// cmd.exe runs whatever follows these when they are outside quotes, and expands
// %NAME% even inside quotes. Launch arguments can arrive over the REST API, so
// refuse them rather than try to escape them.
function assertSafeForCmd(exePath, argumentText) {
    const unquotedText = argumentText.replace(/"[^"]*"/g, '');
    if (/[%\r\n]/.test(argumentText) || /[&|<>^]/.test(unquotedText) || /["%\r\n]/.test(exePath)) {
        throw new Error('Batch file paths and arguments cannot contain %, line breaks, or unquoted & | < > ^ characters.');
    }
}

// Node refuses to spawn .bat/.cmd files directly (CVE-2024-27980) and cannot
// execute .jar or .ps1 at all, so each gets the right host program.
function buildLaunch({ exePath, args, type }) {
    const argumentText = String(args || '').trim();
    const extension = path.extname(exePath).toLowerCase();

    if (extension === '.bat' || extension === '.cmd') {
        assertSafeForCmd(exePath, argumentText);
        const commandLine = argumentText ? `"${exePath}" ${argumentText}` : `"${exePath}"`;
        return {
            command: process.env.ComSpec || 'cmd.exe',
            args: ['/d', '/s', '/c', `"${commandLine}"`],
            options: { windowsVerbatimArguments: true },
            isBatch: true,
        };
    }

    const userArguments = splitArguments(argumentText);
    if (extension === '.ps1') {
        return {
            command: 'powershell.exe',
            args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', exePath, ...userArguments],
            options: {},
            isBatch: false,
        };
    }

    const isJar = extension === '.jar';
    const finalArguments = isJar ? ['-jar', exePath, ...userArguments] : userArguments;
    const isMinecraft = String(type || '').toLowerCase() === 'minecraft';
    if (isMinecraft && !finalArguments.some(argument => /^-{0,2}nogui$/i.test(argument))) {
        finalArguments.push('--nogui');
    }
    return { command: isJar ? 'java' : exePath, args: finalArguments, options: {}, isBatch: false };
}

// A console command the user sends on purpose to shut the server down, so the
// exit that follows is not treated as a crash.
function isExpectedStopCommand(command) {
    const text = String(command || '').trim();
    // Space Engineers' "stop grid 5" only stops a grid moving.
    return !/^stop \w/i.test(text) && /^\/?(stop|quit|exit|exit-nosave|shutdown|saveandexit|doexit|global\.quit|adminkillserver|c_shutdown\([^)]*\))(\s|$)/i.test(text);
}

// The exit code that says how the game ended, or null when RSM cannot know it.
// A bridge launch's child is the PowerShell helper, not the game.
function gameExitCode({ directLaunch, gameVanished, childExitCode }) {
    return directLaunch && !gameVanished ? childExitCode : null;
}

module.exports = { splitArguments, buildLaunch, isExpectedStopCommand, gameExitCode };
