'use strict';

// Installs a server that its makers publish as a GitHub release. Nothing is
// unpacked unless it matches the checksum GitHub published for that file.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function pickAsset(release, assetName, repository) {
    const asset = (release?.assets || []).find(entry => entry.name === assetName);
    if (!asset) throw new Error(`The latest release of ${repository} has no file named ${assetName}.`);
    const sha256 = /^sha256:([0-9a-f]{64})$/i.exec(asset.digest || '')?.[1];
    if (!sha256) throw new Error(`GitHub published no checksum for ${assetName}, so it was not downloaded.`);
    const url = String(asset.browser_download_url || '');
    if (!url.startsWith(`https://github.com/${repository}/releases/download/`)) {
        throw new Error(`The download address for ${assetName} is not part of ${repository}.`);
    }
    return { tag: release.tag_name, url, sha256: sha256.toLowerCase() };
}

function sha256Of(file) {
    return new Promise((resolve, reject) => {
        const hash = crypto.createHash('sha256');
        fs.createReadStream(file).on('error', reject).on('data', chunk => hash.update(chunk))
            .on('end', () => resolve(hash.digest('hex')));
    });
}

const VERSION_FILE = 'rsm-release.json';

// fetchJson, download and extract are the machine access, handed in by main.js.
async function installRelease({ repository, asset, installDir, fetchJson, download, extract, onLog = () => {} }) {
    const found = pickAsset(await fetchJson(`https://api.github.com/repos/${repository}/releases/latest`), asset, repository);
    fs.mkdirSync(installDir, { recursive: true });
    const archive = path.join(installDir, `rsm-download-${asset}`);
    try {
        onLog(`[RSM] Downloading ${asset} ${found.tag} from ${repository}`);
        await download(found.url, archive);
        if (await sha256Of(archive) !== found.sha256) {
            throw new Error(`The download of ${asset} does not match its published checksum, so it was deleted.`);
        }
        onLog(`[RSM] Checksum matches. Unpacking.`);
        await extract(archive, installDir);
        fs.writeFileSync(path.join(installDir, VERSION_FILE), JSON.stringify({ repository, tag: found.tag }), 'utf8');
    } finally {
        fs.rmSync(archive, { force: true });
    }
    return found.tag;
}

// The tag installed in a folder, or null for one installed before this was noted.
function installedRelease(installDir) {
    try {
        return JSON.parse(fs.readFileSync(path.join(installDir, VERSION_FILE), 'utf8')).tag || null;
    } catch {
        return null;
    }
}

module.exports = { pickAsset, installRelease, installedRelease };
