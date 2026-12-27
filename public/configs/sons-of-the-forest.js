import { win } from './server-files.js';
// Sons of the Forest uses only launch arguments -- no config file in the install folder.
import { setJson } from './config-writers.js';

const OWNERS = 'userdata\\ownerswhitelist.txt';
const OWNERS_TEXT = '# Add the SteamID of each server owner below, one per line, to manage the server from inside the game.\n';

export const sonsOfTheForest = {
    // Backups, updates and the portal's join details.
    // Uninstalling from Citadel needs one of these in the backup.
    worldFiles: /^Saves\//i,
    saveLocations: ({ arg, resolve, dirs }) => {
        const base = resolve(arg('userdatapath')) || win.join(dirs.localLow, 'Endnight', 'SonsOfTheForestDS');
        return [['Saves', win.join(base, 'Saves')], ['Settings', win.join(base, 'dedicatedserver.cfg')], ['Owners', win.join(base, 'ownerswhitelist.txt')]];
    },
    portSettings: {
        game: { arg: 'port' },
        query: { arg: 'queryport' },
        blob: { arg: 'blobsyncport' },
    },
    connection: ({ arg }) => ({ players: arg('maxplayers'), ports: { game: arg('port'), query: arg('queryport'), blob: arg('blobsyncport') } }),

    meta: {
        displayName: 'Sons of the Forest',
        icon: 'logos/sotfLogo.png',
    },
    forge: {
        appId: '2465200',
        relExe: 'SonsOfTheForestDS.exe',
    },
    backend: {
        category: 'POWERSHELL_BRIDGE',
        playerListCommand: null,
        // Not yet verified against a real log file -- add patterns here once
        // someone's actually run this server and seen what's noisy.
        logNoisePatterns: [],
        // No remote console: Ctrl+C is how the server is told to save and quit.
        gracefulStop: { transport: 'ctrl-c', timeoutSeconds: 90 },
    },
    label: 'SERVER EXECUTABLE (SonsOfTheForestDS.exe)',
    blocks: {
        path: 'block',
        workingDir: 'block',
        args: 'block',
        log: 'block',
        port: 'none',
        portPass: 'none',
    },
    defaults: {
        newName: 'e.g. Sons of the Forest - The Island',
        exePath: '...\\SonsOfTheForestDS.exe',
        workingDir: 'C:\\Servers\\SonsOfTheForest',
        logPath: '...\\logs\\sons_of_the_forest.log',
        customArgs: '-serverip 0.0.0.0 -port 8766 -queryport 27016 -blobsyncport 9700 -maxplayers 8 -name "My Server" -saveslot 1 -enablegameanalytics false -logFile "logs\\sons_of_the_forest.log"',
    },
    varInputs: {
        logPath: 'placeholder',
        newName: 'placeholder',
        exePath: 'placeholder',
        workingDir: 'placeholder',
        customArgs: 'value',
    },
    firewallPorts: [
        { id: 'game', label: 'Game Port', default: 8766, tcp: false, udp: true, description: 'Player connections' },
        { id: 'query', label: 'Query Port', default: 27016, tcp: false, udp: true, description: 'Steam server browser' },
        { id: 'blob', label: 'Blob Sync', default: 9700, tcp: false, udp: true, description: 'Save sync (UDP)' },
    ],
    quickActions: [],
    quickSetup: {
        installOnly: true,
        fields: [
            { id: 'name', label: 'Server name', default: 'My Forest Server' },
            { id: 'password', label: 'Join password (leave empty for none)', default: '', secret: true },
            { id: 'players', label: 'Max players', default: '8', min: 1, max: 8 },
        ],
        files: ['userdata\\dedicatedserver.cfg', 'userdata\\ownerswhitelist.txt'],
        build({ name, password, players }, { installDir, ports, files }) {
            const relPath = 'userdata\\dedicatedserver.cfg';
            const content = setJson(files[relPath] || '', (json) => {
                Object.assign(json, {
                    IpAddress: '0.0.0.0', GamePort: ports.game, QueryPort: ports.query, BlobSyncPort: ports.blob,
                    ServerName: name, Password: password, MaxPlayers: Number(players), SaveSlot: json.SaveSlot || 1,
                    // Without this the server refuses to start until the router is set up.
                    SkipNetworkAccessibilityTest: true,
                });
            });
            return {
                args: `-userdatapath "${installDir}\\userdata" -enablegameanalytics false -logFile "logs\\sons_of_the_forest.log"`,
                apiPort: '',
                apiPass: '',
                logPath: `${installDir}\\logs\\sons_of_the_forest.log`,
                // The server writes this on its first start and then quits to be
                // started again, so make it ahead of time.
                writes: [{ relPath, content }, ...(files[OWNERS] === undefined ? [{ relPath: OWNERS, content: OWNERS_TEXT }] : [])],
            };
        },
        readyText: /Dedicated server loaded/,
        joinHelp: (address, port, password) => [
            'Start Sons of the Forest and choose Multiplayer, then Join.',
            'Open the dedicated server list and look for your server name. Friends at home can use the LAN filter.',
            ...(password ? [`Type the password ${password} when asked.`] : []),
        ],
    },
    parseForRsm(fileContentsMap, { installDir }) {
        // Matches the -logFile argument in the default arguments above.
        return { args: '', apiPort: '', apiPass: '', logPath: installDir ? `${installDir}\\logs\\sons_of_the_forest.log` : '' };
    },
};
