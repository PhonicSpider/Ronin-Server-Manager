import { win } from './server-files.js';
// Core Keeper dedicated server. Launch arguments are in the README.txt and
// ARGUMENTS.txt that ship with the server. It has no console commands.
export const coreKeeper = {
    // Backups, updates and the portal's join details.
    // Uninstalling from Citadel needs one of these in the backup.
    worldFiles: /^Worlds\//i,
    saveLocations: ({ arg, resolve, dirs }) => {
        const base = resolve(arg('datapath')) || win.join(dirs.localLow, 'Pugstorm', 'Core Keeper', 'DedicatedServer');
        return [['Worlds', win.join(base, 'worlds')], ['World list', win.join(base, 'worldinfos')], ['Settings', win.join(base, 'ServerConfig.json')], ['Admins', win.join(base, 'admins.json')], ['Bans', win.join(base, 'PlayerBans.json')]];
    },
    portSettings: {
        game: { arg: 'port' },
    },
    connection: ({ arg }) => ({ world: arg('worldname'), players: arg('maxplayers'), ports: { game: arg('port') } }),

    meta: {
        displayName: 'Core Keeper',
        icon: 'logos/coreKeeperLogo.png',
    },
    forge: {
        appId: '1963720',
        relExe: 'CoreKeeperServer.exe',
    },
    backend: {
        category: 'POWERSHELL_BRIDGE',
        playerListCommand: null,
        logNoisePatterns: [],
        gracefulStop: { transport: 'close', timeoutSeconds: 60 },
    },
    label: 'SERVER EXECUTABLE (CoreKeeperServer.exe)',
    blocks: { path: 'block', workingDir: 'block', args: 'block', log: 'block', port: 'none', portPass: 'none' },
    defaults: {
        newName: 'e.g. Core Keeper - The Core',
        exePath: '...\\CoreKeeperServer.exe',
        workingDir: 'C:\\Servers\\CoreKeeper',
        // No -nographics: the README says world generation uses the graphics card.
        customArgs: '-batchmode -logfile "CoreKeeperServerLog.txt" -worldname "My World" -port 27100',
        logPath: '...\\CoreKeeperServerLog.txt',
    },
    varInputs: { newName: 'placeholder', exePath: 'placeholder', workingDir: 'placeholder', customArgs: 'value', logPath: 'placeholder' },
    firewallPorts: [
        { id: 'game', label: 'Game Port', default: 27100, tcp: false, udp: true, description: 'Direct connections' },
    ],
    quickActions: [],
    quickSetup: {
        fields: [
            { id: 'name', label: 'World name', default: 'My Core Keeper World' },
            { id: 'password', label: 'Join password (for joining by address)', default: '', generate: true, secret: true },
            { id: 'players', label: 'Max players', default: '8', min: 1, max: 100 },
            { id: 'mode', label: 'World type (only used for a new world)', type: 'select', default: 'Normal', options: ['Normal', 'Hard', 'Casual', 'Creative'].map(value => ({ value, label: value })) },
        ],
        // An existing server keeps its world in the Windows profile.
        installOnly: true,
        check: ({ password }) => (password.length > 28 ? ['The join password can be at most 28 characters.'] : []),
        build({ name, password, players, mode }, { installDir, ports }) {
            const secret = password ? ` -password "${password}"` : '';
            return {
                args: `-batchmode -logfile "CoreKeeperServerLog.txt" -datapath "${installDir}\\data" -worldname "${name}" -worldmode ${mode} -maxplayers ${players} -port ${ports.game}${secret}`,
                logPath: `${installDir}\\CoreKeeperServerLog.txt`,
            };
        },
        readyText: /Started session with info/,
        adminPassword: false,
        joinHelp: (address, port, password) => [
            'Start Core Keeper, choose Join Game, then join by IP.',
            `Type ${address} and port ${port}.`,
            ...(password ? [`Password: ${password}`] : []),
            'Friends can also use the Game ID shown in the server log.',
        ],
    },
    parseForRsm(_files, { installDir }) {
        return { args: '', apiPort: '', apiPass: '', logPath: installDir ? `${installDir}\\CoreKeeperServerLog.txt` : '' };
    },
};
