'use strict';

// Checks for a new Server Manager while it stays open; a server PC can run for weeks.
const SIX_HOURS = 6 * 60 * 60 * 1000;

function scheduleUpdateChecks(updater, every = SIX_HOURS) {
    // Once an update is found, later checks are quiet: they must not reset what
    // the update button shows, but a newer release is still announced.
    let found = false;
    let quiet = false;
    updater.on('update-available', () => { found = true; });
    updater.on('update-downloaded', () => { found = true; });
    updater.on('error', () => { if (!quiet) found = false; });
    const timer = setInterval(() => {
        quiet = found;
        updater.checkForUpdates()
            .catch(error => console.warn(`[RSM] Update check failed: ${error.message}`))
            .finally(() => { quiet = false; });
    }, every);
    return { timer, isQuiet: () => quiet };
}

// Quiet install (no wizard to click through), then start again. Windows still
// asks for permission if the app is not already running as administrator.
function installAndReopen(updater) {
    updater.quitAndInstall(true, true);
}

module.exports = { scheduleUpdateChecks, installAndReopen, SIX_HOURS };
