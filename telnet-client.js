'use strict';

// One-shot client for the line-based telnet console of 7 Days to Die. It has no
// end-of-reply marker, so a reply ends at `until` or after a short quiet spell.
// Loopback only: the password travels in clear text.

const net = require('net');

const QUIET_MILLISECONDS = 600;
const MAXIMUM_REPLY_CHARACTERS = 64 * 1024;

function sendTelnetCommand({ port, password, command, until = null, timeoutMilliseconds = 5000 }) {
    return new Promise((resolve, reject) => {
        if (/[\r\n]/.test(command) || /[\r\n]/.test(password || '')) {
            reject(new Error('Telnet commands must be a single line.'));
            return;
        }
        let greeting = '';
        let reply = '';
        let passwordSent = false;
        let commandSent = false;
        let quietTimer = null;
        const socket = net.createConnection({ host: '127.0.0.1', port });

        let finished = false;
        const finish = (error) => {
            if (finished) return;
            finished = true;
            clearTimeout(quietTimer);
            clearTimeout(deadline);
            if (commandSent && socket.writable) {
                // Leaving politely keeps a network exception out of the game's log.
                socket.end('exit\r\n');
                setTimeout(() => socket.destroy(), 1000).unref();
            } else {
                socket.destroy();
            }
            if (error) reject(error); else resolve(reply.trim());
        };
        const deadline = setTimeout(
            () => finish(commandSent ? null : new Error('Telnet console did not respond.')),
            timeoutMilliseconds
        );
        const afterQuiet = (action) => {
            clearTimeout(quietTimer);
            quietTimer = setTimeout(action, QUIET_MILLISECONDS);
        };
        const sendCommand = () => {
            if (commandSent) return;
            commandSent = true;
            clearTimeout(quietTimer);
            socket.write(`${command}\r\n`);
            afterQuiet(() => finish());
        };

        socket.on('error', (error) => finish(new Error(`Telnet connection failed (${error.code || error.message}). Check TelnetEnabled and TelnetPort in serverconfig.xml.`)));
        socket.on('close', () => finish(commandSent ? null : new Error('Telnet console closed the connection.')));
        socket.on('data', (data) => {
            const text = data.toString('utf8').replace(/\0/g, '');
            if (commandSent) {
                reply = (reply + text).slice(-MAXIMUM_REPLY_CHARACTERS);
                if (until && until.test(reply)) finish();
                else afterQuiet(() => finish());
                return;
            }
            greeting = (greeting + text).slice(-MAXIMUM_REPLY_CHARACTERS);
            if (/password incorrect/i.test(greeting)) {
                finish(new Error('Telnet password was rejected.'));
            } else if (/Press 'help'/i.test(greeting)) {
                sendCommand();
            } else if (/enter password/i.test(greeting)) {
                if (!passwordSent) {
                    passwordSent = true;
                    socket.write(`${password || ''}\r\n`);
                }
            } else {
                afterQuiet(sendCommand); // a console with no recognisable banner
            }
        });
    });
}

module.exports = { sendTelnetCommand };
