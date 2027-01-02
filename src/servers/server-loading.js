'use strict';
// Which running servers are still loading. A game with `loadedText` in its config
// cannot save until that line appears in its log.

// A line that was missed must not leave a server "loading" for good.
const GIVE_UP_AFTER_MILLISECONDS = 15 * 60000;

function createLoadingTracker({ now = Date.now, onLoaded = () => {} } = {}) {
    const waiting = new Map(); // id -> { pattern, since, until }
    const reasons = new Map(); // id -> the game's startFailures

    return {
        // failures: [{ pattern, message }], lines that say why a game closed itself.
        started(id, pattern, failures) {
            if (failures?.length) reasons.set(id, failures);
            else reasons.delete(id);
            if (pattern) waiting.set(id, { pattern, since: now(), until: now() + GIVE_UP_AFTER_MILLISECONDS });
            else waiting.delete(id);
        },
        // Returns the explanation to show, the first time such a line appears.
        output(id, text) {
            const entry = waiting.get(id);
            if (entry?.pattern.test(text)) {
                waiting.delete(id);
                if (now() < entry.until) onLoaded(id, (now() - entry.since) / 1000);
            }
            const failure = reasons.get(id)?.find(one => one.pattern.test(text));
            if (failure) reasons.delete(id);
            return failure?.message;
        },
        ended(id) { waiting.delete(id); reasons.delete(id); },
        isLoading(id) { return now() < (waiting.get(id)?.until ?? 0); },
    };
}

// The message box shown before shutting down servers that are still loading.
function confirmStopQuestion(names) {
    if (!names.length) return null;
    return {
        type: 'warning',
        title: 'Still loading',
        message: `${names.map(name => `"${name}"`).join(', ')} ${names.length > 1 ? 'are' : 'is'} still loading and cannot save yet.`,
        detail: 'Shutting down now closes it without saving. Shut down anyway?',
        buttons: ['Cancel', 'Shut down anyway'],
        defaultId: 0,
        cancelId: 0,
    };
}

module.exports = { createLoadingTracker, confirmStopQuestion };
