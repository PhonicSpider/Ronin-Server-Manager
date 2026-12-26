import { win, join } from './server-files.js';
import { readPalworldOption, setPalworldOptions } from './config-writers.js';

const SETTINGS = 'Pal\\Saved\\Config\\WindowsServer\\PalWorldSettings.ini';

export const palworld = {
    // Backups, updates and the portal's join details.
    saveLocations: ({ rootWith }) => {
        const saved = win.join(rootWith('Pal'), 'Pal', 'Saved');
        return [['Saves', win.join(saved, 'SaveGames')], ['Settings', win.join(saved, 'Config')]];
    },
    connection: ({ arg, file, read }) => {
        const text = read(file('Settings') && join(file('Settings'), 'WindowsServer\\PalWorldSettings.ini'));
        const option = (name) => text.match(new RegExp(`[(,]${name}=(\\d+)`))?.[1] || '';
        return { players: arg('players') || option('ServerPlayerMaxNum'), ports: { game: arg('port') || option('PublicPort'), query: arg('queryport') } };
    },
    upkeep: {
        ownBackups: 'Palworld keeps its own rolling backups (bIsUseBackupSaveData in its settings).',
    },

    meta: {
        displayName: 'Palworld',
        icon: 'logos/palworldLogo.png',
    },
    forge: {
        appId: '2394010',
        relExe: 'PalServer.exe',
    },
    backend: {
        category: 'POWERSHELL_BRIDGE',
        // Palworld's RCON is officially deprecated and scheduled for removal
        // (per docs.palworldgame.com); Pocketpair's recommended replacement is
        // the REST API, which RSM uses directly for player-count (see the
        // dedicated 'palworld' branch in get-player-count in main.js) rather
        // than the generic RCON dispatch this field would otherwise drive.
        playerListCommand: null,
        // Not yet verified against a real log file -- add patterns here once
        // someone's actually run this server and seen what's noisy.
        logNoisePatterns: [],
        // How RSM asks this game to save and quit before closing the process.
        // REST: POST /v1/api/save then POST /v1/api/shutdown (short countdown + broadcast).
        gracefulStop: { transport: 'palworld-rest', commands: [], timeoutSeconds: 60 },
    },
    gameFiles: {
        configPath: 'Pal\\Saved\\Config\\WindowsServer',
        configs: [
            { label: 'PalWorldSettings.ini', file: 'PalWorldSettings.ini' },
        ],
    },
    label: 'SERVER EXECUTABLE (PalServer.exe)',
    blocks: {
        path: 'block',
        workingDir: 'block',
        args: 'block',
        // Palworld does not write a log file by default (confirmed -- no
        // Pal\Saved\Logs folder exists unless an external wrapper script
        // creates one). Left hidden rather than pointing at a path that will
        // never exist; see the Palworld doc page for the manual workaround.
        log: 'none',
        port: 'block',
        portPass: 'block',
    },
    defaults: {
        newName: 'e.g. Palworld - Pal Paradise',
        exePath: '...\\PalServer.exe',
        workingDir: 'C:\\Servers\\Palworld',
        customArgs: 'EpicApp=PalServer -port=8211',
        // REST API, not RCON -- RSM's player-count uses this port/password pair
        // against Palworld's REST API (default 8212), not the deprecated RCON
        // port (25575, still listed separately in Firewall Ports below).
        portId: 'REST API Port',
        portPass: 'Admin Password',
    },
    varInputs: {
        newName: 'placeholder',
        exePath: 'placeholder',
        workingDir: 'placeholder',
        customArgs: 'value',
        portId: 'placeholder',
        portPass: 'placeholder',
    },
    firewallPorts: [
        { id: 'game', label: 'Game Port', default: 8211, tcp: false, udp: true, description: 'Player connections' },
        { id: 'query', label: 'Query Port', default: 27015, tcp: false, udp: true, description: 'Community server browser (optional)' },
        { id: 'rcon', label: 'RCON Port', default: 25575, tcp: false, udp: false, description: 'Old remote control, off by default -- closed' },
        { id: 'restapi', label: 'REST API Port', default: 8212, tcp: false, udp: false, description: 'REST API, used by RSM for player count and shutdown -- closed by default -- RSM reaches it over localhost; never expose it to the internet' },
    ],
    quickActions: [],
    quickSetup: {
        fields: [
            { id: 'name', label: 'Server name', default: 'My Palworld Server' },
            { id: 'password', label: 'Join password (leave empty for none)', default: '', secret: true },
            { id: 'players', label: 'Max players', default: '32', min: 1, max: 32 },
        ],
        files: [SETTINGS, 'DefaultPalWorldSettings.ini'],
        read({ files }) {
            const ini = files[SETTINGS] || '';
            return {
                name: readPalworldOption(ini, 'ServerName'),
                password: readPalworldOption(ini, 'ServerPassword'),
                players: readPalworldOption(ini, 'ServerPlayerMaxNum'),
            };
        },
        ports({ files }) {
            const ini = files[SETTINGS] || '';
            return { game: readPalworldOption(ini, 'PublicPort'), restapi: readPalworldOption(ini, 'RESTAPIPort') };
        },
        build({ name, password, players }, { ports, files, newPassword }) {
            const existing = files[SETTINGS] || '';
            // Palworld leaves this file empty until someone fills it, so fall
            // back to the sample that ships with it, without its comment lines.
            const sample = (files['DefaultPalWorldSettings.ini'] || '').replace(/^;.*(\r?\n|$)/gm, '');
            const start = /^OptionSettings=\(/m.test(existing) ? existing : sample;
            const admin = readPalworldOption(start, 'AdminPassword') || newPassword();
            const content = setPalworldOptions(start, {
                ServerName: name,
                ServerPassword: password,
                ServerPlayerMaxNum: players,
                AdminPassword: admin,
                PublicPort: ports.game,
                RESTAPIEnabled: 'True',
                RESTAPIPort: ports.restapi,
            }, ['ServerName', 'ServerPassword', 'AdminPassword']);
            if (content === null) {
                throw new Error('DefaultPalWorldSettings.ini is missing from the server folder. Download the server again.');
            }
            return {
                args: `EpicApp=PalServer -port=${ports.game} -queryport=${ports.query} -RCONPort=${ports.rcon || 25575}`,
                apiPort: String(ports.restapi),
                apiPass: admin,
                writes: [{ relPath: SETTINGS, content }],
            };
        },
        readyText: null,
        adminPassword: true,
        joinHelp: (address, port, password) => [
            'Start Palworld and choose Join Multiplayer Game.',
            `Type ${address}:${port} in the box at the bottom and press Connect.`,
            ...(password ? [`Password: ${password}`] : []),
        ],
    },
    parseForRsm(fileContentsMap) {
        const content = fileContentsMap['PalWorldSettings.ini'] || '';
        function parsePalOpt(key) {
            const match = content.match(new RegExp(`${key}=(?:"([^"]*?)"|([^,)]+))`));
            if (!match) return null;
            return (match[1] !== undefined ? match[1] : match[2] || '').trim();
        }
        // RSM reads the REST API port/password, not RCON's -- see the comments
        // on backend.playerListCommand and defaults.portId above.
        const apiPort  = parsePalOpt('RESTAPIPort')   || '8212';
        const apiPass  = parsePalOpt('AdminPassword') || '';
        const gamePort = parsePalOpt('PublicPort')    || '8211';
        return {
            args: `EpicApp=PalServer -port=${gamePort} -RCONPort=25575`,
            apiPort,
            apiPass,
            logPath: '',
        };
    },
};
