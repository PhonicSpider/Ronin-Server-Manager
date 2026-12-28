'use strict';

// Which installed servers have a newer version of their game. Steam games are
// compared by build number (SteamCMD's manifest against what Steam lists),
// GitHub releases by the tag written when they were installed. It only reports.

// The public build of each app in the text of `+app_info_print`.
function parseAppInfo(text, appIds) {
    const builds = {};
    const all = String(text).replace(/\r/g, '');
    for (const id of appIds) {
        const block = all.match(new RegExp(`^"${id}"\\n\\{[\\s\\S]*?^\\}`, 'm'))?.[0];
        const build = block?.match(/"branches"\s*\{\s*"public"\s*\{\s*"buildid"\s*"(\d+)"/)?.[1];
        if (build) builds[id] = build;
    }
    return builds;
}

// From steamapps/appmanifest_<id>.acf. A server on a test branch is not compared.
function installedBuild(manifest) {
    const beta = manifest.match(/"BetaKey"\s*"([^"]*)"/i)?.[1];
    if (beta && beta !== 'public') return null;
    return manifest.match(/"buildid"\s*"(\d+)"/)?.[1] || null;
}

function createGameUpdates({ getServers, updatePlan, readManifest, readRelease, askSteam, latestRelease, onChange = () => {}, log = message => console.warn(message) }) {
    let state = { checking: false, updates: {} };
    let running = null;
    const publish = next => { state = next; onChange(state); };

    async function look() {
        publish({ ...state, checking: true });
        const steam = [];
        const releases = [];
        for (const server of getServers()) {
            let plan;
            try { plan = await updatePlan(server); }
            catch { continue; } // RSM cannot update this one, so there is nothing to offer.
            if (plan.release) {
                const installed = readRelease(plan.root);
                if (installed) releases.push({ server, installed, repository: plan.release.repository });
            } else {
                const installed = installedBuild(readManifest(plan.root, plan.appId));
                if (installed) steam.push({ server, installed, appId: String(plan.appId) });
            }
        }

        const updates = {};
        const note = ({ server, installed }, latest) => {
            if (!latest) {
                if (state.updates[server.id]) updates[server.id] = state.updates[server.id];
            } else if (latest !== installed) updates[server.id] = { installed, latest };
        };
        let builds = {};
        if (steam.length) {
            const ids = [...new Set(steam.map(entry => entry.appId))];
            try {
                builds = parseAppInfo(await askSteam(ids), ids);
                // A run spent updating SteamCMD itself names no game.
                if (!Object.keys(builds).length) builds = parseAppInfo(await askSteam(ids), ids);
            }
            catch (error) { log(`[RSM] Game updates not checked with Steam: ${error.message}`); }
        }
        for (const entry of steam) note(entry, builds[entry.appId]);
        for (const entry of releases) {
            let tag = null;
            try { tag = await latestRelease(entry.repository); }
            catch (error) { log(`[RSM] Releases of ${entry.repository} not checked: ${error.message}`); }
            note(entry, tag);
        }
        publish({ checking: false, updates });
        return state;
    }

    return {
        state: () => state,
        check() {
            running ??= look().finally(() => {
                running = null;
                if (state.checking) publish({ ...state, checking: false });
            });
            return running;
        },
    };
}

module.exports = { createGameUpdates, parseAppInfo, installedBuild };
