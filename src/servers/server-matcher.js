'use strict';

// Decides which running process belongs to which server, for servers that were
// already running when RSM started. A wrong answer sends commands to the wrong
// server, so where the evidence does not single one out, nothing is guessed.

const path = require('path');
const { splitArguments } = require('./launch-command');

const SCORE_SERVICE = 1000;
// The files a program was started from are certain; a port is only what the
// server list says.
const SCORE_PROGRAM_PATH = 300;
const SCORE_FOLDER = 250;
const SCORE_PORT = 100;

const SHARED_PROGRAMS = new Set(['java.exe', 'javaw.exe', 'cmd.exe', 'powershell.exe']);

const slashes = text => String(text || '').replace(/\\/g, '/').toLowerCase();

// True when the command line names this folder or something inside it. "V" is
// not found inside "V2".
function commandLineNamesFolder(commandLine, folder) {
    const line = slashes(commandLine);
    const wanted = slashes(folder).replace(/\/+$/, '');
    if (!wanted) return false;
    for (let at = line.indexOf(wanted); at !== -1; at = line.indexOf(wanted, at + 1)) {
        const next = line[at + wanted.length];
        if (next === undefined || /[/"'\s]/.test(next)) return true;
    }
    return false;
}

// The image names a server's process can have. Java, batch and PowerShell
// servers run inside another program, which carries the file on its command line.
function imageNames(server) {
    const extension = path.win32.extname(server.path || '').toLowerCase();
    if (extension === '.jar') return ['java.exe', 'javaw.exe'];
    if (extension === '.bat' || extension === '.cmd') return ['cmd.exe'];
    if (extension === '.ps1') return ['powershell.exe'];
    return [path.win32.basename(server.path || '').toLowerCase()];
}

// null when this process cannot be this server.
function score(server, processInfo, services, listening) {
    const image = processInfo.name.toLowerCase();
    if (!imageNames(server).includes(image)) return null;

    let total = 0;
    let serviceName = null;
    const service = services.find(candidate => candidate.pid === processInfo.pid);
    if (service) {
        const instance = path.win32.basename(server.workingDir || '').toLowerCase();
        if (commandLineNamesFolder(service.pathName, server.workingDir) || service.serviceName.toLowerCase() === instance) {
            total += SCORE_SERVICE;
            serviceName = service.serviceName;
        }
    }

    const tokens = splitArguments(processInfo.commandLine);
    const program = slashes(tokens[0]);
    // A shared program (Java, cmd, PowerShell) says nothing about which server
    // it is running, even when the server list names it as the program to start.
    const wrapped = SHARED_PROGRAMS.has(image);
    const namesProgram = !wrapped && tokens.some(token => slashes(token) === slashes(server.path))
        || wrapped && tokens.some(token => slashes(token) === slashes(server.path) && slashes(path.win32.basename(token)) !== image);
    if (namesProgram) total += SCORE_PROGRAM_PATH;
    else if (commandLineNamesFolder(processInfo.commandLine, server.workingDir)) total += SCORE_FOLDER;
    // A full path to some other copy of the program means another server.
    else if (!wrapped && /^[a-z]:\//.test(program) && !serviceName) return null;

    const ports = new Set((server.ports || []).map(Number));
    if (listening.some(entry => entry.pid === processInfo.pid && ports.has(entry.port))) total += SCORE_PORT;
    // java.exe, cmd.exe and powershell.exe run all sorts of things.
    if (wrapped && total === 0) return null;

    // Servers sharing one program differ by the instance folder they were given.
    const ownFolder = slashes(server.workingDir) !== slashes(path.win32.dirname(server.path || ''));
    const inFolder = commandLineNamesFolder(processInfo.commandLine, server.workingDir);
    if (namesProgram && ownFolder && inFolder) total += SCORE_FOLDER;
    // Started with arguments that leave this server's folder out: another instance.
    if (!serviceName && tokens.length > 1 && !inFolder && commandLineNamesFolder(server.args, server.workingDir)) return null;

    // Launch arguments separate servers that share one folder.
    const present = new Set(tokens.map(token => token.toLowerCase()));
    for (const argument of splitArguments(server.args)) {
        total += present.has(argument.toLowerCase()) ? 1 : (tokens.length ? -1 : 0);
    }
    return { total, serviceName };
}

// servers: { id, path, workingDir, args, ports }. processes: { pid, name, commandLine }.
// Returns { matches: [{ serverId, pid, serviceName }], unsure: [serverId] }.
function matchServers({ servers, processes, services = [], listening = [] }) {
    let pairs = [];
    for (const server of servers) {
        for (const processInfo of processes) {
            const result = score(server, processInfo, services, listening);
            if (result) pairs.push({ serverId: server.id, pid: processInfo.pid, ...result });
        }
    }

    const matches = [];
    // A pair is taken only when it beats every other choice for both its server
    // and its process.
    for (;;) {
        const winner = pairs.find(pair => pairs.every(other =>
            other === pair || (other.serverId !== pair.serverId && other.pid !== pair.pid) || other.total < pair.total));
        if (!winner) break;
        matches.push({ serverId: winner.serverId, pid: winner.pid, serviceName: winner.serviceName });
        pairs = pairs.filter(pair => pair.serverId !== winner.serverId && pair.pid !== winner.pid);
    }
    return { matches, unsure: [...new Set(pairs.map(pair => pair.serverId))] };
}

// `netstat -ano`: listening TCP sockets and bound UDP ports.
function parseNetstat(output) {
    const found = [];
    for (const line of String(output || '').split('\n')) {
        const parts = line.trim().split(/\s+/);
        const tcp = parts[0] === 'TCP' && parts[3] === 'LISTENING';
        const udp = parts[0] === 'UDP';
        if (!tcp && !udp) continue;
        const port = Number(parts[1].slice(parts[1].lastIndexOf(':') + 1));
        const pid = Number(parts[tcp ? 4 : 3]);
        if (port && pid) found.push({ pid, port });
    }
    return found;
}

module.exports = { matchServers, parseNetstat, commandLineNamesFolder, imageNames };
