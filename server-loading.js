'use strict';
// Which running servers are still loading. A game with `loadedText` in its config
// cannot save until that line appears in its log.

// A line that was missed must not leave a server "loading" for good.
const GIVE_UP_AFTER_MILLISECONDS = 15 * 60000;

function createLoadingTracker({ now = Date.now } = {}) {
    const waiting = new Map(); // id -> { pattern, until }

    return {
        started(id, pattern) {
            if (pattern) waiting.set(id, { pattern, until: now() + GIVE_UP_AFTER_MILLISECONDS });
            else waiting.delete(id);
        },
        output(id, text) {
            if (waiting.get(id)?.pattern.test(text)) waiting.delete(id);
        },
        ended(id) { waiting.delete(id); },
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
