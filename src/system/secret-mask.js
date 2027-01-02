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

// Where each password sits in a settings file, for hiding it and putting it back.
function secretSpans(text) {
    const spans = [];
    for (const pattern of [XML_PROPERTY, XML_ELEMENT, ASSIGNED_IN_FILE, LINE]) {
        for (const match of String(text).matchAll(new RegExp(pattern.source, `${pattern.flags}d`))) {
            const group = match.findIndex((part, index) => index >= 2 && part !== undefined);
            const value = (match[group] || '').trim();
            if (!value || NOT_A_SECRET.test(value)) continue;
            const start = match.indices[group][0] + match[group].indexOf(value);
            spans.push({ name: match[1].toLowerCase(), value, start, end: start + value.length });
        }
    }
    let covered = 0;
    return spans.sort((a, b) => a.start - b.start || b.end - a.end).filter((span) => {
        if (span.start < covered) return false;
        covered = span.end;
        return true;
    });
}

// Replaces spans from the end, so earlier positions stay true.
const replaceSpans = (text, spans, valueFor) => [...spans].reverse()
    .reduce((result, span) => result.slice(0, span.start) + valueFor(span) + result.slice(span.end), text);

// A settings file as Citadel may see it. A token file is nothing but the token.
function hideInFile(text, { secrets = [], wholeFile = false } = {}) {
    if (wholeFile) return text.trim() ? HIDDEN : text;
    return mask(replaceSpans(text, secretSpans(text), () => HIDDEN), secrets.filter(secret => secret.length >= MINIMUM_LENGTH));
}

// The one value every [hidden] in a group can only mean, or a refusal.
function choose(originals, position, count) {
    if (originals.length && originals.every(value => value === originals[0])) return originals[0];
    if (originals.length && originals.length === count) return originals[position];
    throw new Error('Not saved: a [hidden] value cannot be matched to the one it replaced. Type the real value there, or open the file again.');
}

// Puts the real values back where the edited text still says [hidden].
function restoreHidden(edited, original, options = {}) {
    if (options.wholeFile) return edited.trim() === HIDDEN ? original : edited;
    const originalLines = original.split('\n');
    const byHiddenLine = new Map();
    for (const line of originalLines) {
        const hidden = hideInFile(line, options);
        if (hidden !== line) byHiddenLine.set(hidden, [...(byHiddenLine.get(hidden) || []), line]);
    }
    const lines = edited.split('\n');
    const timesTyped = lines.reduce((counts, line) => counts.set(line, (counts.get(line) || 0) + 1), new Map());
    const seenLines = new Map();

    // Values are matched by setting name when their line was changed.
    const originalSpans = secretSpans(original);
    const editedSpans = secretSpans(edited);
    const named = (spans, name) => spans.filter(span => span.name === name);

    let offset = 0;
    const restored = lines.map((line) => {
        const start = offset;
        offset += line.length + 1;
        if (!line.includes(HIDDEN)) return line;
        if (byHiddenLine.has(line)) {
            const position = seenLines.get(line) || 0;
            seenLines.set(line, position + 1);
            return choose(byHiddenLine.get(line), position, timesTyped.get(line));
        }
        const onLine = editedSpans.filter(span => span.value.includes(HIDDEN) && span.start >= start && span.start < offset);
        return replaceSpans(line, onLine.map(span => ({ ...span, start: span.start - start, end: span.end - start, at: span.start })), (span) => {
            const same = named(editedSpans, span.name);
            const value = choose(named(originalSpans, span.name).map(found => found.value), same.findIndex(found => found.start === span.at), same.length);
            return span.value.replace(HIDDEN, () => value);
        });
    }).join('\n');

    if (restored.includes(HIDDEN) && !original.includes(HIDDEN)) choose([], 0, 0);
    return restored;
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

module.exports = { hideInFile, restoreHidden, findSecrets, chooseSecrets, mask, unfinishedLength, createSecretSource, HIDDEN };
