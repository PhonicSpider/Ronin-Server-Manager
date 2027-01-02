'use strict';
// Why a start, stop or restart from Citadel cannot happen, asked before answering
// so the website is never told a signal was sent when it was dropped.

const refuse = (reason, message) => ({ reason, message });

function createCommandGuard({ pidFor, canStop, isLoading, startBlocked }) {
    return async function commandBlocked(op, id, { force = false } = {}) {
        const running = Boolean(pidFor(id));
        if (op !== 'stop') {
            const doing = startBlocked(id);
            if (doing) return refuse('busy', `The server is ${doing}. Try again when that has finished.`);
        }
        // Starting, or restarting a server that is off, closes nothing.
        if (op === 'start' || !running) return null;
        if (isLoading(id) && !force) {
            return refuse('server_loading', 'The server is still loading and cannot save yet. Try again when it has loaded.');
        }
        if (!(await canStop(pidFor(id)))) {
            return refuse('needs_admin', 'Server Manager needs to run as Administrator to stop this server.');
        }
        return null;
    };
}

module.exports = { createCommandGuard };
