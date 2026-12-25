// Small writers that change one value and leave the rest of a start-up line or
// settings file exactly as it was. Used by quick setup and rcon-args.js.

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// A flag and the value that follows it: quoted, or up to the next space or "?".
export const argPattern = (flag) => new RegExp(`(${escape(flag)})("[^"]*"|[^?\\s"]*)`);

export function readArg(args, flag) {
    const match = args.match(argPattern(flag));
    return match ? match[2].replace(/^"|"$/g, '') : null;
}

export function setArg(args, flag, value, { quoted = false } = {}) {
    const written = quoted ? `"${value}"` : `${value}`;
    if (argPattern(flag).test(args)) {
        return args.replace(argPattern(flag), (_all, found) => found + written);
    }
    return `${args}${args ? ' ' : ''}${flag}${written}`;
}

// Palworld keeps every setting on one line: OptionSettings=(Key=Value,...).
// A value is quoted text, a bracketed list, or anything up to the next comma.
const optionPattern = (key) => new RegExp(`([(,]${escape(key)}=)("[^"]*"|\\([^()]*\\)|[^,()]*)`);
const OPTIONS_LINE = /^(OptionSettings=\(.*)\)([^\S\n]*)$/m;

export function readPalworldOption(content, key) {
    const match = content.match(optionPattern(key));
    return match ? match[2].replace(/^"|"$/g, '') : null;
}

// Returns null when the file has no OptionSettings line to change.
export function setPalworldOptions(content, values, quotedKeys = []) {
    if (!OPTIONS_LINE.test(content)) return null;
    let result = content;
    for (const [key, value] of Object.entries(values)) {
        const written = quotedKeys.includes(key) ? `"${value}"` : `${value}`;
        result = optionPattern(key).test(result)
            ? result.replace(optionPattern(key), (_all, start) => start + written)
            : result.replace(OPTIONS_LINE, (_all, start, end) => `${start},${key}=${written})${end}`);
    }
    return result;
}
