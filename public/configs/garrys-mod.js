import { sourceList, sourceNobody } from './player-parsers.js';
import { win } from './server-files.js';
// Garry's Mod dedicated server (Source engine).
// Launch arguments: https://wiki.facepunch.com/gmod/Downloading_a_Dedicated_Server
import { sourceQuickSetup, sourceConnection, sourcePortSettings } from './source-quick-setup.js';

import { SOURCE_COMMANDS } from './source-commands.js';

import { startOne, modSource, STEAM } from './mod-stores.js';
const COLLECTION = modSource({
    ...STEAM, label: 'Steam Workshop collection',
    hint: 'Paste the address or number of one public or unlisted collection.',
});

export const garrysMod = {
    // Backups, updates and the portal's join details.
    saveLocations: ({ rootWith }) => {
        const mod = win.join(rootWith('garrysmod'), 'garrysmod');
        return [['Settings', win.join(mod, 'cfg')], ['Add-on data', win.join(mod, 'data')], ['Database', win.join(mod, 'sv.db')]];
    },
    portSettings: sourcePortSettings,
    connection: sourceConnection,
    upkeep: {
        announce: text => `say ${text}`,
    },

    nobodyOn: sourceNobody,
    meta: {
        displayName: "Garry's Mod",
        icon: 'logos/gmodLogo.png',
    },
    forge: {
        appId: '4020',
        relExe: 'srcds.exe',
    },
    backend: {
        category: 'POWERSHELL_BRIDGE',
        // Sent over Source RCON; needs -usercon and rcon_password in server.cfg.
        playerListCommand: 'status',
        logNoisePatterns: [],
        gracefulStop: { transport: 'rcon', commands: ['quit'], timeoutSeconds: 60 },
    },
    gameFiles: {
        configPath: 'garrysmod\\cfg',
        configs: [
            { label: 'server.cfg', file: 'server.cfg' },
        ],
    },
    label: 'SERVER EXECUTABLE (srcds.exe)',
    blocks: {
        path: 'block',
        workingDir: 'block',
        args: 'block',
        log: 'block',
        port: 'block',
        portPass: 'block',
    },
    defaults: {
        newName: "e.g. Garry's Mod - Sandbox",
        exePath: '...\\srcds.exe',
        workingDir: 'C:\\Servers\\GarrysMod',
        // Without -ip 0.0.0.0 the server binds one adapter and RSM cannot reach RCON on 127.0.0.1.
        // A public server also needs +sv_setsteamaccount <token> (Steam game server account).
        customArgs: '-console -condebug -game garrysmod -usercon -ip 0.0.0.0 -port 27015 +maxplayers 16 +gamemode sandbox +map gm_construct',
        logPath: '...\\garrysmod\\console.log',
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
        { id: 'game', label: 'Game Port', default: 27015, tcp: false, udp: true, description: 'Player connections and server browser' },
        { id: 'rcon', label: 'RCON', default: 27015, tcp: false, udp: false, description: 'Admin console (RCON, TCP) -- closed by default -- RSM reaches it over localhost' },
    ],
    // The player list and what can be done to one player (player-roster.js).
    players: {
        command: 'status',
        parse: sourceList,
        actions: [
            { label: 'Kick', command: 'kickid {id}' },
            { label: 'Ban', command: 'banid 0 {id} kick', confirm: true },
        ],
    },
    quickActions: [
        ...SOURCE_COMMANDS,
        { label: 'Add Bot', command: 'bot' },
    ],
    quickSetup: sourceQuickSetup({
        title: "Garry's Mod",
        cfg: 'garrysmod\\cfg\\server.cfg',
        log: 'garrysmod\\console.log',
        maps: [['gm_construct', 'Construct'], ['gm_flatgrass', 'Flatgrass']],
        players: '16',
        maxPlayers: 128,
        start: (port, players) => `-console -condebug -game garrysmod -usercon -ip 0.0.0.0 -port ${port} +maxplayers ${players} +gamemode sandbox`,
        console: 'open the console (turn it on in Options, then press the ~ key).',
    }),
    parseForRsm(fileContentsMap, { installDir }) {
        const content = fileContentsMap['server.cfg'] || '';
        const password = content.match(/^\s*rcon_password\s+"?([^"\r\n]*)"?/m);
        return {
            args: '',
            apiPort: '27015',
            apiPass: password ? password[1].trim() : '',
            logPath: installDir ? `${installDir}\\garrysmod\\console.log` : '',
        };
    },
    // Mods: one public or unlisted Workshop collection.
    mods: startOne(COLLECTION, { flag: '+host_workshop_collection' }),
};
