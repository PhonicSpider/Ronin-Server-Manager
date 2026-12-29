import { win, json, baseName } from './server-files.js';
import { setJson } from './config-writers.js';

const CONFIG = 'server.json';
const PROFILE = 'profile';

const SCENARIOS = [
    ['{ECC61978EDCC2B5A}Missions/23_Campaign.conf', 'Conflict: Everon'],
    ['{C700DB41F0C546E1}Missions/23_Campaign_NorthCentral.conf', 'Conflict: Northern Everon'],
    ['{28802845ADA64D52}Missions/23_Campaign_SWCoast.conf', 'Conflict: Southern Everon'],
    ['{C41618FD18E9D714}Missions/23_Campaign_Arland.conf', 'Conflict: Arland'],
    ['{59AD59368755F41A}Missions/21_GM_Eden.conf', 'Game Master: Everon'],
    ['{2BBBE828037C6F4B}Missions/22_GM_Arland.conf', 'Game Master: Arland'],
    ['{DFAC5FABD11F2390}Missions/26_CombatOpsEveron.conf', 'Combat Ops: Everon'],
    ['{DAA03C6E6099D50F}Missions/24_CombatOps.conf', 'Combat Ops: Arland'],
].map(([value, label]) => ({ value, label }));

import { jsonList, absolute, REFORGER } from './mod-stores.js';
import { argument } from './server-files.js';

export const armaReforger = {
    // Uninstalling from Citadel needs one of these in the backup.
    worldFiles: /^Saved game\/\.save\/game\//i,
    saveLocations: ({ arg, resolve, root }) => {
        const profile = arg('profile') ? resolve(arg('profile')) : win.join(root, PROFILE);
        return [['Saved game', win.join(profile, 'profile')], ['Settings', resolve(arg('config') || CONFIG)]];
    },
    portSettings: {
        game: { path: ({ arg, resolve }) => resolve(arg('config') || CONFIG), set: (text, port) => setJson(text, settings => { if (settings.publicPort) settings.publicPort = port; if (settings.bindPort) settings.bindPort = port; }) },
        query: { path: ({ arg, resolve }) => resolve(arg('config') || CONFIG), set: (text, port) => setJson(text, settings => { if (settings.a2s) settings.a2s.port = port; }) },
    },
    connection: ({ arg, read, resolve }) => {
        const config = json(read(resolve(arg('config') || CONFIG)));
        const scenario = SCENARIOS.find(known => known.value === config.game?.scenarioId);
        return {
            world: scenario?.label || baseName(config.game?.scenarioId).replace(/\.conf$/i, ''),
            players: config.game?.maxPlayers,
            ports: { game: config.publicPort || config.bindPort, query: config.a2s?.port },
        };
    },

    meta: { displayName: 'Arma Reforger', icon: 'logos/reforgerLogo.png' },
    forge: { appId: '1874900', relExe: 'ArmaReforgerServer.exe' },
    backend: {
        category: 'POWERSHELL_BRIDGE',
        // Its remote console uses the BattlEye protocol, which RSM does not speak.
        playerListCommand: null,
        logNoisePatterns: [],
        gracefulStop: { transport: 'ctrl-c', timeoutSeconds: 90 },
    },
    label: 'SERVER EXECUTABLE (ArmaReforgerServer.exe)',
    blocks: { path: 'block', workingDir: 'block', args: 'block', log: 'block', port: 'none', portPass: 'none' },
    defaults: {
        newName: 'e.g. Reforger - Front Line',
        exePath: '...\\ArmaReforgerServer.exe',
        workingDir: 'C:\\Servers\\ArmaReforger',
        logPath: '...\\profile\\logs',
        customArgs: '-config "C:\\Servers\\ArmaReforger\\server.json" -profile "C:\\Servers\\ArmaReforger\\profile" -maxFPS 60',
    },
    varInputs: { newName: 'placeholder', exePath: 'placeholder', workingDir: 'placeholder', logPath: 'placeholder', customArgs: 'value' },
    gameFiles: { configs: [{ label: 'Server Config', file: CONFIG }] },
    firewallPorts: [
        { id: 'game', label: 'Game Port', default: 2001, tcp: false, udp: true, description: 'Player connections' },
        { id: 'query', label: 'Query Port', default: 17777, tcp: false, udp: true, description: 'Steam server browser' },
    ],
    quickActions: [],
    quickSetup: {
        fields: [
            { id: 'name', label: 'Server name', default: 'My Reforger Server', forbid: /.{101}/, forbidText: 'more than 100 characters' },
            { id: 'password', label: 'Join password (leave empty for none)', default: '', secret: true },
            { id: 'players', label: 'Max players', default: '32', min: 1, max: 128 },
            { id: 'scenario', label: 'Scenario', type: 'select', default: SCENARIOS[0].value, options: SCENARIOS },
        ],
        files: [CONFIG],
        read({ files }) {
            const config = json(files[CONFIG] || '');
            const known = SCENARIOS.some(scenario => scenario.value === config.game?.scenarioId);
            return {
                name: config.game?.name, password: config.game?.password, players: config.game?.maxPlayers,
                scenario: known ? config.game.scenarioId : undefined,
            };
        },
        ports({ files }) {
            const config = json(files[CONFIG] || '');
            return { game: Number(config.bindPort), query: Number(config.a2s?.port) };
        },
        build({ name, password, players, scenario }, { installDir, ports, files, newPassword }) {
            let admin = '';
            const content = setJson(files[CONFIG] || '', (config) => {
                config.bindPort = ports.game;
                config.publicPort = ports.game;
                config.a2s = { address: '0.0.0.0', ...config.a2s, port: ports.query };
                const game = config.game || {};
                admin = game.passwordAdmin || newPassword();
                config.game = {
                    visible: true, crossPlatform: true, ...game,
                    name, password, passwordAdmin: admin, maxPlayers: Number(players), scenarioId: scenario,
                };
            });
            return {
                args: `-config "${installDir}\\${CONFIG}" -profile "${installDir}\\${PROFILE}" -maxFPS 60`,
                apiPort: '',
                apiPass: admin, // typed in game chat as #login
                logPath: `${installDir}\\${PROFILE}\\logs`,
                writes: [{ relPath: CONFIG, content }],
            };
        },
        adminPassword: true,
        readyText: /Server registered with address/,
        joinHelp: (address, port, password, values) => [
            'Start Arma Reforger, choose Multiplayer and open the server list.',
            `Search for ${values?.name || 'your server name'} and join it.`,
            ...(password ? [`Type the password ${password} when asked.`] : []),
        ],
    },
    parseForRsm(fileContentsMap, { installDir }) {
        return {
            args: installDir ? `-config "${installDir}\\${CONFIG}" -profile "${installDir}\\${PROFILE}" -maxFPS 60` : '',
            apiPort: '', apiPass: '',
            logPath: installDir ? `${installDir}\\${PROFILE}\\logs` : '',
        };
    },
    // Mods: Reforger Workshop IDs in game.mods of the server's config file.
    mods: jsonList(REFORGER, {
        at: 'game.mods',
        file: server => absolute(server, argument(server.args, 'config') || CONFIG),
        fromEntry: mod => ({ id: mod.modId, name: mod.name || '' }),
        toEntry: modId => ({ modId }),
        missing: 'Set the server up first, so its config file exists.',
    }),
};
