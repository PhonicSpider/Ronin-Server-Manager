'use strict';

// Citadel's settings editor. Citadel names a server and a file number, never a
// path. Passwords leave this PC only as [hidden] and are put back on save.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { hideInFile, restoreHidden } = require('../system/secret-mask');

const OFF_MESSAGE = 'Settings editing from Citadel is turned off on this computer.';
const MAXIMUM_BYTES = 256 * 1024;
// The answer must fit the 1 MB frame after JSON escaping.
const MAXIMUM_ANSWER_BYTES = 900 * 1024;

const versionOf = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

function decode(bytes) {
    const wide = bytes[0] === 0xFF && bytes[1] === 0xFE;
    const text = bytes.toString(wide ? 'utf16le' : 'utf8');
    const mark = text.charCodeAt(0) === 0xFEFF;
    return { text: mark ? text.slice(1) : text, encoding: wide ? 'utf16le' : 'utf8', mark };
}

const encode = (text, { encoding, mark }) => Buffer.from(`${mark ? '\uFEFF' : ''}${text}`, encoding);

function createRemoteSettings({ isAllowed, findServer, listFiles, authorize, backup, isRunning, secretsFor, onSaved = () => {} }) {
    // Only files the game names, and only those the file guard accepts.
    async function filesOf(server) {
        const allowed = [];
        for (const file of await listFiles(server)) {
            try { allowed.push({ label: file.label, path: authorize(file.path) }); }
            catch (error) { console.warn(`[Citadel] Settings file not offered: ${error.message}`); }
        }
        return allowed;
    }

    function readBytes(filePath) {
        if (!fs.existsSync(filePath)) throw new Error('That file does not exist yet. Start the server once to create it.');
        if (fs.statSync(filePath).size > MAXIMUM_BYTES) throw new Error('That file is over 256 KB, so it cannot be edited from Citadel.');
        return fs.readFileSync(filePath);
    }

    const hiding = (server, filePath) => ({ secrets: secretsFor(server), wholeFile: /token/i.test(path.basename(filePath)) });

    function save(server, file, { content, version }) {
        if (typeof content !== 'string') throw new Error('content must be text.');
        if (Buffer.byteLength(content, 'utf8') > MAXIMUM_BYTES) throw new Error('The text is over 256 KB.');
        const bytes = readBytes(file.path);
        if (versionOf(bytes) !== version) throw new Error('The file changed on the server PC since you opened it. Open it again.');
        const original = decode(bytes);
        // A browser sends plain line feeds.
        const typed = original.text.includes('\r\n') ? content.replace(/\r?\n/g, '\r\n') : content;
        const restored = restoreHidden(typed, original.text, hiding(server, file.path));
        try { backup(file.path, server); }
        catch (error) { throw new Error(`Not saved, because the backup failed: ${error.message}`); }
        const partial = `${file.path}.rsm-new`;
        fs.writeFileSync(partial, encode(restored, original));
        fs.renameSync(partial, file.path);
        onSaved(server, file.label);
        return { backedUp: true, running: isRunning(server.id) };
    }

    async function handle(type, { serverId, index, content, version }) {
        if (!await isAllowed()) throw Object.assign(new Error(OFF_MESSAGE), { reason: 'switch_off' });
        const server = findServer(serverId);
        if (!server) throw new Error('Server not found');
        const files = await filesOf(server);
        if (type === 'config-list') {
            return { files: files.map((file, number) => ({ index: number, label: file.label, exists: fs.existsSync(file.path) })), running: isRunning(server.id) };
        }
        const file = Number.isInteger(index) ? files[index] : undefined;
        if (!file) throw new Error('That is not one of this server\'s settings files.');
        if (type === 'config-save') return save(server, file, { content, version });
        const bytes = readBytes(file.path);
        const answer = { label: file.label, content: hideInFile(decode(bytes).text, hiding(server, file.path)), version: versionOf(bytes), running: isRunning(server.id) };
        if (Buffer.byteLength(JSON.stringify(answer)) > MAXIMUM_ANSWER_BYTES) throw new Error('That file is too large to send to Citadel.');
        return answer;
    }

    return { handle };
}

module.exports = { createRemoteSettings, OFF_MESSAGE };
