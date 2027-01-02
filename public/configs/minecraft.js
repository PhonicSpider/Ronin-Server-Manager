import { minecraftList, minecraftValue, minecraftInventory } from './player-parsers.js';
import { win, line } from './server-files.js';
import { setLine, readLine } from './config-writers.js';

// Fabric, Quilt and older Forge add their own file beside Minecraft's. Starting
// the plain one on a modded world would lose the modded blocks.
const LOADER_JAR = /^(fabric-server-launch|fabric-server-mc.*|quilt-server-launch|forge-.*|neoforge-.*)\.jar$/i;
const MORE = 'Use More settings to choose how it starts.';
// Written by Server Manager into a folder it set up (minecraft-install.js).
export const MARKER = 'rsm-minecraft.json';
const MEMORY_CHOICES = ['2', '4', '6', '8', '12', '16'];

function setUpBy(text) {
    if (!text) return null;
    try { return JSON.parse(text); }
    catch { throw new Error(`${MARKER} in this folder is damaged. ${MORE}`); }
}

// How the server is started: what Server Manager installed, or the jar found in the folder.
function startArguments(files, names) {
    const launch = setUpBy(files[MARKER])?.launch;
    if (launch) return launch;
    const jar = serverJar(names.filter(file => /\.jar$/i.test(file)), names);
    return `-jar ${jar === 'server.jar' ? jar : `"${jar}"`}`;
}

function serverJar(jars, names) {
    const loaders = jars.filter(file => LOADER_JAR.test(file) && !/installer/i.test(file));
    if (loaders.length === 1) return loaders[0];
    if (loaders.length > 1 || names.some(name => name.toLowerCase() === 'mods')) {
        throw new Error(`This folder has mods and RSM cannot tell which file starts them. ${MORE}`);
    }
    const plain = jars.find(file => file.toLowerCase() === 'server.jar') || (jars.length === 1 ? jars[0] : null);
    if (plain) return plain;
    if (jars.length) throw new Error(`There are several .jar files here, so RSM cannot tell which one is the server. ${MORE}`);
    throw new Error('Put the server file, server.jar from minecraft.net, in this folder first.');
}

