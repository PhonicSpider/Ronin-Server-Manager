import { win, json, join } from './server-files.js';
import { setJson } from './config-writers.js';

const V_SHIPPED = 'VRisingServer_Data\\StreamingAssets\\Settings\\ServerHostSettings.json';
const parseJson = (text) => {
    try { return JSON.parse(String(text || '').replace(/^\uFEFF/, '')); } catch { return {}; }
};

// Which save folder this server uses, and which settings file it reads.
// data: folder under the server folder, '' for the folder itself, null for
// the Windows profile (where an existing server's saves already are).
function vRisingSettings({ files, lists, fresh }) {
    const own = (data) => (data ? `${data}\\` : '') + 'Settings\\ServerHostSettings.json';
    const data = lists['save-data'] || files[own('save-data')] ? 'save-data'
        : lists.Saves || files[own('')] ? ''
        : fresh ? 'save-data' : null;
    const relPath = data === null ? V_SHIPPED : own(data);
    return { data, relPath, content: files[relPath] || files[V_SHIPPED] || '' };
}

export const vRising = {
    // Backups, updates and the portal's join details.
    // Uninstalling from Citadel needs one of these in the backup.
    worldFiles: /^Saves\//i,
    saveLocations: ({ arg, resolve, dirs }) => {
        const base = resolve(arg('persistentDataPath')) || win.join(dirs.localLow, 'Stunlock Studios', 'VRisingServer');
        return [['Saves', win.join(base, 'Saves')], ['Settings', win.join(base, 'Settings')]];
    },
    portSettings: {
        game: { arg: 'gamePort', path: ({ file }) => file('Settings') && `${file('Settings')}\\ServerHostSettings.json`, set: (text, port) => setJson(text, settings => { settings.Port = port; }) },
        query: { arg: 'queryPort', path: ({ file }) => file('Settings') && `${file('Settings')}\\ServerHostSettings.json`, set: (text, port) => setJson(text, settings => { settings.QueryPort = port; }) },
        rcon: { arg: 'rconPort', path: ({ file }) => file('Settings') && `${file('Settings')}\\ServerHostSettings.json`, set: (text, port) => setJson(text, settings => { if (settings.Rcon) settings.Rcon.Port = port; }) },
    },
    connection: ({ arg, file, read }) => {
        const settings = json(read(file('Settings') && join(file('Settings'), 'ServerHostSettings.json')));
        return {
            world: arg('saveName') || settings.SaveName,
            players: arg('maxConnectedUsers') || settings.MaxConnectedUsers,
            ports: { game: arg('gamePort') || settings.Port, query: arg('queryPort') || settings.QueryPort, rcon: arg('rconPort') || settings.Rcon?.Port },
        };
    },
    upkeep: {
        announce: text => `announce ${text}`,
        ownBackups: 'V Rising keeps several saves (AutoSaveCount in ServerHostSettings.json).',
    },

    meta: {
        displayName: 'V Rising',
        icon: 'logos/vRisingLogo.png',
    },
    forge: {
        appId: '1829350',
        relExe: 'VRisingServer.exe',
    },
    backend: {
        category: 'POWERSHELL_BRIDGE',
        // V Rising's RCON is a deliberately minimal server-management set
        // (announce, shutdown, name, password, version, time) -- there is no
        // player-list command. Player listing only works via the in-game
        // console (`listusers` after `adminauth`), which RSM has no access to.
        // Confirmed against GameServerKings' RCON command reference.
        playerListCommand: null,
        // Not yet verified against a real log file -- add patterns here once
        // someone's actually run this server and seen what's noisy.
        logNoisePatterns: [],
        // There is no save command: "shutdown <minutes> <message>" saves and exits.
        // Killing the process loses everything since the last autosave.
        gracefulStop: { transport: 'rcon', commands: ['shutdown 1 Server is shutting down'], timeoutSeconds: 150 },
    },
    gameFiles: {
        configPath: 'VRisingServer_Data\\StreamingAssets\\Settings',
        configs: [
            // The game's guide says not to edit the shipped defaults: a copy in <data folder>\Settings wins.
            { label: 'ServerHostSettings.json',  file: 'ServerHostSettings.json', overrideFile: 'Settings\\ServerHostSettings.json' },
            { label: 'ServerGameSettings.json',  file: 'ServerGameSettings.json', overrideFile: 'Settings\\ServerGameSettings.json' },
        ],
    },
    label: 'SERVER EXECUTABLE (VRisingServer.exe)',
    blocks: {
        path: 'block',
        workingDir: 'block',
        args: 'block',
        log: 'block',
        port: 'block',
        portPass: 'block',
    },
    defaults: {
        newName: 'e.g. V Rising - Cursed Lands',
        exePath: '...\\VRisingServer.exe',
        workingDir: 'C:\\Servers\\VRising',
        // -logFile is required -- V Rising does not write a log file at all
        // unless explicitly told to (unlike Ark/Conan, which log by default).
        customArgs: '-persistentDataPath "." -gamePort 9876 -rconEnabled true -rconPort 25575 -logFile ".\\logs\\VRisingServer.log"',
        logPath: 'C:\\Path\\To\\VRising\\logs\\VRisingServer.log',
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
        { id: 'game', label: 'Game Port', default: 9876, tcp: false, udp: true, description: 'Player connections' },
        { id: 'query', label: 'Query Port', default: 9877, tcp: false, udp: true, description: 'Steam server browser' },
        { id: 'rcon', label: 'RCON', default: 25575, tcp: false, udp: false, description: 'Admin console (RCON) -- closed by default -- RSM reaches it over localhost' },
    ],
    quickActions: [
        { label: 'All Commands', command: 'help' },
        { label: 'Send Message', command: 'announce <message>' },
        { label: 'Restart Notice', command: 'announcerestart <minutes>' },
        { label: 'Server Time', command: 'time' },
        { label: 'Server Version', command: 'version' },
        { label: 'Change Server Name', command: 'name <name>' },
        { label: 'Change Description', command: 'description <description>' },
        { label: 'Shutdown Server', command: 'shutdown <minutes> <message>', confirm: true },
        { label: 'Cancel Shutdown', command: 'cancelshutdown' },
    ],
    quickSetup: {
        fields: [
            { id: 'name', label: 'Server name', default: 'My V Rising Server' },
            { id: 'password', label: 'Join password (leave empty for none)', default: '', secret: true },
            { id: 'players', label: 'Max players', default: '40', min: 1, max: 128 },
        ],
        files: [
            'VRisingServer_Data\\StreamingAssets\\Settings\\ServerHostSettings.json',
            'save-data\\Settings\\ServerHostSettings.json',
            'Settings\\ServerHostSettings.json',
        ],
        lists: ['save-data', 'Saves'],
        read(context) {
            const current = parseJson(vRisingSettings(context).content);
            return { name: current.Name, password: current.Password, players: current.MaxConnectedUsers };
        },
        ports(context) {
            const current = parseJson(vRisingSettings(context).content);
            return { game: current.Port, query: current.QueryPort, rcon: current.Rcon?.Port };
        },
        build({ name, password, players }, context) {
            const { installDir, ports, newPassword } = context;
            const { data, relPath, content } = vRisingSettings(context);
            const rcon = parseJson(content).Rcon?.Password || newPassword();
            const written = setJson(content, (json) => {
                Object.assign(json, { Name: name, Password: password, MaxConnectedUsers: Number(players), Port: ports.game, QueryPort: ports.query });
                json.Rcon = { ...json.Rcon, Enabled: true, Port: ports.rcon, Password: rcon };
            });
            const saves = data === null ? '' : `-persistentDataPath "${data ? `${installDir}\\${data}` : installDir}" `;
            return {
                args: `${saves}-gamePort ${ports.game} -queryPort ${ports.query} -logFile "${installDir}\\logs\\VRisingServer.log"`,
                apiPort: String(ports.rcon),
                apiPass: rcon,
                logPath: `${installDir}\\logs\\VRisingServer.log`,
                writes: [{ relPath, content: written }],
            };
        },
        readyText: /Server Setup Complete|Startup Completed/,
        adminPassword: false,
        joinHelp: (address, port, password) => [
            'Start V Rising, choose Play, then Online Play.',
            `Choose Direct Connect and enter ${address}:${port}.`,
            ...(password ? [`Type the password ${password} when asked.`] : []),
        ],
    },
    parseForRsm(fileContentsMap, { installDir }) {
        const content = fileContentsMap['ServerHostSettings.json'] || '{}';
        let cfg = {};
        try { cfg = JSON.parse(content.replace(/^\uFEFF/, '')); } catch {}
        const rcon    = cfg.Rcon || {};
        const apiPort = String(rcon.Port     || 25575);
        const apiPass = String(rcon.Password || '');
        const gamePort = String(cfg.Port     || 9876);
        const logPath = installDir ? `${installDir}\\logs\\VRisingServer.log` : '';
        return {
            args: `-persistentDataPath "${installDir}" -gamePort ${gamePort} -rconEnabled true -rconPort ${apiPort} -logFile "${logPath}"`,
            apiPort,
            apiPass,
            logPath,
        };
    },
};
