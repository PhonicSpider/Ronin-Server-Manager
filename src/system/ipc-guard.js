'use strict';
// Only RSM's own page may send messages to the main process (Electron security
// checklist, "Validate the sender of all IPC messages"). Wrap ipcMain before
// any handler is registered.
const path = require('node:path');
const { fileURLToPath } = require('node:url');

const samePath = (a, b) => path.normalize(a).toLowerCase() === path.normalize(b).toLowerCase();

function isTrustedSender(event, appPagePath) {
    // Messages RSM raises itself (REST API, Citadel relay) have no sender.
    if (!event?.sender) return true;
    try {
        const frame = event.senderFrame;
        return !!frame && !frame.parent && samePath(fileURLToPath(frame.url), appPagePath);
    } catch {
        return false;
    }
}

function guardIpc(ipcMain, appPagePath) {
    const guard = (channel, listener, refuse) => (event, ...args) => {
        if (isTrustedSender(event, appPagePath)) return listener(event, ...args);
        console.warn(`[RSM] Refused "${channel}" from a page that is not RSM's own`);
        return refuse();
    };
    const on = ipcMain.on.bind(ipcMain);
    const handle = ipcMain.handle.bind(ipcMain);
    ipcMain.on = (channel, listener) => on(channel, guard(channel, listener, () => undefined));
    ipcMain.handle = (channel, listener) => handle(channel, guard(channel, listener, () => { throw new Error('Refused'); }));
}

module.exports = { guardIpc };
