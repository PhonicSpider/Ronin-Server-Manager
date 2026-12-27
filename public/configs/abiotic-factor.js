import { win } from './server-files.js';
// Abiotic Factor uses only launch arguments -- no pre-existing config file.
export const abioticFactor = {
    // Backups, updates and the portal's join details.
    // Uninstalling from Citadel needs one of these in the backup.
    worldFiles: /^Saves\//i,
    saveLocations: ({ rootWith }) => {
        const saved = win.join(rootWith('AbioticFactor'), 'AbioticFactor', 'Saved');
        return [['Saves', win.join(saved, 'SaveGames')], ['Settings', win.join(saved, 'Config')]];
    },
    portSettings: {
        game: { arg: 'PORT' },
        query: { arg: 'QueryPort' },
    },
    connection: ({ arg }) => ({ world: arg('WorldSaveName'), players: arg('MaxServerPlayers'), ports: { game: arg('PORT'), query: arg('QueryPort') } }),

    meta: {
        displayName: 'Abiotic Factor',
        icon: 'logos/abioticLogo.png',
    },
    forge: {
        appId: '2857200',
        relExe: 'AbioticFactor\\Binaries\\Win64\\AbioticFactorServer-Win64-Shipping.exe',
    },
    backend: {
        category: 'POWERSHELL_BRIDGE',
        playerListCommand: null,
        // Not yet verified against a real log file -- add patterns here once
        // someone's actually run this server and seen what's noisy.
        logNoisePatterns: [],
        // No remote console: Ctrl+C is the server's own way to save and quit.
        gracefulStop: { transport: 'ctrl-c', timeoutSeconds: 90 },
    },
    label: 'SERVER EXECUTABLE (AbioticFactorServer-Win64-Shipping.exe)',
    blocks: {
        path: 'block',
        workingDir: 'block',
        args: 'block',
        log: 'block',
        port: 'none',
        portPass: 'none',
    },
    defaults: {
        newName: 'e.g. Abiotic Factor - Lab Delta',
        exePath: '...\\AbioticFactor\\Binaries\\Win64\\AbioticFactorServer-Win64-Shipping.exe',
        workingDir: 'C:\\Servers\\AbioticFactor',
        logPath: '...\\AbioticFactor\\Saved\\Logs\\AbioticFactor.log',
        customArgs: '-log -useperfthreads -MaxServerPlayers=6 -PORT=7777 -QueryPort=27015 -SteamServerName="My Abiotic Server" -WorldSaveName=Cascade -AdminPassword=changeme',
    },
    varInputs: {
        logPath: 'placeholder',
        newName: 'placeholder',
        exePath: 'placeholder',
        workingDir: 'placeholder',
        customArgs: 'value',
    },
    firewallPorts: [
        { id: 'game', label: 'Game Port', default: 7777, tcp: false, udp: true, description: 'Player connections (max 6 recommended)' },
        { id: 'query', label: 'Query Port', default: 27015, tcp: false, udp: true, description: 'Steam server browser' },
    ],
    quickActions: [],
    quickSetup: {
        fields: [
            { id: 'name', label: 'Server name', default: 'My Abiotic Factor Server' },
            { id: 'password', label: 'Join password (leave empty for none)', default: '', secret: true, forbid: /\s/, forbidText: 'a space' },
            { id: 'players', label: 'Max players', default: '6', min: 1, max: 24 },
        ],
        lists: ['AbioticFactor\\Saved\\SaveGames\\Server\\Worlds'],
        build({ name, password, players }, { installDir, ports, lists, newPassword }) {
            const admin = newPassword();
            // An existing server keeps the world it has.
            const worlds = lists['AbioticFactor\\Saved\\SaveGames\\Server\\Worlds'] || [];
            const world = worlds.includes('Cascade') ? 'Cascade' : worlds[0] || 'Cascade';
            const join = password ? `-ServerPassword=${password} ` : '';
            const named = /\s/.test(world) ? `"${world}"` : world;
            return {
                args: `-log -useperfthreads -MaxServerPlayers=${players} -PORT=${ports.game} -QueryPort=${ports.query} -SteamServerName="${name}" ${join}-WorldSaveName=${named} -AdminPassword=${admin}`,
                apiPort: '',
                apiPass: admin, // shown on the server card
                logPath: `${installDir}\\AbioticFactor\\Saved\\Logs\\AbioticFactor.log`,
                writes: [],
            };
        },
        adminPassword: true,
        readyText: /IpNetDriver listening on port/,
        joinHelp: (address, port, password) => [
            'Start Abiotic Factor and choose Join Server.',
            `Choose to connect by address and enter ${address}:${port}.`,
            ...(password ? [`Type the password ${password} when asked.`] : []),
        ],
    },
    parseForRsm(fileContentsMap, { installDir }) {
        return {
            args: '',
            apiPort: '',
            apiPass: '',
            logPath: installDir ? `${installDir}\\AbioticFactor\\Saved\\Logs\\AbioticFactor.log` : '',
        };
    },
};
