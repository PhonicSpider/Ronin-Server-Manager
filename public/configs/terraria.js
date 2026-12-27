import { terrariaList } from './player-parsers.js';
import { win, line, baseName } from './server-files.js';
import { setLine, readLine } from './config-writers.js';

// Where the game itself keeps worlds, under Documents.
const WORLDS = 'My Games\\Terraria\\Worlds';
const profileWorlds = ({ documentLists }) => (documentLists?.[WORLDS] || []).filter(file => /\.wld$/i.test(file));
const configuredWorld = ({ files }) => Boolean(readLine(files['serverconfig.txt'] || '', 'world'));

export const terraria = {
    // Backups, updates and the portal's join details.
    // Uninstalling from Citadel needs one of these in the backup.
    worldFiles: /^World\//i,
    saveLocations: ({ arg, resolve, read, root, dirs }) => {
        const config = read(resolve(arg('config') || 'serverconfig.txt'));
        const named = arg('world') || line(config, 'world');
        const folder = win.join(dirs.documents, 'My Games', 'Terraria', 'Worlds');
        const world = named ? resolve(named) : (line(config, 'worldpath') || folder);
        return [
            ['World', world],
            ...(named ? [['Previous world', `${world}.bak`]] : []),
            ['Settings', win.join(root, 'serverconfig.txt')],
        ];
    },
    portSettings: {
        game: { arg: 'port', path: ({ arg, resolve }) => resolve(arg('config') || 'serverconfig.txt'), set: (text, port) => setLine(text, 'port', port) },
    },
    connection: ({ arg, read, resolve }) => {
        const text = read(resolve(arg('config') || 'serverconfig.txt'));
        return {
            world: baseName(arg('world') || line(text, 'world')).replace(/\.wld$/i, '') || line(text, 'worldname'),
            players: arg('players') || arg('maxplayers') || line(text, 'maxplayers'),
            ports: { game: arg('port') || line(text, 'port') },
        };
    },
    upkeep: {
        save: ['save'],
        announce: text => `say ${text}`,
    },

    meta: {
        displayName: 'Terraria',
        icon: 'logos/trLogo.png',
    },
    forge: {
        appId: '105600',
        // Steam reports success to an anonymous download but delivers no files.
        autoInstall: false,
        relExe: 'TerrariaServer.exe',
    },
    backend: {
        category: 'DIRECT_CONSOLE',
        playerListCommand: 'playing',
        // "No players connected.", "1 player connected." or "N players connected."
        playersFromConsole: (text) => {
            if (/No players connected/i.test(text)) return '0 connected';
            const match = text.match(/(\d+)\s+players?\s+connected/i);
            return match ? `${match[1]} connected` : null;
        },
        // Not consumed today -- Terraria is DIRECT_CONSOLE (stdin/stdout
        // piped directly), not file-tailed. Kept for config-schema consistency.
        logNoisePatterns: [],
        // How RSM asks this game to save and quit before closing the process.
        // "exit" saves the world and shuts down ("exit-nosave" does not).
        gracefulStop: { transport: 'stdin', commands: ['save', 'exit'], timeoutSeconds: 30 },
    },
    gameFiles: {
        configs: [
            { label: 'Server Config', file: 'serverconfig.txt' },
        ],
    },
    label: 'SERVER EXECUTABLE (TerrariaServer.exe)',
    blocks: {
        path: 'block',
        workingDir: 'block',
        args: 'block',
        log: 'none',
        port: 'none',
        portPass: 'none',
    },
    defaults: {
        newName: 'e.g. Terraria Expert World',
        exePath: 'C:\\Servers\\Terraria\\TerrariaServer.exe',
        workingDir: 'C:\\Servers\\Terraria',
        customArgs: '-config serverconfig.txt -port 7777 -players 8',
    },
    varInputs: {
        newName: 'placeholder',
        exePath: 'placeholder',
        workingDir: 'placeholder',
        customArgs: 'value',
    },
    firewallPorts: [
        { id: 'game', label: 'Game Port', default: 7777, tcp: true, udp: false, description: 'Player connections' },
    ],
    // The player list and what can be done to one player (player-roster.js).
    players: {
        via: 'console',
        command: 'playing',
        parse: terrariaList,
        actions: [
            { label: 'Kick', command: 'kick {name}' },
            { label: 'Ban', command: 'ban {name}', confirm: true },
        ],
    },
    quickActions: [
        { label: 'List Players', command: 'playing' },
        { label: 'Save World', command: 'save' },
        { label: 'Send Message', command: 'say <message>' },
        { label: 'Message Of The Day', command: 'motd <message>' },
        { label: 'Set Dawn', command: 'dawn' },
        { label: 'Set Noon', command: 'noon' },
        { label: 'Set Dusk', command: 'dusk' },
        { label: 'Set Midnight', command: 'midnight' },
        { label: 'Settle Liquids', command: 'settle' },
        { label: 'World Time', command: 'time' },
        { label: 'Server Version', command: 'version' },
        { label: 'Kick Player', command: 'kick <player>' },
        { label: 'Ban Player', command: 'ban <player>', confirm: true },
        { label: 'All Commands', command: 'help' },
        { label: 'Save And Exit', command: 'exit', confirm: true },
        { label: 'Exit Without Saving', command: 'exit-nosave', confirm: true },
    ],
    quickSetup: {
        fields: [
            { id: 'name', label: 'World name', default: 'My Terraria World', notServerName: true },
            {
                // Choices depend on the folder and on the worlds on this PC.
                id: 'world', label: 'World', type: 'select', default: '', options: [],
                required: 'Choose which world to use, or Make a new world.',
                found(context) {
                    if (configuredWorld(context)) return [{ value: 'keep', label: 'Keep the one in serverconfig.txt' }];
                    const worlds = profileWorlds(context);
                    return [
                        ...(worlds.length ? [{ value: '', label: 'Choose a world' }] : []),
                        { value: 'new', label: 'Make a new world' },
                        ...worlds.map(file => ({ value: file, label: file.replace(/\.wld$/i, '') })),
                    ];
                },
            },
            { id: 'password', label: 'Join password (leave empty for none)', default: '', secret: true },
            { id: 'players', label: 'Max players', default: '8', min: 1, max: 255 },
            {
                id: 'size', label: 'World size (for a new world)', type: 'select', default: '2',
                options: [{ value: '1', label: 'Small' }, { value: '2', label: 'Medium' }, { value: '3', label: 'Large' }],
            },
        ],
        files: ['serverconfig.txt'],
        documentLists: [WORLDS],
        read(context) {
            const text = context.files['serverconfig.txt'] || '';
            const unchosen = profileWorlds(context).length ? '' : 'new';
            return {
                world: configuredWorld(context) ? 'keep' : unchosen,
                name: readLine(text, 'worldname'), password: readLine(text, 'password'),
                players: readLine(text, 'maxplayers'), size: readLine(text, 'autocreate'),
            };
        },
        ports({ files }) {
            return { game: Number(readLine(files['serverconfig.txt'] || '', 'port')) };
        },
        build({ name, password, players, size, world }, { installDir, ports, files, documentsDir }) {
            const existing = files['serverconfig.txt'] || '';
            // A world that is already chosen is never replaced.
            const folder = `${documentsDir}\\${WORLDS}`;
            let chosen = {};
            if (!readLine(existing, 'world')) {
                chosen = /\.wld$/i.test(world)
                    ? { worldpath: folder, world: `${folder}\\${world}` }
                    : { worldpath: `${installDir}\\Worlds`, world: `${installDir}\\Worlds\\RSMWorld.wld`, autocreate: size, worldname: name };
            }
            const content = Object.entries({ ...chosen, password, maxplayers: players, port: ports.game })
                .reduce((text, [key, value]) => setLine(text, key, value), existing);
            return {
                args: `-config serverconfig.txt -port ${ports.game} -players ${players}`,
                logPath: '',
                writes: [{ relPath: 'serverconfig.txt', content }],
            };
        },
        readyText: /Server started/,
        joinHelp: (address, port, password) => [
            'Start Terraria, choose Multiplayer, then Join via IP.',
            `Pick your character, enter ${address} and then port ${port}.`,
            ...(password ? [`Type the password ${password} when asked.`] : []),
        ],
    },
    parseForRsm(fileContentsMap) {
        const content = fileContentsMap['serverconfig.txt'] || '';
        function parseProp(key) {
            const match = content.match(new RegExp(`^\\s*${key}\\s*=?\\s*(.*)$`, 'm'));
            return match ? match[1].trim() : null;
        }
        const port = parseProp('port') || '7777';
        return {
            args: `-config serverconfig.txt -port ${port} -players 8`,
            apiPort: '',
            apiPass: '',
            logPath: '',
        };
    },
};
