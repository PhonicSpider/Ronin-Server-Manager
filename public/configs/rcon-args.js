// Some games take the RCON port and password on their start-up line, while RSM
// reads them from its own two boxes. A game that does this declares `rconArgs`
// in its config, and syncRcon keeps the box and the start-up line in step.
//
// rconArgs: { pass: { flag: '+rcon.password ', quoted: true }, port: { flag: '+rcon.port ' } }

const FIELDS = [
    { rule: 'pass', key: 'apiPass' },
    { rule: 'port', key: 'apiPort' },
];

const pattern = (flag) =>
    new RegExp(`(${flag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})("[^"]*"|[^?\\s"]*)`);

const readArg = (args, flag) => {
    const match = args.match(pattern(flag));
    return match ? match[2].replace(/^"|"$/g, '') : null;
};

// `previous` is the stored entry when editing. Returns { args, apiPort, apiPass },
// or { error } when the password cannot be written to the start-up line.
export function syncRcon(game, values, previous) {
    const result = { args: values.args || '', apiPort: values.apiPort || '', apiPass: values.apiPass || '' };
    for (const { rule, key } of FIELDS) {
        const spec = game?.rconArgs?.[rule];
        if (!spec) continue;
        const inArgs = readArg(result.args, spec.flag);
        if (inArgs === null) continue;

        const boxUnchanged = previous && result[key] === (previous[key] || '');
        const lineChanged = previous && inArgs !== readArg(previous.args || '', spec.flag);
        if ((boxUnchanged && lineChanged) || !result[key]) {
            result[key] = inArgs;
            continue;
        }

        const value = String(result[key]);
        if (value.includes('"')) return { error: 'The RCON password cannot contain a quote mark.' };
        if (!spec.quoted && /[\s?]/.test(value)) {
            return { error: 'The RCON password cannot contain a space or a question mark for this game.' };
        }
        result.args = result.args.replace(pattern(spec.flag), (_all, flag) =>
            spec.quoted ? `${flag}"${value}"` : `${flag}${value}`);
    }
    return result;
}
