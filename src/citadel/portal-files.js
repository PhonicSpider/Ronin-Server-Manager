'use strict';

// Citadel's file manager, this PC's half: one server's folder, browsed and
// changed over the link. Design: Ronin_Vault/Projects/Citadel file manager design.md.

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { hideInFile } = require('../system/secret-mask');

const MAX_FILE_BYTES = 100_000_000;
const PIECE_BYTES = 512 * 1024;
const TEXT_BYTES = 1024 * 1024;
const PAGE = 500;
const MOST_TRANSFERS = 4;
const IDLE_MS = 10 * 60_000;
const PART = /^\.rsm-upload-[0-9a-f]{24}\.part$/;
const OFF_MESSAGE = 'File access from Citadel is turned off on this PC. Turn it on in Server Manager, App Settings.';

const RESERVED = /^(con|prn|aux|nul|conin\$|conout\$|com[1-9¹²³]|lpt[1-9¹²³])(\.|$)/i;
// eslint-disable-next-line no-control-regex
const FORBIDDEN = /[<>:"/\\|?*\x00-\x1f]/;

// What may be put on the PC without the programs switch: settings, text,
// pictures and world or save files. Anything else may be code.
const HARMLESS = new Set(('cfg ini conf config json xml txt properties yaml yml toml sbc log csv bak old '
    + 'png jpg jpeg gif bmp webp '
    + 'sbs sbsb5 vx2 mca mcr dat dat_old nbt mcmeta db fwl sav 7rg ttw 7dt bin ark arkprofile arktribe map wld twld').split(' '));

// Files that are passwords or keys. Never sent, and never renamed into something that would be.
const NEVER_SENT = new Set(['cluster_token.txt', 'databases.cfg']);
const KEY_FILES = /^\.env(\.|$)|\.(env|pem|key|pfx)(\.bak|\.old)?$/i;
const DATABASES = new Set(['db', 'sqlite', 'sqlite3', 'sq3']);

const extensionOf = name => path.extname(name).slice(1).toLowerCase();
const isSecretFile = name => NEVER_SENT.has(name.toLowerCase()) || KEY_FILES.test(name);
const fail = (message, reason) => Object.assign(new Error(message), { reason });

const key = folder => path.resolve(folder).toLowerCase().replace(/\\+$/, '');
const within = (inner, outer) => key(inner) === key(outer) || key(inner).startsWith(key(outer) + path.sep);

function realOf(folder) {
    try { return fs.realpathSync.native(folder); } catch { return path.resolve(folder); }
}

function validName(name) {
    return name.length > 0 && name.length <= 255 && !FORBIDDEN.test(name) && !RESERVED.test(name) && !/[. ]$/.test(name);
}

function namesOf(relative) {
    if (typeof relative !== 'string' || relative.length > 1000) throw fail('That path cannot be used.');
    const names = relative === '' ? [] : relative.split('/');
    if (!names.every(validName)) throw fail('That path cannot be used.');
    return names;
}

// Text is read so passwords can be found. Latin-1 keeps every byte of files that are not UTF-8.
function readAsText(bytes) {
    if (bytes[0] === 0xFF && bytes[1] === 0xFE) return { text: bytes.toString('utf16le'), encoding: 'utf16le' };
    if (bytes.includes(0)) return null;
    try { return { text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes), encoding: 'utf8' }; }
    catch { return { text: bytes.toString('latin1'), encoding: 'latin1' }; }
}

async function hashOf(file) {
    const hash = crypto.createHash('sha256');
    for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
    return hash.digest('hex');
}

const defaultSystemFolders = () => [
    process.env.SystemRoot, process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.ProgramData, os.homedir(),
].filter(Boolean);

