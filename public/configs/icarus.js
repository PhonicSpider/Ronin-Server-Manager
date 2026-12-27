import { win, line } from './server-files.js';
import { setIni, readIni } from './config-writers.js';

// -UserDir keeps everything in the server folder. Without it every Icarus server
// on the PC shares one folder under AppData.
const DATA = 'data';
const SETTINGS = `${DATA}\\Saved\\Config\\WindowsServer\\ServerSettings.ini`;
const LOG = `${DATA}\\Saved\\Logs\\Icarus.log`;
const SECTION = '/Script/Icarus.DedicatedServerSettings';

export const icarus = {
    // Uninstalling from Citadel needs one of these in the backup.
    worldFiles: /^Prospects\//i,
    saveLocations: ({ arg, resolve, root }) => {
        const saved = win.join(arg('UserDir') ? resolve(arg('UserDir')) : win.join(root, DATA), 'Saved');
        return [['Prospects', win.join(saved, 'PlayerData')], ['Settings', win.join(saved, 'Config')]];
    },
    portSettings: {
        game: { arg: 'PORT' },
        query: { arg: 'QueryPort' },
    },
    connection: ({ arg, setting }) => ({
        world: arg('SteamServerName'),
        players: line(setting(SETTINGS), 'MaxPlayers'),
        ports: { game: arg('PORT'), query: arg('QueryPort') },
    }),

    meta: { displayName: 'Icarus', icon: 'logos/icarusLogo.png' },
    forge: {
        appId: '2089300',
        relExe: 'Icarus\\Binaries\\Win64\\IcarusServer-Win64-Shipping.exe',
    },
    backend: {
        category: 'POWERSHELL_BRIDGE',
        // Admin commands are typed in the game's own chat.
        playerListCommand: null,
        logNoisePatterns: [],
        gracefulStop: { transport: 'ctrl-c', timeoutSeconds: 90 },
    },
    label: 'SERVER EXECUTABLE (IcarusServer-Win64-Shipping.exe)',
    blocks: { path: 'block', workingDir: 'block', args: 'block', log: 'block', port: 'none', portPass: 'none' },
    defaults: {
        newName: 'e.g. Icarus - Cold Camp',
        exePath: '...\\Icarus\\Binaries\\Win64\\IcarusServer-Win64-Shipping.exe',
        workingDir: 'C:\\Servers\\Icarus',
        logPath: `...\\${LOG}`,
        customArgs: '-SteamServerName="My Icarus Server" -PORT=17777 -QueryPort=27015 -UserDir="C:\\Servers\\Icarus\\data" -log',
    },
    varInputs: { newName: 'placeholder', exePath: 'placeholder', workingDir: 'placeholder', logPath: 'placeholder', customArgs: 'value' },
    firewallPorts: [
        { id: 'game', label: 'Game Port', default: 17777, tcp: false, udp: true, description: 'Player connections' },
        { id: 'query', label: 'Query Port', default: 27015, tcp: false, udp: true, description: 'Steam server browser' },
    ],
    quickActions: [],
    quickSetup: {
        installOnly: true,
        fields: [
            { id: 'name', label: 'Server name', default: 'My Icarus Server', forbid: /.{65}/, forbidText: 'more than 64 characters' },
            { id: 'password', label: 'Join password (leave empty for none)', default: '', secret: true },
            { id: 'players', label: 'Max players', default: '8', min: 1, max: 8 },
        ],
        files: [SETTINGS],
        build({ name, password, players }, { installDir, ports, files, newPassword }) {
            const existing = files[SETTINGS] || '';
            const admin = readIni(existing, SECTION, 'AdminPassword') || newPassword();
            const content = Object.entries({
                JoinPassword: password, MaxPlayers: players, AdminPassword: admin,
                // Otherwise the server closes itself after five minutes with nobody on it.
                ShutdownIfNotJoinedFor: -1, ShutdownIfEmptyFor: -1,
            }).reduce((text, [key, value]) => setIni(text, SECTION, key, value), existing);
            return {
                args: `-SteamServerName="${name}" -PORT=${ports.game} -QueryPort=${ports.query} -UserDir="${installDir}\\${DATA}" -log`,
                apiPort: '',
                apiPass: admin, // shown on the server card, typed in game as /AdminLogin
                logPath: `${installDir}\\${LOG}`,
                writes: [{ relPath: SETTINGS, content }],
            };
        },
        adminPassword: true,
        readyText: /IpNetDriver listening on port/,
        joinHelp: (address, port, password, values) => [
            'Start Icarus and open the dedicated server list.',
            `Search for ${values?.name || 'your server name'} and join it.`,
            ...(password ? [`Type the password ${password} when asked.`] : []),
        ],
    },
    parseForRsm(fileContentsMap, { installDir }) {
        return { args: '', apiPort: '', apiPass: '', logPath: installDir ? `${installDir}\\${LOG}` : '' };
    },
};
