'use strict';

// Checks for a new Server Manager while it stays open; a server PC can run for weeks.
const SIX_HOURS = 6 * 60 * 60 * 1000;

function scheduleUpdateChecks(updater, every = SIX_HOURS) {
    let found = false; // another check would reset what the update button shows
    updater.on('update-available', () => { found = true; });
    updater.on('update-downloaded', () => { found = true; });
    updater.on('error', () => { found = false; });
    return setInterval(() => {
        if (found) return;
        updater.checkForUpdates().catch(error => console.warn(`[RSM] Update check failed: ${error.message}`));
    }, every);
}

// Quiet install (no wizard to click through), then start again. Windows still
// asks for permission if the app is not already running as administrator.
function installAndReopen(updater) {
    updater.quitAndInstall(true, true);
}

module.exports = { scheduleUpdateChecks, installAndReopen, SIX_HOURS };
