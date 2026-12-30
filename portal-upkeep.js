'use strict';

// Citadel's Upkeep controls: schedules, backups, restore and update. Reading is
// always allowed; changing anything needs the switch on this PC.

const OFF_MESSAGE = 'Restoring, updating and changing schedules from Citadel is turned off on this computer.';
const LISTED_BACKUPS = 50;

function checkedSettings(given) {
    const { backupEveryHours, keep, restartAt, startAfterBoot } = given || {};
    const whole = (value, lowest, highest) => Number.isInteger(value) && value >= lowest && value <= highest;
    if (!whole(backupEveryHours, 0, 168)) throw new Error('Hours between backups must be a whole number from 0 to 168.');
    if (!whole(keep, 1, 100)) throw new Error('The number of backups kept must be from 1 to 100.');
    if (restartAt !== '' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(restartAt)) throw new Error('The restart time must look like 04:30, or be empty.');
    if (typeof startAfterBoot !== 'boolean') throw new Error('Start after reboot must be on or off.');
    return { backupEveryHours, keep, restartAt, startAfterBoot };
}

// clean(serverId, text) removes passwords and paths.
function createPortalUpkeep({ isAllowed, findServer, describe, save, restore, update, clean }) {
    const actions = {
        'upkeep-get': async (server) => {
            const found = await describe(server.id);
            const text = value => (value ? clean(server.id, value) : value || null);
            return {
                settings: found.settings,
                backups: found.backups.slice(0, LISTED_BACKUPS)
                    .map(({ name, created, reason, bytes }) => ({ name, created, reason, sizeBytes: bytes || 0 })),
                canUpdate: !found.updateProblem,
                updateProblem: text(found.updateProblem) || '',
                busy: found.busy || null,
                failure: text(found.failure),
            };
        },

        'upkeep-save': async (server, { settings }) => ({ settings: (await save(server.id, checkedSettings(settings))).settings }),

        'upkeep-restore': async (server, { backup }) => {
            const { backups } = await describe(server.id);
            if (!backups.some(entry => entry.name === backup)) throw new Error('That backup is not one of this server\'s backups.');
            if (server.status !== 'Offline') throw new Error(`Stop "${server.name}" first, then restore.`);
            await restore(server.id, backup);
            return { restored: true };
        },

        'upkeep-update': async (server) => {
            const { updateProblem, busy } = await describe(server.id);
            if (updateProblem) throw new Error(clean(server.id, updateProblem));
            if (busy) throw new Error(`"${server.name}" is busy ${busy}. Try again when that has finished.`);
            // It can take a long time: the result is reported in server-events.
            update(server.id).catch(error => console.warn(`[RSM] Update asked for by Citadel failed: ${error.message}`));
            return { started: true };
        },
    };

    async function handle(type, message) {
        if (!Object.hasOwn(actions, type)) throw new Error('Unknown request.');
        if (type !== 'upkeep-get' && !await isAllowed()) throw Object.assign(new Error(OFF_MESSAGE), { reason: 'switch_off' });
        const server = findServer(message.serverId);
        if (!server) throw new Error('Server not found');
        try { return await actions[type](server, message); }
        catch (error) { throw new Error(clean(server.id, error.message)); }
    }

    return { handle };
}

module.exports = { createPortalUpkeep, OFF_MESSAGE };
