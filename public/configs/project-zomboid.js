import { zomboidList, zomboidNobody } from './player-parsers.js';
import { win, line } from './server-files.js';
// Project Zomboid stores its config in %USERPROFILE%\Zomboid\Server\ after first run.
// All essential settings are passed as launch arguments.
import { setLine, readLine } from './config-writers.js';

import { fileMods, modSource, plain, absolute, STEAM } from './mod-stores.js';
import { argument } from './server-files.js';
const MOD_ID = modSource({ id: 'modid', label: 'Mod ID only', hint: "The Mod ID written on the mod's Workshop page.", parse: value => value.match(/^\\?([\w .'&()+-]{1,100})$/)?.[1] });
const modLine = (text, key) => (text.match(new RegExp(`^${key}=([^\\r\\n]*)`, 'm'))?.[1] || '').split(';').map(part => part.trim().replace(/^\\+/, '')).filter(Boolean);

// Where this server keeps its settings, saves and logs.
function cacheFolder(server, io) {
    const cache = argument(server.args, 'cachedir') || String(server.args || '').match(/-Dzomboid\.cachedir=(?:"([^"]*)"|(\S+))/i)?.slice(1).find(Boolean);
    return cache ? absolute(server, cache) : win.join(io.dirs.home, 'Zomboid');
}
// Build 42 wants "\ModID" in Mods=, Build 41 the plain ID. The server's log says
// which it is; a server not yet started is taken to be 42, the current download.
const isBuild41 = (server, io) => /\bversion=41\./.test(io.read(win.join(cacheFolder(server, io), 'server-console.txt')) || '');

export const projectZomboid = {
    // Backups, updates and the portal's join details.
    // Uninstalling from Citadel needs one of these in the backup.
    worldFiles: /^World\//i,
    saveLocations: ({ arg, resolve, args, dirs }) => {
        const chosen = String(args || '').match(/-Dzomboid\.cachedir=(?:"([^"]*)"|(\S+))/i);
        const base = resolve(arg('cachedir') || chosen?.[1] || chosen?.[2]) || win.join(dirs.home, 'Zomboid');
        const name = arg('servername') || 'servertest';
        return [
            ['World', win.join(base, 'Saves', 'Multiplayer', name)],
            ['Players', win.join(base, 'db', `${name}.db`)],
            ...['.ini', '_SandboxVars.lua', '_spawnpoints.lua', '_spawnregions.lua'].map(end => [`Settings ${end}`, win.join(base, 'Server', `${name}${end}`)]),
        ];
    },
    portSettings: {
        game: { arg: 'port', path: ({ file }) => file('Settings .ini'), set: (text, port) => setLine(text, 'DefaultPort', port) },
        second: { arg: 'udpport', path: ({ file }) => file('Settings .ini'), set: (text, port) => setLine(text, 'UDPPort', port) },
        rcon: { path: ({ file }) => file('Settings .ini'), set: (text, port) => setLine(text, 'RCONPort', port) },
    },
    connection: ({ arg, file, read }) => {
        const text = read(file('Settings .ini'));
        return {
            world: text ? arg('servername') || 'servertest' : arg('servername'),
            players: line(text, 'MaxPlayers'),
            ports: { game: arg('port') || line(text, 'DefaultPort'), second: arg('udpport') || line(text, 'UDPPort'), rcon: line(text, 'RCONPort') },
        };
    },
    upkeep: {
        save: ['save'],
        announce: text => `servermsg "${text}"`,
        ownBackups: 'Project Zomboid makes its own backups (BackupsCount in the server settings).',
    },

    nobodyOn: zomboidNobody,
    meta: {
        displayName: 'Project Zomboid',
        icon: 'logos/pzLogo.png',
    },
    forge: {
        appId: '380870',
        relExe: 'jre64\\bin\\java.exe',
    },
    backend: {
        category: 'DIRECT_CONSOLE',
        // Project Zomboid is unusual: it's DIRECT_CONSOLE (launched with a
        // real stdin pipe, which Quick Actions already use) but ALSO exposes
        // a genuine Source RCON server on its own port -- RCON availability
        // here doesn't depend on the launch mechanism. get-player-count's
        // generic RCON dispatch (main.js) was previously gated to
        // POWERSHELL_BRIDGE only, which silently excluded this game; that
        // gate is now just "does this server have RCON creds", so this
        // works.
        playerListCommand: 'players',
        // Not consumed today -- Project Zomboid is DIRECT_CONSOLE
        // (stdin/stdout piped directly), not file-tailed. Kept for
        // config-schema consistency.
        logNoisePatterns: [],
        // How RSM asks this game to save and quit before closing the process.
        // "quit" saves and shuts the server down. Java can then linger after
        // "Server exited", so the wait before closing it is short.
        gracefulStop: { transport: 'stdin', commands: ['save', 'quit'], timeoutSeconds: 30 },
    },
    label: 'JAVA RUNTIME (jre64\\bin\\java.exe)',
    blocks: {
        path: 'block',
        workingDir: 'block',
        args: 'block',
        log: 'none',
        port: 'block',
        portPass: 'block',
    },
    defaults: {
        newName: 'e.g. Project Zomboid - Knox County',
        exePath: '...\\jre64\\bin\\java.exe',
        workingDir: 'C:\\Servers\\ProjectZomboid',
        // The shipped StartServer64.bat only passes on two arguments (%1 %2), so RSM
        // starts its bundled Java with the same options instead. -Xmx is the memory limit.
        // RCON is set up in %USERPROFILE%\\Zomboid\\Server\\<servername>.ini, not here.
        customArgs: '-Djava.awt.headless=true -Dzomboid.steam=1 -Dzomboid.znetlog=1 -XX:+UseZGC -XX:-CreateCoredumpOnCrash -XX:-OmitStackTraceInFastThrow -Xms4g -Xmx8g -Djava.library.path=natives/ -cp java/;java/projectzomboid.jar zombie.network.GameServer -servername "pzserver" -adminpassword "changeme" -port 16261',
        portId: 'RCON Port',
        portPass: 'RCON Password',
    },
    varInputs: {
        newName: 'placeholder',
        exePath: 'placeholder',
        workingDir: 'placeholder',
        customArgs: 'value',
        portId: 'placeholder',
        portPass: 'placeholder',
    },
    // The port Server Manager sends commands to (Launch Settings).
    adminPort: 'rcon',
    firewallPorts: [
        { id: 'game', label: 'Game Port', default: 16261, tcp: false, udp: true, description: 'Player connections' },
        { id: 'second', label: 'Secondary Port', default: 16262, tcp: false, udp: true, description: 'Secondary UDP port (direct connections)' },
        { id: 'rcon', label: 'RCON', default: 27015, tcp: false, udp: false, description: 'Admin console (RCON) -- closed by default -- RSM reaches it over localhost' },
    ],
    // The player list and what can be done to one player (player-roster.js).
    players: {
        via: 'console',
        command: 'players',
        parse: zomboidList,
        actions: [
            { label: 'Make Admin', command: 'setaccesslevel "{name}" admin' },
            { label: 'Remove Admin', command: 'setaccesslevel "{name}" none' },
            { label: 'Kick', command: 'kickuser "{name}"' },
            { label: 'Ban', command: 'banuser "{name}"', confirm: true },
        ],
    },
    quickActions: [
        { label: 'List Players', command: 'players' },
        { label: 'Save', command: 'save' },
        { label: 'Send Message', command: 'servermsg "<message>"' },
        { label: 'Kick Player', command: 'kickuser "<player>"' },
        { label: 'Ban Player', command: 'banuser "<player>"', confirm: true },
        { label: 'Unban Player', command: 'unbanuser "<player>"' },
        { label: 'Make Admin', command: 'setaccesslevel "<player>" admin' },
        { label: 'Remove Admin', command: 'setaccesslevel "<player>" none' },
        { label: 'Reload Options', command: 'reloadoptions' },
        { label: 'All Commands', command: 'help' },
        { label: 'Quit Server', command: 'quit', confirm: true },
    ],
    quickSetup: {
        // An existing server keeps its saves in the Windows profile: leave it be.
        installOnly: true,
        fields: [
            { id: 'name', label: 'Server name', default: 'My Zomboid Server' },
            { id: 'password', label: 'Join password (leave empty for none)', default: '', secret: true },
            { id: 'players', label: 'Max players', default: '16', min: 1, max: 100 },
        ],
        files: ['Zomboid\\Server\\rsmserver.ini'],
        build({ name, password, players }, { installDir, ports, files, memoryGB, newPassword }) {
            const relPath = 'Zomboid\\Server\\rsmserver.ini';
            const existing = files[relPath] || '';
            const admin = readLine(existing, 'RCONPassword') || newPassword();
            const content = Object.entries({
                PublicName: name, Password: password, MaxPlayers: players, Open: 'true',
                DefaultPort: ports.game, UDPPort: ports.second, RCONPort: ports.rcon, RCONPassword: admin,
            }).reduce((ini, [key, value]) => setLine(ini, key, value), existing);
            // Java gets a share of the PC's memory, from 2 to 8 GB.
            const memory = Math.min(8, Math.max(2, Math.floor(memoryGB * 0.4)));
            return {
                args: `-Djava.awt.headless=true -Dzomboid.steam=1 -Dzomboid.znetlog=1 -XX:+UseZGC -XX:-CreateCoredumpOnCrash -XX:-OmitStackTraceInFastThrow -Xms2g -Xmx${memory}g -Djava.library.path=natives/ -cp java/;java/projectzomboid.jar zombie.network.GameServer -cachedir="${installDir}\\Zomboid" -servername rsmserver -adminpassword ${admin} -port ${ports.game} -udpport ${ports.second}`,
                apiPort: String(ports.rcon),
                apiPass: admin,
                logPath: '',
                writes: [{ relPath, content }],
            };
        },
        readyText: /SERVER STARTED/,
        adminPassword: true,
        joinHelp: (address, port, password) => [
            'Start Project Zomboid, choose Join, then add the server.',
            `Enter ${address} and port ${port}. Pick any user name and password for your character.`,
            ...(password ? [`Type the server password ${password}.`] : []),
            'To be admin, join as user admin with the admin password.',
        ],
    },
    // Mods: Workshop items in WorkshopItems=, the mods inside them in Mods=.
    mods: fileMods({
        sources: [
            modSource({ ...STEAM, extra: { savedAs: 'modid', label: 'Mod ID', hint: "Written at the bottom of the mod's Workshop page. Separate several with ; and add any mod it requires too." } }),
            MOD_ID,
        ],
        file(server, io) {
            return win.join(cacheFolder(server, io), 'Server', `${argument(server.args, 'servername') || 'servertest'}.ini`);
        },
        read: text => [...modLine(text, 'WorkshopItems').map(id => plain('steam', id)), ...modLine(text, 'Mods').map(id => plain('modid', id))],
        write(text, mods, server, io) {
            const prefix = isBuild41(server, io) ? '' : '\\';
            const line = source => mods.filter(mod => mod.source === source).map(mod => (source === 'modid' ? prefix : '') + mod.id).join(';');
            return setLine(setLine(text, 'WorkshopItems', line('steam')), 'Mods', line('modid'));
        },
        missing: 'Start the server once first, so its settings file exists.',
    }),
};
