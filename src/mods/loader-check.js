'use strict';

// Asking GitHub whether a plugin loader has a newer release.

const KEEP_MS = 60 * 60_000;
const KEEP_FAILURE_MS = 5 * 60_000;

// GitHub allows 60 unsigned requests an hour, so answers are remembered.
function cachedFetch(fetchJson, now = Date.now) {
    const kept = new Map();
    return (url) => {
        const old = kept.get(url);
        if (old && now() < old.until) return old.answer;
        const entry = { until: now() + KEEP_MS, answer: fetchJson(url) };
        entry.answer.catch(() => { entry.until = now() + KEEP_FAILURE_MS; });
        kept.set(url, entry);
        return entry.answer;
    };
}

function isNewer(candidate, installed) {
    return String(candidate).localeCompare(String(installed), 'en', { numeric: true }) > 0;
}

module.exports = { cachedFetch, isNewer };
