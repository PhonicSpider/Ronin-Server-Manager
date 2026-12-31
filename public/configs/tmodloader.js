import { terrariaNobody } from './player-parsers.js';
import { win, line, baseName } from './server-files.js';
import { setLine, readLine } from './config-writers.js';
import { terraria } from './terraria.js';

const CONFIG = 'serverconfig.txt';
// Its own save folder, so mods and settings stay with this server.
const SAVE = 'tml-save';
const WORLD = 'Worlds\\RSMWorld.wld';
// The official start script fetches the right .NET on its first run. Its .bat
// opens a separate window, so the script is run with the bundled shell instead.
const START = `bash ./start-tModLoaderServer.sh -nosteam -tmlsavedirectory ${SAVE} -config ${CONFIG}`;

export const tmodloader = {
    // Uninstalling from Citadel needs one of these in the backup.
    worldFiles: /^World\//i,
    saveLocations: ({ resolve, read, root }) => {
        const world = line(read(resolve(CONFIG)), 'world');
        const file = world ? resolve(world) : win.join(root, WORLD);
        return [
            ['World', file], ['Mod data for the world', file.replace(/\.wld$/i, '.twld')],
            ['Mods', win.join(root, SAVE, 'Mods')], ['Mod settings', win.join(root, SAVE, 'ModConfigs')],
            ['Settings', win.join(root, CONFIG)],
        ];
    },
    portSettings: {
        game: { path: ({ at }) => at(CONFIG), set: (text, port) => setLine(text, 'port', port) },
    },
    connection: ({ setting }) => {
        const text = setting(CONFIG);
        return {
            world: line(text, 'worldname') || baseName(line(text, 'world')).replace(/\.wld$/i, ''),
            players: line(text, 'maxplayers'),
            ports: { game: line(text, 'port') },
        };
    },
    upkeep: terraria.upkeep,

    nobodyOn: terrariaNobody,
    meta: { displayName: 'tModLoader', icon: 'logos/tmodloaderLogo.png' },
    forge: {
        appId: null,
        // Steam gives no files to an anonymous login; the makers publish them here.
        release: { repository: 'tModLoader/tModLoader', asset: 'tModLoader.zip' },
        relExe: 'LaunchUtils\\busybox64.exe',
    },
    backend: {
        category: 'DIRECT_CONSOLE',
        // It reads its console as two-byte text; plain text is never understood.
        consoleEncoding: 'utf16le',
        playerListCommand: 'playing',
        playersFromConsole: terraria.backend.playersFromConsole,
        logNoisePatterns: [],
        gracefulStop: { transport: 'stdin', commands: ['save', 'exit'], timeoutSeconds: 60 },
    },
    gameFiles: { configs: [{ label: 'Server Config', file: CONFIG }] },
    label: 'SERVER EXECUTABLE (LaunchUtils\\busybox64.exe)',
    blocks: { path: 'block', workingDir: 'block', args: 'block', log: 'none', port: 'none', portPass: 'none' },
    defaults: {
        newName: 'e.g. Modded Terraria',
        exePath: 'C:\\Servers\\tModLoader\\LaunchUtils\\busybox64.exe',
        workingDir: 'C:\\Servers\\tModLoader',
        customArgs: START,
    },
    varInputs: { newName: 'placeholder', exePath: 'placeholder', workingDir: 'placeholder', customArgs: 'value' },
    firewallPorts: [{ id: 'game', label: 'Game Port', default: 7777, tcp: true, udp: false, description: 'Player connections' }],
    // The player list and what can be done to one player (player-roster.js).
    players: terraria.players,
    quickActions: [
        { label: 'List Players', command: 'playing' },
        { label: 'List Mods', command: 'modlist' },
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
            { id: 'name', label: 'World name', default: 'My Modded World', notServerName: true },
            { id: 'password', label: 'Join password (leave empty for none)', default: '', secret: true },
            { id: 'players', label: 'Max players', default: '8', min: 1, max: 255 },
            {
                id: 'size', label: 'World size (for a new world)', type: 'select', default: '2',
                options: [{ value: '1', label: 'Small' }, { value: '2', label: 'Medium' }, { value: '3', label: 'Large' }],
            },
        ],
        files: [CONFIG],
        read({ files }) {
            const text = files[CONFIG] || '';
            return {
                name: readLine(text, 'worldname'), password: readLine(text, 'password'),
                players: readLine(text, 'maxplayers'), size: readLine(text, 'autocreate'),
            };
        },
        ports: ({ files }) => ({ game: Number(readLine(files[CONFIG] || '', 'port')) }),
        build({ name, password, players, size }, { installDir, ports, files }) {
            const existing = files[CONFIG] || '';
            // A world that is already chosen is never replaced.
            const chosen = readLine(existing, 'world') ? {}
                : { worldpath: `${installDir}\\Worlds`, world: `${installDir}\\${WORLD}`, autocreate: size, worldname: name };
            const content = Object.entries({ ...chosen, password, maxplayers: players, port: ports.game, upnp: '0' })
                .reduce((text, [key, value]) => setLine(text, key, value), existing);
            return { args: START, logPath: '', writes: [{ relPath: CONFIG, content }] };
        },
        readyText: /Server started/,
        joinHelp: (address, port, password) => [
            'Start tModLoader with the same mods the server uses.',
            `Choose Multiplayer, then Join via IP, and enter ${address} and then port ${port}.`,
            ...(password ? [`Type the password ${password} when asked.`] : []),
        ],
    },
    parseForRsm() {
        return { args: START, apiPort: '', apiPass: '', logPath: '' };
    },
};
