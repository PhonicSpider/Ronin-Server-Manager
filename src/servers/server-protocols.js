'use strict';

// Everything RSM says to a running game server over the network -- RCON, WebRCON,
// REST/HTTPS APIs, the Space Engineers VRage Remote API -- lives here, once.
// main.js (desktop UI + Citadel relay) and api-server.js (REST API) used to carry
// separate, diverging copies: the REST API still spoke plain Source RCON to Rust
// (which uses WebRCON) and a made-up header to Space Engineers, so commands and
// player lists that worked in the app failed over the API.
//
// All connections are to 127.0.0.1: RSM only ever manages servers on this machine.

const fs = require('fs');
const path = require('path');
const https = require('https');
const axios = require('axios');
const WebSocket = require('ws');
const net = require('net');
const { Rcon } = require('rcon-client');
const { sendCtrlC } = require('./console-signal');
const { execFile } = require('child_process');

const { parsePortNumber } = require('../system/powershell-safety');
const { parsePlayerListOutput } = require('./player-list-parser');
const vrageRemote = require('./vrage-remote-client');
const { sendTelnetCommand } = require('./telnet-client');

const LOOPBACK_HOST = '127.0.0.1';
const DEFAULT_TIMEOUT_MILLISECONDS = 3000;
// Commands a person types can take far longer than a status query (a world save).
const COMMAND_TIMEOUT_MILLISECONDS = 30000;

function requirePort(rawPort, label) {
    const port = parsePortNumber(rawPort);
    if (port === null) throw new Error(`${label} port is missing or invalid.`);
    return port;
}

// ── Source RCON (ARK, Conan Exiles, Project Zomboid, Soulmask, ...) ───────────

const MAXIMUM_RCON_PACKET_BYTES = 64 * 1024;

// Conan Exiles answers every Source RCON packet with id 0, so rcon-client never
// matches a reply and times out. It sends one reply per request, so this takes
// the next packet as the answer. Confirmed against a real server.
function sendConanRconCommand(port, password, command, timeoutMilliseconds, { quietMilliseconds = 0 } = {}) {
    const packet = (type, body) => {
        const data = Buffer.from(body, 'utf8');
        const buffer = Buffer.alloc(14 + data.length);
        buffer.writeInt32LE(10 + data.length, 0);
        buffer.writeInt32LE(type, 8);
        data.copy(buffer, 12);
        return buffer;
    };
    return new Promise((resolve, reject) => {
        let received = Buffer.alloc(0);
        let authenticated = false;
        const parts = [];
        let quiet = null;
        const socket = net.connect(port, LOOPBACK_HOST, () => socket.write(packet(3, password)));
        const finish = (settle, value) => { clearTimeout(timer); clearTimeout(quiet); socket.destroy(); settle(value); };
        const timer = setTimeout(() => finish(reject, new Error('RCON timed out.')), timeoutMilliseconds);
        socket.on('data', (chunk) => {
            received = Buffer.concat([received, chunk]);
            while (received.length >= 4) {
                const length = received.readInt32LE(0);
                if (length < 10 || length > MAXIMUM_RCON_PACKET_BYTES) return finish(reject, new Error('RCON sent a malformed packet.'));
                if (received.length < 4 + length) return;
                const id = received.readInt32LE(4);
                const body = received.subarray(12, 4 + length - 2);
                received = received.subarray(4 + length);
                if (authenticated) {
                    parts.push(body);
                    const done = () => finish(resolve, Buffer.concat(parts).toString('utf8'));
                    if (!quietMilliseconds) return done();
                    clearTimeout(quiet);
                    quiet = setTimeout(done, quietMilliseconds);
                    continue;
                }
                if (id === -1) return finish(reject, new Error('RCON password was refused.'));
                authenticated = true;
                socket.write(packet(2, command));
            }
        });
        socket.on('error', (error) => finish(reject, error));
        socket.on('close', () => finish(reject, new Error('Connection closed')));
    });
}

// Minecraft splits a long reply (an inventory) into several packets and does not
// say which is the last, so this reads until they stop.
const LONG_REPLY_QUIET_MILLISECONDS = 250;

function sendLongRconCommand(server, command) {
    const port = requirePort(server.apiPort, 'RCON');
    if (!server.apiPass) return Promise.reject(new Error('RCON password is required.'));
    return sendConanRconCommand(port, server.apiPass, command, DEFAULT_TIMEOUT_MILLISECONDS, { quietMilliseconds: LONG_REPLY_QUIET_MILLISECONDS });
}

