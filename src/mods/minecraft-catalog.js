'use strict';

// What Server Manager asks Modrinth, Mojang, Fabric and NeoForge. Reads only;
// files are downloaded by safe-download.js.

const { request } = require('./safe-download');

const MODRINTH = 'https://api.modrinth.com/v2';
const MANIFEST = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';
const FABRIC = 'https://meta.fabricmc.net/v2/versions';
const NEOFORGE_LIST = 'https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge';
const NEOFORGE_FILES = 'https://maven.neoforged.net/releases/net/neoforged/neoforge';
const MAXIMUM_PICTURE_BYTES = 512 * 1024;

const NOT_NEEDED_BY_FRIENDS = new Set(['server_only', 'server_only_client_optional', 'dedicated_server_only', 'client_or_server', 'client_or_server_prefers_both']);
const NOT_FOR_SERVERS = new Set(['client_only', 'singleplayer_only']);

// 'yes', 'no' or 'unknown': never guessed.
function friendsNeed(environment) {
    const values = [environment].flat().filter(Boolean);
    if (values.includes('client_and_server')) return 'yes';
    return values.length && values.every(value => NOT_NEEDED_BY_FRIENDS.has(value)) ? 'no' : 'unknown';
}

// NeoForge numbers follow Minecraft's: 1.21.1 is 21.1.x and 26.4 is 26.4.0.x.
function neoforgePrefix(gameVersion) {
    const parts = String(gameVersion).split('.');
    if (parts[0] === '1') return `${parts[1]}.${parts[2] || 0}.`;
    return `${parts[0]}.${parts[1]}.${parts[2] || 0}.`;
}

const newer = (left, right) => left.localeCompare(right, 'en', { numeric: true });

function pictureType(bytes) {
    if (bytes[0] === 0x89 && bytes.toString('ascii', 1, 4) === 'PNG') return 'image/png';
    if (bytes[0] === 0xFF && bytes[1] === 0xD8) return 'image/jpeg';
    if (bytes.toString('ascii', 0, 3) === 'GIF') return 'image/gif';
    if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
    return null;
}

