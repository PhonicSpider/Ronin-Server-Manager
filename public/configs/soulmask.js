import { soulmaskList } from './player-parsers.js';
import { win } from './server-files.js';
// Soulmask uses only launch arguments -- no pre-existing config file.
import { startList, STEAM } from './mod-stores.js';

export const soulmask = {
    // Backups, updates and the portal's join details.
    // Uninstalling from Citadel needs one of these in the backup.
    worldFiles: /^Worlds\//i,
    saveLocations: ({ rootWith }) => {
        const saved = win.join(rootWith('WS'), 'WS', 'Saved');
        return [['Worlds', win.join(saved, 'Worlds')], ['Accounts', win.join(saved, 'Accounts')], ['Settings', win.join(saved, 'Config')], ['Gameplay settings', win.join(saved, 'GameplaySettings')]];
    },
    portSettings: {
        game: { arg: 'Port' },
        query: { arg: 'QueryPort' },
        rcon: { arg: 'rconport' },
    },
    connection: ({ arg }) => ({ players: arg('MaxPlayers'), ports: { game: arg('Port'), query: arg('QueryPort'), rcon: arg('rconport') } }),
    upkeep: {
        save: ['SaveWorld 1'],
        ownBackups: 'Soulmask copies its world on a timer.',
    },

    meta: {
        displayName: 'Soulmask',
        icon: 'logos/soulmaskLogo.png',
    },
    forge: {
        appId: '3017310', // Windows dedicated server
        relExe: 'WS\\Binaries\\Win64\\WSServer-Win64-Shipping.exe',
    },
    backend: {
        category: 'POWERSHELL_BRIDGE',
        // List_OnlinePlayers (alias lp) -- confirmed via multiple hosting
        // guides. Soulmask's RCON was previously entirely unexposed in this
        // config despite being fully supported.
        playerListCommand: 'List_OnlinePlayers',
        // Not yet verified against a real log file -- add patterns here once
        // someone's actually run this server and seen what's noisy.
        logNoisePatterns: [],
        // Command names come from the server's own "help". The number is the
        // countdown in seconds; exit takes about another minute.
        gracefulStop: { transport: 'rcon', commands: ['SaveAndExit 5'], timeoutSeconds: 120 },
    },
    // RCON settings that travel on the start-up line (see rcon-args.js).
    rconArgs: { pass: { flag: '-rconpsw=', quoted: true }, port: { flag: '-rconport=' } },
    label: 'SERVER EXECUTABLE (WSServer-Win64-Shipping.exe)',
    blocks: {
        path: 'block',
        workingDir: 'block',
        args: 'block',
        log: 'block',
        port: 'block',
        portPass: 'block',
    },
    defaults: {
        newName: 'e.g. Soulmask - Primal Lands',
        exePath: '...\\WS\\Binaries\\Win64\\WSServer-Win64-Shipping.exe',
        workingDir: 'C:\\Servers\\Soulmask',
        // -rconpsw/-rconaddr/-rconport enable RCON -- confirmed launch-flag
        // syntax (Soulmask uses flags, not a config-file section, for RCON).
        logPath: '...\\WS\\Saved\\Logs\\WS.log',
        customArgs: 'Level01_Main -server -log -UTF8Output -SteamServerName="Soulmask Server" -MaxPlayers=40 -Port=8777 -QueryPort=27015 -adminpsw="changeme" -rconpsw="changeme" -rconaddr=127.0.0.1 -rconport=19000',
        portId: 'RCON Port',
        portPass: 'RCON Password',
    },
    varInputs: {
        logPath: 'placeholder',
        newName: 'placeholder',
        exePath: 'placeholder',
        workingDir: 'placeholder',
        customArgs: 'value',
        portId: 'placeholder',
        portPass: 'placeholder',
    },
    // The port Server Manager sends commands to (Launch Settings).
    adminPort: 'rcon',
    firewallPorts: [
        { id: 'game', label: 'Game Port', default: 8777, tcp: false, udp: true, description: 'Player connections' },
        { id: 'query', label: 'Query Port', default: 27015, tcp: false, udp: true, description: 'Steam server browser' },
        { id: 'echo', label: 'Maintenance Port', default: 18888, tcp: false, udp: false, description: 'Server maintenance console -- closed by default' },
        { id: 'rcon', label: 'RCON Port', default: 19000, tcp: false, udp: false, description: 'Admin console (RCON) -- closed by default -- RSM reaches it over localhost' },
    ],
    // The player list and what can be done to one player (player-roster.js).
    players: {
        command: 'List_OnlinePlayers',
        parse: soulmaskList,
        actions: [],
    },
    quickActions: [
        { label: 'List Players', command: 'List_OnlinePlayers' },
        { label: 'List All Players', command: 'List_AllPlayers' },
        { label: 'List Tribes', command: 'List_Guilds' },
        { label: 'Save World', command: 'SaveWorld 1' },
        { label: 'Back Up Database', command: 'BackupDatabaseByHour' },
        { label: 'Send Message', command: 'say <message>' },
        { label: 'Server Frame Rate', command: 'ServerFPS' },
        { label: 'Invitation Code', command: 'QueryInvitationCode' },
        { label: 'Show Settings', command: 'Show_Coefficient_Settings <name>' },
        { label: 'Change Setting', command: 'Set_Coefficient <name> <value>' },
        { label: 'All Commands', command: 'ShowHelp' },
        { label: 'Save And Stop', command: 'SaveAndExit 60', confirm: true },
        { label: 'Cancel Shutdown', command: 'StopCloseServer' },
    ],
    quickSetup: {
        fields: [
            { id: 'name', label: 'Server name', default: 'My Soulmask Server' },
            { id: 'password', label: 'Join password (leave empty for none)', default: '', secret: true },
            { id: 'players', label: 'Max players', default: '20', min: 1, max: 70 },
        ],
        build({ name, password, players }, { installDir, ports, newPassword }) {
            const admin = newPassword();
            const join = password ? `-PSW="${password}" ` : '';
            return {
                args: `Level01_Main -server -log -UTF8Output -SteamServerName="${name}" -MaxPlayers=${players} ${join}-Port=${ports.game} -QueryPort=${ports.query} -EchoPort=${ports.echo} -adminpsw="${admin}" -rconpsw="${admin}" -rconaddr=127.0.0.1 -rconport=${ports.rcon}`,
                apiPort: String(ports.rcon),
                apiPass: admin,
                logPath: `${installDir}\\WS\\Saved\\Logs\\WS.log`,
                writes: [],
            };
        },
        readyText: /Listening on FServerListener/,
        adminPassword: true,
        joinHelp: (address, port, password) => [
            'Start Soulmask and choose to join a game.',
            `Choose the direct connect option and enter ${address}:${port}.`,
            ...(password ? [`Type the password ${password} when asked.`] : []),
        ],
    },
    parseForRsm(fileContentsMap, { installDir }) {
        return {
            args: '',
            apiPort: '',
            apiPass: '',
            logPath: installDir ? `${installDir}\\WS\\Saved\\Logs\\WS.log` : '',
        };
    },
    // Mods: Workshop IDs, -mod="1,2" on the start line.
    mods: startList(STEAM, { flag: 'mod', quote: '"' }),
};