// The player list of the two games that answer with records instead of text.
async function readPlayerRecords(server) {
    if (server.type === 'palworld') return (await palworldRequest(server, 'get', '/players')).data?.players || [];
    return vrageRemote.getPlayerRecords(resolveSpaceEngineersRemoteSettings(server));
}

async function sendSourceRconCommand(server, command, timeoutMilliseconds = DEFAULT_TIMEOUT_MILLISECONDS) {
    const port = requirePort(server.apiPort, 'RCON');
    if (!server.apiPass) throw new Error('RCON password is required.');
    if (server.type === 'conan-exiles') return sendConanRconCommand(port, server.apiPass, command, timeoutMilliseconds);
    const rconConnection = await Rcon.connect({ host: LOOPBACK_HOST, port, password: server.apiPass, timeout: timeoutMilliseconds });
    try {
        return await rconConnection.send(command);
    } finally {
        try { rconConnection.end(); } catch { /* connection already closed */ }
    }
}

// ── Rust WebRCON ──────────────────────────────────────────────────────────────
// A WebSocket-based JSON protocol, not Source RCON. Connection format and message
// schema confirmed against Facepunch's own reference client
// (github.com/Facepunch/webrcon, js/rconService.js): connect to
// ws://host:port/password (the password is a raw URL path segment), send
// {Identifier, Message, Name: "WebRcon"} and match the reply by Identifier
// (values > 1000 are replies to us; <= 1000 are broadcast console lines).

