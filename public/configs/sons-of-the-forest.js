// Sons of the Forest uses only launch arguments -- no config file in the install folder.
export const sonsOfTheForest = {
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
    parseForRsm(fileContentsMap, { installDir }) {
        // Matches the -logFile argument in the default arguments above.
        return { args: '', apiPort: '', apiPass: '', logPath: installDir ? `${installDir}\\logs\\sons_of_the_forest.log` : '' };
    },
};
