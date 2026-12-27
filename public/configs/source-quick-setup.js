// Quick setup for the Source engine games, which share server.cfg and RCON.
import {  } from './server-files.js';
import { readCfg, setCfg } from './config-writers.js';

// options: cfg (path of server.cfg), maps [[id, label]], players, maxPlayers,
// start(port, players) -> the start-up line up to the map, console (how to open it).
// Leave out `players` when the game mode decides it; `token: false` hides the Steam token box.
export function sourceQuickSetup({ title, cfg, log, maps, players, maxPlayers, token: asksToken = true, start, console }) {
    return {
        fields: [
            { id: 'name', label: 'Server name', default: `My ${title} Server` },
            { id: 'password', label: 'Join password (leave empty for none)', default: '', secret: true },
            ...(players ? [{ id: 'players', label: 'Max players', default: players, min: 2, max: maxPlayers }] : []),
            { id: 'map', label: 'Map', type: 'select', default: maps[0][0], options: maps.map(([value, label]) => ({ value, label })) },
            ...(asksToken ? [{
                id: 'token', label: 'Steam server token (only for friends outside your home)', default: '',
                forbid: /[^A-Za-z0-9]/, forbidText: 'anything but letters and numbers',
                note: 'Steam gives this out for free. Sign in on the Steam page, make a token and paste it here.',
                link: { page: 'steamtoken', text: 'Get a token' },
            }] : []),
        ],
        files: [cfg],
        read({ files }) {
            const content = files[cfg] || '';
            return { name: readCfg(content, 'hostname'), password: readCfg(content, 'sv_password') };
        },
        build({ name, password, players: count, map, token }, { installDir, ports, files, newPassword }) {
            const existing = files[cfg] || '';
            const rcon = readCfg(existing, 'rcon_password') || newPassword();
            let content = setCfg(existing, 'hostname', name);
            content = setCfg(content, 'sv_password', password);
            content = setCfg(content, 'rcon_password', rcon);
            const account = token ? `+sv_setsteamaccount ${token} ` : '';
            return {
                args: `${start(ports.game, count)} ${account}+map ${map}`,
                // RCON answers on the game port.
                apiPort: String(ports.game),
                apiPass: rcon,
                logPath: `${installDir}\\${log}`,
                writes: [{ relPath: cfg, content }],
            };
        },
        readyText: null,
        adminPassword: true,
        joinHelp: (address, port, password) => [
            `Start ${title} and ${console}`,
            ...(password ? [`Type password ${password} and press Enter.`] : []),
            `Type connect ${address}:${port} and press Enter.`,
        ],
    };
}

// The game port doubles as the remote console port.
export const sourcePortSettings = { game: { arg: 'port' }, rcon: { arg: 'port' } };

export function sourceConnection({ arg }) {
    return { world: arg('map'), players: arg('maxplayers'), ports: { game: arg('port'), rcon: arg('port') } };
}
