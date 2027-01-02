import { sourceList, sourceNobody } from './player-parsers.js';
import { win } from './server-files.js';
// Left 4 Dead 2 dedicated server (Source engine).
import { sourceQuickSetup, sourceConnection, sourcePortSettings } from './source-quick-setup.js';

import { SOURCE_COMMANDS } from './source-commands.js';

export const left4Dead2 = {
    // Backups, updates and the portal's join details.
    saveLocations: ({ rootWith, exists }) => {
        const game = win.join(rootWith('left4dead2'), 'left4dead2');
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
        displayName: 'Left 4 Dead 2',
        icon: 'logos/l4d2Logo.png',
    },
    forge: {
        appId: '222860',
        relExe: 'srcds.exe',
    },
    backend: {
        category: 'POWERSHELL_BRIDGE',
        playerListCommand: 'status',
        logNoisePatterns: [],
        gracefulStop: { transport: 'rcon', commands: ['quit'], timeoutSeconds: 60 },
    },
    gameFiles: {
        configPath: 'left4dead2\\cfg',
        configs: [{ label: 'server.cfg', file: 'server.cfg' }],
    },
    label: 'SERVER EXECUTABLE (srcds.exe)',
    blocks: { path: 'block', workingDir: 'block', args: 'block', log: 'block', port: 'block', portPass: 'block' },
    defaults: {
        newName: 'e.g. Left 4 Dead 2 - Campaign',
        exePath: '...\\srcds.exe',
        workingDir: 'C:\\Servers\\Left4Dead2',
        customArgs: '-console -condebug -game left4dead2 -usercon -ip 0.0.0.0 -port 27015 +map c1m1_hotel',
        logPath: '...\\left4dead2\\console.log',
        portId: 'RCON Port',
        portPass: 'RCON Password',
    },
    varInputs: { newName: 'placeholder', exePath: 'placeholder', workingDir: 'placeholder', customArgs: 'value', logPath: 'placeholder', portId: 'placeholder', portPass: 'placeholder' },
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
    ],
    // The game mode decides how many can play, and no Steam token is needed.
    quickSetup: sourceQuickSetup({
        title: 'Left 4 Dead 2',
        cfg: 'left4dead2\\cfg\\server.cfg',
        log: 'left4dead2\\console.log',
        maps: [['c1m1_hotel', 'Dead Center'], ['c2m1_highway', 'Dark Carnival'], ['c3m1_plankcountry', 'Swamp Fever'], ['c4m1_milltown_a', 'Hard Rain'], ['c5m1_waterfront', 'The Parish'], ['c8m1_apartment', 'No Mercy']],
        token: false,
        start: (port) => `-console -condebug -game left4dead2 -usercon -ip 0.0.0.0 -port ${port}`,
        console: 'open the console (turn it on in Options, Keyboard, then press the ~ key).',
    }),
    parseForRsm(fileContentsMap, { installDir }) {
        const password = (fileContentsMap['server.cfg'] || '').match(/^\s*rcon_password\s+"?([^"\r\n]*)"?/m);
        return {
            args: '',
            apiPort: '27015',
            apiPass: password ? password[1].trim() : '',
            logPath: installDir ? `${installDir}\\left4dead2\\console.log` : '',
        };
    },
};
