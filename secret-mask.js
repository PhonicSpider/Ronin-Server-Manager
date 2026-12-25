'use strict';
// Console and log text leaves this computer when RSM is connected to Citadel.
// RSM knows the passwords each server uses, so it replaces those exact values
// first. Citadel adds a pattern filter behind this one.
const fs = require('fs');
const path = require('path');

const HIDDEN = '[hidden]';
// Anything shorter would blank out ordinary words and numbers.
const MINIMUM_LENGTH = 4;
const CACHE_MILLISECONDS = 10_000;
const MAXIMUM_FILE_BYTES = 1024 * 1024;
const FOLDERS_UP = 4;

const NAME = String.raw`[\w.]*(?:password|passwd|psw|secret|token(?!s)|securitykey|setsteamaccount)\w*`;
const NOT_A_SECRET = /^(?:true|false|yes|no|none|null|undefined)$/i;

// name="x" value="y"  and  <Name>value</Name>
const XML_PROPERTY = new RegExp(String.raw`name="(${NAME})"\s+value="([^"]*)"`, 'gi');
const XML_ELEMENT = new RegExp(String.raw`<(${NAME})>([^<]+)</\1>`, 'gi');
// name=value and name: value. A settings file's unquoted value runs to the end
// of the line; in start arguments it ends at the next separator.
const ASSIGNED_IN_FILE = new RegExp(String.raw`(${NAME})["']?[ \t]*[=:][ \t]*(?:"([^"\r\n]*)"|'([^'\r\n]*)'|([^\r\n]+))`, 'gi');
const ASSIGNED_IN_ARGUMENTS = new RegExp(String.raw`(${NAME})["']?[=:](?:"([^"]*)"|'([^']*)'|([^\s?&"',;]+))`, 'gi');
// -password x, +rcon.password "x" (arguments)
const FLAG = new RegExp(String.raw`(?:^|\s)[-+](${NAME})[ \t]+(?:"([^"]*)"|([^\s"+-][^\s"]*))`, 'gi');
// rcon_password "x", Password x (settings files)
const LINE = new RegExp(String.raw`^[ \t]*(${NAME})[ \t]+(?:"([^"\r\n]*)"|([^\s=:"][^\r\n]*))`, 'gim');

function findSecrets(text, { file = false } = {}) {
    const found = [];
    const patterns = file
        ? [XML_PROPERTY, XML_ELEMENT, ASSIGNED_IN_FILE, LINE]
        : [ASSIGNED_IN_ARGUMENTS, FLAG];
    for (const pattern of patterns) {
        for (const match of String(text || '').matchAll(pattern)) {
            const value = (match.slice(2).find(group => group !== undefined) || '').trim();
            if (value && !NOT_A_SECRET.test(value)) found.push({ name: match[1], value });
        }
    }
    return found;
}

// Longest first, so a password that contains another is hidden whole.
function chooseSecrets(found) {
    const secrets = new Set();
    const skipped = new Set();
    for (const { name, value } of found) {
        if (!value) continue;
        if (value.length < MINIMUM_LENGTH) skipped.add(name);
        else secrets.add(value);
    }
    return { secrets: [...secrets].sort((a, b) => b.length - a.length), skipped: [...skipped] };
}

function mask(text, secrets) {
    let result = String(text);
    for (const secret of secrets) result = result.split(secret).join(HIDDEN);
    return result;
}

// How many characters at the end could be the first part of a password whose
// rest has not been printed yet.
function unfinishedLength(text, secrets) {
    let longest = 0;
    for (const secret of secrets) {
        for (let length = Math.min(secret.length - 1, text.length); length > longest; length--) {
            if (text.endsWith(secret.slice(0, length))) { longest = length; break; }
        }
    }
    return longest;
}

function readIfSmall(filePath) {
    try {
        const details = fs.statSync(filePath);
        if (!details.isFile() || details.size > MAXIMUM_FILE_BYTES) return '';
        const content = fs.readFileSync(filePath);
        const unicode = content[0] === 0xFF && content[1] === 0xFE;
        return content.toString(unicode ? 'utf16le' : 'utf8').replace(/^\uFEFF/, '');
    } catch {
        return '';
    }
}

// The settings files the game's config names.
function settingsFiles(game) {
    const names = [...(game?.quickSetup?.files || [])];
    const { configPath = '', configs = [] } = game?.gameFiles || {};
    for (const config of configs) if (config.file) names.push(path.join(configPath, config.file));
    return names;
}

// A saved server does not record its install folder: it is the program's folder
// or one of the folders just above it.
function candidateFolders(server) {
    const folders = new Set();
    for (const start of [server.workingDir, server.path && path.dirname(server.path)]) {
        let folder = start;
        for (let step = 0; folder && step <= FOLDERS_UP; step++) {
            folders.add(folder);
            const above = path.dirname(folder);
            folder = above === folder ? '' : above;
        }
    }
    return [...folders];
}

function findForServer(server, game, extra) {
    const found = [{ name: 'RCON or admin password', value: server.apiPass || '' }, ...findSecrets(server.args), ...extra];
    const folders = candidateFolders(server);
    for (const relativePath of settingsFiles(game)) {
        for (const folder of folders) {
            const content = readIfSmall(path.join(folder, relativePath));
            if (!content) continue;
            // A token file holds nothing but the token.
            const name = path.basename(relativePath);
            if (/token/i.test(name)) found.push({ name, value: content.trim() });
            else found.push(...findSecrets(content, { file: true }));
        }
    }
    return found;
}

// Returns a function giving { secrets, skipped } for a server. Files are read at
// most once every few seconds, or again when the arguments or password change.
function createSecretSource({ getRegistry, getExtra = () => [] }) {
    const cache = new Map();
    return (server) => {
        const game = getRegistry()?.[server.type];
        const key = JSON.stringify([server.args, server.apiPass, server.path, Boolean(game)]);
        const cached = cache.get(server.id);
        if (cached && cached.key === key && Date.now() - cached.at < CACHE_MILLISECONDS) return cached.result;
        const result = chooseSecrets(findForServer(server, game, getExtra(server)));
        cache.set(server.id, { key, at: Date.now(), result });
        return result;
    };
}

module.exports = { findSecrets, chooseSecrets, mask, unfinishedLength, createSecretSource, HIDDEN };
