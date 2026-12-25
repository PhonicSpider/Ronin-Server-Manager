export const enshrouded = {
    meta: {
        displayName: 'Enshrouded',
        icon: '🌫',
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
