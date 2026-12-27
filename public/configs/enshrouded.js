import { win, json } from './server-files.js';
import { setJson } from './config-writers.js';

export const enshrouded = {
    // Backups, updates and the portal's join details.
    // Uninstalling from Citadel needs one of these in the backup.
    worldFiles: /^Saves\//i,
    saveLocations: ({ read, root, resolve }) => {
        const file = win.join(root, 'enshrouded_server.json');
        let folder = '';
        try { folder = JSON.parse(read(file)).saveDirectory || ''; } catch { /* the usual folder */ }
        return [['Saves', resolve(folder || 'savegame')], ['Settings', file]];
    },
    portSettings: {
        query: { path: ({ file }) => file('Settings'), set: (text, port) => setJson(text, settings => { settings.queryPort = port; }) },
    },
    connection: ({ file, read }) => {
        const settings = json(read(file('Settings')));
        return { players: settings.slotCount, ports: { query: settings.queryPort } };
    },

    meta: {
        displayName: 'Enshrouded',
        icon: 'logos/enshroudedLogo.png',
    },
    forge: {
        appId: '2278520',
        relExe: 'enshrouded_server.exe',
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
    gameFiles: {
        configs: [
            { label: 'enshrouded_server.json', file: 'enshrouded_server.json' },
        ],
    },
    label: 'SERVER EXECUTABLE (enshrouded_server.exe)',
    blocks: {
        path: 'block',
        workingDir: 'block',
        args: 'none',
        log: 'block',
        port: 'none',
        portPass: 'none',
    },
    defaults: {
        newName: 'e.g. Enshrouded - Emberveil',
        exePath: '...\\enshrouded_server.exe',
        workingDir: 'C:\\Servers\\Enshrouded',
        logPath: '...\\logs',
        customArgs: '',
    },
    varInputs: {
        logPath: 'placeholder',
        newName: 'placeholder',
        exePath: 'placeholder',
        workingDir: 'placeholder',
        customArgs: 'value',
        portId: 'placeholder',
        portPass: 'placeholder',
    },
    firewallPorts: [
        { id: 'query', label: 'Query Port', default: 15637, tcp: false, udp: true, description: 'Player connections and server browser' },
    ],
    quickActions: [],
    quickSetup: {
        fields: [
            { id: 'name', label: 'Server name', default: 'My Enshrouded Server' },
            { id: 'password', label: 'Join password for friends', default: '', generate: true, secret: true },
            { id: 'players', label: 'Max players', default: '16', min: 1, max: 16 },
        ],
        files: ['enshrouded_server.json'],
        read({ files }) {
            let current = {};
            try { current = JSON.parse(String(files['enshrouded_server.json'] || '{}').replace(/^\uFEFF/, '')); } catch {}
            return {
                name: current.name,
                password: current.userGroups?.find(group => group.name === 'Friend')?.password,
                players: current.slotCount,
            };
        },
        ports({ files }) {
            let current = {};
            try { current = JSON.parse(String(files['enshrouded_server.json'] || '{}').replace(/^\uFEFF/, '')); } catch {}
            return { query: current.queryPort };
        },
        build({ name, password, players }, { installDir, ports, files, newPassword }) {
            let admin = '';
            const rights = (canKickBan) => ({
                canKickBan, canAccessInventories: true, canEditWorld: true, canEditBase: true, canExtendBase: canKickBan, reservedSlots: 0,
            });
            const content = setJson(files['enshrouded_server.json'] || '', (json) => {
                Object.assign(json, { name, queryPort: ports.query, slotCount: Number(players) });
                json.userGroups = json.userGroups || [];
                const group = (groupName, canKickBan) => {
                    let found = json.userGroups.find(each => each.name === groupName);
                    if (!found) {
                        found = { name: groupName, password: '', ...rights(canKickBan) };
                        json.userGroups.push(found);
                    }
                    return found;
                };
                const adminGroup = group('Admin', true);
                adminGroup.password = adminGroup.password || newPassword();
                admin = adminGroup.password;
                group('Friend', false).password = password;
            });
            return {
                args: '',
                apiPort: '',
                apiPass: admin, // shown on the server card
                logPath: `${installDir}\\logs`,
                writes: [{ relPath: 'enshrouded_server.json', content }],
            };
        },
        readyText: /'HostOnline' \(up\)/,
        adminPassword: true,
        joinHelp: (address, port, password) => [
            'Start Enshrouded, choose Join, then Add Server.',
            `Enter ${address}:${port}.`,
            `Join with the password ${password}. Use the admin password instead to manage the server.`,
        ],
    },
    parseForRsm(fileContentsMap, { installDir }) {
        const content = fileContentsMap['enshrouded_server.json'] || '{}';
        let cfg = {};
        try { cfg = JSON.parse(content); } catch {}
        // Passwords are now set per role under userGroups, and one port is used.
        const logDirectory = String(cfg.logDirectory || './logs').replace(/^\.[\\/]/, '').replace(/\//g, '\\');
        return {
            args: '',
            apiPort: String(cfg.queryPort || 15637),
            apiPass: '',
            logPath: installDir ? `${installDir}\\${logDirectory}` : '',
        };
    },
};
