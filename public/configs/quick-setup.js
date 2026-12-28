// Turns the answers from the quick setup form into everything a server needs.
// Each game that supports it declares a `quickSetup` block:
//
//   fields        questions the form asks: { id, label, default, type?: 'select'|'checkbox', options?,
//                 required?, note?, link?, min?, max?, minLength?, generate?, secret?, forbid?, forbidText?, notServerName?, found? }
//                 found(context) adds options to a select from what is on the PC
//   files, lists  files to read and folders to list, relative to the server folder
//   read(context) answers found in existing settings
//   check(values) extra rules, in plain words
//   build(values, context) -> { args, apiPort, apiPass, logPath, writes }
//   installOnly   true when an existing folder keeps the full settings screen
//   readyText, adminPassword, joinHelp(address, port, password, values)
//
// context: { installDir, ports, files: {relPath: content}, lists: {relPath: names}, newPassword,
//            fresh (RSM just downloaded it), memoryGB }

// What the form shows: existing settings first, then the defaults.
// What the "Ready to play" card becomes when its server stops: gone if someone
// asked for the stop, otherwise a report of what the server last said.
export function cardAfterStop({ asked }) {
    return asked ? null : 'stopped';
}

// Adds new server output and looks for the ready line. The whole addition is
// searched before the text is cut down, as one burst can be far longer than
// what is kept.
export function watchOutput(previous, added, readyText) {
    const combined = previous + added;
    return { ready: Boolean(readyText?.test(combined)), output: combined.slice(-4000) };
}

// The name the server gets in RSM. It is the form's first box, unless that box
// means something else to the game (`notServerName`) and a name was typed earlier.
export function serverNameFor(game, answers, typedName = '') {
    const field = game.quickSetup.fields[0];
    const typed = String(typedName || '').trim();
    if (field.notServerName && typed) return typed;
    return String(answers.name || '').trim() || typed || field.default;
}

// What the form starts with: the values read from the folder, with the typed
// server name in the first box unless that box means something else.
export function formValues(game, read = {}, typedName = '') {
    const keep = game.quickSetup.fields[0].notServerName && read.name;
    return { ...read, ...(typedName && !keep ? { name: typedName } : {}) };
}

// The fields as the window needs them: found choices added to the lists, and
// nothing that cannot be sent from the main process.
export function describeFields(game, context) {
    return game.quickSetup.fields.map(({ forbid, found, ...field }) => (
        found ? { ...field, options: [...field.options, ...found(context)] } : field
    ));
}

export function currentValues(game, context) {
    const found = game.quickSetup.read?.(context) || {};
    const values = {};
    for (const field of game.quickSetup.fields) {
        const fallback = field.generate ? context.newPassword() : field.default;
        values[field.id] = String(found[field.id] ?? fallback ?? '');
    }
    return values;
}

// An empty answer means the default.
function effective(field, answers) {
    const given = String(answers?.[field.id] ?? '').trim();
    return given || String(field.default ?? '');
}

export function validate(game, answers) {
    const errors = [];
    const values = {};
    for (const field of game.quickSetup.fields) {
        const value = effective(field, answers);
        values[field.id] = value;
        if (/["\r\n]/.test(value)) {
            errors.push(`${field.label} cannot contain a quote mark or a line break.`);
        }
        // Windows would read the quote that follows as part of the value.
        if (value.endsWith('\\')) {
            errors.push(`${field.label} cannot end in a backslash.`);
        }
        if (field.min !== undefined && value) {
            const number = Number(value);
            if (!/^\d+$/.test(value) || number < field.min || number > field.max) {
                errors.push(`${field.label} must be a whole number between ${field.min} and ${field.max}.`);
            }
        }
        if (field.type === 'select' && !field.found && !field.options.some(option => option.value === value)) {
            errors.push(`Choose a value for ${field.label} from the list.`);
        }
        if (field.required && !value) {
            errors.push(field.required);
        }
        if (field.forbid?.test(value)) {
            errors.push(`${field.label} cannot contain ${field.forbidText}.`);
        }
        if (field.minLength && value && value.length < field.minLength) {
            errors.push(`${field.label} needs at least ${field.minLength} characters.`);
        }
    }
    return errors.concat(game.quickSetup.check?.(values) || []);
}

export function buildSetup(game, answers, context) {
    const values = {};
    for (const field of game.quickSetup.fields) {
        // A generated value is filled in only when the question was not answered
        // at all; a box the user cleared stays empty.
        values[field.id] = field.generate && answers?.[field.id] === undefined
            ? context.newPassword()
            : effective(field, answers);
    }
    return { logPath: '', writes: [], apiPort: '', apiPass: '', values, ...game.quickSetup.build(values, context) };
}
