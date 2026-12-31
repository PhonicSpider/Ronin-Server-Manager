import { palworldList } from './player-parsers.js';
import { win, join } from './server-files.js';
import { setPalworldOptions, readPalworldOption } from './config-writers.js';

const SETTINGS = 'Pal\\Saved\\Config\\WindowsServer\\PalWorldSettings.ini';

export const palworld = {
    // Backups, updates and the portal's join details.
    // Uninstalling from Citadel needs one of these in the backup.
    worldFiles: /^Saves\//i,
    saveLocations: ({ rootWith }) => {
        const saved = win.join(rootWith('Pal'), 'Pal', 'Saved');
        return [['Saves', win.join(saved, 'SaveGames')], ['Settings', win.join(saved, 'Config')]];
    },
    portSettings: {
        game: { arg: 'port', path: ({ file }) => file('Settings') && `${file('Settings')}\\WindowsServer\\PalWorldSettings.ini`, set: (text, port) => setPalworldOptions(text, { PublicPort: port }) },
        query: { arg: 'queryport' },
        restapi: { path: ({ file }) => file('Settings') && `${file('Settings')}\\WindowsServer\\PalWorldSettings.ini`, set: (text, port) => setPalworldOptions(text, { RESTAPIPort: port }) },
    },
    connection: ({ arg, file, read }) => {
        const text = read(file('Settings') && join(file('Settings'), 'WindowsServer\\PalWorldSettings.ini'));
        const option = (name) => text.match(new RegExp(`[(,]${name}=(\\d+)`))?.[1] || '';
        return { players: arg('players') || option('ServerPlayerMaxNum'), ports: { game: arg('port') || option('PublicPort'), query: arg('queryport'), restapi: option('RESTAPIPort') } };
    },
    upkeep: {
        save: ['save'],
        announce: text => `announce ${text}`,
        ownBackups: 'Palworld keeps its own rolling backups (bIsUseBackupSaveData in its settings).',
    },

    nobodyOn: 'count',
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
        // Commands and the player count use the REST API: Pocketpair says RCON is
        // deprecated and will stop working (docs.palworldgame.com/api/rcon/).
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
    // The port Server Manager sends commands to (Launch Settings).
    adminPort: 'restapi',
    firewallPorts: [
        { id: 'game', label: 'Game Port', default: 8211, tcp: false, udp: true, description: 'Player connections' },
        { id: 'query', label: 'Query Port', default: 27015, tcp: false, udp: true, description: 'Community server browser (optional)' },
        { id: 'restapi', label: 'REST API Port', default: 8212, tcp: false, udp: false, description: 'REST API, used by RSM for player count and shutdown -- closed by default -- RSM reaches it over localhost; never expose it to the internet' },
    ],
    // The player list and what can be done to one player (player-roster.js).
    players: {
        via: 'palworld',
        parse: palworldList,
        actions: [
            { label: 'Kick', command: 'kick {id}' },
            { label: 'Ban', command: 'ban {id}', confirm: true },
        ],
    },
    quickActions: [
        { label: 'Server Info', command: 'info' },
        { label: 'List Players', command: 'players' },
        { label: 'Server Performance', command: 'metrics' },
        { label: 'Show Settings', command: 'settings' },
        { label: 'Save World', command: 'save' },
        { label: 'Send Message', command: 'announce <message>' },
        { label: 'Kick Player', command: 'kick <userid>' },
        { label: 'Ban Player', command: 'ban <userid>', confirm: true },
        { label: 'Unban Player', command: 'unban <userid>' },
        { label: 'Shutdown In 30 Seconds', command: 'shutdown 30 <message>', confirm: true },
        { label: 'Stop Now Without Saving', command: 'stop', confirm: true },
    ],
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
                args: `EpicApp=PalServer -port=${ports.game} -queryport=${ports.query}`,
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
        const apiPort  = parsePalOpt('RESTAPIPort')   || '8212';
        const apiPass  = parsePalOpt('AdminPassword') || '';
        const gamePort = parsePalOpt('PublicPort')    || '8211';
        return {
            args: `EpicApp=PalServer -port=${gamePort}`,
            apiPort,
            apiPass,
            logPath: '',
        };
    },
};
