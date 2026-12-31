import { conanList, conanNobody } from './player-parsers.js';
import { win } from './server-files.js';
import { setLine, readIni, setIni } from './config-writers.js';

export const conanExiles = {
    // Backups, updates and the portal's join details.
    // Uninstalling from Citadel needs one of these in the backup.
    worldFiles: /\.db$/i,
    saveLocations: ({ rootWith }) => [['Saved game and settings', win.join(rootWith('ConanSandbox'), 'ConanSandbox', 'Saved'), ['Logs', 'Crashes']]],
    upkeep: {
        announce: text => `broadcast ${text}`,
        ownBackups: "Conan Exiles copies its database on a timer. The setting is in the game's settings files.",
    },

    nobodyOn: conanNobody,
    meta: {
        displayName: 'Conan Exiles',
        icon: 'logos/conanLogo.png',
    },
    forge: {
        appId: '443030',
        relExe: 'ConanSandbox\\Binaries\\Win64\\ConanSandboxServer-Win64-Shipping.exe',
    },
    backend: {
        category: 'POWERSHELL_BRIDGE',
        // Conan Exiles' RCON plugin uses lowercase command names, unlike ARK's
        // PascalCase (ListPlayers) despite the similar engine lineage. Verified
        // against the official wiki and multiple hosting-provider docs.
        playerListCommand: 'listplayers',
        // Not yet verified against a real log file -- add patterns here once
        // someone's actually run this server and seen what's noisy.
        logNoisePatterns: [],
        // "shutdown" saves and exits the engine. The process can then linger, so
        // RSM closes it after the wait.
        gracefulStop: { transport: 'rcon', commands: ['shutdown'], timeoutSeconds: 45 },
    },
    gameFiles: {
        configPath: 'ConanSandbox\\Saved\\Config\\WindowsServer',
        configs: [
            { label: 'Engine.ini',           file: 'Engine.ini' },
            { label: 'Game.ini',             file: 'Game.ini' },
            { label: 'ServerSettings.ini',   file: 'ServerSettings.ini' },
        ],
    },
    label: 'SERVER EXECUTABLE (ConanSandboxServer-Win64-Shipping.exe)',
    blocks: {
        path: 'block',
        workingDir: 'block',
        args: 'block',
        log: 'block',
        port: 'block',
        portPass: 'block',
    },
    defaults: {
        newName: 'e.g. Conan Exiles - The Exiled Lands',
        exePath: '...\\ConanSandbox\\Binaries\\Win64\\ConanSandboxServer-Win64-Shipping.exe',
        workingDir: 'C:\\Servers\\ConanExiles',
        customArgs: '/Game/Maps/ConanSandbox/ConanSandbox -log -Port=7777',
        // -log (already in customArgs above) writes here -- required for RSM's
        // PowerShell-bridge log tailing to show any console output at all.
        logPath: 'C:\\Path\\To\\ConanSandbox\\Saved\\Logs',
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
    portSettings: {
        rcon: { path: ({ at }) => at('ConanSandbox\\Saved\\Config\\WindowsServer\\Game.ini'), set: (text, port) => setLine(text, 'RconPort', port) },
    },
    connection: ({ setting }) => ({ ports: { rcon: setting('ConanSandbox\\Saved\\Config\\WindowsServer\\Game.ini').match(/^\s*RconPort\s*=\s*(\d+)/m)?.[1] } }),
    firewallPorts: [
        { id: 'game', label: 'Game Port', default: 7777, tcp: false, udp: true, description: 'Player connections' },
        { id: 'peer', label: 'Peer Port', default: 7778, tcp: false, udp: true, description: 'Raw UDP socket / pinger' },
        { id: 'query', label: 'Query Port', default: 27015, tcp: false, udp: true, description: 'Steam server browser' },
        { id: 'rcon', label: 'RCON', default: 25575, tcp: false, udp: false, description: 'Admin console (RCON) -- closed by default -- RSM reaches it over localhost' },
    ],
    // The player list and what can be done to one player (player-roster.js).
    players: {
        command: 'listplayers',
        parse: conanList,
        actions: [
            { label: 'Kick', command: 'kickplayer {name}' },
            { label: 'Ban', command: 'banplayer {id}', confirm: true },
        ],
    },
    quickActions: [
        // The server saves continuously: it has no save command.
        { label: 'List Players', command: 'listplayers' },
        { label: 'Broadcast', command: 'broadcast <message>' },
        { label: 'Kick Player', command: 'kickplayer <player>' },
        { label: 'Ban Player', command: 'banplayer <userid>', confirm: true },
        { label: 'Unban Player', command: 'unbanplayer <userid>' },
        { label: 'List Bans', command: 'listbans' },
        { label: 'All Commands', command: 'help' },
        { label: 'Shutdown Server', command: 'shutdown', confirm: true },
    ],
    quickSetup: {
        fields: [
            { id: 'name', label: 'Server name', default: 'My Conan Exiles Server' },
            { id: 'password', label: 'Join password (leave empty for none)', default: '', secret: true },
            { id: 'players', label: 'Max players', default: '40', min: 1, max: 40 },
            {
                id: 'map', label: 'Map', type: 'select', default: 'exiled',
                options: [{ value: 'exiled', label: 'The Exiled Lands' }, { value: 'siptah', label: 'Isle of Siptah (needs the Siptah add-on to join)' }],
            },
        ],
        files: [
            'ConanSandbox\\Saved\\Config\\WindowsServer\\Engine.ini',
            'ConanSandbox\\Saved\\Config\\WindowsServer\\Game.ini',
            'ConanSandbox\\Saved\\Config\\WindowsServer\\ServerSettings.ini',
        ],
        lists: ['ConanSandbox\\Saved'],
        read({ files, lists }) {
            const [engine, game, settings] = this.files.map(relPath => files[relPath] || '');
            const saves = lists['ConanSandbox\\Saved'] || [];
            return {
                name: readIni(engine, 'OnlineSubsystem', 'ServerName'),
                password: readIni(settings, 'ServerSettings', 'ServerPassword'),
                players: readIni(game, '/Script/Engine.GameSession', 'MaxPlayers'),
                map: saves.includes('dlc_siptah.db') && !saves.some(name => /^game(_\d+)?\.db$/.test(name)) ? 'siptah' : null,
            };
        },
        ports({ files }) {
            return { rcon: Number(readIni(files['ConanSandbox\\Saved\\Config\\WindowsServer\\Game.ini'] || '', 'RconPlugin', 'RconPort')) || undefined };
        },
        build({ name, password, players, map }, { installDir, ports, files, newPassword }) {
            const [engine, game, settings] = this.files.map(relPath => files[relPath] || '');
            const admin = readIni(settings, 'ServerSettings', 'AdminPassword') || newPassword();
            const rcon = readIni(game, 'RconPlugin', 'RconPassword') || admin;
            let gameIni = setIni(game, '/Script/Engine.GameSession', 'MaxPlayers', players);
            gameIni = setIni(gameIni, 'RconPlugin', 'RconEnabled', '1');
            gameIni = setIni(gameIni, 'RconPlugin', 'RconPassword', rcon);
            gameIni = setIni(gameIni, 'RconPlugin', 'RconPort', ports.rcon);
            let settingsIni = setIni(settings, 'ServerSettings', 'ServerPassword', password);
            settingsIni = setIni(settingsIni, 'ServerSettings', 'AdminPassword', admin);
            const contents = [setIni(engine, 'OnlineSubsystem', 'ServerName', name), gameIni, settingsIni];
            const level = map === 'siptah' ? '/Game/DLC_EXT/DLC_Siptah/Maps/DLC_Isle_of_Siptah' : '/Game/Maps/ConanSandbox/ConanSandbox';
            return {
                args: `${level} -log -Port=${ports.game} -QueryPort=${ports.query}`,
                apiPort: String(ports.rcon),
                apiPass: rcon,
                logPath: `${installDir}\\ConanSandbox\\Saved\\Logs`,
                writes: this.files.map((relPath, index) => ({ relPath, content: contents[index] })),
            };
        },
        readyText: /Startup report/,
        adminPassword: true,
        joinHelp: (address, port, password) => [
            'Start Conan Exiles, choose Play Online, then Direct Connect.',
            `Enter ${address}:${port}${password ? ` and the password ${password}` : ''}.`,
            'For admin powers, open Settings in the game, choose Server Settings and Make Me Admin.',
        ],
    },
    parseForRsm(fileContentsMap, { installDir }) {
        const engineContent = fileContentsMap['Engine.ini'] || '';
        const gameContent   = fileContentsMap['Game.ini']   || '';
        function parseIni(content, section, key) {
            const secM = content.match(new RegExp(`\\[${section.replace(/\//g, '\\/')}\\]([\\s\\S]*?)(?=\\[|$)`, 'i'));
            if (!secM) return null;
            const match = secM[1].match(new RegExp(`^\\s*${key}\\s*=\\s*(.*)$`, 'mi'));
            return match ? match[1].trim() : null;
        }
        // RCON lives in Game.ini under [RconPlugin] -- NOT Engine.ini. Verified
        // against the official Conan Exiles wiki and hosting-provider docs.
        const apiPort  = parseIni(gameContent, 'RconPlugin', 'RconPort')     || '25575';
        const apiPass  = parseIni(gameContent, 'RconPlugin', 'RconPassword') || '';
        const gamePort = parseIni(engineContent, 'URL', 'Port')             || '7777';
        return {
            args: `/Game/Maps/ConanSandbox/ConanSandbox -log -Port=${gamePort}`,
            apiPort,
            apiPass,
            // -log writes here. Auto-filled since the path is fixed relative to
            // the install dir -- the folder itself won't exist until the server
            // has run once (see the Pre-Configuration note in the docs).
            logPath: installDir ? `${installDir}\\ConanSandbox\\Saved\\Logs` : '',
        };
    },
};
