'use strict';

// Citadel's Upkeep controls: schedules, countdowns, backups, restore and update.
// Reading is always allowed. Changing anything needs the switch on this PC, except
// what the Restart button could already do: a restart countdown, and cancelling.

const { checkedSchedules, isTyped, MOST_SCHEDULES } = require('./schedules');
const { checkedChoice } = require('./auto-update');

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

// Beside the settings, never inside them: Citadel reads the settings strictly.
const automaticFields = ({ autoUpdate, autoUpdateChoices }) => (autoUpdate
    ? { autoUpdate: autoUpdate.mode, autoUpdateMinutes: autoUpdate.minutes, ...(autoUpdateChoices && { autoUpdateChoices }) }
    : {});

// Messages and commands are made on this PC only: Citadel is not told about them.
const forCitadel = schedules => schedules?.filter(one => !isTyped(one));

// clean(serverId, text) removes passwords and paths.
function createPortalUpkeep({ isAllowed, findServer, describe, save, restore, update, clean, countdowns, clock }) {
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
                schedules: forCitadel(found.schedules),
                countdown: found.countdown,
                clock: clock?.(),
                canMessage: found.canMessage,
                ...automaticFields(found),
            };
        },

        // All are checked before any is saved. What is left out stays as it was.
        'upkeep-save': async (server, { settings, schedules, autoUpdate, autoUpdateMinutes }) => {
            const checked = checkedSettings(settings);
            let list;
            if (schedules !== undefined) {
                if (Array.isArray(schedules) && schedules.some(isTyped)) {
                    throw new Error('Messages and commands can only be made in Server Manager.');
                }
                // Citadel sends its whole list, so the ones it cannot see are put back.
                const theirs = checkedSchedules(schedules);
                const ours = (await describe(server.id)).schedules?.filter(isTyped) || [];
                if (ours.length && theirs.length + ours.length > MOST_SCHEDULES) {
                    throw new Error(`A server can have up to ${MOST_SCHEDULES} schedules, and the ${ours.length} messages and commands made in Server Manager count too.`);
                }
                list = [...theirs, ...ours];
            }
            const saved = await save(server.id, checked, list,
                autoUpdate === undefined ? undefined : checkedChoice(autoUpdate, autoUpdateMinutes));
            return { settings: saved.settings, ...(saved.schedules && { schedules: forCitadel(saved.schedules) }), ...automaticFields(saved) };
        },

        'countdown-start': async (server, { what, minutes, at, warnings }) => {
            if (what === 'update') {
                const { updateProblem } = await describe(server.id);
                if (updateProblem) throw new Error(updateProblem);
            }
            return { countdown: await countdowns.start(server.id, { what, minutes, at, warnings, startedBy: 'citadel' }) };
        },

        'countdown-delay': async (server, { minutes }) => ({ countdown: await countdowns.delay(server.id, minutes) }),

        'countdown-cancel': async (server) => {
            await countdowns.cancel(server.id);
            return { cancelled: true };
        },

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

    function needsSwitch(type, message) {
        if (type === 'upkeep-get' || type === 'countdown-cancel') return false;
        if (type === 'countdown-start') return message.what !== 'restart';
        if (type === 'countdown-delay') return countdowns.current(message.serverId)?.what === 'update';
        return true;
    }

    async function handle(type, message) {
        if (!Object.hasOwn(actions, type)) throw new Error('Unknown request.');
        if (needsSwitch(type, message) && !await isAllowed()) throw Object.assign(new Error(OFF_MESSAGE), { reason: 'switch_off' });
        const server = findServer(message.serverId);
        if (!server) throw new Error('Server not found');
        try { return await actions[type](server, message); }
        catch (error) { throw Object.assign(new Error(clean(server.id, error.message)), { reason: error.reason }); }
    }

    return { handle };
}

module.exports = { createPortalUpkeep, OFF_MESSAGE };
