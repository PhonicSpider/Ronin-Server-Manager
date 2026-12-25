'use strict';
// A console command from outside RSM (REST API or Citadel) is one short line.
// A line break would run a second command the sender did not show.
const MAX_COMMAND = 2000;

function commandProblem(command) {
    return command.length > MAX_COMMAND || /[\r\n\0]/.test(command)
        ? `A command is one line of at most ${MAX_COMMAND} characters`
        : null;
}

module.exports = { commandProblem };
