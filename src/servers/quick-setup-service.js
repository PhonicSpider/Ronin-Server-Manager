'use strict';

// The main-process side of quick setup: passwords, ports, and the files in the
// server folder. What goes into them is decided by public/configs/.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PASSWORD_CHARACTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const PORT_STEP = 10;

function newPassword() {
    return Array.from({ length: 16 }, () => PASSWORD_CHARACTERS[crypto.randomInt(PASSWORD_CHARACTERS.length)]).join('');
}

// All of a game's ports move together, because some games expect them in a row.
function pickPorts(portDefs, servers) {
    const used = new Set();
    for (const server of servers) {
        for (const entry of Object.values(server.firewallPorts || {})) used.add(Number(entry.port));
        if (server.apiPort) used.add(Number(server.apiPort));
    }
    for (let offset = 0; ; offset += PORT_STEP) {
        if (portDefs.every(def => !used.has(def.default + offset))) {
            return Object.fromEntries(portDefs.map(def => [def.id, def.default + offset]));
        }
    }
}

function insideFolder(folder, relPath) {
    const full = path.resolve(folder, relPath);
    const relative = path.relative(path.resolve(folder), full);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
        throw new Error(`Refusing to write outside the server folder: ${relPath}`);
    }
    return full;
}

// Unreal games save some settings files as UTF-16.
function readText(file) {
    const bytes = fs.readFileSync(file);
    return bytes[0] === 0xFF && bytes[1] === 0xFE ? bytes.subarray(2).toString('utf16le') : bytes.toString('utf8');
}

// documentLists are folders under Documents, read only, for games that keep
// their worlds there.
function readFolder(installDir, { files = [], lists = [], documentLists = [] } = {}, documentsDir = '') {
    const result = { files: {}, lists: {} };
    if (documentLists.length) result.documentLists = {};
    for (const relPath of documentsDir ? documentLists : []) {
        const full = path.join(documentsDir, relPath);
        if (fs.existsSync(full)) result.documentLists[relPath] = fs.readdirSync(full);
    }
    if (!installDir) return result;
    for (const relPath of files) {
        const full = path.join(installDir, relPath);
        if (fs.existsSync(full)) result.files[relPath] = readText(full);
    }
    for (const relPath of lists) {
        const full = path.join(installDir, relPath);
        if (fs.existsSync(full)) result.lists[relPath] = fs.readdirSync(full);
    }
    return result;
}

// Writes the settings files, keeping a copy of any it replaces.
function applyWrites(installDir, writes) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    // Check every path before touching any file.
    const planned = writes.map(write => ({ full: insideFolder(installDir, write.relPath), content: write.content }));
    for (const { full, content } of planned) {
        fs.mkdirSync(path.dirname(full), { recursive: true });
        if (fs.existsSync(full)) fs.copyFileSync(full, `${full}.bak-${stamp}`);
        fs.writeFileSync(full, content, 'utf8');
    }
    return planned.map(write => write.full);
}

// The address other computers on the same network use to reach this one.
function lanAddress(interfaces) {
    const found = [];
    for (const [name, addresses] of Object.entries(interfaces)) {
        for (const address of addresses || []) {
            if (address.internal || address.family !== 'IPv4') continue;
            const virtual = /vethernet|virtual|vmware|wsl|hyper-v|loopback/i.test(name);
            const home = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address.address);
            found.push({ address: address.address, rank: (virtual ? 2 : 0) + (home ? 0 : 1) });
        }
    }
    found.sort((a, b) => a.rank - b.rank);
    return found[0]?.address || null;
}

function uniqueName(name, servers) {
    const taken = new Set(servers.map(server => String(server.name).toLowerCase()));
    let candidate = name;
    for (let number = 2; taken.has(candidate.toLowerCase()); number++) candidate = `${name} ${number}`;
    return candidate;
}

// Names of other servers set to the same control (RCON or API) port. Commands
// meant for one of them would reach whichever holds the port.
function sharedControlPort(server, servers) {
    if (!server.apiPort) return [];
    return servers.filter(other => other.id !== server.id && String(other.apiPort) === String(server.apiPort))
        .map(other => other.name);
}

// The server already using this folder, whose settings a second one would overwrite.
function folderOwner(folder, servers) {
    const key = value => path.win32.resolve(String(value || '')).toLowerCase();
    const wanted = key(folder);
    return servers.find(server => server.workingDir
        && (key(server.workingDir) === wanted || key(server.workingDir).startsWith(`${wanted}\\`)))?.name || null;
}

