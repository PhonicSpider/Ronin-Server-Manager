import { arkList, arkNobody } from './player-parsers.js';
import { arkQuickSetup, arkSaveLocations, arkConnection, arkPortSettings } from './ark-quick-setup.js';

// Printed when the map has loaded. "has successfully started!" comes long before.
const LOADED = /advertising for join/;

import { startList, CURSEFORGE } from './mod-stores.js';

export const arkSurvivalAscended = {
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
        displayName: 'ARK: Survival Ascended',
        icon: 'logos/arkAscendedLogo.png',
    },
    forge: {
        appId: '2430930',
        relExe: 'ShooterGame\\Binaries\\Win64\\ArkAscendedServer.exe',
    },
    backend: {
        category: 'POWERSHELL_BRIDGE',
        playerListCommand: 'ListPlayers',
        // Not yet verified against a real log file -- add patterns here once
        // someone's actually run this server and seen what's noisy.
        logNoisePatterns: [],
        // Until this line is logged the game cannot save.
        loadedText: LOADED,
        // How RSM asks this game to save and quit before closing the process.
        // SaveWorld first, then DoExit (cleanly stops the server).
        gracefulStop: { transport: 'rcon', commands: ['SaveWorld', 'DoExit'], timeoutSeconds: 60 },
    },
    // RCON settings that travel on the start-up line (see rcon-args.js).
    rconArgs: { pass: { flag: 'ServerAdminPassword=' }, port: { flag: 'RCONPort=' } },
    gameFiles: {
        configPath: 'ShooterGame\\Saved\\Config\\WindowsServer',
        configs: [
            { label: 'GameUserSettings.ini', file: 'GameUserSettings.ini' },
            { label: 'Game.ini',             file: 'Game.ini' },
        ],
    },
    label: 'SERVER EXECUTABLE (ArkAscendedServer.exe)',
    blocks: {
        path: 'block',
        workingDir: 'block',
        args: 'block',
        log: 'block',
        port: 'block',
        portPass: 'block',
    },
    defaults: {
        newName: 'e.g. ARK ASA - The Island',
        exePath: '...\\ShooterGame\\Binaries\\Win64\\ArkAscendedServer.exe',
        workingDir: 'C:\\Servers\\ARK-ASA',
        customArgs: 'TheIsland_WP?listen?RCONEnabled=True?RCONPort=27020?ServerAdminPassword=changeme -server -log -forcelogflush',
        // -log (already in customArgs above) writes here -- required for RSM's
        // PowerShell-bridge log tailing to show any console output at all.
        // Same Saved-folder convention as Ark: Survival Evolved.
        logPath: 'C:\\Path\\To\\ShooterGame\\Saved\\Logs\\ShooterGame.log',
        portId: 'RCON Port',
        portPass: 'Admin Password',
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
        { id: 'rcon', label: 'RCON Port', default: 27020, tcp: false, udp: false, description: 'Admin console (RCON) -- closed by default -- RSM reaches it over localhost' },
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
    quickSetup: { ...arkQuickSetup({
        title: 'ARK: Survival Ascended',
        maps: [['TheIsland_WP', 'The Island'], ['ScorchedEarth_WP', 'Scorched Earth'], ['TheCenter_WP', 'The Center'],
            ['Aberration_WP', 'Aberration'], ['Extinction_WP', 'Extinction'], ['Ragnarok_WP', 'Ragnarok']],
        players: '20',
        start: (url, ports, players) => `${url} -port=${ports.game} -QueryPort=${ports.query} -WinLiveMaxPlayers=${players} -server -log -forcelogflush`,
    }), readyText: LOADED },
    parseForRsm(fileContentsMap, { installDir }) {
        const content = fileContentsMap['GameUserSettings.ini'] || '';
        function parseIni(section, key) {
            const secM = content.match(new RegExp(`\\[${section}\\]([\\s\\S]*?)(?=\\[|$)`));
            if (!secM) return null;
            const match = secM[1].match(new RegExp(`^\\s*${key}\\s*=\\s*(.*)$`, 'm'));
            return match ? match[1].trim() : null;
        }
        const apiPass = parseIni('ServerSettings', 'ServerAdminPassword') || '';
        const apiPort = parseIni('ServerSettings', 'RCONPort') || '27020';
        return {
            args: `TheIsland_WP?listen?RCONEnabled=True?RCONPort=${apiPort}?ServerAdminPassword=${apiPass} -server -log -forcelogflush`,
            apiPort,
            apiPass,
            // -log writes here. Auto-filled since the path is fixed relative to
            // the install dir -- won't exist until the server has run once.
            logPath: installDir ? `${installDir}\\ShooterGame\\Saved\\Logs\\ShooterGame.log` : '',
        };
    },
    // Mods: CurseForge IDs, -mods=1,2 on the start line.
    mods: startList(CURSEFORGE, { flag: 'mods' }),
};