export const minecraft = {
    // Backups, updates and the portal's join details.
    // Uninstalling from Citadel needs one of these in the backup.
    worldFiles: /^World\//i,
    saveLocations: ({ root, read }) => {
        const level = line(read(win.join(root, 'server.properties')), 'level-name') || 'world';
        return [
            ['World', win.join(root, level)], ['Nether', win.join(root, `${level}_nether`)], ['End', win.join(root, `${level}_the_end`)],
            ...['server.properties', 'ops.json', 'whitelist.json', 'banned-players.json', 'banned-ips.json'].map(name => [name, win.join(root, name)]),
        ];
    },
    portSettings: {
        game: { path: ({ at }) => at('server.properties'), set: (text, port) => setLine(text, 'server-port', port) },
    },
    connection: ({ setting }) => {
        const text = setting('server.properties');
        return { world: line(text, 'level-name'), players: line(text, 'max-players'), ports: { game: line(text, 'server-port') } };
    },
    upkeep: {
        save: ['save-all'],
        announce: text => `say ${text}`,
    },

    meta: {
        displayName: 'Minecraft',
        icon: 'logos/mcLogo.png',
    },
    forge: {
        appId: null,
        requiresExternalExe: true,
        exeLabel: 'Java Executable (javaw.exe or java.exe)',
    },
    backend: {
        category: 'DIRECT_CONSOLE',
        playerListCommand: 'list',
        playersFromConsole: (text) => {
            const match = text.match(/There are (\d+) of a max of (\d+) players/i);
            return match ? `${match[1]} / ${match[2]}` : null;
        },
        // Not consumed today -- Minecraft is DIRECT_CONSOLE (stdin/stdout
        // piped directly), not file-tailed. Kept for config-schema consistency.
        logNoisePatterns: [],
        // How RSM asks this game to save and quit before closing the process.
        // Java console: save-all flushes the world, stop saves and exits.
        gracefulStop: { transport: 'stdin', commands: ['save-all', 'stop'], timeoutSeconds: 60 },
    },
    gameFiles: {
        configs: [
            { label: 'Server Properties', file: 'server.properties' },
            { label: 'Ops List',          file: 'ops.json' },
        ],
    },
    label: 'JAVA EXECUTABLE (javaw.exe)',
    blocks: {
        path: 'block',
        workingDir: 'block',
        args: 'block',
        log: 'none',
        port: 'none',
        portPass: 'none',
    },
    defaults: {
        newName: 'e.g. Minecraft Survival Hub',
        exePath: 'C:\\Program Files\\Java\\...\\java.exe',
        workingDir: 'C:\\Servers\\Minecraft_Server',
        customArgs: '-Xmx4G -Xms2G -jar server.jar nogui',
    },
    varInputs: {
        newName: 'placeholder',
        exePath: 'placeholder',
        workingDir: 'placeholder',
        customArgs: 'value',
    },
    firewallPorts: [
        { id: 'game', label: 'Game Port', default: 25565, tcp: true, udp: false, description: 'Player connections' },
        { id: 'rcon', label: 'RCON', default: 25575, tcp: false, udp: false, description: 'Remote admin console -- closed by default -- RSM reaches it over localhost' },
    ],
    // The player list and what can be done to one player (player-roster.js).
    players: {
        // RCON answers each question by itself; the console would mix it with the log.
        via: 'rcon',
        problem: server => (server.apiPort && server.apiPass ? null : 'Turn on RCON in server.properties to see who is on.'),
        command: 'list',
        parse: minecraftList,
        extra: [
            { label: 'Level', command: 'data get entity {name} XpLevel', parse: minecraftValue },
            { label: 'Health', command: 'data get entity {name} Health', parse: minecraftValue },
            { label: 'Mode', command: 'data get entity {name} playerGameType', parse: reply => ['Survival', 'Creative', 'Adventure', 'Spectator'][minecraftValue(reply)] ?? null },
            { label: 'Location', command: 'data get entity {name} Pos', parse: minecraftValue },
        ],
        inventory: { command: 'data get entity {name} Inventory', parse: minecraftInventory },
        actions: [
            { label: 'Private Message', command: 'tell {name} <message>' },
            { label: 'Make Operator', command: 'op {name}' },
            { label: 'Remove Operator', command: 'deop {name}' },
            { label: 'Survival Mode', command: 'gamemode survival {name}' },
            { label: 'Creative Mode', command: 'gamemode creative {name}' },
            { label: 'Add To Whitelist', command: 'whitelist add {name}' },
            { label: 'Kick', command: 'kick {name}' },
            { label: 'Ban', command: 'ban {name}', confirm: true },
        ],
    },
    quickActions: [
        { label: 'List Players', command: 'list' },
        { label: 'Save World', command: 'save-all' },
        { label: 'Send Message', command: 'say <message>' },
        { label: 'Set Day', command: 'time set day' },
        { label: 'Set Night', command: 'time set night' },
        { label: 'Clear Weather', command: 'weather clear' },
        { label: 'Change Difficulty', command: 'difficulty <level>' },
        { label: 'Whitelist On', command: 'whitelist on' },
        { label: 'Whitelist Off', command: 'whitelist off' },
        { label: 'Show Whitelist', command: 'whitelist list' },
        { label: 'Add To Whitelist', command: 'whitelist add <player>' },
        { label: 'Remove From Whitelist', command: 'whitelist remove <player>' },
        { label: 'Make Operator', command: 'op <player>' },
        { label: 'Remove Operator', command: 'deop <player>' },
        { label: 'Kick Player', command: 'kick <player>' },
        { label: 'Ban Player', command: 'ban <player>', confirm: true },
        { label: 'Unban Player', command: 'pardon <player>' },
        { label: 'Show Ban List', command: 'banlist' },
        { label: 'World Seed', command: 'seed' },
        { label: 'Stop Server', command: 'stop', confirm: true },
    ],
    quickSetup: {
        exe: 'java',
        fields: [
            { id: 'name', label: 'Server message (shown in the server list)', default: 'My Minecraft Server', notServerName: true },
            { id: 'players', label: 'Max players', default: '20', min: 1, max: 100 },
            {
                id: 'memory', label: 'Memory for the server', type: 'select', default: '',
                options: [{ value: '', label: 'Automatic' }, ...MEMORY_CHOICES.map(value => ({ value, label: `${value} GB` }))],
            },
            {
                id: 'eula', label: 'I accept the Minecraft licence (EULA)', type: 'checkbox',
                required: 'Tick the box to accept the Minecraft licence (EULA) to continue.',
                link: { page: 'eula', text: 'Read the licence' },
                note: 'Needs Java, free from adoptium.net.',
            },
        ],
        files: ['server.properties', 'eula.txt', MARKER],
        lists: ['.'],
        read({ files }) {
            const properties = files['server.properties'] || '';
            return {
                name: readLine(properties, 'motd'),
                players: readLine(properties, 'max-players'),
                eula: readLine(files['eula.txt'] || '', 'eula') === 'true' ? 'yes' : '',
            };
        },
        ports({ files }) {
            const properties = files['server.properties'] || '';
            return { game: Number(readLine(properties, 'server-port')), rcon: Number(readLine(properties, 'rcon.port')) };
        },
        build({ name, players, memory }, { installDir, ports, files, lists, memoryGB, newPassword }) {
            const start = startArguments(files, lists['.'] || []);
            const existing = files['server.properties'] || '';
            const rcon = readLine(existing, 'rcon.password') || newPassword();
            const properties = Object.entries({
                motd: name, 'max-players': players, 'server-port': ports.game, 'query.port': ports.game,
                'enable-rcon': 'true', 'rcon.port': ports.rcon, 'rcon.password': rcon,
            }).reduce((text, [key, value]) => setLine(text, key, value), existing);
            // A quarter of the PC's memory, from 2 to 4 GB.
            const most = Number(memory) || Math.min(4, Math.max(2, Math.floor(memoryGB / 4)));
            return {
                args: `-Xmx${most}G -Xms2G ${start} nogui`,
                apiPort: String(ports.rcon),
                apiPass: rcon,
                logPath: `${installDir}\\logs\\latest.log`,
                writes: [
                    { relPath: 'server.properties', content: properties },
                    { relPath: 'eula.txt', content: setLine(files['eula.txt'] || '', 'eula', 'true') },
                ],
            };
        },
        readyText: /Done \([0-9.,]+s\)!/,
        adminPassword: false,
        joinHelp: (address, port) => [
            'Start Minecraft, choose Multiplayer, then Add Server.',
            `Enter ${address}:${port} as the server address.`,
            'To make yourself an admin, type op followed by your player name in the console here.',
        ],
    },
    parseForRsm(fileContentsMap, { exePath }) {
        const content = fileContentsMap['server.properties'] || '';
        function parseProp(key) {
            const match = content.match(new RegExp(`^\\s*${key}\\s*=\\s*(.*)$`, 'm'));
            return match ? match[1].trim() : null;
        }
        const apiPort = parseProp('rcon\\.port')     || '25575';
        const apiPass = parseProp('rcon\\.password') || '';
        return {
            args: exePath ? `-Xmx4G -Xms4G -jar server.jar nogui` : '-Xmx4G -Xms4G -jar server.jar nogui',
            apiPort,
            apiPass,
            logPath: '',
        };
    },
};
