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

const eolOf = (content) => content.includes('\r\n') ? '\r\n' : '\n';
// Adds lines at the end without joining them to the last one.
const append = (content, lines) => {
    const eol = eolOf(content);
    const gap = !content || content.endsWith('\n') ? '' : eol;
    return `${content}${gap}${lines.join(eol)}${eol}`;
};

// key=value files: .properties, Terraria, Project Zomboid.
const linePattern = (key) => new RegExp(`^([ \\t]*${escape(key)}[ \\t]*=)([^\\r\\n]*)`, 'm');
export const readLine = (content, key) => content.match(linePattern(key))?.[2].trim() ?? null;
export function setLine(content, key, value) {
    return linePattern(key).test(content)
        ? content.replace(linePattern(key), (_all, start) => `${start}${value}`)
        : append(content, [`${key}=${value}`]);
}

// Source engine and Rust .cfg files: key "value"
const cfgPattern = (key) => new RegExp(`^([ \\t]*${escape(key)}[ \\t]+)("[^"\\r\\n]*"|[^\\s]+)`, 'm');
export const readCfg = (content, key) => content.match(cfgPattern(key))?.[2].replace(/^"|"$/g, '') ?? null;
export function setCfg(content, key, value) {
    return cfgPattern(key).test(content)
        ? content.replace(cfgPattern(key), (_all, start) => `${start}"${value}"`)
        : append(content, [`${key} "${value}"`]);
}

// ini files with [sections]. Returns where a section's lines start and end.
function iniSection(content, section) {
    const header = new RegExp(`^[ \\t]*\\[${escape(section)}\\][^\\S\\n]*(\\n|$)`, 'm').exec(content);
    if (!header) return null;
    const start = header.index + header[0].length;
    const next = /^[ \t]*\[/m.exec(content.slice(start));
    return { start, end: next ? start + next.index : content.length };
}
export function readIni(content, section, key) {
    const at = iniSection(content, section);
    return at ? readLine(content.slice(at.start, at.end), key) : null;
}
export function setIni(content, section, key, value) {
    const at = iniSection(content, section);
    if (!at) return append(content, [`[${section}]`, `${key}=${value}`]);
    const body = content.slice(at.start, at.end);
    const changed = linePattern(key).test(body)
        ? setLine(body, key, value)
        : `${key}=${value}${eolOf(content)}${body}`;
    return content.slice(0, at.start) + changed + content.slice(at.end);
}

const toXml = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fromXml = (value) => value.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
// Adds a line before the closing tag of the outermost element.
const insideRoot = (content, line) =>
    content.replace(/(<\/[\w:.-]+>\s*)$/, (closing) => `${line}${eolOf(content)}${closing}`);

// 7 Days to Die: <property name="X" value="Y"/>
const propertyPattern = (name) => new RegExp(`(<property\\s+name="${escape(name)}"\\s+value=")([^"]*)(")`, 'i');
export const readXmlProperty = (content, name) => {
    const match = content.match(propertyPattern(name));
    return match ? fromXml(match[2]) : null;
};
export function setXmlProperty(content, name, value) {
    return propertyPattern(name).test(content)
        ? content.replace(propertyPattern(name), (_all, start, _old, end) => `${start}${toXml(value)}${end}`)
        : insideRoot(content, `\t<property name="${name}" value="${toXml(value)}"/>`);
}

// Space Engineers: <Name>value</Name> or <Name />
const tagPattern = (tag) => new RegExp(`<${escape(tag)}>([^<]*)</${escape(tag)}>|<${escape(tag)}\\s*/>`);
export const readXmlTag = (content, tag) => {
    const match = content.match(tagPattern(tag));
    return match?.[1] ? fromXml(match[1]) : null;
};
export function setXmlTag(content, tag, value) {
    const written = `<${tag}>${toXml(value)}</${tag}>`;
    return tagPattern(tag).test(content)
        ? content.replace(tagPattern(tag), () => written)
        : insideRoot(content, `  ${written}`);
}

// JSON settings: change the parsed values, keep the file's indent and line ends.
export function setJson(content, mutate) {
    const text = content.replace(/^\uFEFF/, '');
    let data;
    try {
        data = text.trim() ? JSON.parse(text) : {};
    } catch {
        throw new Error('A settings file in the server folder could not be read. Fix or delete it, then try again.');
    }
    mutate(data);
    const indent = text.match(/\n([ \t]+)/)?.[1] || '  ';
    const eol = eolOf(text);
    return JSON.stringify(data, null, indent).replace(/\n/g, eol) + eol;
}
