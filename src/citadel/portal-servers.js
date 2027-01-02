'use strict';

// Adding and removing servers for Citadel (off unless this PC allows it) and
// removing them for this window.
// The portal names a game, a server and answers to the setup form; folders,
// programs and start lines are always chosen here.

const fs = require('fs');
const path = require('path');

const INSTALL_OFF = 'Installing servers from Citadel is turned off on this computer.';
const REMOVE_OFF = 'Removing servers from Citadel is turned off on this computer.';
const MAX_NAME = 64;
const MAX_ANSWER = 256;

const isSecret = field => field.secret || field.generate || /pass|token/i.test(field.id);
const key = folder => path.resolve(folder).toLowerCase();
// True when `inner` is `outer` or anything under it.
const within = (inner, outer) => `${key(inner)}${path.sep}`.startsWith(`${key(outer).replace(/[\\/]+$/, '')}${path.sep}`);

function createPortalServers({
    isAllowed, loadGames, rules, contextFor, newPassword, servers, installRoot, backupFolder,
    install, setup, start, isBusy, backup, worldFiles, removeRules, drop,
}) {
    let job = null;
    const removing = new Set();
    const running = () => Boolean(job) && (job.phase === 'download' || job.phase === 'setup');

    async function gameFor(slug) {
        const games = await loadGames();
        if (typeof slug !== 'string' || !Object.hasOwn(games, slug)) throw new Error('That game cannot be installed from here.');
        return games[slug];
    }

    async function describe({ game: slug }) {
        const game = await gameFor(slug);
        const { describeFields, currentValues } = await rules();
        const context = contextFor(game);
        const fields = describeFields(game, context);
        const values = currentValues(game, context);
        for (const field of fields) if (isSecret(field)) values[field.id] = '';
        return { fields: JSON.parse(JSON.stringify(fields)), defaults: values };
    }

    // Only the form's own questions are taken, as short strings.
    function cleanAnswers(fields, given) {
        const answers = {};
        for (const field of fields) {
            const value = given && Object.hasOwn(given, field.id) ? given[field.id] : '';
            if (typeof value !== 'string') throw new Error(`${field.label} is not a valid answer.`);
            if (value.length > MAX_ANSWER) throw new Error(`${field.label} is too long.`);
            answers[field.id] = value;
            if (field.generate && !value.trim()) answers[field.id] = newPassword();
        }
        return answers;
    }

    async function startInstall({ game: slug, name, answers: given }) {
        if (running()) throw new Error(`"${job.name}" is still being installed. Try again when it has finished.`);
        const game = await gameFor(slug);
        const { describeFields, validate, serverNameFor } = await rules();
        const answers = cleanAnswers(describeFields(game, contextFor(game)), given);
        const errors = validate(game, answers);
        if (errors.length) throw new Error(errors.join(' '));
        const serverName = String(serverNameFor(game, answers, typeof name === 'string' ? name : '')).trim();
        if (!serverName) throw new Error('The server needs a name.');
        if (serverName.length > MAX_NAME || /[\u0000-\u001F]/.test(serverName)) throw new Error(`The name can be at most ${MAX_NAME} ordinary characters.`);
        if (servers().some(server => String(server.name).toLowerCase() === serverName.toLowerCase())) {
            throw new Error(`A server named "${serverName}" already exists. Pick another name.`);
        }
        if (running()) throw new Error('Another server is still being installed.');

        job = { id: `${Date.now()}`, game: slug, name: serverName, phase: 'download', percent: null, message: 'Downloading the server files.', ports: {}, firewall: null };
        const current = job;
        runInstall(current, answers).catch((error) => {
            Object.assign(current, { phase: 'failed', percent: null, message: error.message });
        });
        return { job: { ...current } };
    }

    async function runInstall(current, answers) {
        const downloaded = await install({
            slug: current.game, name: current.name,
            onProgress: (percent) => { current.percent = Number.isFinite(percent) ? Math.round(percent) : null; },
        });
        if (!downloaded.success) throw new Error(downloaded.error);
        Object.assign(current, { phase: 'setup', percent: null, message: 'Writing the settings.' });
        const made = await setup({ gameSlug: current.game, installDir: downloaded.installDir, serverName: current.name, answers, mode: 'install' });
        if (!made.success) throw new Error(made.error);
        current.ports = made.ports;
        current.firewall = { success: made.firewall?.success === true, error: made.firewall?.error || null };
        let message = 'The server is installed and starting.';
        // Installed either way: a failed first start is something to fix, not to undo.
        try { await start(made.entry.id); }
        catch (error) { message = `Installed, but it did not start: ${error.message}`; }
        Object.assign(current, { phase: 'done', message });
    }

    // Why this server's folder must not be deleted, or the folder itself.
    function deletableFolder(server) {
        const folder = server.installedFolder;
        const keep = 'so it will not delete it. Remove the server without uninstalling, or delete the folder yourself.';
        if (!folder) throw new Error(`Server Manager did not create this server's folder, ${keep}`);
        const root = path.resolve(installRoot());
        if (!within(folder, root) || key(folder) === key(root)) throw new Error(`This server's folder is not inside Server Manager's install folder, ${keep}`);
        const backups = backupFolder();
        if (within(backups, folder) || within(folder, backups)) throw new Error(`This server's folder holds backups, ${keep}`);
        // A link anywhere on the way would delete somewhere else.
        if (fs.existsSync(folder) && key(fs.realpathSync(folder)) !== key(path.join(fs.realpathSync(root), path.relative(root, folder)))) {
            throw new Error(`This server's folder is a link to somewhere else, ${keep}`);
        }
        const uses = other => [other.workingDir, other.path, other.logPath, other.installedFolder].filter(Boolean).some(used => within(used, folder))
            || (other.installedFolder && within(folder, other.installedFolder))
            || String(other.args || '').toLowerCase().includes(`${key(folder)}${path.sep}`);
        const other = servers().find(candidate => candidate.id !== server.id && uses(candidate));
        if (other) throw new Error(`"${other.name}" also uses this folder, ${keep}`);
        return path.resolve(folder);
    }

    async function remove({ serverId, deleteFiles }) {
        const find = () => servers().find(candidate => candidate.id === serverId);
        const server = find();
        if (!server) throw new Error('Server not found');
        const stopped = () => find() === server && server.status === 'Offline' && !isBusy(server.id);
        if (!stopped()) throw new Error(`Stop "${server.name}" first, and let any backup or update finish.`);
        if (removing.has(serverId)) throw new Error(`"${server.name}" is already being removed.`);
        removing.add(serverId);
        try {
            let backupName = null;
            let filesDeleted = false;
            if (deleteFiles === true) {
                const folder = deletableFolder(server);
                let made;
                try { made = await backup(server); }
                catch (error) { throw new Error(`The world could not be backed up. Nothing was deleted. ${error.message}`); }
                if (made.skipped.length) throw new Error('Some world files could not be read, so the backup is not complete. Nothing was deleted.');
                // Settings alone must not pass for a backed-up world. Folders the
                // owner chose for backups are taken as they are.
                const world = await worldFiles(server);
                if (world && !server.backupPaths?.length && !made.files.some(name => world.test(name))) {
                    throw new Error('No world was found in the backup. Nothing was deleted. Remove the server without uninstalling to keep its files.');
                }
                backupName = made.name;
                // The backup took a while: the server may have been started since.
                if (!stopped()) throw new Error(`"${server.name}" was started again. Nothing was deleted.`);
                if (fs.existsSync(folder)) {
                    // Windows refuses to rename a folder that is in use, so nothing is half deleted.
                    const doomed = `${folder}.rsm-removing`;
                    try { fs.renameSync(folder, doomed); }
                    catch { throw new Error('A program still has this folder open. Nothing was deleted.'); }
                    fs.rmSync(doomed, { recursive: true, force: true });
                }
                filesDeleted = true;
            }
            const { name } = server;
            drop(server);
            // Rules are found by name, so another server of the same name keeps them.
            if (!servers().some(other => other.name.toLowerCase() === name.toLowerCase())) await removeRules(name);
            return { removed: true, filesDeleted, backup: backupName };
        } finally {
            removing.delete(serverId);
        }
    }

    const installs = {
        'install-games': async () => ({
            games: Object.entries(await loadGames()).map(([slug, game]) => ({ slug, name: game.meta.displayName }))
                .sort((first, second) => first.name.localeCompare(second.name)),
            job: job && { ...job },
        }),
        'install-describe': describe,
        'install-start': startInstall,
        'install-status': async () => ({ job: job && { ...job } }),
    };

    async function handle(type, message) {
        const action = type === 'server-remove' ? remove : installs[type];
        if (!action) throw new Error('Unknown request.');
        if (!await isAllowed()) throw Object.assign(new Error(type === 'server-remove' ? REMOVE_OFF : INSTALL_OFF), { reason: 'switch_off' });
        return action(message);
    }

    // `remove` is for this window, which needs no permission from itself.
    return { handle, remove };
}

module.exports = { createPortalServers, INSTALL_OFF, REMOVE_OFF };