function sendRustWebRconCommand(port, password, command, { timeoutMilliseconds = DEFAULT_TIMEOUT_MILLISECONDS, replyOptional = false } = {}) {
    return new Promise((resolve, reject) => {
        if (/[?#\s]/.test(password)) {
            reject(new Error('WebRCON password contains characters (?, # or spaces) that cannot be sent in the connection URL.'));
            return;
        }
        let isSettled = false;
        const identifier = 1001 + Math.floor(Math.random() * 100000);
        const socket = new WebSocket(`ws://${LOOPBACK_HOST}:${port}/${password}`);

        const finish = (settle, value) => {
            if (isSettled) return;
            isSettled = true;
            clearTimeout(timeoutHandle);
            try { socket.terminate(); } catch { /* already closed */ }
            settle(value);
        };
        // `quit` closes the socket before Rust answers; callers sending it
        // pass replyOptional so a missing reply counts as success.
        const finishWithoutReply = () => (replyOptional
            ? finish(resolve, '')
            : finish(reject, new Error('WebRCON connection closed before a reply arrived.')));

        const timeoutHandle = setTimeout(() => (replyOptional ? finish(resolve, '') : finish(reject, new Error('WebRCON timeout'))), timeoutMilliseconds);

        socket.on('open', () => socket.send(JSON.stringify({ Identifier: identifier, Message: command, Name: 'WebRcon' })));
        socket.on('message', (data) => {
            let parsedMessage;
            try { parsedMessage = JSON.parse(data.toString()); } catch { return; }
            if (parsedMessage && parsedMessage.Identifier === identifier) finish(resolve, parsedMessage.Message);
        });
        socket.on('error', (error) => finish(reject, error));
        socket.on('close', finishWithoutReply);
    });
}

// ── 7 Days to Die telnet console ──────────────────────────────────────────────

// A reply also carries the end of the greeting and the server's own log lines,
// which the log tail already shows.
const SEVEN_DAYS_CHATTER = /^(session\.|\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d [\d.]+ (INF|WRN|ERR|EXC) .*)?$/;

async function sendSevenDaysCommand(server, command) {
    const reply = await sendTelnetCommand({
        port: requirePort(server.apiPort || 8081, 'Telnet'),
        password: server.apiPass || '',
        command,
        until: command === 'listplayers' ? /Total of \d+ in the game/ : null,
    });
    return reply.split(/\r?\n/).filter((line) => !SEVEN_DAYS_CHATTER.test(line.trim())).join('\n');
}

// ── Palworld REST API (HTTP Basic, fixed user "admin") ────────────────────────

function palworldRequest(server, method, endpoint, body) {
    const port = requirePort(server.apiPort || 8212, 'Palworld REST API');
    const credentials = Buffer.from(`admin:${server.apiPass || ''}`).toString('base64');
    return axios({
        method,
        url: `http://${LOOPBACK_HOST}:${port}/v1/api${endpoint}`,
        headers: { Authorization: `Basic ${credentials}` },
        data: body,
        timeout: DEFAULT_TIMEOUT_MILLISECONDS,
    });
}

const PALWORLD_HELP = 'Commands: info, players, metrics, settings, save, announce <message>, kick <userid> [reason], ban <userid> [reason], unban <userid>, shutdown <seconds> [message], stop';

// The typed command as a REST call. request is palworldRequest, passed in for tests.
async function runPalworldCommand(server, rawCommand, request = palworldRequest) {
    const [name = '', ...words] = String(rawCommand).trim().replace(/^\//, '').split(/\s+/);
    const rest = words.join(' ');
    const read = async endpoint => (await request(server, 'get', endpoint)).data || {};
    const post = (endpoint, body) => request(server, 'post', endpoint, body);
    const usage = text => new Error(`Usage: ${text}`);
    const lines = object => Object.entries(object)
        .filter(([key]) => !/password/i.test(key))
        .map(([key, value]) => `${key}: ${value}`).join('\n');

    switch (name.toLowerCase()) {
        case 'info': return lines(await read('/info'));
        case 'metrics': return lines(await read('/metrics'));
        case 'settings': return lines(await read('/settings'));
        case 'players': {
            // Never the player's address: console text is also sent to Citadel.
            const players = (await read('/players')).players || [];
            return players.length
                ? players.map(one => `${one.name}  userid ${one.userId}  level ${one.level}  ping ${Math.round(one.ping)}`).join('\n')
                : 'No players connected.';
        }
        case 'save': await post('/save'); return 'World saved.';
        case 'announce':
            if (!rest) throw usage('announce <message>');
            await post('/announce', { message: rest });
            return 'Message sent.';
        case 'kick': case 'ban': case 'unban': {
            const [userid, ...reason] = words;
            const action = name.toLowerCase();
            if (!userid) throw usage(`${action} <userid>   ("players" shows the ids)`);
            try {
                await post(`/${action}`, { userid, ...(action !== 'unban' && reason.length ? { message: reason.join(' ') } : {}) });
            } catch (error) {
                if (error.response?.status !== 400) throw error;
                throw new Error(`Palworld could not ${action} ${userid}. Check the userid with "players".`);
            }
            return `${action} sent for ${userid}.`;
        }
        case 'shutdown': {
            const [seconds, ...message] = words;
            if (!/^\d{1,4}$/.test(seconds || '')) throw usage('shutdown <seconds> [message]');
            await post('/shutdown', { waittime: Number(seconds), ...(message.length ? { message: message.join(' ') } : {}) });
            return `Shutting down in ${seconds} seconds.`;
        }
        case 'stop': await post('/stop'); return 'Server stopped.';
        case 'help': return PALWORLD_HELP;
        default: throw new Error(`Unknown Palworld command "${name}".\n${PALWORLD_HELP}`);
    }
}

// ── Satisfactory HTTPS API (self-signed certificate, bearer-token login) ──────
// Same port as the game (7777). Log in first (password, or passwordless when
// FG.DedicatedServer.AllowInsecureLocalAccess=1), then call with the token. The
// two login functions return the token under differently cased field names.

async function satisfactoryCall(server, privilege, functionName, data = {}) {
    const port = requirePort(server.apiPort || 7777, 'Satisfactory API');
    const baseUrl = `https://${LOOPBACK_HOST}:${port}/api/v1`;
    // Satisfactory generates its own self-signed certificate on first run, so a
    // normal verification can never succeed. The agent is created per request,
    // used only for this hard-coded loopback address (traffic never leaves the
    // machine, so there is no network path for a man-in-the-middle), and is not
    // shared with any other connection.
    const httpsAgent = new https.Agent({ rejectUnauthorized: false });

    const loginBody = server.apiPass
        ? { function: 'PasswordLogin', data: { MinimumPrivilegeLevel: privilege, Password: server.apiPass } }
        : { function: 'PasswordlessLogin', data: { MinimumPrivilegeLevel: privilege } };
    const loginResponse = await axios.post(baseUrl, loginBody, { httpsAgent, timeout: DEFAULT_TIMEOUT_MILLISECONDS });
    const token = loginResponse.data?.data?.AuthenticationToken || loginResponse.data?.data?.authenticationToken;
    if (!token) throw new Error('Satisfactory did not return an authentication token.');

    const response = await axios.post(
        baseUrl,
        { function: functionName, data },
        { httpsAgent, timeout: DEFAULT_TIMEOUT_MILLISECONDS, headers: { Authorization: `Bearer ${token}` } }
    );
    return response.data?.data || {};
}

async function queryClientAccessSatisfactory(server) {
    return (await satisfactoryCall(server, 'Client', 'QueryServerState')).serverGameState || {};
}

async function runSatisfactoryCommand(server, command) {
    const result = await satisfactoryCall(server, 'Administrator', 'RunCommand', { Command: command });
    const output = result.commandResult ?? result.CommandResult ?? '';
    if ((result.returnValue ?? result.ReturnValue) === false) throw new Error(output || 'Satisfactory did not accept that command.');
    return output;
}

// ── Space Engineers VRage Remote API settings ─────────────────────────────────
// The API port and security key are saved on the server entry (apiPort/apiPass),
// but entries created before RSM read <RemoteSecurityKey> correctly have an empty
// key. Fall back to the instance's own SpaceEngineers-Dedicated.cfg so those
// servers work without the user having to retype the key.

function resolveSpaceEngineersRemoteSettings(server) {
    let port = parsePortNumber(server.apiPort);
    let securityKey = server.apiPass || '';

    if (!securityKey || port === null) {
        try {
            const configText = fs.readFileSync(path.join(server.workingDir || '', 'SpaceEngineers-Dedicated.cfg'), 'utf8');
            const readTag = (tagName) => {
                const tagMatch = configText.match(new RegExp(`<${tagName}>([^<]*)</${tagName}>`));
                return tagMatch ? tagMatch[1].trim() : '';
            };
            if (!securityKey) securityKey = readTag('RemoteSecurityKey');
            if (port === null) port = parsePortNumber(readTag('RemoteApiPort'));
        } catch { /* no readable config -- the request will report the missing key */ }
    }
    return { port: port ?? undefined, securityKey };
}

// ── Player counts ─────────────────────────────────────────────────────────────

// Resolves { online, max, players, world } for games reachable over the network,
// or null when this game has no network query (stdin-based games are handled by
// the console parser). Throws if the server cannot be reached.
async function queryPlayerCount(server) {
    const gameType = String(server.type || '').toLowerCase();

    if (gameType === 'space-engineers') {
        const remoteSettings = resolveSpaceEngineersRemoteSettings(server);
        const status = await vrageRemote.getServerStatus(remoteSettings);
        // Names come from a second route; the count above is authoritative if it fails.
        let players = [];
        try { players = await vrageRemote.getConnectedPlayers(remoteSettings); } catch { /* count alone is fine */ }
        return { online: status.Players ?? players.length, max: null, players, world: status.WorldName || null };
    }

    if (gameType === '7-days-to-die') {
        const reply = await sendSevenDaysCommand(server, 'listplayers');
        const total = reply.match(/Total of (\d+) in the game/);
        return total ? { online: Number(total[1]), max: null, players: [], world: null } : null;
    }

    if (gameType === 'palworld') {
        const response = await palworldRequest(server, 'get', '/players');
        const players = (response.data?.players || []).map(player => player.name).filter(Boolean);
        return { online: players.length, max: null, players, world: null };
    }

    if (gameType === 'satisfactory') {
        const state = await queryClientAccessSatisfactory(server);
        const online = state.numConnectedPlayers;
        return { online: online ?? null, max: state.playerLimit ?? null, players: [], world: null };
    }

    if (gameType === 'rust') {
        const port = requirePort(server.apiPort, 'WebRCON');
        if (!server.apiPass) throw new Error('WebRCON password is required.');
        const rawReply = await sendRustWebRconCommand(port, server.apiPass, 'playerlist');
        const parsedPlayers = JSON.parse(rawReply || '[]');
        const players = Array.isArray(parsedPlayers) ? parsedPlayers.map(player => player.DisplayName).filter(Boolean) : [];
        return { online: players.length, max: null, players, world: null };
    }

    if (server.playerListCommand && server.apiPort && server.apiPass) {
        const reply = await sendSourceRconCommand(server, server.playerListCommand);
        return { ...parsePlayerListOutput(reply), world: null };
    }

    return null;
}

// The number on a server, read only from a reply that really holds one. Null is
// "not known", which updating an empty server must never take for none.
function readOnline(gameType, reply) {
    const count = value => (Number.isInteger(value) && value >= 0 ? value : null);
    if (gameType === 'space-engineers') return count(reply?.Players);
    if (gameType === 'satisfactory') return count(reply?.numConnectedPlayers);
    if (gameType === 'palworld') return Array.isArray(reply?.players) ? reply.players.length : null;
    if (gameType === 'rust') {
        try {
            const list = JSON.parse(reply);
            return Array.isArray(list) ? list.length : null;
        } catch {
            return null; // not the player list
        }
    }
    return null;
}

async function playersOnline(server) {
    const gameType = String(server.type || '').toLowerCase();
    let reply = null;
    if (gameType === 'space-engineers') reply = await vrageRemote.getServerStatus(resolveSpaceEngineersRemoteSettings(server));
    else if (gameType === 'satisfactory') reply = await queryClientAccessSatisfactory(server);
    else if (gameType === 'palworld') reply = (await palworldRequest(server, 'get', '/players')).data;
    else if (gameType === 'rust') {
        const port = requirePort(server.apiPort, 'WebRCON');
        if (!server.apiPass) return null;
        reply = await sendRustWebRconCommand(port, server.apiPass, 'playerlist');
    }
    return readOnline(gameType, reply);
}

// ── Commands ──────────────────────────────────────────────────────────────────

// Space Engineers has no console-command endpoint (its Remote API publishes 32
// routes at GET /vrageremote/api, none of them a command runner). RSM gives the
// console a small command language that maps onto the routes that do the same
// jobs as the server's own admin screens. A leading "\" or "/" is accepted because
// older RSM versions sent "\save" and friends.

const SPACE_ENGINEERS_HELP = [
    'Space Engineers commands (sent through the Remote API):',
    '  save | status | players',
    '  grids | floating | characters | asteroids        list what is in the world',
    '  delete grid|floating|asteroid <id>               remove one',
    '  clear floating                                   remove every floating object',
    '  stop grid|floating|character <id>                halt its movement',
    '  power on|off <gridId>                            switch a grid\'s power',
    '  say <message> | chat                             send or read global chat',
    '  kick|unkick|ban|unban|promote|demote <steamId>   player administration',
    '  bans                                             list banned players',
    'Use the Stop button to save and stop the server.',
].join('\n');

const MAX_LISTED_ENTITIES = 40;
const SPACE_ENGINEERS_LIST_COMMANDS = { grids: 'grid', floating: 'floating', characters: 'character', asteroids: 'asteroid' };

function describeEntity(entity) {
    // Keen does not document the entity fields, so show the ones every kind has plus
    // whatever simple values the server sent, rather than assuming names.
    const parts = [`${entity.DisplayName || '(unnamed)'}  id ${entity.EntityId}`];
    for (const [key, value] of Object.entries(entity)) {
        if (key === 'DisplayName' || key === 'EntityId') continue;
        if (key === 'Position' && value && typeof value === 'object') {
            parts.push(`pos ${['X', 'Y', 'Z'].map(axis => Math.round(Number(value[axis]) || 0)).join(', ')}`);
        } else if (['string', 'number', 'boolean'].includes(typeof value)) {
            parts.push(`${key}=${value}`);
        }
    }
    return parts.join('  ');
}

function formatEntityList(entities, heading) {
    if (!entities.length) return `${heading}: none.`;
    const shown = entities.slice(0, MAX_LISTED_ENTITIES).map(entity => `  ${describeEntity(entity)}`);
    if (entities.length > MAX_LISTED_ENTITIES) shown.push(`  ... and ${entities.length - MAX_LISTED_ENTITIES} more`);
    return [`${heading} (${entities.length}):`, ...shown].join('\n');
}

async function runSpaceEngineersCommand(server, rawCommand) {
    const remoteSettings = resolveSpaceEngineersRemoteSettings(server);
    const words = String(rawCommand).trim().replace(/^[\\/]+/, '').split(/\s+/).filter(Boolean);
    const commandName = (words[0] || '').toLowerCase();
    const argument = words.slice(1).join(' ');

    if (SPACE_ENGINEERS_LIST_COMMANDS[commandName]) {
        const kindName = SPACE_ENGINEERS_LIST_COMMANDS[commandName];
        const entities = await vrageRemote.listEntities(remoteSettings, kindName);
        return formatEntityList(entities, commandName === 'floating' ? 'Floating objects' : commandName[0].toUpperCase() + commandName.slice(1));
    }

    switch (commandName) {
        case 'save':
            await vrageRemote.saveSession(remoteSettings);
            return 'World saved.';
        case 'status': {
            const status = await vrageRemote.getServerStatus(remoteSettings);
            return [
                `${status.ServerName || 'Server'} (${status.WorldName || 'unknown world'})`,
                `Ready: ${status.IsReady ? 'yes' : 'no'}  Players: ${status.Players ?? '?'}`,
                `Sim speed: ${status.SimSpeed ?? '?'}  Sim CPU load: ${status.SimulationCpuLoad ?? '?'}`,
                `PCU used: ${status.UsedPCU ?? '?'}  Version: ${status.Version ?? '?'}`,
            ].join('\n');
        }
        case 'players': {
            const playerNames = await vrageRemote.getConnectedPlayers(remoteSettings);
            return playerNames.length ? playerNames.map((name, index) => `${index + 1}. ${name}`).join('\n') : 'No players connected.';
        }
        case 'delete': {
            const [kindWord, entityId] = words.slice(1);
            const kindName = { grid: 'grid', floating: 'floating', asteroid: 'asteroid' }[(kindWord || '').toLowerCase()];
            if (!kindName) throw new Error('Usage: delete grid|floating|asteroid <id>');
            const removed = await vrageRemote.deleteEntity(remoteSettings, kindName, entityId);
            return `Deleted ${describeEntity(removed)}`;
        }
        case 'clear': {
            if ((words[1] || '').toLowerCase() !== 'floating') throw new Error('Usage: clear floating');
            const { found, remaining } = await vrageRemote.deleteAllEntities(remoteSettings, 'floating');
            if (!found) return 'No floating objects to remove.';
            return remaining ? `Removed ${found - remaining} of ${found} floating objects; ${remaining} remain.` : `Removed ${found} floating objects.`;
        }
        case 'stop': {
            const [kindWord, entityId] = words.slice(1);
            const kindName = { grid: 'grid', floating: 'floating', character: 'character' }[(kindWord || '').toLowerCase()];
            if (!kindName) throw new Error('Usage: stop grid|floating|character <id>');
            const stopped = await vrageRemote.stopEntityMovement(remoteSettings, kindName, entityId);
            return `Stopped ${describeEntity(stopped)}`;
        }
        case 'power': {
            const [state, gridId] = words.slice(1);
            const powered = { on: true, off: false }[(state || '').toLowerCase()];
            if (powered === undefined) throw new Error('Usage: power on|off <gridId>');
            const grid = await vrageRemote.setGridPower(remoteSettings, gridId, powered);
            return `Power ${powered ? 'on' : 'off'}: ${describeEntity(grid)}`;
        }
        case 'say':
            await vrageRemote.sendChatMessage(remoteSettings, argument);
            return 'Message sent.';
        case 'chat': {
            const messages = await vrageRemote.getChatMessages(remoteSettings);
            return messages.length ? messages.slice(-20).map(message => `${message.DisplayName || 'unknown'}: ${message.Content}`).join('\n') : 'No chat messages.';
        }
        case 'kick': case 'unkick': case 'ban': case 'unban': case 'promote': case 'demote':
            await vrageRemote.changePlayerStanding(remoteSettings, commandName, words[1]);
            // The server applies this on its game thread; `bans` shows the result a moment later.
            return `${commandName} sent for Steam id ${words[1]}.`;
        case 'bans': {
            const banned = await vrageRemote.getBannedPlayers(remoteSettings);
            return banned.length ? banned.map(entry => (typeof entry === 'object' ? JSON.stringify(entry) : String(entry))).join('\n') : 'No banned players.';
        }
        case 'help': case '?':
            return SPACE_ENGINEERS_HELP;
        default:
            throw new Error(`Unknown Space Engineers command "${commandName}".\n${SPACE_ENGINEERS_HELP}`);
    }
}

// Sends one console command to a network-controlled server and returns its reply.
async function sendNetworkCommand(server, command) {
    const gameType = String(server.type || '').toLowerCase();

    if (gameType === 'space-engineers') {
        return runSpaceEngineersCommand(server, command);
    }
    if (gameType === '7-days-to-die') {
        return sendSevenDaysCommand(server, command);
    }
    if (gameType === 'palworld') {
        return runPalworldCommand(server, command);
    }
    if (gameType === 'satisfactory') {
        return runSatisfactoryCommand(server, command);
    }
    if (gameType === 'rust') {
        const port = requirePort(server.apiPort, 'WebRCON');
        if (!server.apiPass) throw new Error('WebRCON password is required.');
        return sendRustWebRconCommand(port, server.apiPass, command);
    }
    return sendSourceRconCommand(server, command, COMMAND_TIMEOUT_MILLISECONDS);
}

// ── Graceful stop ─────────────────────────────────────────────────────────────

const DELAY_BETWEEN_STOP_COMMANDS_MILLISECONDS = 1500;

function wait(milliseconds) {
    return new Promise(resolve => setTimeout(resolve, milliseconds));
}

// For servers with no console to take Ctrl+C. Never forces: without /F the
// program gets to run its own shutdown.
function closeProcess(pid) {
    if (!Number.isInteger(pid) || pid <= 0) return Promise.reject(new Error('A process id is required.'));
    return new Promise((resolve, reject) => {
        execFile('taskkill.exe', ['/PID', String(pid)], { windowsHide: true, timeout: 15000 }, (error) => {
            if (error) reject(new Error(`Could not ask process ${pid} to close.`));
            else resolve(true);
        });
    });
}

// Asks the server to save and shut itself down, using the transport the game's
// config declares (backend.gracefulStop.transport). Resolves true when the
// request was delivered. It does NOT wait for the process to exit -- the caller
// polls for that. Throws if the request could not be delivered.
//   stdin    -- write each command to the process's stdin (needs `standardInput`)
//   rcon     -- Source RCON            webrcon -- Rust WebRCON
//   palworld-rest -- save, then graceful shutdown with a short countdown
//   vrage-remote  -- Space Engineers DELETE /v1/server
//   ctrl-c        -- Ctrl+C to the server's own console (needs `pid`)
//   close         -- asks the process to close, as taskkill without /F does (needs `pid`)
async function requestGracefulStop(server, plan, { standardInput = null, pid = null } = {}) {
    const commands = plan.commands || [];

    switch (plan.transport) {
        case 'stdin': {
            if (!standardInput || !standardInput.writable) throw new Error('Console input is not available.');
            for (const command of commands) {
                standardInput.write(`${command}\r\n`);
                await wait(DELAY_BETWEEN_STOP_COMMANDS_MILLISECONDS);
            }
            return true;
        }
        case 'telnet': {
            for (let index = 0; index < commands.length; index++) {
                try {
                    await sendSevenDaysCommand(server, commands[index]);
                } catch (error) {
                    // The final command shuts the server down, which can drop the connection.
                    if (index !== commands.length - 1) throw error;
                }
            }
            return true;
        }
        case 'rcon': {
            for (let index = 0; index < commands.length; index++) {
                const isFinalCommand = index === commands.length - 1;
                try {
                    // A world save, or the first login after a start, can take longer than a status query allows.
                    await sendSourceRconCommand(server, commands[index], COMMAND_TIMEOUT_MILLISECONDS);
                } catch (error) {
                    // The final command shuts the server down, which can drop the connection before a reply.
                    if (!isFinalCommand) throw error;
                }
            }
            return true;
        }
        case 'webrcon': {
            const port = requirePort(server.apiPort, 'WebRCON');
            for (let index = 0; index < commands.length; index++) {
                const isFinalCommand = index === commands.length - 1;
                await sendRustWebRconCommand(port, server.apiPass, commands[index], { replyOptional: isFinalCommand });
            }
            return true;
        }
        case 'palworld-rest': {
            await palworldRequest(server, 'post', '/save');
            await palworldRequest(server, 'post', '/shutdown', { waittime: 5, message: 'Server is shutting down (Ronin Server Manager).' });
            return true;
        }
        case 'ctrl-c': {
            await sendCtrlC(Number(pid));
            return true;
        }
        case 'close': {
            await closeProcess(Number(pid));
            return true;
        }
        case 'vrage-remote': {
            await vrageRemote.stopServer(resolveSpaceEngineersRemoteSettings(server));
            return true;
        }
        default:
            return false;
    }
}

module.exports = {
    queryPlayerCount,
    readOnline,
    playersOnline,
    sendNetworkCommand,
    runPalworldCommand,
    sendSourceRconCommand,
    sendLongRconCommand,
    readPlayerRecords,
    sendRustWebRconCommand,
    requestGracefulStop,
    resolveSpaceEngineersRemoteSettings,
};
