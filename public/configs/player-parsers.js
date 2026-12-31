// Reads each game's "who is on" reply into { id, name, info, connectedSeconds? }.
// `info` is [label, value] pairs. A player's network address is never read: this
// is shown in the window and sent to Citadel.

const lines = text => String(text ?? '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
const given = pairs => pairs.filter(([, value]) => value !== undefined && value !== null && value !== '').map(([label, value]) => [label, String(value)]);
const player = (id, name, info = [], extra = {}) => ({ id: String(id), name: String(name), info: given(info), ...extra });
const rounded = value => (Number.isFinite(Number(value)) && value !== '' && value !== null ? Math.round(Number(value)) : undefined);
const milliseconds = value => (rounded(value) === undefined ? undefined : `${rounded(value)} ms`);
const named = list => list.filter(one => one.name && one.id);

export function minecraftList(reply) {
    const names = String(reply ?? '').match(/players online:\s*(.*)/i)?.[1] ?? '';
    return names.split(',').map(name => name.trim()).filter(Boolean).map(name => player(name, name));
}

const ENTITY_DATA = /has the following entity data:\s*([\s\S]*)$/;

export function minecraftValue(reply) {
    const value = String(reply ?? '').match(ENTITY_DATA)?.[1].trim();
    if (!value) return null;
    if (value.startsWith('[')) return (value.match(/-?[\d.]+/g) || []).map(part => Math.round(Number(part))).join(', ');
    const number = value.match(/^(-?[\d.]+)[bsLfd]?$/i)?.[1];
    return number === undefined ? value.replace(/^"(.*)"$/, '$1') : String(Number(number));
}

// The top-level { } blocks of an NBT list, with anything nested inside removed.
function topBlocks(text) {
    const blocks = [];
    let depth = 0;
    let quoted = false;
    let current = '';
    for (let index = 0; index < text.length; index++) {
        const character = text[index];
        if (character === '"' && text[index - 1] !== '\\') quoted = !quoted;
        if (!quoted && (character === '{' || character === '[')) { depth++; continue; }
        if (!quoted && (character === '}' || character === ']')) {
            depth--;
            if (depth === 1 && current) { blocks.push(current); current = ''; }
            continue;
        }
        if (depth === 2) current += character;
    }
    return blocks;
}

const titled = id => id.replace(/^[\w.-]+:/, '').split('_').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');

export function minecraftInventory(reply) {
    const list = String(reply ?? '').match(ENTITY_DATA)?.[1].trim();
    if (!list?.startsWith('[')) return null;
    return topBlocks(list).map(block => {
        const id = block.match(/\bid:\s*"([^"]+)"/)?.[1];
        return id && { item: titled(id), count: Number(block.match(/\b[Cc]ount:\s*(\d+)/)?.[1] ?? 1) };
    }).filter(Boolean);
}

export function terrariaList(reply) {
    return lines(reply).map(line => line.match(/^(?::\s*)?(.+?) \([\d.:a-f[\]]+:\d+\)$/i)?.[1]).filter(Boolean).map(name => player(name, name));
}

export function sevenDaysList(reply) {
    return lines(reply).map(line => {
        const found = line.match(/^\d+\.\s*id=(\d+),\s*(.+?),\s*pos=\(([^)]*)\)/);
        if (!found) return null;
        const value = key => line.match(new RegExp(`\\b${key}=([^,]+)`))?.[1].trim();
        return player(found[1], found[2], [
            ['Level', value('level')], ['Health', value('health')], ['Deaths', value('deaths')],
            ['Zombies killed', value('zombies')], ['Score', value('score')], ['Ping', milliseconds(value('ping'))],
            ['Location', found[3].split(',').map(rounded).join(', ')], ['Platform ID', value('pltfmid')],
        ]);
    }).filter(Boolean);
}

export function sevenDaysInventory(reply) {
    if (!/(Belt|Bagpack|Equipment) of player/i.test(reply)) return null;
    return lines(reply).map(line => line.match(/^Slot \d+:\s*(\d+)\s*\*\s*(.+?)(?:\s+-\s+.*)?$/))
        .filter(Boolean).map(([, count, item]) => ({ item, count: Number(count) }));
}

export function arkList(reply) {
    return lines(reply).map(line => line.match(/^\d+\.\s+(.+),\s*([\w-]+)$/)).filter(Boolean)
        .map(([, name, id]) => player(id, name, [['Player ID', id]]));
}

export function conanList(reply) {
    return named(lines(reply).filter(line => /^\d+\s*\|/.test(line)).map(line => {
        const [, character, account, id, platformId, platform] = line.split('|').map(column => column.trim());
        return player(id || '', character || account || '', [['Account', account], ['User ID', id], ['Platform', platform], ['Platform ID', platformId]]);
    }));
}

export function rustList(reply) {
    let list;
    try { list = JSON.parse(reply); } catch { return []; }
    if (!Array.isArray(list)) return [];
    return named(list.map(one => player(one.SteamID ?? '', one.DisplayName ?? '',
        [['Health', rounded(one.Health)], ['Ping', milliseconds(one.Ping)], ['Steam ID', one.SteamID]],
        Number.isFinite(one.ConnectedSeconds) ? { connectedSeconds: one.ConnectedSeconds } : {})));
}

