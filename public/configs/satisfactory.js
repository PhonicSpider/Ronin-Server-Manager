import { win } from './server-files.js';
// Satisfactory uses a browser-based manager API; settings are configured in-game.
export const satisfactory = {
    // Backups, updates and the portal's join details.
    // Uninstalling from Citadel needs one of these in the backup.
    worldFiles: /^Saves\//i,
    saveLocations: ({ arg, resolve, dirs }) => {
        const base = resolve(arg('UserDir'));
        const saved = base ? win.join(base, 'Saved') : win.join(dirs.localAppData, 'FactoryGame', 'Saved');
        return [['Saves', win.join(saved, 'SaveGames')]];
    },

    nobodyOn: 'count',
    meta: {
        displayName: 'Satisfactory',
        icon: 'logos/satisfactoryLogo.png',
    },
    forge: {
        appId: '1690800',
        // FactoryServer.exe is a windowless launcher that cannot be sent Ctrl+C,
        // so RSM starts the console server it would have started.
        relExe: 'Engine\\Binaries\\Win64\\FactoryServer-Win64-Shipping-Cmd.exe',
    },
    backend: {
        category: 'POWERSHELL_BRIDGE',
        // Player count uses Satisfactory's HTTPS API directly (see the
        // dedicated 'satisfactory' branch in get-player-count in main.js) --
        // a two-step login-then-query flow against a self-signed cert, not
        // RCON, so this stays null rather than driving the generic RCON
        // dispatch this field would otherwise trigger.
        playerListCommand: null,
        // Not yet verified against a real log file -- add patterns here once
        // someone's actually run this server and seen what's noisy.
        logNoisePatterns: [],
        // No remote console: Ctrl+C is how the server is told to save and quit.
        gracefulStop: { transport: 'ctrl-c', timeoutSeconds: 90 },
    },
    label: 'SERVER EXECUTABLE (FactoryServer-Win64-Shipping-Cmd.exe)',
    blocks: {
        path: 'block',
        workingDir: 'block',
        args: 'block',
        log: 'block',
        port: 'block',
        portPass: 'block',
    },
    defaults: {
        newName: 'e.g. Satisfactory - Factory Alpha',
        exePath: '...\\Engine\\Binaries\\Win64\\FactoryServer-Win64-Shipping-Cmd.exe',
        workingDir: 'C:\\Servers\\Satisfactory',
        logPath: '...\\FactoryGame\\Saved\\Logs\\FactoryGame.log',
        customArgs: 'FactoryGame -log -unattended -Port=7777',
        // The HTTPS API runs on the SAME port as the game (7777 by default),
        // not a separate manager port -- confirmed against the official
        // Satisfactory wiki. A prior version of this config incorrectly used
        // a distinct 7778 "Manager Port".
        portId: 'API Port (same as Game Port)',
        portPass: 'Admin/Client Password',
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
    adminPort: 'api',
    // One number serves both, set with -Port.
    portSettings: {
        game: { arg: 'Port' },
        api: { arg: 'Port' },
    },
    connection: ({ arg }) => ({ ports: { game: arg('Port'), api: arg('Port') } }),
    firewallPorts: [
        { id: 'game', label: 'Game Port', default: 7777, tcp: false, udp: true, description: 'Player connections and lightweight query (UDP)' },
        { id: 'api', label: 'API Port', default: 7777, tcp: true, udp: false, description: 'Server traffic and HTTPS API (TCP) -- same port number as the Game Port' },
        { id: 'reliable', label: 'Reliable Messaging', default: 8888, tcp: true, udp: false, description: 'Required since Satisfactory 1.0 (replaces the old 15000 beacon port)' },
    ],
    quickActions: [
        { label: 'Save Game', command: 'server.SaveGame <name>' },
        { label: 'Quit Server', command: 'quit', confirm: true },
    ],
    quickSetup: {
        installOnly: true,
        fields: [{ id: 'name', label: 'Name shown in Server Manager', default: 'My Satisfactory Server' }],
        build(_values, { installDir, ports }) {
            return {
                args: `FactoryGame -log -unattended -Port=${ports.game} -ReliablePort=${ports.reliable} -UserDir="${installDir}\\userdata"`,
                logPath: `${installDir}\\userdata\\Saved\\Logs\\FactoryGame.log`,
                writes: [],
            };
        },
        readyText: /Server API listening/,
        joinHelp: (address, port) => [
            'Start Satisfactory, open Server Manager in the main menu and choose Add Server.',
            `Enter ${address} and port ${port}, then accept the certificate.`,
            'Claim the server: give it a name and an admin password. Do this soon, the first person to claim it owns it.',
            'Choose Create Game, pick a start area, then join.',
        ],
    },
    parseForRsm(fileContentsMap, { installDir }) {
        return {
            args: '',
            apiPort: '',
            apiPass: '',
            logPath: installDir ? `${installDir}\\FactoryGame\\Saved\\Logs\\FactoryGame.log` : '',
        };
    },
};
