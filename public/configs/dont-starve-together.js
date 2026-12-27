import { dstList } from './player-parsers.js';
import { win } from './server-files.js';
// Don't Starve Together dedicated server: one world (no caves), kept in the
// server folder instead of Documents. https://dontstarve.wiki.gg/wiki/Dedicated_Server
import { readIni, setIni } from './config-writers.js';

const CLUSTER = 'saves\\Cluster_1\\cluster.ini';
const SHARD = 'saves\\Cluster_1\\Master\\server.ini';
const TOKEN = 'saves\\Cluster_1\\cluster_token.txt';
const startArgs = (installDir) => `-persistent_storage_root "${installDir}" -conf_dir saves -cluster Cluster_1 -shard Master`;

export const dontStarveTogether = {
    // Backups, updates and the portal's join details.
    // Uninstalling from Citadel needs one of these in the backup.
    worldFiles: /\/save\//i,
    saveLocations: ({ arg, resolve, dirs }) => {
        const storage = resolve(arg('persistent_storage_root')) || win.join(dirs.documents, 'Klei');
        const folder = arg('conf_dir') || 'DoNotStarveTogether';
        return [['World', win.join(storage, folder, arg('cluster') || 'Cluster_1')]];
    },
    upkeep: {
        save: ['c_save()'],
        announce: text => `c_announce("${text}")`,
    },

    meta: {
        displayName: "Don't Starve Together",
        icon: 'logos/dstLogo.png',
    },
    forge: {
        appId: '343050',
        relExe: 'bin64\\dontstarve_dedicated_server_nullrenderer_x64.exe',
    },
    backend: {
        category: 'DIRECT_CONSOLE',
        playerListCommand: null,
        logNoisePatterns: [],
        gracefulStop: { transport: 'stdin', commands: ['c_shutdown(true)'], timeoutSeconds: 90 },
    },
    gameFiles: {
        configPath: 'saves\\Cluster_1',
        configs: [{ label: 'cluster.ini', file: 'cluster.ini' }],
    },
    label: 'SERVER EXECUTABLE (dontstarve_dedicated_server_nullrenderer_x64.exe)',
    blocks: { path: 'block', workingDir: 'block', args: 'block', log: 'none', port: 'none', portPass: 'none' },
    defaults: {
        newName: "e.g. Don't Starve - Base Camp",
        exePath: '...\\bin64\\dontstarve_dedicated_server_nullrenderer_x64.exe',
        workingDir: 'C:\\Servers\\DontStarveTogether\\bin64',
        customArgs: '-cluster Cluster_1 -shard Master',
    },
    varInputs: { newName: 'placeholder', exePath: 'placeholder', workingDir: 'placeholder', customArgs: 'value' },
    firewallPorts: [
        // A home network server is only found on ports 10998 to 11018.
        { id: 'game', label: 'Game Port', default: 10999, tcp: false, udp: true, description: 'Player connections' },
        { id: 'query', label: 'Steam Port', default: 27018, tcp: false, udp: true, description: 'Server list' },
        { id: 'auth', label: 'Steam Login Port', default: 8768, tcp: false, udp: true, description: 'Steam sign-in checks' },
    ],
    // The player list and what can be done to one player (player-roster.js).
    players: {
        via: 'console',
        command: 'c_listallplayers()',
        parse: dstList,
        actions: [
            { label: 'Kick', command: 'TheNet:Kick("{id}")' },
            { label: 'Ban', command: 'TheNet:Ban("{id}")', confirm: true },
        ],
    },
    quickActions: [
        { label: 'Save Game', command: 'c_save()' },
        { label: 'Send Message', command: 'c_announce("<message>")' },
        { label: 'List Players', command: 'c_listallplayers()' },
        { label: 'Kick Player', command: 'TheNet:Kick("<userid>")' },
        { label: 'Ban Player', command: 'TheNet:Ban("<userid>")', confirm: true },
        { label: 'Block New Players', command: 'TheNet:SetAllowIncomingConnections(false)' },
        { label: 'Allow New Players', command: 'TheNet:SetAllowIncomingConnections(true)' },
        { label: 'Reload World', command: 'c_reset()', confirm: true },
        { label: 'Roll Back One Save', command: 'c_rollback(1)', confirm: true },
        { label: 'Wipe And Make New World', command: 'c_regenerateworld()', confirm: true },
        { label: 'Shutdown Server', command: 'c_shutdown()', confirm: true },
    ],
    quickSetup: {
        fields: [
            { id: 'name', label: 'Server name', default: 'My Camp' },
            { id: 'password', label: 'Join password (leave empty for none)', default: '', secret: true },
            { id: 'players', label: 'Max players', default: '6', min: 1, max: 64 },
            { id: 'mode', label: 'Game mode', type: 'select', default: 'survival', options: [['survival', 'Survival'], ['endless', 'Endless'], ['wilderness', 'Wilderness']].map(([value, label]) => ({ value, label })) },
            {
                id: 'token', label: 'Klei server token (only for friends outside your home)', default: '', secret: true,
                forbid: /\s/, forbidText: 'spaces',
                note: 'Free from your Klei account. Without it, only people on your home network can join.',
                link: { page: 'kleitoken', text: 'Get a token' },
            },
        ],
        // An existing server usually keeps its worlds in Documents.
        installOnly: true,
        files: [CLUSTER, SHARD, TOKEN],
        read({ files }) {
            const cluster = files[CLUSTER] || '';
            return {
                name: readIni(cluster, 'NETWORK', 'cluster_name'),
                password: readIni(cluster, 'NETWORK', 'cluster_password'),
                players: readIni(cluster, 'GAMEPLAY', 'max_players'),
                mode: readIni(cluster, 'GAMEPLAY', 'game_mode'),
                token: files[TOKEN]?.trim() || null,
            };
        },
        build({ name, password, players, mode, token }, { installDir, ports, files }) {
            let cluster = files[CLUSTER] || '';
            for (const [section, key, value] of [
                ['NETWORK', 'cluster_name', name], ['NETWORK', 'cluster_password', password],
                ['NETWORK', 'offline_cluster', !token], ['NETWORK', 'lan_only_cluster', !token],
                ['GAMEPLAY', 'game_mode', mode], ['GAMEPLAY', 'max_players', players],
                ['MISC', 'console_enabled', 'true'],
            ]) cluster = setIni(cluster, section, key, value);
            let shard = files[SHARD] || '';
            shard = setIni(shard, 'NETWORK', 'server_port', ports.game);
            shard = setIni(shard, 'STEAM', 'master_server_port', ports.query);
            shard = setIni(shard, 'STEAM', 'authentication_port', ports.auth);
            return {
                args: startArgs(installDir),
                workingDir: `${installDir}\\bin64`,
                writes: [
                    { relPath: CLUSTER, content: cluster },
                    { relPath: SHARD, content: shard },
                    ...(token ? [{ relPath: TOKEN, content: token }] : []),
                ],
            };
        },
        readyText: /World generated on build|Server registered|Sim paused/,
        adminPassword: false,
        joinHelp: (address, port, password) => [
            "Start Don't Starve Together and choose Browse Games.",
            'Look for your server name, or open the console with the ~ key and type:',
            `c_connect("${address}", ${port}${password ? `, "${password}"` : ''})`,
        ],
    },
    parseForRsm(_files, { installDir }) {
        return { args: installDir ? startArgs(installDir) : '', apiPort: '', apiPass: '', logPath: '' };
    },
};