function createCatalog({ fetch = globalThis.fetch, userAgent }) {
    let manifest = null;

    async function get(service, url, options = {}) {
        let response;
        try {
            response = await fetch(url, { ...options, headers: { 'User-Agent': userAgent, ...options.headers }, signal: AbortSignal.timeout(30_000) });
        } catch {
            throw new Error(`${service} could not be reached. Check the internet connection and try again.`);
        }
        if (response.status === 429) throw new Error(`${service} is limiting requests. Wait a minute and try again.`);
        if (!response.ok) throw new Error(`${service} answered with an error (HTTP ${response.status}). Try again later.`);
        return response;
    }
    const json = async (service, url, options) => (await get(service, url, options)).json();

    async function search(facets, query) {
        const typed = String(query || '').trim().slice(0, 100);
        const url = new URL(`${MODRINTH}/search`);
        url.searchParams.set('query', typed);
        url.searchParams.set('facets', JSON.stringify(facets));
        url.searchParams.set('index', typed ? 'relevance' : 'downloads');
        url.searchParams.set('limit', '24');
        const { hits } = await json('Modrinth', url.href);
        return hits
            .filter(hit => !(hit.environment?.length && hit.environment.every(value => NOT_FOR_SERVERS.has(value))))
            .map(hit => ({
                projectId: hit.project_id, title: hit.title, description: hit.description || '',
                downloads: hit.downloads, icon: hit.icon_url || null, friends: friendsNeed(hit.environment),
            }));
    }

    function shape(version) {
        const file = version.files.find(entry => entry.primary) || version.files[0];
        return {
            projectId: version.project_id, versionId: version.id, version: version.version_number,
            friends: friendsNeed(version.environment),
            requires: (version.dependencies || []).filter(need => need.dependency_type === 'required' && need.project_id).map(need => need.project_id),
            file: { name: file.filename, url: file.url, sha512: file.hashes.sha512, size: file.size },
        };
    }

    async function versions(projectId, { loader, gameVersion } = {}) {
        const url = new URL(`${MODRINTH}/project/${encodeURIComponent(projectId)}/version`);
        if (loader) url.searchParams.set('loaders', JSON.stringify([loader].flat()));
        if (gameVersion) url.searchParams.set('game_versions', JSON.stringify([gameVersion]));
        url.searchParams.set('include_changelog', 'false');
        return json('Modrinth', url.href);
    }

    async function mojang() {
        manifest ||= await json('Mojang', MANIFEST);
        return manifest;
    }

    return {
        searchMods: ({ query, loader, gameVersion }) => search([['project_type:mod'], [`categories:${loader}`], [`versions:${gameVersion}`]], query),
        searchPacks: ({ query }) => search([['project_type:modpack'], ['categories:fabric', 'categories:neoforge']], query),

        // The newest release for this loader and version; a beta only when there is nothing else.
        async latest(projectId, filter) {
            const found = await versions(projectId, filter);
            const chosen = found.find(version => version.version_type === 'release') || found[0];
            return chosen ? shape(chosen) : null;
        },

        async projects(ids) {
            if (!ids.length) return [];
            const url = new URL(`${MODRINTH}/projects`);
            url.searchParams.set('ids', JSON.stringify(ids));
            return (await json('Modrinth', url.href)).map(project => ({ projectId: project.id, title: project.title, icon: project.icon_url || null }));
        },

        // Which published file each of these checksums is.
        async byHashes(hashes) {
            if (!hashes.length) return {};
            const found = await json('Modrinth', `${MODRINTH}/version_files`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hashes, algorithm: 'sha512' }),
            });
            return Object.fromEntries(Object.entries(found).map(([hash, version]) => [hash, shape(version)]));
        },

        async releases() {
            return (await mojang()).versions.filter(version => version.type === 'release').map(version => version.id);
        },

        async vanilla(gameVersion) {
            const entry = (await mojang()).versions.find(version => version.id === gameVersion);
            const server = entry && await json('Mojang', entry.url);
            if (!server?.downloads?.server) throw new Error(`Mojang publishes no server for Minecraft ${gameVersion}.`);
            const { url, sha1, size } = server.downloads.server;
            return { java: server.javaVersion?.majorVersion || 8, url, sha1, size };
        },

        // `pinned` is the loader a pack asks for; without one, the newest stable.
        async fabric(gameVersion, pinned) {
            const [loaders, installers] = await Promise.all([json('Fabric', `${FABRIC}/loader`), json('Fabric', `${FABRIC}/installer`)]);
            const loaderVersion = pinned || loaders.find(loader => loader.stable).version;
            const installer = installers.find(entry => entry.stable).version;
            return { loaderVersion, url: `${FABRIC}/loader/${encodeURIComponent(gameVersion)}/${encodeURIComponent(loaderVersion)}/${installer}/server/jar` };
        },

        async neoforgeFor(gameVersion) {
            const prefix = neoforgePrefix(gameVersion);
            const url = `${NEOFORGE_LIST}?filter=${encodeURIComponent(prefix)}`;
            const found = (await json('NeoForge', url)).versions.filter(version => version.startsWith(prefix)).sort(newer);
            const chosen = found.filter(version => !/-/.test(version)).pop() || found.pop();
            if (!chosen) throw new Error(`NeoForge has nothing for Minecraft ${gameVersion} yet. Pick another version or Fabric.`);
            return chosen;
        },

        async neoforge(version) {
            if (!/^\d+(\.\d+)+(-beta)?$/.test(version)) throw new Error('That NeoForge version is not one Server Manager understands.');
            const url = `${NEOFORGE_FILES}/${version}/neoforge-${version}-installer.jar`;
            const sha256 = (await (await get('NeoForge', `${url}.sha256`)).text()).trim();
            return { url, sha256 };
        },

        // A mod's picture as data the page may show, or null. A missing picture is not an error.
        async picture(address) {
            if (!address) return null;
            try {
                const response = await request(address, fetch, { 'User-Agent': userAgent }, AbortSignal.timeout(20_000));
                if (!response.ok) return null;
                const bytes = Buffer.from(await response.arrayBuffer());
                const type = bytes.length <= MAXIMUM_PICTURE_BYTES && pictureType(bytes);
                return type ? `data:${type};base64,${bytes.toString('base64')}` : null;
            } catch {
                return null;
            }
        },
    };
}

module.exports = { createCatalog, friendsNeed, neoforgePrefix };
