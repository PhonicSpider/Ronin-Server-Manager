// Quick setup for the two ARK games. The name and join password live in
// GameUserSettings.ini (spaces are safe there); the rest is on the start line.
import { win, line, join } from './server-files.js';
import { setLine, readIni, setIni } from './config-writers.js';

const INI = 'ShooterGame\\Saved\\Config\\WindowsServer\\GameUserSettings.ini';
const SAVES = 'ShooterGame\\Saved\\SavedArks';

// Map names with a save: a folder each (Ascended) or a .ark file each (Evolved).
// Dated backups, player files and mod id folders are not maps.
const savedMaps = (lists) => (lists[SAVES] || [])
    .map(name => name.replace(/\.ark$/i, ''))
    .filter(name => /^\w+$/.test(name) && !/^\d+$/.test(name));
const unlisted = (saves, maps) => saves.filter(name => !maps.some(([id]) => id === name));

// options: title, maps [[id, label]], players, start(mapAndOptions, ports, players)
export function arkQuickSetup({ title, maps, players, start }) {
    return {
        fields: [
            { id: 'name', label: 'Server name', default: `My ${title} Server` },
            { id: 'password', label: 'Join password (leave empty for none)', default: '', secret: true, forbid: /[\s?]/, forbidText: 'a space or a question mark' },
            { id: 'players', label: 'Max players', default: players, min: 1, max: 127 },
            {
                id: 'map', label: 'Map', type: 'select', default: maps[0][0], options: maps.map(([value, label]) => ({ value, label })),
                forbid: /\W/, forbidText: 'spaces or symbols',
                // A save on a mod map or a newer map stays on the list.
                found: ({ lists }) => unlisted(savedMaps(lists), maps).map(name => ({ value: name, label: `Keep ${name}` })),
            },
        ],
        files: [INI],
        lists: [SAVES],
        // An existing server starts on a map it already has a save for.
        read({ files, lists }) {
            const content = files[INI] || '';
            const saves = savedMaps(lists);
            return {
                name: readIni(content, 'SessionSettings', 'SessionName'),
                password: readIni(content, 'ServerSettings', 'ServerPassword'),
                map: maps.map(([id]) => id).find(id => saves.includes(id)) ?? unlisted(saves, maps)[0] ?? null,
                players: readIni(content, '/Script/Engine.GameSession', 'MaxPlayers'),
            };
        },
        ports({ files }) {
            const content = files[INI] || '';
            const game = Number(readIni(content, 'SessionSettings', 'Port')) || undefined;
            return {
                game, peer: game && game + 1,
                query: Number(readIni(content, 'SessionSettings', 'QueryPort')) || undefined,
                rcon: Number(readIni(content, 'ServerSettings', 'RCONPort')) || undefined,
            };
        },
        build({ name, password, players: count, map }, { installDir, ports, files, newPassword }) {
            const existing = files[INI] || '';
            // One already in the file is used by the game from there. It is left off
            // the start line, where a space or question mark would break it.
            const kept = readIni(existing, 'ServerSettings', 'ServerAdminPassword');
            const admin = kept || newPassword();
            const onLine = kept ? '' : `?ServerAdminPassword=${admin}`;
            let content = setIni(existing, 'SessionSettings', 'SessionName', name);
            content = setIni(content, 'ServerSettings', 'ServerPassword', password);
            return {
                args: start(`${map}?listen?RCONEnabled=True?RCONPort=${ports.rcon}${onLine}`, ports, count),
                apiPort: String(ports.rcon),
                apiPass: admin,
                logPath: `${installDir}\\ShooterGame\\Saved\\Logs\\ShooterGame.log`,
                writes: [{ relPath: INI, content }],
            };
        },
        // Survival Ascended says the first, Survival Evolved the second.
        readyText: /advertising for join|has successfully started!/,
        adminPassword: true,
        joinHelp: (address, port, password) => [
            `Start ${title} and wait at the main menu.`,
            'Press the ~ key to open the console (the Tab key in some versions).',
            `Type open ${address}:${port}${password ? `?${password}` : ''} and press Enter.`,
        ],
    };
}

// Both games keep worlds and settings the same way.
export function arkSaveLocations({ arg, rootWith }) {
    const saved = win.join(rootWith('ShooterGame'), 'ShooterGame', 'Saved');
    const other = arg('AltSaveDirectoryName');
    return [['Worlds', win.join(saved, other || 'SavedArks')], ['Settings', win.join(saved, 'Config')]];
}

// Where each port lives, for "write this port into the game's settings".
const arkSettings = ({ file }) => file('Settings') && `${file('Settings')}\\WindowsServer\\GameUserSettings.ini`;
const arkPort = (arg, key) => ({ arg, path: arkSettings, set: (text, port) => setLine(text, key, port) });
export const arkPortSettings = { game: arkPort('Port', 'Port'), query: arkPort('QueryPort', 'QueryPort'), rcon: arkPort('RCONPort', 'RCONPort') };

export function arkConnection({ args, arg, file, read }) {
    const folder = file('Settings');
    const text = folder ? read(join(folder, 'WindowsServer\\GameUserSettings.ini')) : '';
    const map = String(args || '').trim().split(/[?\s]/)[0];
    const game = Number(arg('Port') || line(text, 'Port'));
    return {
        world: /^[-+]/.test(map) ? '' : map,
        players: arg('WinLiveMaxPlayers') || arg('MaxPlayers') || line(text, 'MaxPlayers'),
        ports: { ...(game ? { game, peer: game + 1 } : {}), query: arg('QueryPort') || line(text, 'QueryPort'), rcon: arg('RCONPort') || line(text, 'RCONPort') },
    };
}