export function palworldList(list) {
    return named((Array.isArray(list) ? list : []).map(one => player(one.userId ?? '', one.name ?? '', [
        ['Level', one.level], ['Ping', milliseconds(one.ping)],
        ['Location', rounded(one.location_x) === undefined ? undefined : `${rounded(one.location_x)}, ${rounded(one.location_y)}`],
        ['Buildings', one.building_count], ['User ID', one.userId],
    ])));
}

export function zomboidList(reply) {
    return lines(reply).filter(line => /^-\s*\S/.test(line)).map(line => line.replace(/^-\s*/, '')).map(name => player(name, name));
}

// VRage's MyPromoteLevel.
const RANKS = ['Player', 'Scripter', 'Moderator', 'Space Master', 'Admin', 'Owner'];

export function vrageList(list) {
    return named((Array.isArray(list) ? list : []).map(one => player(one.SteamID ?? one.SteamId ?? '', one.DisplayName ?? '', [
        ['Faction', one.FactionName], ['Rank', RANKS[one.PromoteLevel] ?? one.PromoteLevel], ['Ping', milliseconds(one.Ping)], ['Steam ID', one.SteamID ?? one.SteamId],
    ])));
}

export function squadList(reply) {
    const all = lines(reply);
    const gone = all.findIndex(line => line.startsWith('----- Recently Disconnected'));
    return named(all.slice(0, gone < 0 ? undefined : gone).map(line => {
        const value = key => line.match(new RegExp(`(?:^|\\|)\\s*${key}:\\s*([^|]+)`))?.[1].trim();
        return player(value('ID') ?? '', value('Name') ?? '', [['Team', value('Team ID')], ['Squad', value('Squad ID')], ['Role', value('Role')]]);
    }));
}

export function soulmaskList(reply) {
    const rows = lines(reply).filter(line => line.includes('|')).map(line => line.replace(/^\||\|$/g, '').split('|').map(column => column.trim()));
    const [headings, ...data] = rows;
    const nameAt = headings?.findIndex(heading => /name/i.test(heading) && !/guild|tribe/i.test(heading)) ?? -1;
    if (nameAt < 0) return [];
    return named(data.filter(row => row.length === headings.length && !row.every(cell => /^-*$/.test(cell))).map(row =>
        player(row[0], row[nameAt], headings.map((heading, index) => [heading, row[index]]).filter((pair, index) => index !== nameAt))));
}

const seconds = clock => clock.split(':').reduce((total, part) => total * 60 + Number(part), 0);

export function sourceList(reply) {
    return lines(reply).map(line => {
        // TF2, Garry's Mod, L4D2: # userid [slot] "name" steamid connected ping
        const quoted = line.match(/^#\s*(\d+)(?:\s+\d+)?\s+"(.*)"\s+(\S+)\s+((?:\d+:)?\d+:\d\d)\s+(\d+)/);
        if (quoted && quoted[3] !== 'BOT') {
            const [, id, name, steamId, clock, ping] = quoted;
            return player(id, name, [['Ping', milliseconds(ping)], ['Steam ID', steamId]], { connectedSeconds: seconds(clock) });
        }
        // Counter-Strike 2: id time ping loss state rate address 'name'
        const cs2 = line.match(/^(\d+)\s+((?:\d+:)?\d+:\d\d)\s+(\d+)\s+\d+\s+active\s+\d+\s+\S+\s+'(.+)'$/);
        if (!cs2) return null;
        return player(cs2[1], cs2[4], [['Ping', milliseconds(cs2[3])]], { connectedSeconds: seconds(cs2[2]) });
    }).filter(Boolean);
}

export function dstList(reply) {
    return lines(reply).map(line => line.match(/\[\d+\]\s+\((KU_[\w-]+)\)\s+(.+?)(?:\s+<(\w+)>)?$/)).filter(Boolean)
        .map(([, id, name, character]) => player(id, name, [['Character', character], ['User ID', id]]));
}

// The reply that states nobody is on. An empty player list is not enough: a
// reply that could not be read gives one too.
const says = (reply, pattern) => pattern.test(String(reply ?? ''));

export const sevenDaysNobody = reply => says(reply, /^Total of 0 in the game/m);
export const arkNobody = reply => says(reply, /^No Players Connected\s*$/m);
export const sourceNobody = reply => says(reply, /^players\s*:\s*0 humans\b/m);
// The dedicated server prints its answer behind its own log prefix.
const ZOMBOID_ANSWER = String.raw`^(?:LOG\s*:\s*General\b[^>\n]*> )?Players connected `;
export const zomboidNobody = reply => says(reply, new RegExp(ZOMBOID_ANSWER + String.raw`\(0\)`, 'm'))
    && !says(reply, new RegExp(ZOMBOID_ANSWER + String.raw`\([1-9]`, 'm'));
export const terrariaNobody = reply => says(reply, /^(?::\s*)?No players connected\.\s*$/im);
// The column headings, and no numbered row under them.
export const conanNobody = reply => says(reply, /^\s*Idx\s*\|\s*Char name/m) && !says(reply, /^\s*\d+\s*\|/m);

// Both headings, so the reply is whole, and no player between them.
export function squadNobody(reply) {
    const all = lines(reply);
    const start = all.indexOf('----- Active Players -----');
    const gone = all.findIndex(line => line.startsWith('----- Recently Disconnected'));
    return start >= 0 && gone > start && !all.slice(start + 1, gone).some(line => line.startsWith('ID:'));
}
