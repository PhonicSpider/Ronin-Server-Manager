'use strict';
// Sends a player question or action to a running server, the way the game's
// `players.via` says: its own RCON, its console, or the usual network command.

// Long enough for a console game to print its whole answer.
const CONSOLE_REPLY_MILLISECONDS = 1500;

function createPlayerChannel({ protocols, getStdin, listen, show, wait = ms => new Promise(resolve => setTimeout(resolve, ms)) }) {
    async function fromConsole(server, command) {
        const stdin = getStdin(server.id);
        if (!stdin?.writable) throw new Error('Server Manager is not connected to this server\'s console. Restart it from Server Manager.');
        let reply = '';
        const stop = listen((id, text) => { if (id === server.id) reply += text; });
        try {
            stdin.write(`${command}\n`);
            await wait(CONSOLE_REPLY_MILLISECONDS);
        } finally {
            stop();
        }
        return reply;
    }

    function send(server, via, command) {
        if (via === 'console') return fromConsole(server, command);
        if (via === 'rcon') return protocols.sendLongRconCommand(server, command);
        // These games answer the list as records; their commands are ordinary ones.
        if ((via === 'palworld' || via === 'vrage') && command === undefined) return protocols.readPlayerRecords(server);
        return protocols.sendNetworkCommand(server, command);
    }

    return async function ask(server, spec, command, { show: visible = false } = {}) {
        const reply = await send(server, spec.via, command);
        // A console game prints its own answer.
        if (visible) show(server.id, `> ${command}\n${spec.via !== 'console' && reply ? `${reply}\n` : ''}`);
        return reply;
    };
}

module.exports = { createPlayerChannel };
