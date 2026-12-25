// Quick setup for the two ARK games. The name and join password live in
// GameUserSettings.ini (spaces are safe there); the rest is on the start line.
import { readIni, setIni } from './config-writers.js';

const INI = 'ShooterGame\\Saved\\Config\\WindowsServer\\GameUserSettings.ini';
const SAVES = 'ShooterGame\\Saved\\SavedArks';

// options: title, maps [[id, label]], players, start(mapAndOptions, ports, players)
export function arkQuickSetup({ title, maps, players, start }) {
    return {
        fields: [
            { id: 'name', label: 'Server name', default: `My ${title} Server` },
            { id: 'password', label: 'Join password (leave empty for none)', default: '', secret: true, forbid: /[\s?]/, forbidText: 'a space or a question mark' },
            { id: 'players', label: 'Max players', default: players, min: 1, max: 127 },
            { id: 'map', label: 'Map', type: 'select', default: maps[0][0], options: maps.map(([value, label]) => ({ value, label })) },
        ],
        files: [INI],
        lists: [SAVES],
        // An existing server starts on a map it already has a save for.
        read({ files, lists }) {
            const content = files[INI] || '';
            const saves = (lists[SAVES] || []).map(name => name.replace(/\.ark$/i, ''));
            return {
                name: readIni(content, 'SessionSettings', 'SessionName'),
                password: readIni(content, 'ServerSettings', 'ServerPassword'),
                map: maps.map(([id]) => id).find(id => saves.includes(id)) ?? null,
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
            const admin = readIni(existing, 'ServerSettings', 'ServerAdminPassword') || newPassword();
            let content = setIni(existing, 'SessionSettings', 'SessionName', name);
            content = setIni(content, 'ServerSettings', 'ServerPassword', password);
            return {
                args: start(`${map}?listen?RCONEnabled=True?RCONPort=${ports.rcon}?ServerAdminPassword=${admin}`, ports, count),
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
