'use strict';

// Fills a new folder with a Minecraft server: plain, an empty Fabric or NeoForge
// server, or a modpack. The settings, ports and firewall are then done by quick setup.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { openZip } = require('./zip-read');
const { planPack, planServerZip } = require('./minecraft-pack');

const MARKER = 'rsm-minecraft.json';
const NEOFORGE_INSTALLER = 'neoforge-installer.jar';

const emptyPlan = { name: null, downloads: [], skipped: 0, copies: [], loaderVersion: null };
const isMod = file => /^mods\/[^/]+\.jar$/i.test(file.path);

// A pack's author knows the passwords in it, so the new server gets its own.
// Windows reads any spelling of the file name as the same file.
function withoutPassword(data) {
    // Without online-mode=false the server checks who each player really is.
    return data.toString('utf8').split('\n').filter(line => !/^\s*(rcon\.password|online-mode)\s*[=:]/i.test(line)).join('\n');
}

function createInstaller({ catalog, download, javaFor, runJava }) {
    // Runs `work` with the plan for this choice. A pack's zip is open while it does.
    async function withPlan(choice, work) {
        if (choice.kind === 'plain') return work({ ...emptyPlan, loader: 'vanilla', gameVersion: choice.gameVersion });
        if (choice.kind === 'own') return work({ ...emptyPlan, loader: choice.loader, gameVersion: choice.gameVersion });

        const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'rsm-mcpack-'));
        let zip = null;
        try {
            let file = choice.file;
            if (choice.kind === 'pack') {
                const found = await catalog.latest(choice.projectId, { loader: ['fabric', 'neoforge'] });
                if (!found) throw new Error('That pack has no version Server Manager can set up.');
                file = path.join(temporary, 'pack.mrpack');
                await download({ url: found.file.url, sha512: found.file.sha512, destination: file });
            }
            zip = openZip(file);
            const plan = zip.read('modrinth.index.json') ? planPack(zip) : planServerZip(zip);
            return await work({ ...plan, name: plan.name || path.basename(file, path.extname(file)) }, zip);
        } finally {
            zip?.close();
            fs.rmSync(temporary, { recursive: true, force: true });
        }
    }

    // The Java to use, or a refusal naming the one to get.
    async function javaNeeded(plan) {
        const server = plan.gameVersion ? await catalog.vanilla(plan.gameVersion) : null;
        const javaPath = javaFor(server?.java);
        return { server, java: server?.java || null, javaPath };
    }

    const missingJava = java => new Error(java
        ? `This server needs Java ${java} or newer. Install it from adoptium.net, then try again.`
        : 'Java is not installed. Install it from adoptium.net, then try again.');

    function describe(choice) {
        return withPlan(choice, async (plan) => {
            const { server, java, javaPath } = await javaNeeded(plan);
            const mods = plan.downloads.filter(isMod).length + plan.copies.filter(isMod).length;
            return {
                name: plan.name, gameVersion: plan.gameVersion, loader: plan.loader, java, javaFound: Boolean(javaPath),
                modCount: mods, skipped: plan.skipped,
                downloadBytes: plan.downloads.reduce((total, file) => total + (file.size || 0), server?.size || 0),
            };
        });
    }

    async function copyFromPack(plan, zip, folder) {
        for (const copy of plan.copies) {
            const destination = path.join(folder, copy.path);
            await fs.promises.mkdir(path.dirname(destination), { recursive: true });
            const data = zip.read(copy.entry);
            await fs.promises.writeFile(destination, copy.path.toLowerCase() === 'server.properties' ? withoutPassword(data) : data);
            // Lets the window keep answering while a large pack is unpacked.
            await new Promise(setImmediate);
        }
    }

    async function downloadMods(plan, folder, onProgress) {
        for (const [index, file] of plan.downloads.entries()) {
            onProgress({ text: `Downloading ${index + 1} of ${plan.downloads.length}: ${path.basename(file.path)}`, percent: (index / plan.downloads.length) * 100 });
            await download({ url: file.url, sha512: file.sha512, destination: path.join(folder, file.path) });
        }
    }

    async function installNeoforge(folder, javaPath, version) {
        const source = await catalog.neoforge(version);
        const installer = path.join(folder, NEOFORGE_INSTALLER);
        await download({ url: source.url, sha256: source.sha256, destination: installer });
        await runJava(javaPath, ['-jar', NEOFORGE_INSTALLER, '--installServer'], folder);
        fs.rmSync(installer, { force: true });
    }

    // Puts the loader in place and answers how the server is started.
    async function installLoader(plan, folder, { server, javaPath }, onProgress) {
        if (plan.loader === 'vanilla') {
            if (!fs.existsSync(path.join(folder, 'server.jar'))) {
                onProgress({ text: 'Downloading Minecraft from Mojang.' });
                await download({ url: server.url, sha1: server.sha1, destination: path.join(folder, 'server.jar') });
            }
            return { loaderVersion: null, launch: '-jar server.jar' };
        }
        fs.mkdirSync(path.join(folder, 'mods'), { recursive: true });
        if (plan.loader === 'fabric') {
            const existing = fs.readdirSync(folder).find(name => /^fabric-server.*\.jar$/i.test(name));
            if (existing) return { loaderVersion: plan.loaderVersion, launch: `-jar "${existing}"` };
            onProgress({ text: 'Downloading Fabric.' });
            const fabric = await catalog.fabric(plan.gameVersion, plan.loaderVersion);
            await download({ url: fabric.url, destination: path.join(folder, 'fabric-server-launch.jar') });
            return { loaderVersion: fabric.loaderVersion, launch: '-jar fabric-server-launch.jar' };
        }
        const version = plan.loaderVersion || await catalog.neoforgeFor(plan.gameVersion);
        const argumentsFile = `libraries/net/neoforged/neoforge/${version}/win_args.txt`;
        if (!fs.existsSync(path.join(folder, argumentsFile))) {
            onProgress({ text: 'Setting up NeoForge. This can take a few minutes.' });
            await installNeoforge(folder, javaPath, version);
        }
        if (!fs.existsSync(path.join(folder, argumentsFile))) throw new Error('NeoForge did not finish setting up. Try again.');
        return { loaderVersion: version, launch: `@${argumentsFile}` };
    }

    // `folder` is new, empty, or what this run's own failed try left; the caller
    // checks that. It is emptied, so nothing from an earlier try is kept.
    function install(choice, folder, onProgress = () => {}) {
        return withPlan(choice, async (plan, zip) => {
            const found = await javaNeeded(plan);
            if (!found.javaPath) throw missingJava(found.java);
            fs.rmSync(folder, { recursive: true, force: true });
            fs.mkdirSync(folder, { recursive: true });
            if (zip) await copyFromPack(plan, zip, folder);
            await downloadMods(plan, folder, onProgress);
            const { loaderVersion, launch } = await installLoader(plan, folder, found, onProgress);
            const added = [...plan.downloads, ...plan.copies].filter(isMod).map(file => path.basename(file.path));
            fs.writeFileSync(path.join(folder, MARKER), JSON.stringify({
                loader: plan.loader, loaderVersion, gameVersion: plan.gameVersion, java: found.java, launch, added,
            }, null, 2));
            return { javaPath: found.javaPath, name: plan.name };
        });
    }

    return { describe, install };
}

module.exports = { createInstaller, MARKER };
