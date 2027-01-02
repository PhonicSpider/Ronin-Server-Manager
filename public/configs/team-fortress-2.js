import { sourceList, sourceNobody } from './player-parsers.js';
import { win } from './server-files.js';
// Team Fortress 2 dedicated server (Source engine).
// Launch arguments: https://wiki.teamfortress.com/wiki/Windows_dedicated_server
import { sourceQuickSetup, sourceConnection, sourcePortSettings } from './source-quick-setup.js';

import { SOURCE_COMMANDS } from './source-commands.js';

export const teamFortress2 = {
    // Backups, updates and the portal's join details.
    saveLocations: ({ rootWith, exists }) => {
        const game = win.join(rootWith('tf'), 'tf');
        const loader = win.join(game, 'addons', 'sourcemod');
        return [['Settings', win.join(game, 'cfg')], ...(exists(loader) ? [['Plugins', win.join(loader, 'plugins')], ['Plugin settings', win.join(loader, 'configs')]] : [])];
    },
    portSettings: sourcePortSettings,
    connection: sourceConnection,
    upkeep: {
        announce: text => `say ${text}`,
    },

    nobodyOn: sourceNobody,
    meta: {
        displayName: 'Team Fortress 2',
        icon: 'logos/tf2Logo.png',
    },
    forge: {
        appId: '232250',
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
        configPath: 'tf\\cfg',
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
        newName: 'e.g. Team Fortress 2 - 2Fort',
        exePath: '...\\srcds.exe',
        workingDir: 'C:\\Servers\\TeamFortress2',
        // Without -ip 0.0.0.0 the server binds one adapter and RSM cannot reach RCON on 127.0.0.1.
        // A public server also needs +sv_setsteamaccount <token> (Steam game server account).
        customArgs: '-console -condebug -game tf -usercon -ip 0.0.0.0 -port 27015 +maxplayers 24 +sv_pure 1 +map ctf_2fort',
        logPath: '...\\tf\\console.log',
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
        { label: 'Add Bot', command: 'tf_bot_add 1' },
        { label: 'Remove Bots', command: 'tf_bot_kick all' },
    ],
    quickSetup: sourceQuickSetup({
        title: 'Team Fortress 2',
        cfg: 'tf\\cfg\\server.cfg',
        log: 'tf\\console.log',
        maps: [['ctf_2fort', '2Fort (capture the flag)'], ['cp_dustbowl', 'Dustbowl'], ['pl_upward', 'Upward (payload)'], ['pl_badwater', 'Badwater (payload)'], ['cp_badlands', 'Badlands'], ['koth_harvest_final', 'Harvest (king of the hill)']],
        players: '24',
        maxPlayers: 32,
        start: (port, players) => `-console -condebug -game tf -usercon -ip 0.0.0.0 -port ${port} +maxplayers ${players} +sv_pure 1`,
        console: 'open the console (turn it on in Options, Advanced, then press the ~ key).',
    }),
    parseForRsm(fileContentsMap, { installDir }) {
        const content = fileContentsMap['server.cfg'] || '';
        const password = content.match(/^\s*rcon_password\s+"?([^"\r\n]*)"?/m);
        return {
            args: '',
            apiPort: '27015',
            apiPass: password ? password[1].trim() : '',
            logPath: installDir ? `${installDir}\\tf\\console.log` : '',
        };
    },
};
