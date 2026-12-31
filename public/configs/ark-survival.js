import { arkList, arkNobody } from './player-parsers.js';
import { arkQuickSetup, arkSaveLocations, arkConnection, arkPortSettings } from './ark-quick-setup.js';

export const ark = {
    // Backups, updates and the portal's join details.
    // Uninstalling from Citadel needs one of these in the backup.
    worldFiles: /^Worlds\//i,
    saveLocations: arkSaveLocations,
    portSettings: arkPortSettings,
    connection: arkConnection,
    upkeep: {
        save: ['SaveWorld'],
        announce: text => `ServerChat ${text}`,
    },

    nobodyOn: arkNobody,
    meta: {
        displayName: 'ARK: Survival Evolved',
        icon: 'logos/arksLogo.png',
    },
    forge: {
        appId: '376030',
        relExe: 'ShooterGame\\Binaries\\Win64\\ShooterGameServer.exe',
    },
    backend: {
        category: 'POWERSHELL_BRIDGE',
        playerListCommand: 'ListPlayers',
        // Not yet verified against a real log file -- add patterns here once
        // someone's actually run this server and seen what's noisy.
        logNoisePatterns: [],
        // How RSM asks this game to save and quit before closing the process.
        // SaveWorld first, then DoExit (cleanly stops the server).
        gracefulStop: { transport: 'rcon', commands: ['SaveWorld', 'DoExit'], timeoutSeconds: 60 },
    },
    // RCON settings that travel on the start-up line (see rcon-args.js).
    rconArgs: { pass: { flag: 'ServerAdminPassword=' }, port: { flag: 'RCONPort=' } },
    gameFiles: {
        configPath: 'ShooterGame\\Saved\\Config\\WindowsServer',
        configs: [
            { label: 'Game User Settings', file: 'GameUserSettings.ini' },
            { label: 'Game Settings',      file: 'Game.ini' },
        ],
    },
    label: 'ARK SERVER EXECUTABLE (ShooterGameServer.exe)',
    blocks: {
        path: 'block',
        workingDir: 'block',
        log: 'block',
        port: 'block',
        portPass: 'block',
        args: 'block',
    },
    defaults: {
        newName: 'e.g. Ark - Island Survival',
        exePath: 'C:\\Servers\\Ark\\ShooterGame\\Binaries\\Win64\\ShooterGameServer.exe',
        workingDir: 'C:\\Servers\\Ark\\ShooterGame',
        customArgs: 'TheIsland?listen?SessionName=RoninServer -RCONEnabled -RCONPort=27020 -ServerAdminPassword= -NoBattlEye -servergamelog -forcelogflush',
        logPath: 'C:\\Path\\To\\ShooterGame\\Saved\\Logs\\ShooterGame.log',
        portId: 'RCON Port',
        portPass: 'RCON Password',
    },
    varInputs: {
        newName: 'placeholder',
        exePath: 'placeholder',
        workingDir: 'placeholder',
        customArgs: 'value',
        logPath: 'placeholder',
        portId: 'placeholder',
        portPass: 'placeholder',
    },
    // The port Server Manager sends commands to (Launch Settings).
    adminPort: 'rcon',
    firewallPorts: [
        { id: 'game', label: 'Game Port', default: 7777, tcp: false, udp: true, description: 'Player connections' },
        { id: 'peer', label: 'Peer Port', default: 7778, tcp: false, udp: true, description: 'Raw UDP socket (always game port + 1)' },
        { id: 'query', label: 'Query Port', default: 27015, tcp: false, udp: true, description: 'Steam server browser' },
        { id: 'rcon', label: 'RCON', default: 27020, tcp: false, udp: false, description: 'Admin console (RCON) -- closed by default -- RSM reaches it over localhost' },
    ],
    // The player list and what can be done to one player (player-roster.js).
    players: {
        command: 'ListPlayers',
        parse: arkList,
        actions: [
            { label: 'Private Message', command: 'ServerChatToPlayer "{name}" <message>' },
            { label: 'Kick', command: 'KickPlayer {id}' },
            { label: 'Ban', command: 'BanPlayer {id}', confirm: true },
        ],
    },
    quickActions: [
        { label: 'List Players', command: 'ListPlayers' },
        { label: 'Save World', command: 'SaveWorld' },
        { label: 'Send Chat Message', command: 'ServerChat <message>' },
        { label: 'Broadcast', command: 'Broadcast <message>' },
        { label: 'Read Chat', command: 'GetChat' },
        { label: 'Read Game Log', command: 'GetGameLog' },
        { label: 'Set Time Of Day', command: 'SetTimeOfDay <hour> <minute>' },
        { label: 'Kick Player', command: 'KickPlayer <id>' },
        { label: 'Ban Player', command: 'BanPlayer <id>', confirm: true },
        { label: 'Unban Player', command: 'UnbanPlayer <id>' },
        { label: 'Add To Whitelist', command: 'AllowPlayerToJoinNoCheck <id>' },
        { label: 'Remove From Whitelist', command: 'DisallowPlayerToJoinNoCheck <id>' },
        { label: 'Destroy Wild Dinos', command: 'DestroyWildDinos', confirm: true },
        { label: 'Stop Server', command: 'DoExit', confirm: true },
    ],
    quickSetup: arkQuickSetup({
        title: 'ARK',
        maps: [['TheIsland', 'The Island'], ['TheCenter', 'The Center'], ['ScorchedEarth_P', 'Scorched Earth'], ['Ragnarok', 'Ragnarok'],
            ['Aberration_P', 'Aberration'], ['Extinction', 'Extinction'], ['Valguero_P', 'Valguero'], ['Genesis', 'Genesis'],
            ['CrystalIsles', 'Crystal Isles'], ['Gen2', 'Genesis Part 2'], ['LostIsland', 'Lost Island'], ['Fjordur', 'Fjordur']],
        players: '20',
        start: (url, ports, players) => `${url}?Port=${ports.game}?QueryPort=${ports.query}?MaxPlayers=${players} -server -log -forcelogflush`,
    }),
    parseForRsm(fileContentsMap, { installDir } = {}) {
        const content = fileContentsMap['GameUserSettings.ini'] || '';
        function parseIni(section, key) {
            const secM = content.match(new RegExp(`\\[${section}\\]([\\s\\S]*?)(?=\\[|$)`));
            if (!secM) return null;
            const match = secM[1].match(new RegExp(`^\\s*${key}\\s*=\\s*(.*)$`, 'm'));
            return match ? match[1].trim() : null;
        }
        const apiPass = parseIni('ServerSettings', 'ServerAdminPassword') || '';
        const apiPort = parseIni('ServerSettings', 'RCONPort')            || '27020';
        return {
            args: `TheIsland?listen?RCONEnabled=True?RCONPort=${apiPort}?ServerAdminPassword=${apiPass} -server -log -forcelogflush`,
            apiPort,
            apiPass,
            // -log writes here; -forcelogflush keeps it current (ARK otherwise holds it in memory).
            logPath: installDir ? `${installDir}\\ShooterGame\\Saved\\Logs\\ShooterGame.log` : '',
        };
    },
};
