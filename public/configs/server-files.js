// Small readers the game configs share: Windows paths, start-line switches and
// settings files. Nothing here touches the disk or knows about any one game.

export const win = {
    join: (...parts) => parts.join('\\').replace(/\//g, '\\').replace(/(?!^)\\{2,}/g, '\\').replace(/\\\.(?=\\|$)/g, ''),
    isAbsolute: value => /^([a-z]:[\\/]|\\\\)/i.test(value),
    dirname: value => value.slice(0, Math.max(value.lastIndexOf('\\'), value.lastIndexOf('/'))),
};

export const join = (folder, name) => `${folder}\\${name}`;
export const baseName = value => String(value || '').split(/[\\/]/).filter(Boolean).pop() || '';

// Reads `-flag value`, `-flag "value"`, `-flag=value` and `+flag value`.
export function argument(args, flag) {
    const escaped = flag.replace(/[.+?]/g, '\\$&');
    const found = String(args || '').match(new RegExp(`(?:^|[\\s?])[-+]?${escaped}(?:=|\\s+)(?:"([^"]*)"|([^\\s"?]+))`, 'i'));
    return found ? (found[1] ?? found[2]) : '';
}

// Changes the value `argument` reads, leaving the rest of the start line alone.
export function setArgument(args, flag, value) {
    const escaped = flag.replace(/[.+?]/g, '\\$&');
    return String(args || '').replace(new RegExp(`((?:^|[\\s?])[-+]?${escaped}(?:=|\\s+))(?:"[^"]*"|[^\\s"?]+)`, 'i'), (_all, start) => `${start}${value}`);
}

export const line = (text, key) => text.match(new RegExp(`^\\s*${key.replace(/\./g, '\\.')}\\s*=\\s*(.*?)\\s*$`, 'm'))?.[1] || '';
// Commented-out examples are skipped, as the game skips them.
export const xml = (text, name) => text.replace(/<!--[\s\S]*?-->/g, '')
    .match(new RegExp(`name="${name}"\\s+value="([^"]*)"`, 'i'))?.[1] || '';
export const tag = (text, name) => String(text).match(new RegExp(`<${name}>([^<]*)</${name}>`))?.[1] || '';
export const json = text => { try { return JSON.parse(String(text).replace(/^\uFEFF/, '')) || {}; } catch { return {}; } };
