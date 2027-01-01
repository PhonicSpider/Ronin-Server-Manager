// What a backup copies for a server: the worlds, player data and settings, not
// the game itself. Each game's config says where those are (saveLocations).
// Each entry is an exact file or folder, so restoring one server cannot touch
// another that shares a profile folder.

import { argument, win } from './server-files.js';
import { ServerTypeRegistry } from './index.js';

// server: a saved entry. dirs: the Windows profile folders. readText and exists
// look at this computer's disk.
export function saveLocations(server, { dirs, readText, exists }) {
    if (server.backupPaths?.length) {
        return server.backupPaths.map((path, index) => ({ id: `chosen-${index}`, label: path, path }));
    }
    const rule = ServerTypeRegistry[server.type]?.saveLocations;
    if (!rule) return [];
    const root = server.workingDir || win.dirname(server.path || '');
    if (!root) return [];

    // The folder holding `marker`, looking upwards from where the server starts.
    const rootWith = marker => {
        for (let folder = root; folder.includes('\\'); folder = win.dirname(folder)) {
            if (exists(win.join(folder, marker))) return folder;
        }
        return root;
    };
    const resolve = value => {
        if (!value) return '';
        return win.isAbsolute(value) ? win.join(value) : win.join(root, value.replace(/^\.([\\/]|$)/, ''), '.').replace(/\\$/, '');
    };

    return rule({ args: server.args, arg: flag => argument(server.args, flag), resolve, read: readText, exists, root, rootWith, dirs })
        .map(([label, path, exclude], index) => ({ id: `${index}`, label, path, ...(exclude ? { exclude } : {}) }));
}
