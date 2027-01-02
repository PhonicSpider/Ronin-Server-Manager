'use strict';

// Downloads one file from a short list of places. The file only appears under its
// name once it is complete and its checksum matches.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const HOSTS = new Set([
    'cdn.modrinth.com', 'piston-data.mojang.com', 'meta.fabricmc.net', 'maven.neoforged.net',
    'github.com', 'raw.githubusercontent.com', 'gitlab.com',
    // Where GitHub sends a release download.
    'objects.githubusercontent.com', 'release-assets.githubusercontent.com',
]);
const MAXIMUM_BYTES = 1024 * 1024 * 1024;

function allowed(url) {
    let parsed = null;
    try { parsed = new URL(url); } catch { /* not an address at all: refused below */ }
    if (!parsed || parsed.protocol !== 'https:' || !HOSTS.has(parsed.hostname) || parsed.port || parsed.username) {
        throw new Error(`Not downloaded: ${parsed?.hostname || 'that address'} is not a place Server Manager downloads from.`);
    }
    return parsed.href;
}

async function request(url, fetch, headers, signal) {
    let address = allowed(url);
    for (let hop = 0; hop < 5; hop += 1) {
        const response = await fetch(address, { headers, redirect: 'manual', signal });
        if (response.status < 300 || response.status >= 400) return response;
        address = allowed(new URL(response.headers.get('location') || '', address).href);
    }
    throw new Error('Not downloaded: the address kept sending Server Manager elsewhere.');
}

async function download({ url, destination, sha512, sha256, sha1, maxBytes = MAXIMUM_BYTES, userAgent = 'Ronin-Server-Manager', fetch = globalThis.fetch }) {
    const name = path.basename(destination);
    const [algorithm, expected] = sha512 ? ['sha512', sha512] : sha256 ? ['sha256', sha256] : sha1 ? ['sha1', sha1] : ['sha1', null];
    const response = await request(url, fetch, { 'User-Agent': userAgent }, AbortSignal.timeout(15 * 60_000));
    if (!response.ok || !response.body) throw new Error(`${name} could not be downloaded: HTTP ${response.status}. Try again.`);

    fs.mkdirSync(path.dirname(destination), { recursive: true });
    const partial = `${destination}.rsm-part`;
    const hash = crypto.createHash(algorithm);
    let total = 0;
    try {
        const file = await fs.promises.open(partial, 'w');
        try {
            for await (const chunk of response.body) {
                total += chunk.length;
                if (total > maxBytes) throw new Error(`${name} is larger than it should be, so it was not kept.`);
                hash.update(chunk);
                await file.write(chunk);
            }
        } finally {
            await file.close();
        }
        if (expected && hash.digest('hex') !== String(expected).toLowerCase()) {
            throw new Error(`${name} does not match its published checksum, so it was not kept. Try again.`);
        }
        fs.renameSync(partial, destination);
    } finally {
        fs.rmSync(partial, { force: true });
    }
}

module.exports = { download, request, HOSTS };
