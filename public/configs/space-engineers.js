import { vrageList } from './player-parsers.js';
import { win, baseName, tag, join } from './server-files.js';
import { setXmlTag, readXmlTag } from './config-writers.js';

// The smallest settings file the server builds a world from.
const SE_CONFIG = `<?xml version="1.0"?>
<MyConfigDedicated xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <SessionSettings>
    <GameMode>Survival</GameMode>
    <OnlineMode>PUBLIC</OnlineMode>
    <MaxPlayers>8</MaxPlayers>
  </SessionSettings>
  <LoadWorld />
  <IP>0.0.0.0</IP>
  <IgnoreLastSession>false</IgnoreLastSession>
</MyConfigDedicated>
`;

import { fileMods, plain, STEAM, MODIO } from './mod-stores.js';
const DEDICATED = 'SpaceEngineers-Dedicated.cfg';
const loadedWorld = (config) => {
    const folder = tag(config, 'LoadWorld').replace(/[\\/]Sandbox\.sbc$/i, '');
    return win.isAbsolute(folder) ? win.join(folder, 'Sandbox_config.sbc') : '';
};

// Mods belong to the world, as <ModItem> entries in its Sandbox_config.sbc.
const MOD_LIST = /<Mods\s*\/>|<Mods>[\s\S]*?<\/Mods>/;
const worldMods = fileMods({
    sources: [STEAM, MODIO],
    file: (server, io) => loadedWorld(io.read(win.join(server.workingDir, DEDICATED)) || ''),
    missing: 'Start the server once first, so its world exists. Mods belong to the world.',
    read: text => (text.match(MOD_LIST)?.[0].match(/<ModItem\b[^>]*?(?:\/>|>[\s\S]*?<\/ModItem>)/g) || []).map(block => ({
        ...plain(tag(block, 'PublishedServiceName') === 'mod.io' ? 'modio' : 'steam', tag(block, 'PublishedFileId'), block.match(/FriendlyName="([^"]*)"/)?.[1] || ''),
        block,
    })),
    write(text, mods) {
        const eol = text.includes('\r\n') ? '\r\n' : '\n';
        const item = mod => mod.block || [
            '<ModItem>', `      <Name>${mod.id}.sbm</Name>`, `      <PublishedFileId>${mod.id}</PublishedFileId>`,
            `      <PublishedServiceName>${mod.source === 'modio' ? 'mod.io' : 'Steam'}</PublishedServiceName>`, '    </ModItem>',
        ].join(eol);
        const list = mods.length ? ['<Mods>', ...mods.map(mod => `    ${item(mod)}`), '  </Mods>'].join(eol) : '<Mods />';
        if (MOD_LIST.test(text)) return text.replace(MOD_LIST, () => list);
        const end = '</MyObjectBuilder_WorldConfiguration>';
        if (!text.includes(end)) throw new Error('The world settings file is not in the expected form.');
        return text.replace(end, () => `  ${list}${eol}${end}`);
    },
});

