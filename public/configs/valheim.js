import { win, line } from './server-files.js';
// Valheim has no config file -- all settings are launch arguments.
export const valheim = {
    // Backups, updates and the portal's join details.
    // Uninstalling from Citadel needs one of these in the backup.
    worldFiles: /^World( db| fwl)?\//i,
    saveLocations: ({ arg, resolve, dirs }) => {
        const base = resolve(arg('savedir')) || win.join(dirs.localLow, 'IronGate', 'Valheim');
        const world = arg('world') || 'Dedicated';
        return [
            // Current versions keep a world as a folder, older ones as two files.
            ['World', win.join(base, 'worlds_local', world)],
            ...['db', 'fwl'].map(kind => [`World ${kind}`, win.join(base, 'worlds_local', `${world}.${kind}`)]),
            ...['adminlist', 'bannedlist', 'permittedlist'].map(name => [name, win.join(base, `${name}.txt`)]),
        ];
    },
    portSettings: {
        game: { arg: 'port' },
    },
    connection: ({ arg }) => {
        const game = Number(arg('port'));
        return { world: arg('world'), ports: game ? { game, gamea: game + 1, gameb: game + 2 } : {} };
    },
    upkeep: {
        ownBackups: 'Valheim keeps its own rolling backups (-backups in the start line).',
    },

    meta: {
        displayName: 'Valheim',
        icon: 'logos/valheimLogo.png',
    },
    forge: {
        appId: '896660',
        relExe: 'valheim_server.exe',
    },
    backend: {
        category: 'POWERSHELL_BRIDGE',
        // Valheim has no native RCON at all -- only a third-party BepInEx mod
        // (ValheimRcon) adds one. Vanilla player listing is only visible
        // in-game (F2 overlay), which RSM has no access to.
        playerListCommand: null,
        // Not yet verified against a real log file -- add patterns here once
        // someone's actually run this server and seen what's noisy.
        logNoisePatterns: [],
        // The official dedicated server guide says to close it with Ctrl+C.
        gracefulStop: { transport: 'ctrl-c', timeoutSeconds: 120 },
    },
    label: 'SERVER EXECUTABLE (valheim_server.exe)',
    blocks: {
        path: 'block',
        workingDir: 'block',
        args: 'block',
        // Valheim writes nothing to disk by default -- -logFile is required
        // (capital F, unlike most other games' -logfile).
        log: 'block',
        port: 'none',
        portPass: 'none',
    },
    defaults: {
        newName: 'e.g. Valheim - Midgard',
        exePath: '...\\valheim_server.exe',
        workingDir: 'C:\\Servers\\Valheim',
        customArgs: '-nographics -batchmode -name "My Valheim Server" -port 2456 -world "Dedicated" -password "changeme" -public 1 -logFile "logs\\valheim_server.log"',
        logPath: 'C:\\Path\\To\\Valheim\\logs\\valheim_server.log',
    },
    varInputs: {
        newName: 'placeholder',
        exePath: 'placeholder',
        workingDir: 'placeholder',
        customArgs: 'value',
        logPath: 'placeholder',
    },
    firewallPorts: [
        { id: 'game',  label: 'Game Port',     default: 2456, tcp: false, udp: true, description: 'Player connections' },
        { id: 'gamea', label: 'Game Port + 1', default: 2457, tcp: false, udp: true, description: 'Required by Valheim' },
        { id: 'gameb', label: 'Game Port + 2', default: 2458, tcp: false, udp: true, description: 'Required by Valheim' },
    ],
    quickActions: [],
    quickSetup: {
        fields: [
            { id: 'name', label: 'Server name', default: 'My Valheim Server' },
            { id: 'password', label: 'Join password (leave empty for none)', default: '', generate: true, minLength: 5, secret: true },
            { id: 'world', label: 'World name', default: 'Dedicated' },
        ],
        // Valheim refuses to start when the password is inside either name.
        check({ name, world, password }) {
            if (!password) return [];
            if (name.includes(password)) return ['The join password cannot be part of the server name.'];
            if (world.includes(password)) return ['The join password cannot be part of the world name.'];
            return [];
        },
        build({ name, password, world }, { installDir, ports }) {
            return {
                args: `-nographics -batchmode -name "${name}" -port ${ports.game} -world "${world}" -password "${password}" -public 1 -logFile "logs\\valheim_server.log"`,
                logPath: `${installDir}\\logs\\valheim_server.log`,
            };
        },
        readyText: /Game server connected/,
        adminPassword: false,
        joinHelp: (address, port, password) => [
            'Start Valheim, choose Start Game, then Join Game.',
            `Choose Add server (or Join IP) and type ${address}:${port}`,
            ...(password ? [`Password: ${password}`] : []),
        ],
    },
    parseForRsm(fileContentsMap, { installDir }) {
        // Matches the -logFile argument in the default arguments above.
        return { args: '', apiPort: '', apiPass: '', logPath: installDir ? `${installDir}\\logs\\valheim_server.log` : '' };
    },
};