function createPortalFiles({
    isAllowed, programsAllowed, servers, protectedFolders, secretsFor, trash, busy, record, tempDir,
    systemFolders = defaultSystemFolders,
    freeBytes = async folder => { const space = await fs.promises.statfs(folder); return space.bavail * space.bsize; },
}) {
    const transfers = new Map(); // id -> an upload or download under way

    const folderOf = (server) => {
        const working = server.workingDir || (server.path ? path.dirname(server.path) : '');
        const installed = server.installedFolder;
        return installed && (!working || within(working, installed)) ? installed : working;
    };

    // The server's folder, or a refusal. `only` lists the servers a limited person reaches.
    function rootOf(serverId, only) {
        const server = servers().find(candidate => String(candidate.id) === String(serverId));
        if (!server) throw fail('Server not found', 'not_found');
        const folder = folderOf(server);
        if (!folder || !fs.existsSync(folder)) throw fail(`The folder of "${server.name}" was not found on this PC.`, 'not_found');
        const root = realOf(folder);
        const refused = fail(`The folder of "${server.name}" cannot be opened from Citadel. Keep the server in a folder of its own.`);
        const { data } = protectedFolders();
        const system = systemFolders().map(realOf);
        // Windows is refused with everything inside it; the other system folders only as a whole.
        if (key(root) === key(path.parse(root).root) || root.startsWith('\\\\')
            || system.some(one => within(one, root) || (path.basename(one).toLowerCase() === 'windows' && within(root, one)))
            || data.map(realOf).some(one => within(one, root) || (within(root, one) && !within(root, path.join(one, 'steamapps', 'common'))))) {
            throw refused;
        }
        const sharing = servers().filter((other) => {
            const theirs = folderOf(other);
            return theirs && (within(realOf(theirs), root) || within(root, realOf(theirs)));
        });
        if (only && sharing.some(other => !only.includes(String(other.id)))) {
            throw fail('This folder is shared with a server you do not have access to.');
        }
        return { server, root, sharing };
    }

    const isHidden = (full) => {
        const { data, hidden } = protectedFolders();
        return [...data, ...hidden].map(realOf).some(one => within(full, one) && !within(full, path.join(one, 'steamapps', 'common')));
    };

    // Where a relative path really is. Links are followed, except the last name
    // when `leaf` is set: rename and delete act on a link itself.
    function locate({ serverId, only, path: relative }, { leaf = false, item = false } = {}) {
        const names = namesOf(relative);
        if (item && !names.length) throw fail('Pick a file or folder.');
        const at = rootOf(serverId, only);
        const last = leaf ? names.pop() : null;
        let full = realOf(path.join(at.root, ...names));
        if (!within(full, at.root)) throw fail('That path leaves the server\'s folder.');
        if (last) {
            const typed = path.join(full, last);
            // Windows also answers to a short name (CLUSTE~1.TXT), which would slip
            // past every check made on the name. Only the name the folder lists is taken.
            if (fs.existsSync(typed) || lstat(typed)) {
                const listed = fs.readdirSync(full).find(name => name.toLowerCase() === last.toLowerCase());
                if (!listed) throw fail('Use the name as the folder shows it.', 'not_found');
                full = path.join(full, listed);
            } else {
                full = typed;
            }
        }
        // A "backups" folder reached from inside a server that is itself under one stays open.
        if (isHidden(full) && !isHidden(at.root)) throw fail('That folder is not open to Citadel.');
        return { ...at, full, relative };
    }

    function assertIdle(sharing) {
        for (const server of sharing) {
            const doing = busy(server.id);
            if (doing) throw fail(`"${server.name}" is busy ${doing}. Try again when that has finished.`, 'busy');
        }
    }

    async function assertMayName(name) {
        if (HARMLESS.has(extensionOf(name)) || await programsAllowed()) return;
        throw fail('Uploading programs and scripts is turned off on this PC. Turn on "Also allow programs and scripts" in Server Manager.', 'switch_off');
    }

    const lstat = (full) => { try { return fs.lstatSync(full); } catch { return null; } };

    async function toBin(full) {
        // A link holds nothing of its own, so removing it loses nothing.
        if (lstat(full)?.isSymbolicLink()) { fs.unlinkSync(full); return; }
        try { await trash(full); }
        catch (error) {
            console.warn(`[RSM] Citadel files: the Recycle Bin refused ${full}: ${error.message}`);
            throw fail('Windows could not put that in the Recycle Bin, so it was not deleted. It may be in use by the running server.');
        }
    }

    function drop(id) {
        const transfer = transfers.get(id);
        if (!transfer) return;
        transfers.delete(id);
        clearTimeout(transfer.timer);
        if (transfer.handle !== undefined) fs.closeSync(transfer.handle);
        fs.rmSync(transfer.temp, { force: true });
    }

    function open(transfer) {
        if (transfers.size >= MOST_TRANSFERS) throw fail('Too many files are being transferred. Try again in a moment.', 'busy');
        const id = crypto.randomBytes(12).toString('hex');
        transfers.set(id, transfer);
        touch(id);
        return id;
    }

    function touch(id) {
        const transfer = transfers.get(id);
        clearTimeout(transfer.timer);
        transfer.timer = setTimeout(() => drop(id), IDLE_MS);
        transfer.timer.unref?.();
    }

    function transferOf(id, kind) {
        const transfer = transfers.get(id);
        if (!transfer || transfer.kind !== kind) throw fail('That transfer has ended. Start it again.');
        touch(id);
        return transfer;
    }

    function list(message) {
        const { full } = locate(message);
        const open = new Set([...transfers.values()].map(transfer => transfer.temp));
        const entries = [];
        for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
            const file = path.join(full, entry.name);
            if (PART.test(entry.name)) {
                // Left behind if the app closed during an upload.
                if (!open.has(file) && Date.now() - (lstat(file)?.mtimeMs || 0) > 60 * 60_000) fs.rmSync(file, { force: true });
                continue;
            }
            if (isHidden(file) && !isHidden(full)) continue;
            let stats;
            try { stats = fs.statSync(file); } catch { stats = lstat(file); }
            if (!stats) continue;
            const folder = stats.isDirectory();
            entries.push({ name: entry.name, folder, size: folder ? null : stats.size, modified: stats.mtime.toISOString() });
        }
        entries.sort((a, b) => b.folder - a.folder || a.name.localeCompare(b.name, 'en', { sensitivity: 'base', numeric: true }));
        const offset = Number.isInteger(message.offset) && message.offset > 0 ? message.offset : 0;
        return { entries: entries.slice(offset, offset + PAGE), total: entries.length };
    }

    // The download is served from a copy: a running server changes files, and
    // hiding passwords changes their length.
    async function readStart(message) {
        const { server, full, relative } = locate(message, { item: true });
        const name = path.basename(full);
        if (isSecretFile(name) || isSecretFile(relative.split('/').at(-1))) throw fail('That file holds passwords or keys, so it is never sent.');
        if (DATABASES.has(extensionOf(name)) && !await programsAllowed()) {
            throw fail('Database files can hold accounts. Turn on "Also allow programs and scripts" in Server Manager to download them.', 'switch_off');
        }
        const stats = fs.statSync(full);
        if (!stats.isFile()) throw fail('Only a file can be downloaded.');
        if (stats.size > MAX_FILE_BYTES) throw fail('That file is over 100 MB.');
        const temp = path.join(tempDir(), `rsm-download-${crypto.randomBytes(12).toString('hex')}`);
        const id = open({ kind: 'read', temp });
        try {
            await fs.promises.copyFile(full, temp);
            if (fs.statSync(temp).size <= TEXT_BYTES) {
                const read = readAsText(fs.readFileSync(temp));
                if (read) {
                    const shown = hideInFile(read.text, { secrets: secretsFor(server) });
                    if (shown !== read.text) fs.writeFileSync(temp, shown, read.encoding);
                }
            }
            const size = fs.statSync(temp).size;
            const sha256 = await hashOf(temp);
            record(server.id, 'file-downloaded', `Citadel downloaded ${relative}`.slice(0, 300));
            return { transfer: id, size, sha256 };
        } catch (error) {
            drop(id);
            if (error.code === 'EBUSY' || error.code === 'EPERM') throw fail('That file is in use by the running server.');
            throw error;
        }
    }

    function readPiece({ transfer: id, offset, length }) {
        const { temp } = transferOf(id, 'read');
        if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(length) || length < 1 || length > PIECE_BYTES) {
            throw fail('That piece cannot be read.');
        }
        const handle = fs.openSync(temp, 'r');
        try {
            const piece = Buffer.alloc(length);
            const read = fs.readSync(handle, piece, 0, length, offset);
            return { data: piece.subarray(0, read).toString('base64') };
        } finally {
            fs.closeSync(handle);
        }
    }

    // Refuses what cannot be written now. Asked again when the last piece has arrived.
    async function assertWritable(target, replace) {
        assertIdle(target.sharing);
        await assertMayName(path.basename(target.full));
        const there = lstat(target.full);
        if (there?.isDirectory() || there?.isSymbolicLink()) throw fail('A folder or link already has that name.');
        if (there && !replace) throw fail('A file with that name is already there.', 'exists');
        return there;
    }

    async function writeStart(message) {
        const target = locate(message, { item: true, leaf: true });
        const { size } = message;
        if (!Number.isInteger(size) || size < 0 || size > MAX_FILE_BYTES) throw fail('Files up to 100 MB can be uploaded.');
        const replace = message.replace === true;
        await assertWritable(target, replace);
        const folder = path.dirname(target.full);
        if (!fs.existsSync(folder)) throw fail('That folder is not there any more.', 'not_found');
        if (size >= await freeBytes(folder)) throw fail('There is not enough free space on the drive for that file.');
        const temp = path.join(folder, `.rsm-upload-${crypto.randomBytes(12).toString('hex')}.part`);
        const id = open({ kind: 'write', temp, message, size, replace, written: 0 });
        try { transfers.get(id).handle = fs.openSync(temp, 'wx'); }
        catch (error) { drop(id); throw error; }
        return { transfer: id };
    }

    function writePiece({ transfer: id, offset, data }) {
        const transfer = transferOf(id, 'write');
        const piece = Buffer.from(String(data || ''), 'base64');
        if (offset !== transfer.written || piece.length > PIECE_BYTES || transfer.written + piece.length > transfer.size) {
            throw fail('The pieces of the file did not arrive in order.');
        }
        fs.writeSync(transfer.handle, piece);
        transfer.written += piece.length;
        return {};
    }

    async function writeFinish({ transfer: id, sha256 }) {
        const transfer = transferOf(id, 'write');
        try {
            fs.closeSync(transfer.handle);
            delete transfer.handle;
            if (transfer.written !== transfer.size || await hashOf(transfer.temp) !== sha256) {
                throw fail('The file did not arrive whole. Nothing was changed.');
            }
            if (transfer.size <= TEXT_BYTES && readAsText(fs.readFileSync(transfer.temp))?.text.includes('[hidden]')) {
                throw fail('This file still says [hidden] where a password was. Put the real password in, or leave the file as it is.');
            }
            const target = locate(transfer.message, { item: true, leaf: true });
            if (await assertWritable(target, transfer.replace)) await toBin(target.full);
            fs.renameSync(transfer.temp, target.full);
            record(target.server.id, 'file-uploaded', `Citadel uploaded ${target.relative}`.slice(0, 300));
            return {};
        } finally {
            drop(id);
        }
    }

    function makeFolder(message) {
        const { server, sharing, full, relative } = locate(message, { item: true, leaf: true });
        assertIdle(sharing);
        if (lstat(full)) throw fail('Something with that name is already there.', 'exists');
        fs.mkdirSync(full);
        record(server.id, 'file-folder', `Citadel made the folder ${relative}`.slice(0, 300));
        return {};
    }

    async function rename(message) {
        const { server, sharing, full, relative } = locate(message, { item: true, leaf: true });
        assertIdle(sharing);
        const name = String(message.name ?? '');
        if (!validName(name)) throw fail('That name cannot be used.');
        const stats = lstat(full);
        if (!stats) throw fail('That is not there any more.', 'not_found');
        if (!stats.isDirectory() && !stats.isSymbolicLink()) {
            if (isSecretFile(path.basename(full)) || (DATABASES.has(extensionOf(full)) && !await programsAllowed())) {
                throw fail('That file holds passwords or keys, so it cannot be renamed from Citadel.');
            }
            await assertMayName(name);
        }
        const target = path.join(path.dirname(full), name);
        if (lstat(target) && key(target) !== key(full)) throw fail('Something with that name is already there.', 'exists');
        if (isHidden(target) && !isHidden(path.dirname(full))) throw fail('That name is kept for Server Manager.');
        try { fs.renameSync(full, target); }
        catch (error) {
            if (error.code === 'EBUSY' || error.code === 'EPERM') throw fail('That is in use by the running server.');
            throw error;
        }
        record(server.id, 'file-renamed', `Citadel renamed ${relative} to ${name}`.slice(0, 300));
        return {};
    }

    async function remove(message) {
        const { server, sharing, full, relative } = locate(message, { item: true, leaf: true });
        assertIdle(sharing);
        if (!lstat(full)) throw fail('That is not there any more.', 'not_found');
        await toBin(full);
        record(server.id, 'file-deleted', `Citadel deleted ${relative}`.slice(0, 300));
        return {};
    }

    const actions = {
        'files-list': list,
        'files-read-start': readStart,
        'files-read-piece': readPiece,
        'files-read-end': ({ transfer }) => { drop(transfer); return {}; },
        'files-write-start': writeStart,
        'files-write-piece': writePiece,
        'files-write-finish': writeFinish,
        'files-write-cancel': ({ transfer }) => { drop(transfer); return {}; },
        'files-make-folder': makeFolder,
        'files-rename': rename,
        'files-delete': remove,
    };

    async function handle(type, message) {
        if (!Object.hasOwn(actions, type)) throw fail('Unknown request.');
        // Closing a transfer is always allowed: it only tidies up.
        const closing = type === 'files-read-end' || type === 'files-write-cancel';
        if (!closing && !await isAllowed()) throw fail(OFF_MESSAGE, 'switch_off');
        try {
            return await actions[type](message);
        } catch (error) {
            // Node's own messages carry full paths on this PC.
            if (!error.code) throw error;
            console.warn(`[RSM] Citadel files (${type}):`, error.message);
            if (error.code === 'ENOENT') throw fail('That is not there any more.', 'not_found');
            throw fail('Windows did not allow that. The file may be in use.');
        }
    }

    // On quit: nothing half-written is left behind.
    function close() {
        for (const id of [...transfers.keys()]) drop(id);
    }

    return { handle, close };
}

module.exports = { createPortalFiles };
