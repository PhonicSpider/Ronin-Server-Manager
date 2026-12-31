import { squadList, squadNobody } from './player-parsers.js';
import { win } from './server-files.js';
import { setLine, readLine } from './config-writers.js';

const FOLDER = 'SquadGame\\ServerConfig';
const SERVER = `${FOLDER}\\Server.cfg`;
const RCON = `${FOLDER}\\Rcon.cfg`;
const LOG = 'SquadGame\\Saved\\Logs\\SquadGame.log';
const unquoted = value => String(value ?? '').replace(/^"|"$/g, '');

export const squad = {
    // Squad keeps no world between matches; its settings are what is worth saving.
    saveLocations: ({ rootWith }) => [['Settings', win.join(rootWith('SquadGame'), FOLDER)]],
    portSettings: {
        game: { arg: 'Port' },
        query: { arg: 'QueryPort' },
        rcon: { path: ({ at }) => at(RCON), set: (text, port) => setLine(text, 'Port', port) },
    },
    connection: ({ arg, setting }) => {
        const server = setting(SERVER);
        return {
            world: unquoted(readLine(server, 'ServerName')),
            players: readLine(server, 'MaxPlayers'),
            ports: { game: arg('Port'), query: arg('QueryPort'), rcon: readLine(setting(RCON), 'Port') },
        };
    },
    upkeep: { announce: text => `AdminBroadcast ${text}` },

    nobodyOn: squadNobody,
    meta: { displayName: 'Squad', icon: 'logos/squadLogo.png' },
    forge: { appId: '403240', relExe: 'SquadGame\\Binaries\\Win64\\SquadGameServer.exe' },
    backend: {
        category: 'POWERSHELL_BRIDGE',
        playerListCommand: 'ListPlayers',
        // Every player count RSM asks for is otherwise logged.
        logNoisePatterns: ['logrconserver'],
        gracefulStop: { transport: 'ctrl-c', timeoutSeconds: 60 },
    },
    label: 'SERVER EXECUTABLE (SquadGameServer.exe)',
    blocks: { path: 'block', workingDir: 'block', args: 'block', log: 'block', port: 'block', portPass: 'block' },
    defaults: {
        newName: 'e.g. Squad - Alpha',
        exePath: '...\\SquadGame\\Binaries\\Win64\\SquadGameServer.exe',
        workingDir: 'C:\\Servers\\Squad',
        logPath: `...\\${LOG}`,
        portId: 'RCON Port',
        portPass: 'the password in Rcon.cfg',
        customArgs: '-log -Port=7787 -QueryPort=27165 -beaconport=15000',
    },
    varInputs: {
        newName: 'placeholder', exePath: 'placeholder', workingDir: 'placeholder', logPath: 'placeholder',
        portId: 'placeholder', portPass: 'placeholder', customArgs: 'value',
    },
    gameFiles: {
        configPath: FOLDER,
        configs: [{ label: 'Server', file: 'Server.cfg' }, { label: 'Remote console', file: 'Rcon.cfg' }],
    },
    // The port Server Manager sends commands to (Launch Settings).
    adminPort: 'rcon',
    firewallPorts: [
        { id: 'game', label: 'Game Port', default: 7787, tcp: false, udp: true, description: 'Player connections' },
        { id: 'query', label: 'Query Port', default: 27165, tcp: false, udp: true, description: 'Steam server browser' },
        { id: 'beacon', label: 'Beacon Port', default: 15000, tcp: false, udp: true, description: 'Joining the server' },
        { id: 'rcon', label: 'RCON', default: 21114, tcp: false, udp: false, description: 'Admin console (RCON) -- closed by default -- RSM reaches it over localhost' },
    ],
    // The player list and what can be done to one player (player-roster.js).
    players: {
        command: 'ListPlayers',
        parse: squadList,
        actions: [
            { label: 'Warn', command: 'AdminWarn "{name}" <message>' },
            { label: 'Kick', command: 'AdminKick "{name}" <reason>' },
            { label: 'Ban', command: 'AdminBan "{name}" 1d <reason>', confirm: true },
        ],
    },
    quickActions: [
        { label: 'List Players', command: 'ListPlayers' },
        { label: 'List Squads', command: 'ListSquads' },
        { label: 'Current Map', command: 'ShowCurrentMap' },
        { label: 'Next Map', command: 'ShowNextMap' },
        { label: 'Send Message', command: 'AdminBroadcast <message>' },
        { label: 'Warn Player', command: 'AdminWarn "<player>" <message>' },
        { label: 'Kick Player', command: 'AdminKick "<player>" <reason>' },
        { label: 'Ban Player', command: 'AdminBan "<player>" 1d <reason>', confirm: true },
        { label: 'Change Layer Now', command: 'AdminChangeLayer <layer>', confirm: true },
        { label: 'Set Next Layer', command: 'AdminSetNextLayer <layer>' },
        { label: 'Restart Match', command: 'AdminRestartMatch', confirm: true },
        { label: 'End Match', command: 'AdminEndMatch', confirm: true },
    ],
    quickSetup: {
        fields: [
            { id: 'name', label: 'Server name', default: 'My Squad Server' },
            { id: 'password', label: 'Join password (leave empty for none)', default: '', secret: true },
            { id: 'players', label: 'Max players', default: '80', min: 1, max: 100 },
        ],
        files: [SERVER, RCON],
        read({ files }) {
            const server = files[SERVER] || '';
            const name = unquoted(readLine(server, 'ServerName'));
            // The name it ships with is not one the owner chose.
            return {
                name: name === 'Squad Dedicated Server' ? '' : name,
                password: readLine(server, 'ServerPassword'), players: readLine(server, 'MaxPlayers'),
            };
        },
        ports: ({ files }) => ({ rcon: Number(readLine(files[RCON] || '', 'Port')) }),
        build({ name, password, players }, { installDir, ports, files, newPassword }) {
            const server = Object.entries({ ServerName: `"${name}"`, MaxPlayers: players, ServerPassword: password })
                .reduce((text, [key, value]) => setLine(text, key, value), files[SERVER] || '');
            const rcon = files[RCON] || '';
            const rconPassword = readLine(rcon, 'Password') || newPassword();
            return {
                args: `-log -Port=${ports.game} -QueryPort=${ports.query} -beaconport=${ports.beacon}`,
                apiPort: String(ports.rcon),
                apiPass: rconPassword,
                logPath: `${installDir}\\${LOG}`,
                writes: [
                    { relPath: SERVER, content: server },
                    { relPath: RCON, content: setLine(setLine(rcon, 'Port', ports.rcon), 'Password', rconPassword) },
                ],
            };
        },
        adminPassword: false,
        readyText: /IpNetDriver listening on port/,
        joinHelp: (address, port, password, values) => [
            'Start Squad and open the server browser.',
            `Search for ${values?.name || 'your server name'} and join it.`,
            ...(password ? [`Type the password ${password} when asked.`] : []),
        ],
    },
    parseForRsm(fileContentsMap, { installDir }) {
        const rcon = fileContentsMap['Rcon.cfg'] || '';
        return {
            args: '',
            apiPort: readLine(rcon, 'Port') || '21114',
            apiPass: readLine(rcon, 'Password') || '',
            logPath: installDir ? `${installDir}\\${LOG}` : '',
        };
    },
};
