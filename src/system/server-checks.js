'use strict';
// Why one server will not load. Read-only, no program started, the same answer
// shape as health-checks.js. Summaries are fixed sentences with port numbers
// only, never a path, program name or address, because they are shown on Citadel.

const fs = require('fs');
const path = require('path');
const native = require('./windows-native');

const RULE_KEYS = [
    'SYSTEM\\CurrentControlSet\\Services\\SharedAccess\\Parameters\\FirewallPolicy\\FirewallRules',
    'SOFTWARE\\Policies\\Microsoft\\WindowsFirewall\\FirewallRules',
];
// A game with no "loaded" line still needs a moment before it listens.
const SETTLING_MILLISECONDS = 120_000;
const PROTOCOL_NUMBERS = { TCP: 6, UDP: 17 };
// Rules tied to a Windows service or store app say nothing about a game.
const OTHER_PROGRAMS = ['Svc', 'PFN', 'LUOwn', 'LUAuth', 'AppPkgId'];

const ok = summary => ({ state: 'ok', summary });
const warn = summary => ({ state: 'warn', summary });
const problem = summary => ({ state: 'problem', summary });
const unknown = summary => ({ state: 'unknown', summary });

// "v2.33|Action=Allow|Dir=In|Protocol=6|LPort=25565|App=...|" or null.
function parseRule(text) {
    const fields = new Map();
    for (const part of String(text).split('|')) {
        const equals = part.indexOf('=');
        if (equals < 1) continue;
        const key = part.slice(0, equals);
        fields.set(key, [...(fields.get(key) || []), part.slice(equals + 1)]);
    }
    const first = key => fields.get(key)?.[0];
    if (!first('Action') || !first('Dir')) return null;
    const limits = [...(fields.get('LPort') || []), ...(fields.get('LPort2_10') || [])];
    return {
        block: first('Action') === 'Block',
        applies: first('Active') === 'TRUE' && first('Dir') === 'In' && !OTHER_PROGRAMS.some(key => fields.has(key)),
        protocol: first('Protocol') === undefined ? undefined : Number(first('Protocol')),
        portLimited: limits.length > 0,
        ranges: limits.map(limit => limit.split('-').map(Number)).map(([low, high = low]) => [low, high]),
        app: first('App'),
    };
}

const expand = value => value.replace(/%([^%]+)%/g, (whole, name) => process.env[name] || whole);
const plain = file => path.win32.normalize(expand(file)).toLowerCase();

function covers(rule, server, port, protocol, javaFile) {
    if (!rule.applies || (!rule.portLimited && !rule.app)) return false;
    if (rule.protocol !== undefined && rule.protocol !== PROTOCOL_NUMBERS[protocol]) return false;
    if (rule.portLimited && !rule.ranges.some(([low, high]) => port >= low && port <= high)) return false;
    if (!rule.app) return true;
    const app = plain(rule.app);
    const program = plain(server.path || '');
    // Many games listen from a second program inside their own folder.
    const folder = plain(server.workingDir || path.win32.dirname(server.path || ''));
    const java = program.endsWith('.jar') && Boolean(javaFile) && app === plain(javaFile);
    return app === program || app.startsWith(`${folder.replace(/\\$/, '')}\\`) || java;
}

// java.exe on this program's PATH, the one a .jar server is started with.
function javaOnPath() {
    const found = (process.env.PATH || '').split(path.delimiter).filter(Boolean)
        .map(folder => path.join(folder, 'java.exe')).find(file => fs.existsSync(file));
    // A shortcut in PATH is followed, because firewall rules name the real file.
    return found ? fs.realpathSync(found) : null;
}

const named = entry => `${entry.port} (${entry.protocols.join('/')})`;
const heard = (found, entry) => entry.protocols.some(protocol => found[protocol.toLowerCase()].has(entry.port));

function createServerChecks({ getServer, portsFor, isRunning, isLoading, startedAt, read = native, exists = fs.existsSync, findJava = javaOnPath, now = Date.now }) {
    function files(server) {
        if (!server.path || !exists(server.path)) return problem('The server program is missing. Check the executable in Launch Settings.');
        if (server.workingDir && !exists(server.workingDir)) return problem('The working folder is missing.');
        return ok('The server program and folder are there.');
    }

    const java = () => (findJava() ? ok('Java is installed.') : problem('Java was not found on this PC. This server needs it to start.'));

    function portTaken(server, ports) {
        const found = read.listeningPorts();
        const taken = ports.filter(entry => heard(found, entry));
        return taken.length
            ? problem(`Another program is already using port ${taken.map(named).join(', ')}.`)
            : ok('Its ports are free.');
    }

    function portListening(server, ports) {
        const since = startedAt(server.id);
        if (isLoading(server.id) || !since || now() - since < SETTLING_MILLISECONDS) return unknown('The server is still starting.');
        const found = read.listeningPorts();
        const silent = ports.filter(entry => entry.players && !heard(found, entry));
        return silent.length
            ? warn(`Nothing is listening on port ${silent.map(named).join(', ')}.`)
            : ok('The server is listening on its ports.');
    }

    function firewallRule(server, ports) {
        const javaFile = /\.jar$/i.test(server.path || '') ? findJava() : null;
        const rules = RULE_KEYS.flatMap(key => read.registryValues(key)).map(parseRule).filter(Boolean);
        const matching = (entry, block) => rules.some(rule => rule.block === block && entry.protocols.some(protocol => covers(rule, server, entry.port, protocol, javaFile)));
        const players = ports.filter(entry => entry.players);
        const blocked = players.filter(entry => matching(entry, true));
        if (blocked.length) return problem(`A Windows Firewall rule blocks port ${blocked.map(named).join(', ')}.`);
        const closed = players.filter(entry => !matching(entry, false));
        return closed.length
            ? warn(`No Windows Firewall rule allows port ${closed.map(named).join(', ')}. Players may not be able to join.`)
            : ok('Windows Firewall allows its ports.');
    }

    function judge(id, work) {
        try {
            return { id, ...work() };
        } catch (error) {
            console.warn(`[RSM] server checks -- ${id} could not be read:`, error.message);
            return { id, ...unknown('This could not be checked.') };
        }
    }

    // Null for a server this PC does not have.
    async function run(serverId) {
        const server = getServer(serverId);
        if (!server) return null;
        const checks = [judge('files', () => files(server))];
        if (/\.jar$/i.test(server.path || '')) checks.push(judge('java', java));

        let ports = [];
        let portsProblem = null;
        try {
            ports = (await portsFor(server)).filter(entry => entry.port && entry.protocols.length);
        } catch (error) {
            portsProblem = error;
        }
        const portCheck = isRunning(serverId) ? ['port-listening', portListening] : ['port-taken', portTaken];
        for (const [id, work] of [portCheck, ['firewall-rule', firewallRule]]) {
            checks.push(judge(id, () => {
                if (portsProblem) throw portsProblem;
                return ports.length ? work(server, ports) : unknown('This server\'s ports are not known.');
            }));
        }
        return { version: 1, checkedAt: new Date(now()).toISOString(), checks };
    }

    return { run };
}

module.exports = { createServerChecks, parseRule };
