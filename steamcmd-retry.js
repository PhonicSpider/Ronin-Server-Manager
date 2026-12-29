'use strict';
// SteamCMD's two harmless first failures, each worth one more run: it restarts
// itself after updating, and a new copy has no app list yet ("Missing configuration").
async function installWithRetry(attempt, onLog = () => {}) {
    const used = new Set();
    for (;;) {
        const { code, sawSelfUpdate, missingConfig } = await attempt();
        if (code === 0) return { code };
        const reason = missingConfig ? 'no configuration yet' : code === 7 && sawSelfUpdate ? 'self-update' : '';
        if (!reason || used.has(reason)) throw new Error(`SteamCMD exited with code ${code}`);
        used.add(reason);
        onLog(`[steamcmd] ${reason} (exit ${code}) -- running again...`);
    }
}

module.exports = { installWithRetry };
