// Where a saved server's settings files are. The window's editor and Citadel
// both use this, so they cannot disagree.
import { ServerTypeRegistry } from './index.js';
import { win } from './server-files.js';

export function settingsFilePath(server, entry) {
    const workingDir = String(server.workingDir || '').replace(/[\\/]+$/, '');
    const folder = ServerTypeRegistry[server.type]?.gameFiles?.configPath || '';
    const base = !folder ? workingDir
        : win.isAbsolute(folder) ? folder.replace(/[\\/]+$/, '')
            : `${workingDir}\\${folder.replace(/\//g, '\\').replace(/^\\+|\\+$/g, '')}`;
    return `${base}\\${entry.file}`;
}

// read gives a file's text, or '' when it cannot be read.
export function settingsFiles(server, { read }) {
    const gameFiles = ServerTypeRegistry[server.type]?.gameFiles;
    if (!gameFiles || !server.workingDir) return [];
    const listed = gameFiles.configs.map(entry => ({ label: entry.label || entry.file, path: settingsFilePath(server, entry) }));
    // Files whose place depends on what another settings file says.
    return [...listed, ...(gameFiles.more?.({ listed, read }) || [])];
}