// Where Java is usually installed on Windows.
function javaRoots(env = process.env) {
    return ['Java', 'Eclipse Adoptium', 'Microsoft', 'Zulu', 'Amazon Corretto', 'BellSoft']
        .flatMap(vendor => [env.ProgramFiles, env['ProgramFiles(x86)']].filter(Boolean).map(root => path.join(root, vendor)));
}

// Java's own `release` file says its version; the folder name does when it has none.
function javaVersion(folder, name) {
    let text = name;
    try { text = /^JAVA_VERSION="([^"]+)"/m.exec(fs.readFileSync(path.join(folder, 'release'), 'utf8'))?.[1] || name; }
    catch { /* no release file: older Java */ }
    return (text.match(/\d+(\.\d+)*/)?.[0] || '0').replace(/^1\./, '').split('.').map(Number);
}

function newerFirst(left, right) {
    for (let index = 0; index < Math.max(left.version.length, right.version.length); index++) {
        const difference = (right.version[index] || 0) - (left.version[index] || 0);
        if (difference) return difference;
    }
    return 0;
}

// Every Java under these folders, newest first.
function listJavas(roots = javaRoots()) {
    return roots
        .filter(root => fs.existsSync(root))
        .flatMap(root => fs.readdirSync(root).map(name => ({ name, folder: path.join(root, name) })))
        .map(({ name, folder }) => ({ exe: path.join(folder, 'bin', 'java.exe'), folder, name }))
        .filter(found => fs.existsSync(found.exe))
        .map(found => ({ exe: found.exe, version: javaVersion(found.folder, found.name) }))
        .sort(newerFirst);
}

// The newest java.exe under these folders, or null.
function findJava(roots = javaRoots()) {
    return listJavas(roots)[0]?.exe || null;
}

// The Java closest to the one asked for and not older: old mods often break on a much newer one.
function javaFor(major, roots = javaRoots()) {
    if (!major) return findJava(roots);
    return listJavas(roots).filter(found => found.version[0] >= major).pop()?.exe || null;
}

// Why a new server cannot be downloaded under this name or folder, or null.
// Asked before the download, which would otherwise write over a live server.
function installClash(name, installDir, servers) {
    const wanted = String(name || '').trim().toLowerCase();
    if (servers.some(server => String(server.name).toLowerCase() === wanted)) {
        return `A server named "${name}" already exists. Pick another name.`;
    }
    const owner = folderOwner(installDir, servers);
    return owner ? `"${owner}" already uses this folder. Pick another name.` : null;
}

// The ports that say which program is this server. Java and script servers are
// run by a shared program, so the leftover API port in the list proves nothing.
function matchPorts(server, propertyPorts) {
    if (server.type === 'minecraft' && propertyPorts.length) return propertyPorts;
    const shared = /(\.(jar|bat|cmd|ps1)|\\javaw?\.exe)$/i.test(server.path || '');
    const listed = Object.values(server.firewallPorts || {}).map(entry => entry.port);
    return [...listed, shared ? null : server.apiPort].filter(Boolean);
}

// The ports a Minecraft server holds, which tell several of them apart.
function portsFromProperties(folder) {
    const file = path.join(folder, 'server.properties');
    if (!fs.existsSync(file)) return [];
    return [...fs.readFileSync(file, 'utf8').matchAll(/^\s*(?:server-port|rcon\.port|query\.port)\s*=\s*(\d+)/gm)]
        .map(match => Number(match[1]));
}

// An install folder must be new or empty, unless this run of RSM created it and
// the user is trying a failed download again.
function canInstallInto(installDir, resume, createdFolders, gameSlug) {
    if (!fs.existsSync(installDir) || fs.readdirSync(installDir).length === 0) return true;
    return Boolean(resume) && createdFolders.has(installDir) && createdFolders.get(installDir) === gameSlug;
}

// Space Engineers keeps its join password as PBKDF2-SHA1, 10000 rounds.
function hashPassword(password, salt = crypto.randomBytes(16)) {
    return { salt: salt.toString('base64'), hash: crypto.pbkdf2Sync(password, salt, 10000, 20, 'sha1').toString('base64') };
}

const newKey = () => crypto.randomBytes(16).toString('base64');

module.exports = { readText, hashPassword, newKey, newPassword, pickPorts, readFolder, applyWrites, lanAddress, uniqueName, canInstallInto, portsFromProperties, sharedControlPort, folderOwner, installClash, matchPorts, findJava, javaFor };
