const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
    // For sending data TO main (One-way)
    send: (channel, data) => {
        let validChannels = ['save-servers', 'log-to-system', 'start-server', 'stop-server', 'restart-server', 'open-folder', 'kill-server', 'send-command', 'show-server-gui', 'get-player-count', 'open-docs', 'update-window-opacity', 'save-api-config', 'resync-servers', 'update-startup-settings', 'set-auto-restart', 'adopt-auto-restart', 'history:crash-restart', 'window-minimize', 'window-maximize-toggle', 'window-close', 'window-hide-to-tray', 'download-update', 'install-update'];
        if (validChannels.includes(channel)) {
            ipcRenderer.send(channel, data);
        }
    },
    // For receiving data FROM main (Listening)
    receive: (channel, func) => {
        let validChannels = ['console-out', 'server-status-updated', 'load-servers', 'status-change', 'server-perf-update', 'total-performance-update', 'system-error', 'system-info', 'player-count-update', 'network-stats-update', 'server-connections-update', 'servers-updated', 'startup-scan-complete', 'forge:log', 'forge:phase', 'forge:progress', 'forge:done', 'minecraft:progress', 'citadel-status', 'citadel-download-progress', 'elevation-required', 'window-state-changed', 'update-status', 'game-updates', 'auto-restart-changed', 'countdown-changed'];
        if (validChannels.includes(channel)) {
            ipcRenderer.on(channel, (event, ...args) => func(...args));
        }
    },
    // For asking main for data and getting a result (Two-way)
    invoke: (channel, data) => {
        let validChannels = ['get-servers', 'get-settings', 'check-admin', 'open-dialog', 'select-folder', 'read-config-file', 'write-config-file', 'list-backups', 'get-desktop-path', 'apply-firewall-rules', 'remove-firewall-rules', 'check-firewall-rules', 'get-firewall-rules', 'add-firewall-rule', 'remove-firewall-rule', 'toggle-firewall-rule', 'check-port-conflicts', 'get-api-config', 'regenerate-api-key', 'forge:get-games', 'forge:get-install-root', 'forge:install', 'forge:parse-config', 'forge:register', 'quick-setup:describe', 'quick-setup:create', 'get-citadel-config', 'get-citadel-status', 'citadel:connect-code', 'citadel:set-enabled', 'citadel:save-advanced', 'citadel:set-allow', 'config-backup-folder', 'launch:port-warnings', 'launch:write-port', 'citadel-game-library', 'citadel-game-versions', 'citadel-download-version', 'get-app-version', 'check-for-updates', 'upkeep:overview', 'upkeep:game-versions', 'upkeep:get', 'upkeep:save', 'upkeep:backup', 'upkeep:backup-all', 'upkeep:restore', 'upkeep:save-folder', 'upkeep:backup-folder', 'upkeep:export', 'upkeep:import', 'upkeep:countdown', 'upkeep:countdown-start', 'upkeep:countdown-delay', 'upkeep:countdown-cancel', 'news:get', 'health:get', 'news:seen', 'players:list', 'players:detail', 'players:action', 'server:remove', 'mods:list', 'mods:change', 'plugins:get', 'plugins:check', 'plugins:add-loader', 'plugins:remove-loader', 'plugins:add', 'plugins:remove', 'server:confirm-stop', 'usage:get', 'usage:clear', 'minecraft:versions', 'minecraft:packs', 'minecraft:describe', 'minecraft:create', 'minecraft:mods', 'minecraft:mods-search', 'minecraft:mods-plan', 'minecraft:mods-add', 'minecraft:mods-remove', 'minecraft:mods-update'];
        if (validChannels.includes(channel)) {
            return ipcRenderer.invoke(channel, data);
        }
    }
});

// Expose logToSystem directly
contextBridge.exposeInMainWorld('logToSystem', (msg) => {
    ipcRenderer.send('log-to-system', msg);
});