'use strict';

// A game update unpacks over the server folder, and some downloads carry their
// own copy of the settings file. Whatever the update changes or removes is put back.

const fs = require('fs');
const path = require('path');

const isInside = (root, file) => {
    const relative = path.relative(root, file);
    return Boolean(relative) && !relative.startsWith('..') && !path.isAbsolute(relative);
};

function read(file) {
    try {
        return fs.readFileSync(file);
    } catch (error) {
        if (error.code === 'ENOENT') return null; // nothing to keep yet
        throw error; // better no update than one that may lose the file
    }
}

// Runs `run` and restores `files` (those inside `root`). Returns the names restored.
async function keepSettings({ root, files, run }) {
    const before = [...new Set(files)].filter(file => isInside(root, file))
        .map(file => ({ file, content: read(file) }))
        .filter(entry => entry.content);
    const restored = [];
    const lost = [];
    try {
        await run();
    } finally {
        for (const { file, content } of before) {
            try {
                if (read(file)?.equals(content)) continue;
                fs.mkdirSync(path.dirname(file), { recursive: true });
                fs.writeFileSync(file, content);
                restored.push(path.basename(file));
            } catch (error) {
                lost.push(`${path.basename(file)} (${error.code || error.message})`); // the rest still go back
            }
        }
        // Also when the update failed: a lost settings file is what has to be acted on.
        if (lost.length) throw new Error(`These settings could not be put back after the update: ${lost.join(', ')}. Check these files before starting the server.`);
    }
    return restored;
}

module.exports = { keepSettings };