export const spaceEngineers = {
    // Saves, then often stays open until RSM closes it at the end of the wait below.
    slowShutdown: true,
    // Backups, updates and the portal's join details.
    // Uninstalling from Citadel needs one of these in the backup.
    worldFiles: /^Worlds\//i,
    saveLocations: ({ arg, resolve, root }) => {
        const instance = resolve(arg('path')) || root;
        return [['Worlds', win.join(instance, 'Saves')], ['Settings', win.join(instance, 'SpaceEngineers-Dedicated.cfg')]];
    },
    portSettings: {
        game: { path: ({ file }) => file('Settings'), set: (text, port) => setXmlTag(text, 'ServerPort', port) },
        steam: { path: ({ file }) => file('Settings'), set: (text, port) => setXmlTag(text, 'SteamPort', port) },
        api: { path: ({ file }) => file('Settings'), set: (text, port) => setXmlTag(text, 'RemoteApiPort', port) },
    },
    connection: ({ file, read }) => {
        const config = file('Settings');
        const text = read(config);
        // LoadWorld names the world's folder, or the save file inside it.
        const loaded = tag(text, 'LoadWorld').replace(/[\\/]Sandbox\.sbc$/i, '');
        return {
            world: baseName(loaded) || tag(text, 'WorldName'),
            players: (loaded && tag(read(join(loaded, 'Sandbox_config.sbc')), 'MaxPlayers')) || tag(text, 'MaxPlayers'),
            ports: { game: tag(text, 'ServerPort'), steam: tag(text, 'SteamPort'), api: tag(text, 'RemoteApiPort') },
        };
    },
    upkeep: {
        save: ['save'],
        announce: text => `say ${text}`,
        ownBackups: 'Space Engineers keeps its own backups (MaxBackupSaves in the world settings).',
    },

    nobodyOn: 'count',
    meta: {
        displayName: 'Space Engineers',
        icon: 'logos/seLogo.png',
    },
    forge: {
        appId: '298740',
        relExe: 'DedicatedServer64\\SpaceEngineersDedicated.exe',
    },
    backend: {
        category: 'POWERSHELL_BRIDGE',
        playerListCommand: null,
        // Verified against real SpaceEngineersDedicated_*.log files (grep,
        // not guessed): every raw line is "TIMESTAMP - Thread: N -> MESSAGE",
        // so these match on the MESSAGE text, never on a '|' prefix (RSM adds
        // that itself for display, after this filter already ran).
        logNoisePatterns: [
            'elasticsearch',
            'collision shapes',
            'analytics',
            'memory legend',
            'memory values',
            'statistics legend',
            'statistics values',
            'statistics,', // the once-a-minute rows of numbers
            // 'loading cube blocks' intentionally not filtered -- kept visible.
            'created block definitions',
        ],
        // How RSM asks this game to save and quit before closing the process.
        // VRage Remote API: DELETE /v1/server stops the dedicated server (it saves first).
        gracefulStop: { transport: 'vrage-remote', commands: [], timeoutSeconds: 60 },
    },
    gameFiles: {
        configs: [
            { label: 'Dedicated Config', file: 'SpaceEngineers-Dedicated.cfg' },
        ],
        // A world that already exists takes its settings from its own folder.
        more: ({ listed, read }) => {
            const world = loadedWorld(read(listed[0].path));
            return world ? [{ label: 'World settings', path: world }] : [];
        },
    },
    label: 'SERVER EXECUTABLE (SpaceEngineersDedicated.exe)',
    blocks: {
        path: 'block',
        workingDir: 'block',
        log: 'block',
        port: 'block',
        portPass: 'block',
        args: 'block',
    },
    defaults: {
        newName: 'e.g. SE - Orion Sector',
        exePath: '...\\DedicatedServer64\\SpaceEngineersDedicated.exe',
        workingDir: 'C:\\ProgramData\\SpaceEngineersDedicated\\Instance',
        logPath: 'Select SpaceEngineersDedicated.log location...',
        portId: 'API Port',
        portPass: 'Remote Security Key',
        customArgs: '-console -ignorelastsession',
    },
    varInputs: {
        newName: 'placeholder',
        exePath: 'placeholder',
        workingDir: 'placeholder',
        logPath: 'placeholder',
        portId: 'placeholder',
        portPass: 'placeholder',
        customArgs: 'value',
    },
    // The port Server Manager sends commands to (Launch Settings).
    adminPort: 'api',
    firewallPorts: [
        { id: 'game', label: 'Game Port', default: 27016, tcp: false, udp: true, description: 'Player connections (UDP)' },
        { id: 'steam', label: 'Steam Port', default: 8766, tcp: false, udp: true, description: 'Steam networking' },
        { id: 'api', label: 'API Port', default: 8080, tcp: false, udp: false, description: 'VRage Remote API (HMAC-signed, plain HTTP) -- closed by default -- RSM reaches it over localhost' },
    ],
    // The Remote API has no console-command runner, so server-protocols.js gives the
    // console a small command language mapped onto the routes that do the same jobs
    // (save, status, players, grids, floating objects, delete/stop, power, chat,
    // kick/ban). Type "help" in the console for the full list. Destructive commands
    // (delete, clear) stay typed on purpose and are not one-click buttons.
    // The player list and what can be done to one player (player-roster.js).
    players: {
        via: 'vrage',
        parse: vrageList,
        actions: [
            { label: 'Make Admin', command: 'promote {id}' },
            { label: 'Remove Admin', command: 'demote {id}' },
            { label: 'Kick', command: 'kick {id}' },
            { label: 'Ban', command: 'ban {id}', confirm: true },
        ],
    },
    quickActions: [
        { label: 'Save World', command: 'save' },
        { label: 'Server Status', command: 'status' },
        { label: 'List Players', command: 'players' },
        { label: 'List Grids', command: 'grids' },
        { label: 'Floating Objects', command: 'floating' },
        { label: 'List Characters', command: 'characters' },
        { label: 'List Asteroids', command: 'asteroids' },
        { label: 'Read Chat', command: 'chat' },
        { label: 'Send Message', command: 'say <message>' },
        { label: 'Kick Player', command: 'kick <steamid>' },
        { label: 'Undo Kick', command: 'unkick <steamid>' },
        { label: 'Ban Player', command: 'ban <steamid>', confirm: true },
        { label: 'Unban Player', command: 'unban <steamid>' },
        { label: 'List Bans', command: 'bans' },
        { label: 'Make Admin', command: 'promote <steamid>' },
        { label: 'Remove Admin', command: 'demote <steamid>' },
        { label: 'Remove Floating Objects', command: 'clear floating', confirm: true },
        { label: 'Delete Grid', command: 'delete grid <id>', confirm: true },
        { label: 'Stop Grid Moving', command: 'stop grid <id>', confirm: true },
        { label: 'Grid Power Off', command: 'power off <gridId>' },
        { label: 'Grid Power On', command: 'power on <gridId>' },
        { label: 'Commands', command: 'help' },
    ],
    quickSetup: {
        // An existing server has its own instance folder, often run as a Windows service.
        installOnly: true,
        fields: [
            { id: 'name', label: 'Server name', default: 'My Space Engineers Server' },
            { id: 'password', label: 'Join password (leave empty for none)', default: '', secret: true },
            { id: 'players', label: 'Max players', default: '8', min: 1, max: 64 },
            {
                id: 'world', label: 'Starting world', type: 'select', default: 'Star System',
                options: ['Star System', 'Earth Planet', 'Mars Planet', 'Alien Planet', 'Moon Base', 'Red Ship', 'Empty World']
                    .map(value => ({ value, label: value })),
            },
        ],
        files: ['Instance\\SpaceEngineers-Dedicated.cfg'],
        build({ name, password, players, world }, { installDir, ports, files, newKey, hashPassword }) {
            const relPath = 'Instance\\SpaceEngineers-Dedicated.cfg';
            const existing = files[relPath] || SE_CONFIG;
            const key = readXmlTag(existing, 'RemoteSecurityKey') || newKey();
            const join = password ? hashPassword(password) : { salt: '', hash: '' };
            const content = Object.entries({
                ServerName: name,
                WorldName: name.replace(/[\\/:*?"<>|]/g, ' '),
                PremadeCheckpointPath: `${installDir}\\Content\\CustomWorlds\\${world}`,
                MaxPlayers: players,
                ServerPort: ports.game,
                SteamPort: ports.steam,
                RemoteApiEnabled: 'true',
                RemoteApiPort: ports.api,
                RemoteSecurityKey: key,
                ServerPasswordSalt: join.salt,
                ServerPasswordHash: join.hash,
            }).reduce((xml, [tag, value]) => setXmlTag(xml, tag, value), existing);
            return {
                args: `-path "${installDir}\\Instance" -console`,
                workingDir: `${installDir}\\Instance`,
                apiPort: String(ports.api),
                apiPass: key,
                logPath: `${installDir}\\Instance`,
                writes: [{ relPath, content }],
            };
        },
        readyText: /Game ready/,
        adminPassword: false,
        joinHelp: (address, port, password) => [
            'Start Space Engineers and choose Join Game.',
            `Choose Direct Connect and enter ${address}:${port}.`,
            ...(password ? [`Type the password ${password} when asked.`] : []),
        ],
    },
    parseForRsm(fileContentsMap, { installDir, exePath }) {
        const content = fileContentsMap['SpaceEngineers-Dedicated.cfg'] || '';
        function parseTag(tag) {
            const match = content.match(new RegExp(`<${tag}>([^<]*)</${tag}>`));
            return match ? match[1].trim() : null;
        }
        const apiPort = parseTag('RemoteApiPort') || '8080';
        // The element is <RemoteSecurityKey> (not RemoteApiKey, which never existed).
        const apiPass = parseTag('RemoteSecurityKey') || '';
        return {
            args: `-path "${installDir}" -console`,
            apiPort,
            apiPass,
            // The server writes a new dated log into its data folder on every start.
            logPath: installDir || '',
        };
    },
    mods: {
        ...worldMods,
        refuse(server, io, entry) {
            const config = io.read(win.join(server.workingDir, DEDICATED)) || '';
            return entry.source === 'steam' && tag(config, 'NetworkType').toLowerCase() === 'eos'
                ? 'This is a crossplay server, which only takes mod.io mods.' : '';
        },
    },
};
