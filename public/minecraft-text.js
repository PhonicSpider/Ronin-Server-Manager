// The words on the Minecraft screens that depend on what was found.

export function sizeText(bytes) {
    const megabytes = bytes / 1024 ** 2;
    return megabytes >= 1024 ? `${(megabytes / 1024).toFixed(1)} GB` : `${Math.max(1, Math.round(megabytes))} MB`;
}

export function countText(downloads) {
    const short = downloads >= 1e6 ? `${(downloads / 1e6).toFixed(1)}M` : downloads >= 1e3 ? `${Math.round(downloads / 1e3)}K` : String(downloads);
    return `${short} downloads`;
}

export function friendsLine(mods) {
    const needed = mods.filter(mod => mod.friends === 'yes').length;
    const unsure = mods.filter(mod => mod.friends === 'unknown').length;
    const first = needed ? `Your friends need ${needed} of these to join.` : 'Your friends need none of these.';
    return unsure ? `${first} Server Manager cannot tell for ${unsure}.` : first;
}

export const friendsList = mods => mods.filter(mod => mod.friends === 'yes').map(mod => mod.title).join('\n');

// A large pack needs more than quick setup gives by itself.
export const suggestedMemory = (kind, pcGigabytes) => ((kind === 'pack' || kind === 'file') && pcGigabytes >= 12 ? '6' : '');

export const LOADER_NAMES = { fabric: 'Fabric', neoforge: 'NeoForge', vanilla: 'no mod loader' };
