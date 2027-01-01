import { rustList } from './player-parsers.js';
import { win } from './server-files.js';
// A "key value" line in server.cfg.
const cfgLine = (key) => new RegExp(`^([ \\t]*${key.replace('.', '\\.')}[ \\t]+)("[^"\\r\\n]*"|[^\\s]+)`, 'm');
const cfgValue = (content, key) => content.match(cfgLine(key))?.[2].replace(/^"|"$/g, '') || null;

export const rust = {
    // Backups, updates and the portal's join details.
    // Uninstalling from Citadel needs one of these in the backup.
    worldFiles: /\.(map|sav)$/i,
    saveLocations: ({ arg, rootWith, exists }) => {
            const root = rootWith('server');
            const oxide = win.join(root, 'oxide');
            return [['World', win.join(root, 'server', arg('server.identity') || 'my_server_identity')], ...(exists(oxide) ? [['Plugins', oxide]] : [])];
        },
    portSettings: {
        game: { arg: 'server.port' },
        query: { arg: 'server.queryport' },
        rcon: { arg: 'rcon.port' },
    },
    connection: ({ arg }) => ({ world: arg('server.level'), players: arg('server.maxplayers'), ports: { game: arg('server.port'), query: arg('server.queryport'), rcon: arg('rcon.port') } }),
    upkeep: {
        save: ['server.save'],
        announce: text => `say ${text}`,
        ownBackups: 'Rust keeps its own save backups (server.savebackupcount).',
    },

    nobodyOn: 'count',
    meta: {
        displayName: 'Rust',
        icon: 'logos/rustLogo.png',
    },
    forge: {
        appId: '258550',
        relExe: 'RustDedicated.exe',
    },
    backend: {
        category: 'POWERSHELL_BRIDGE',
        // Rust's RCON is WebRCON -- a WebSocket-based JSON protocol, not the
        // Source RCON protocol rcon-client speaks. Player count and Quick
        // Actions are handled via dedicated 'rust' branches in main.js
        // (sendRustWebRconCommand) rather than the generic RCON dispatch this
        // field would otherwise trigger, so this stays null.
        playerListCommand: null,
        // Not yet verified against a real log file -- add patterns here once
        // someone's actually run this server and seen what's noisy.
        logNoisePatterns: [],
        // How RSM asks this game to save and quit before closing the process.
        // "quit" over WebRCON saves and stops; killing the process risks a rollback.
        gracefulStop: { transport: 'webrcon', commands: ['server.save', 'quit'], timeoutSeconds: 60 },
    },
    // RCON settings that travel on the start-up line (see rcon-args.js).
    rconArgs: { pass: { flag: '+rcon.password ', quoted: true }, port: { flag: '+rcon.port ' } },
    gameFiles: {
        configPath: 'server\\server1\\cfg',
        configs: [
            { label: 'server.cfg', file: 'server.cfg' },
        ],
    },
    label: 'SERVER EXECUTABLE (RustDedicated.exe)',
    blocks: {
        path: 'block',
        workingDir: 'block',
        args: 'block',
        // Rust (Unity) no longer writes a default log file as of a recent
        // Unity engine update -- -logfile is required. parseForRsm below
        // already includes it and computes a matching path.
        log: 'block',
        port: 'block',
        portPass: 'block',
    },
    defaults: {
        newName: 'e.g. Rust - Survival Island',
        exePath: '...\\RustDedicated.exe',
        workingDir: 'C:\\Servers\\Rust',
        customArgs: '-batchmode -nographics +server.identity "server1" +server.port 28015 +rcon.port 28016 +rcon.password "changeme" +rcon.web 1',
        logPath: 'C:\\Path\\To\\Rust\\rust-console.log',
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
    firewallPorts: [
        { id: 'game', label: 'Game Port', default: 28015, tcp: false, udp: true, description: 'Player connections' },
        { id: 'query', label: 'Query Port', default: 28017, tcp: false, udp: true, description: 'Steam server browser' },
        { id: 'app', label: 'Rust+ Port', default: 28082, tcp: false, udp: false, description: 'Rust+ phone app -- closed by default' },
        { id: 'rcon', label: 'WebRCON', default: 28016, tcp: false, udp: false, description: 'Admin console (WebRCON) -- closed by default -- RSM reaches it over localhost' },
    ],
    // The player list and what can be done to one player (player-roster.js).
    players: {
        command: 'playerlist',
        parse: rustList,
        actions: [
            { label: 'Make Moderator', command: 'moderatorid {id}' },
            { label: 'Make Owner', command: 'ownerid {id}', confirm: true },
            { label: 'Kick', command: 'kick {id}' },
            { label: 'Ban', command: 'banid {id}', confirm: true },
        ],
    },
    quickActions: [
        { label: 'Server Status', command: 'status' },
        { label: 'List Players', command: 'global.players' },
        { label: 'Server Info', command: 'serverinfo' },
        { label: 'Save World', command: 'server.save' },
        { label: 'Send Message', command: 'say <message>' },
        { label: 'Kick Player', command: 'kick "<player>"' },
        { label: 'Ban Player', command: 'ban "<player>"', confirm: true },
        { label: 'Ban By Steam ID', command: 'banid <steamid>', confirm: true },
        { label: 'Unban Player', command: 'unban <steamid>' },
        { label: 'List Bans', command: 'banlistex' },
        { label: 'Make Owner', command: 'ownerid <steamid>' },
        { label: 'Make Moderator', command: 'moderatorid <steamid>' },
        { label: 'Save Server Settings', command: 'server.writecfg' },
        { label: 'Give Item', command: 'inventory.giveto "<player>" <item> <amount>' },
        { label: 'Quit Server', command: 'quit', confirm: true },
    ],
    quickSetup: {
        fields: [
            { id: 'name', label: 'Server name', default: 'My Rust Server' },
            { id: 'players', label: 'Max players', default: '50', min: 1, max: 500 },
        ],
        files: ['server\\server1\\cfg\\server.cfg'],
        lists: ['server\\server1'],
        read({ files }) {
            const cfg = files['server\\server1\\cfg\\server.cfg'] || '';
            return { name: cfgValue(cfg, 'server.hostname'), players: cfgValue(cfg, 'server.maxplayers') };
        },
        ports({ files }) {
            const cfg = files['server\\server1\\cfg\\server.cfg'] || '';
            return { game: cfgValue(cfg, 'server.port'), query: cfgValue(cfg, 'server.queryport'), rcon: cfgValue(cfg, 'rcon.port') };
        },
        build({ name, players }, { installDir, ports, files, lists, newPassword }) {
            const cfgPath = 'server\\server1\\cfg\\server.cfg';
            const cfg = files[cfgPath] || '';
            const password = cfgValue(cfg, 'rcon.password') || newPassword();
            // A save file is named after its map. Starting with another size or
            // seed would open a new, empty map next to the old one.
            const save = (lists['server\\server1'] || [])
                .map(file => file.match(/^proceduralmap\.(\d+)\.(\d+)\.\d+\.(?:map|sav)$/i))
                .find(Boolean);
            const size = save ? save[1] : 3500;
            const seed = save ? save[2] : Math.floor(Math.random() * 2147483647);
            const logPath = `${installDir}\\rust-console.log`;
            // server.cfg runs after the start-up line, so a name or player limit
            // already in it has to change too.
            let updated = cfg;
            for (const [key, value] of [['server.hostname', `"${name}"`], ['server.maxplayers', players],
                ['server.port', ports.game], ['server.queryport', ports.query], ['rcon.port', ports.rcon]]) {
                updated = updated.replace(cfgLine(key), (_all, start) => start + value);
            }
            return {
                args: `-batchmode -nographics +server.hostname "${name}" +server.identity "server1" +server.port ${ports.game} +server.queryport ${ports.query}${ports.app ? ` +app.port ${ports.app}` : ''} +server.maxplayers ${players} +server.worldsize ${size} +server.seed ${seed} +rcon.port ${ports.rcon} +rcon.password "${password}" +rcon.web 1 -logfile "${logPath}"`,
                apiPort: String(ports.rcon),
                apiPass: password,
                logPath,
                writes: updated === cfg ? [] : [{ relPath: cfgPath, content: updated }],
            };
        },
        readyText: /Server startup complete/,
        adminPassword: true,
        joinHelp: (address, port) => [
            'Start Rust and press F1 to open its console.',
            `Type client.connect ${address}:${port} and press Enter.`,
        ],
    },
    parseForRsm(fileContentsMap, { installDir, exePath }) {
        const content = fileContentsMap['server.cfg'] || '';
        function parseVal(key) {
            const match = content.match(new RegExp(`^\\s*${key}\\s+(?:"([^"\\n]*)"|([^\\s\\n]+))`, 'm'));
            if (!match) return null;
            return (match[1] !== undefined ? match[1] : match[2] || '').trim();
        }
        const apiPort  = parseVal('rcon\\.port')     || '28016';
        const apiPass  = parseVal('rcon\\.password') || '';
        const gamePort = parseVal('server\\.port')   || '28015';
        const identity = 'server1';
        const logFile  = installDir + '\\rust-console.log';
        const args = [
            '-batchmode', '-nographics',
            `+server.identity "${identity}"`,
            `+server.port ${gamePort}`,
            `+rcon.port ${apiPort}`,
            `+rcon.password "${apiPass.replace(/"/g, '')}"`,
            '+rcon.web 1',
            `-logfile "${logFile}"`,
        ].join(' ');
        return { args, apiPort, apiPass, logPath: logFile };
    },
};
