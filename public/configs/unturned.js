import { win } from './server-files.js';
// Unturned dedicated server.
// https://docs.smartlydressedgames.com/en/stable/servers/server-hosting.html
// It has no remote console and ignores typed input from another program, so
// RSM can start it, stop it and show its log.

// RSM keeps its own server folder, so other servers in the same install are left alone.
const ID = 'RSM';
const COMMANDS = `Servers\\${ID}\\Server\\Commands.dat`;

// Commands.dat is one "Key value" per line.
const line = (key) => new RegExp(`^${key}[ \\t]+([^\\r\\n]*)(\\r?\\n|$)`, 'im');
const read = (content, key) => content.match(line(key))?.[1].trim() ?? null;
function set(content, key, value) {
    if (!value) return content.replace(line(key), '');
    if (line(key).test(content)) return content.replace(line(key), (_all, _old, end) => `${key} ${value}${end}`);
    const eol = content.includes('\r\n') ? '\r\n' : '\n';
    const gap = !content || content.endsWith('\n') ? '' : eol;
    return `${content}${gap}${key} ${value}${eol}`;
}

import { jsonList, STEAM } from './mod-stores.js';

export const unturned = {
    // Backups, updates and the portal's join details.
    // Uninstalling from Citadel needs one of these in the backup.
    worldFiles: /\/(Level|Players)\//i,
    saveLocations: ({ args, root }) => {
        const id = String(args || '').match(/\+(?:InternetServer|LanServer)\/(\S+)/i)?.[1];
        return [['Server', win.join(root, 'Servers', ...(id ? [id] : []))]];
    },

    meta: {
        displayName: 'Unturned',
        icon: 'logos/unturnedLogo.png',
    },
    forge: {
        appId: '1110390',
        relExe: 'Unturned.exe',
    },
    backend: {
        category: 'POWERSHELL_BRIDGE',
        playerListCommand: null,
        logNoisePatterns: [],
        gracefulStop: { transport: 'ctrl-c', timeoutSeconds: 60 },
    },
    gameFiles: {
        configPath: `Servers\\${ID}\\Server`,
        configs: [{ label: 'Commands.dat', file: 'Commands.dat' }],
    },
    label: 'SERVER EXECUTABLE (Unturned.exe)',
    blocks: { path: 'block', workingDir: 'block', args: 'block', log: 'block', port: 'none', portPass: 'none' },
    defaults: {
        newName: 'e.g. Unturned - PEI',
        exePath: '...\\Unturned.exe',
        workingDir: 'C:\\Servers\\Unturned',
        customArgs: `-batchmode -nographics -logfile "logs\\unity.log" +InternetServer/${ID}`,
        logPath: `...\\Logs\\Server_${ID}.log`,
    },
    varInputs: { newName: 'placeholder', exePath: 'placeholder', workingDir: 'placeholder', customArgs: 'value', logPath: 'placeholder' },
    firewallPorts: [
        { id: 'game', label: 'Game Port', default: 27015, tcp: false, udp: true, description: 'Server list queries' },
        { id: 'gameb', label: 'Game Port + 1', default: 27016, tcp: false, udp: true, description: 'Player connections' },
    ],
    quickActions: [],
    quickSetup: {
        fields: [
            { id: 'name', label: 'Server name', default: 'My Unturned Server' },
            { id: 'password', label: 'Join password (leave empty for none)', default: '', secret: true },
            { id: 'players', label: 'Max players', default: '16', min: 2, max: 48 },
            { id: 'map', label: 'Map', type: 'select', default: 'PEI', options: ['PEI', 'Washington', 'Yukon', 'Russia', 'Germany'].map(value => ({ value, label: value })) },
        ],
        // An install that already has a server keeps its saves under another name.
        installOnly: true,
        files: [COMMANDS],
        read({ files }) {
            const content = files[COMMANDS] || '';
            return { name: read(content, 'Name'), password: read(content, 'Password'), players: read(content, 'MaxPlayers'), map: read(content, 'Map') };
        },
        build({ name, password, players, map }, { installDir, ports, files }) {
            let content = files[COMMANDS] || '';
            for (const [key, value] of [['Name', name], ['Map', map], ['MaxPlayers', players], ['Port', ports.game], ['Password', password]]) {
                content = set(content, key, value);
            }
            return {
                args: `-batchmode -nographics -logfile "logs\\unity.log" +InternetServer/${ID}`,
                logPath: `${installDir}\\Logs\\Server_${ID}.log`,
                writes: [{ relPath: COMMANDS, content }],
            };
        },
        readyText: /Loading level: 100%/,
        adminPassword: false,
        joinHelp: (address, port, password) => [
            'Start Unturned, choose Play, then Connect.',
            `Type ${address} as the address and ${port} as the port.`,
            ...(password ? [`Password: ${password}`] : []),
        ],
    },
    parseForRsm(_files, { installDir }) {
        return { args: '', apiPort: '', apiPass: '', logPath: installDir ? `${installDir}\\Logs\\Server_${ID}.log` : '' };
    },
    // Mods: Workshop IDs in the server's WorkshopDownloadConfig.json.
    mods: jsonList(STEAM, {
        at: 'File_IDs',
        toEntry: Number,
        fromEntry: id => ({ id }),
        file: server => {
            const id = String(server.args || '').match(/\+(?:InternetServer|LanServer)\/([^\s"/\\]+)/i)?.[1];
            return id && win.join(server.workingDir, 'Servers', id, 'WorkshopDownloadConfig.json');
        },
    }),
};
