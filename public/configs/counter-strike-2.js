import { sourceList, sourceNobody } from './player-parsers.js';
import { win } from './server-files.js';
// Counter-Strike 2 dedicated server. Steam app 730 ships the server inside the game files.
import { sourceQuickSetup, sourceConnection, sourcePortSettings } from './source-quick-setup.js';

import { SOURCE_COMMANDS } from './source-commands.js';

export const counterStrike2 = {
    // Backups, updates and the portal's join details.
    saveLocations: ({ rootWith, exists }) => {
        const game = win.join(rootWith('game'), 'game', 'csgo');
        const loader = win.join(game, 'addons', 'counterstrikesharp');
        return [['Settings', win.join(game, 'cfg')], ...(exists(loader) ? [['Plugins', win.join(loader, 'plugins')], ['Plugin settings', win.join(loader, 'configs')]] : [])];
    },
    portSettings: sourcePortSettings,
    connection: sourceConnection,
    upkeep: {
        announce: text => `say ${text}`,
    },

    nobodyOn: sourceNobody,
    meta: {
        displayName: 'Counter-Strike 2',
        icon: 'logos/cs2Logo.png',
    },
    forge: {
        appId: '730',
        relExe: 'game\\bin\\win64\\cs2.exe',
    },
    backend: {
        category: 'POWERSHELL_BRIDGE',
        // Sent over Source RCON; needs -usercon and rcon_password in server.cfg.
        playerListCommand: 'status',
        // "status" (sent for every player count) lists each loaded map chunk.
        logNoisePatterns: ['loaded spawngroup('],
        gracefulStop: { transport: 'rcon', commands: ['quit'], timeoutSeconds: 60 },
    },
    gameFiles: {
        configPath: 'game\\csgo\\cfg',
        configs: [
            { label: 'server.cfg', file: 'server.cfg' },
        ],
    },
    label: 'SERVER EXECUTABLE (cs2.exe)',
    blocks: {
        path: 'block',
        workingDir: 'block',
        args: 'block',
        log: 'block',
        port: 'block',
        portPass: 'block',
    },
    defaults: {
        newName: 'e.g. Counter-Strike 2 - Dust II',
        exePath: '...\\game\\bin\\win64\\cs2.exe',
        workingDir: 'C:\\Servers\\CounterStrike2',
        // +ip 0.0.0.0 lets RSM reach RCON on 127.0.0.1.
        // A public server also needs +sv_setsteamaccount <token> (Steam game server account).
        customArgs: '-dedicated -console -condebug -usercon +ip 0.0.0.0 -port 27015 -maxplayers 10 +game_type 0 +game_mode 1 +map de_dust2',
        logPath: '...\\game\\csgo\\console.log',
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
        { label: 'Add Bot', command: 'bot_add' },
        { label: 'Remove Bots', command: 'bot_kick' },
    ],
    quickSetup: sourceQuickSetup({
        title: 'Counter-Strike 2',
        cfg: 'game\\csgo\\cfg\\server.cfg',
        log: 'game\\csgo\\console.log',
        maps: [['de_dust2', 'Dust II'], ['de_mirage', 'Mirage'], ['de_inferno', 'Inferno'], ['de_nuke', 'Nuke'], ['de_ancient', 'Ancient'], ['de_anubis', 'Anubis'], ['de_overpass', 'Overpass']],
        players: '10',
        maxPlayers: 64,
        start: (port, players) => `-dedicated -console -condebug -usercon +ip 0.0.0.0 -port ${port} -maxplayers ${players} +game_type 0 +game_mode 1`,
        console: 'open the console (turn it on in Settings, then press the ~ key).',
    }),
    parseForRsm(fileContentsMap, { installDir }) {
        const content = fileContentsMap['server.cfg'] || '';
        const password = content.match(/^\s*rcon_password\s+"?([^"\r\n]*)"?/m);
        return {
            args: '',
            apiPort: '27015',
            apiPass: password ? password[1].trim() : '',
            logPath: installDir ? `${installDir}\\game\\csgo\\console.log` : '',
        };
    },
};
