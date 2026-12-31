import { sevenDaysList, sevenDaysInventory, sevenDaysNobody } from './player-parsers.js';
import { win, xml } from './server-files.js';
import { setXmlProperty, readXmlProperty } from './config-writers.js';

export const sevenDaysToDie = {
    // Backups, updates and the portal's join details.
    // Uninstalling from Citadel needs one of these in the backup.
    worldFiles: /^Saves\//i,
    saveLocations: ({ arg, resolve, read, root, dirs }) => {
        const file = resolve(arg('configfile') || 'serverconfig.xml');
        const config = read(file);
        const data = resolve(xml(config, 'UserDataFolder')) || win.join(dirs.appData, '7DaysToDie');
        const world = xml(config, 'GameWorld');
        const game = xml(config, 'GameName');
        const oneWorld = world && game && world !== 'RWG';
        const saved = oneWorld ? win.join(data, 'Saves', world, game) : win.join(data, 'Saves');
        // The admin list sits beside the worlds; the whole Saves folder already has it.
        const admins = oneWorld ? [['Admins', win.join(data, 'Saves', xml(config, 'AdminFileName') || 'serveradmin.xml')]] : [];
        return [['Saves', saved], ['Generated worlds', win.join(data, 'GeneratedWorlds')], ['Settings', file], ...admins];
    },
    portSettings: {
        game: { path: ({ file }) => file('Settings'), set: (text, port) => setXmlProperty(text, 'ServerPort', port) },
        telnet: { path: ({ file }) => file('Settings'), set: (text, port) => setXmlProperty(text, 'TelnetPort', port) },
    },
    connection: ({ file, read }) => {
        const text = read(file('Settings'));
        const world = xml(text, 'GameWorld');
        const game = Number(xml(text, 'ServerPort'));
        return {
            world: world === 'RWG' ? xml(text, 'GameName') : world,
            players: xml(text, 'ServerMaxPlayerCount'),
            ports: { ...(game ? { game, steam1: game + 1, steam2: game + 2, crossplay: game + 3 } : {}), telnet: xml(text, 'TelnetPort') },
        };
    },
    upkeep: {
        save: ['saveworld'],
        announce: text => `say "${text}"`,
    },

    nobodyOn: sevenDaysNobody,
    meta: {
        displayName: '7 Days to Die',
        icon: 'logos/sevenDaysLogo.png',
    },
    forge: {
        appId: '294420',
        relExe: '7DaysToDieServer.exe',
    },
    backend: {
        // The dedicated server does not read its own console input; RSM sends
        // commands over its telnet console and tails the log file.
        category: 'POWERSHELL_BRIDGE',
        playerListCommand: 'listplayers',
        // RSM connects once for every command and player count; each visit is
        // logged several times over.
        logNoisePatterns: [
            'telnet connection from', 'telnet connection closed', 'thread telnetclient_',
            'connection closed by host in telnetclient_', "executing command 'listplayers' by telnet",
        ],
        // Lines that say why the game closed itself. Epic has been refusing this
        // sign-in now and then since late December 2026; the game does not retry.
        startFailures: [{
            pattern: /ERR NoLoginTicket/,
            message: "Epic's sign-in service turned this server away, so 7 Days to Die closed itself. Your settings are not the cause. Wait a while and start it again.",
        }],
        // How RSM asks this game to save and quit before closing the process.
        // "shutdown" is the clean stop command.
        gracefulStop: { transport: 'telnet', commands: ['saveworld', 'shutdown'], timeoutSeconds: 60 },
    },
    gameFiles: {
        configs: [
            { label: 'serverconfig.xml', file: 'serverconfig.xml' },
        ],
    },
    label: 'SERVER EXECUTABLE (7DaysToDieServer.exe)',
    blocks: {
        path: 'block',
        workingDir: 'block',
        args: 'block',
        log: 'block',
        port: 'block',
        portPass: 'block',
    },
    defaults: {
        newName: 'e.g. 7 Days - Wasteland',
        exePath: '...\\7DaysToDieServer.exe',
        workingDir: 'C:\\Servers\\7DaysToDie',
        customArgs: '-configfile="serverconfig.xml" -logfile "output_log.txt" -quit -batchmode -nographics -dedicated',
        portId: 'Telnet Port',
        portPass: 'Telnet Password',
        logPath: 'C:\\Path\\To\\7DaysToDie\\output_log.txt',
    },
    varInputs: {
        newName: 'placeholder',
        exePath: 'placeholder',
        workingDir: 'placeholder',
        customArgs: 'value',
        portId: 'placeholder',
        portPass: 'placeholder',
        logPath: 'placeholder',
    },
    // The port Server Manager sends commands to (Launch Settings).
    adminPort: 'telnet',
    firewallPorts: [
        { id: 'game', label: 'Game Port', default: 26900, tcp: true, udp: true, description: 'Player connections' },
        { id: 'steam1', label: 'Game Port +1', default: 26901, tcp: false, udp: true, description: 'Steam networking (UDP)' },
        { id: 'steam2', label: 'Game Port +2', default: 26902, tcp: false, udp: true, description: 'Steam networking (UDP)' },
        { id: 'crossplay', label: 'Game Port +3', default: 26903, tcp: false, udp: true, description: 'Crossplay (UDP)' },
        { id: 'telnet', label: 'Telnet', default: 8081, tcp: false, udp: false, description: 'Admin console (Telnet) -- closed by default -- RSM reaches it over localhost' },
        { id: 'control', label: 'Control Panel', default: 8080, tcp: false, udp: false, description: 'Web control panel -- closed by default -- RSM reaches it over localhost' },
    ],
    // The player list and what can be done to one player (player-roster.js).
    players: {
        command: 'listplayers',
        parse: sevenDaysList,
        inventory: { command: 'showinventory {id}', parse: sevenDaysInventory },
        actions: [
            { label: 'Make Admin', command: 'admin add {id} 0' },
            { label: 'Remove Admin', command: 'admin remove {id}' },
            { label: 'Add To Whitelist', command: 'whitelist add {id}' },
            { label: 'Kick', command: 'kick {id}' },
            { label: 'Ban', command: 'ban add {id} 1 day', confirm: true },
        ],
    },
    quickActions: [
        { label: 'List Players', command: 'listplayers' },
        { label: 'Save World', command: 'saveworld' },
        { label: 'Send Message', command: 'say "<message>"' },
        { label: 'Game Time', command: 'gettime' },
        { label: 'Set To Day', command: 'settime day' },
        { label: 'Set Time', command: 'settime <day> <hour> <minute>' },
        { label: 'Server Version', command: 'version' },
        { label: 'All Commands', command: 'help' },
        { label: 'Kick Player', command: 'kick <player>' },
        { label: 'Ban Player', command: 'ban add <player> 1 day', confirm: true },
        { label: 'Unban Player', command: 'ban remove <player>' },
        { label: 'List Bans', command: 'ban list' },
        { label: 'Make Admin', command: 'admin add <player> 0' },
        { label: 'List Admins', command: 'admin list' },
        { label: 'Add To Whitelist', command: 'whitelist add <player>' },
        { label: 'Shutdown Server', command: 'shutdown', confirm: true },
    ],
    quickSetup: {
        fields: [
            { id: 'name', label: 'Server name', default: 'My 7 Days to Die Server' },
            { id: 'password', label: 'Join password (leave empty for none)', default: '', secret: true },
            { id: 'players', label: 'Max players', default: '8', min: 1, max: 64 },
            {
                id: 'world', label: 'World', type: 'select', default: 'Navezgane',
                options: [
                    { value: 'Navezgane', label: 'Navezgane (the made-by-hand map)' },
                    { value: 'Pregen06k01', label: 'Ready-made map 6k (1)' },
                    { value: 'Pregen06k02', label: 'Ready-made map 6k (2)' },
                    { value: 'Pregen08k01', label: 'Ready-made map 8k (1)' },
                    { value: 'Pregen08k02', label: 'Ready-made map 8k (2)' },
                    { value: 'keep', label: 'Keep what the settings file says' },
                ],
            },
        ],
        files: ['serverconfig.xml'],
        read({ files }) {
            const content = files['serverconfig.xml'] || '';
            const world = readXmlProperty(content, 'GameWorld');
            const listed = ['Navezgane', 'Pregen06k01', 'Pregen06k02', 'Pregen08k01', 'Pregen08k02'].includes(world);
            return {
                name: readXmlProperty(content, 'ServerName'),
                password: readXmlProperty(content, 'ServerPassword'),
                players: readXmlProperty(content, 'ServerMaxPlayerCount'),
                world: !world || listed ? world : 'keep',
            };
        },
        ports({ files }) {
            const content = files['serverconfig.xml'] || '';
            const game = Number(readXmlProperty(content, 'ServerPort')) || 26900;
            return { game, steam1: game + 1, steam2: game + 2, crossplay: game + 3, telnet: Number(readXmlProperty(content, 'TelnetPort')) || 8081 };
        },
        build({ name, password, players, world }, { installDir, ports, files, fresh, newPassword }) {
            const existing = files['serverconfig.xml'] || '<?xml version="1.0"?>\n<ServerSettings>\n</ServerSettings>\n';
            const telnet = readXmlProperty(existing, 'TelnetPassword') || newPassword();
            const settings = {
                ServerName: name,
                ServerPassword: password,
                ServerMaxPlayerCount: players,
                ServerPort: ports.game,
                TelnetEnabled: 'true',
                TelnetPort: ports.telnet,
                TelnetPassword: telnet,
                ...(world === 'keep' ? {} : { GameWorld: world }),
                // A new server keeps its saves in its own folder, and starts with
                // crossplay off: it needs a sign-in most PCs cannot give it.
                ...(fresh ? {
                    UserDataFolder: `${installDir}\\UserData`, ServerAllowCrossplay: 'false',
                    ServerVisibility: '2', WebDashboardEnabled: 'false',
                } : {}),
            };
            const content = Object.entries(settings).reduce((xml, [key, value]) => setXmlProperty(xml, key, value), existing);
            return {
                args: `-configfile="${installDir}\\serverconfig.xml" -logfile "${installDir}\\output_log.txt" -quit -batchmode -nographics -dedicated`,
                apiPort: String(ports.telnet),
                apiPass: telnet,
                logPath: `${installDir}\\output_log.txt`,
                writes: [{ relPath: 'serverconfig.xml', content }],
            };
        },
        readyText: /StartGame done/,
        adminPassword: true,
        joinHelp: (address, port, password) => [
            'Start 7 Days to Die and choose Join a Game.',
            `Choose Connect to IP, then enter ${address} and port ${port}.`,
            ...(password ? [`Type the password ${password} when asked.`] : []),
        ],
    },
    parseForRsm(fileContentsMap, { installDir }) {
        const content = fileContentsMap['serverconfig.xml'] || '';
        function parseProp(name) {
            const match = content.match(new RegExp(`<property\\s+name="${name}"\\s+value="([^"]*)"`, 'i'));
            return match ? match[1] : null;
        }
        const apiPort = parseProp('TelnetPort')     || '8081';
        const apiPass = parseProp('TelnetPassword') || '';
        return {
            args: `-configfile="${installDir}\\serverconfig.xml" -logfile "${installDir}\\output_log.txt" -quit -batchmode -nographics -dedicated`,
            apiPort,
            apiPass,
            logPath: installDir + '\\output_log.txt',
        };
    },
};
