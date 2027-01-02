'use strict';

// What Server Manager did by itself for each server (automatic backups, crashes,
// restarts, updates), kept across restarts so Citadel can show it.

const fs = require('fs');
const { mask } = require('../system/secret-mask');

const KEPT_PER_SERVER = 200;
const HANDED_OVER = 100;
const MAX_MESSAGE = 300;
// A drive or network path, spaces included, up to a quote, bracket or sentence end.
const PATH_PATTERN = /(?:[A-Za-z]:[\\/]|\\\\)[^"'<>|()\n]*?(?=\s+(?:is|was|could|cannot)\b|["'()<>|\n]|\.\s|\.?$)/g;

// ISO 8601 with this PC's own offset.
function localTime(date) {
    const pad = value => String(Math.trunc(Math.abs(value))).padStart(2, '0');
    const offset = -date.getTimezoneOffset();
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
        + `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
        + `${offset < 0 ? '-' : '+'}${pad(offset / 60)}:${pad(offset % 60)}`;
}

function createServerHistory({ file, secretsFor = () => [], now = () => new Date(), onRecord = () => {} }) {
    let all = {};
    try { all = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; }
    catch (error) {
        if (error.code !== 'ENOENT') console.warn(`[RSM] Server history could not be read, starting again: ${error.message}`);
    }

    function save() {
        try {
            fs.writeFileSync(`${file}.tmp`, JSON.stringify(all));
            fs.renameSync(`${file}.tmp`, file);
        } catch (error) {
            console.warn(`[RSM] Server history could not be saved: ${error.message}`);
        }
    }

    // Fit to leave this PC: no passwords, no paths.
    const clean = (serverId, text) => mask(String(text), secretsFor(serverId)).replace(PATH_PATTERN, 'a folder on this PC');

    function record(serverId, kind, message) {
        all[serverId] = [...(all[serverId] || []), { at: localTime(now()), kind, message: clean(serverId, message).slice(0, MAX_MESSAGE) }].slice(-KEPT_PER_SERVER);
        save();
        onRecord(serverId, kind);
    }

    function forget(serverId) {
        delete all[serverId];
        save();
    }

    // Newest first.
    const list = serverId => (all[serverId] || []).slice(-HANDED_OVER).reverse();

    return { record, list, forget, clean };
}

module.exports = { createServerHistory };
