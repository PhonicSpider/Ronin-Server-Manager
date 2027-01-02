'use strict';

// The What's new popup: Server Manager's news ships with the app, Citadel's is
// read from its website. It shows only while there is an entry not yet seen.
const fs = require('fs');

const CITADEL_NEWS = 'https://ronincitadel.com/data/updates.json';

// The website's text is shown as written, so it is cut to size and anything odd is dropped.
function cleanNews(data) {
    const updates = Array.isArray(data?.updates) ? data.updates : [];
    return updates
        .filter(item => [item?.id, item?.title, item?.text].every(value => typeof value === 'string' && value))
        .slice(0, 5)
        .map(({ id, title, text }) => ({ id: id.slice(0, 80), title: title.slice(0, 100), text: text.slice(0, 300) }));
}

async function fetchCitadelNews() {
    const response = await fetch(CITADEL_NEWS, { signal: AbortSignal.timeout(5000), redirect: 'error' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = await response.text();
    if (body.length > 200_000) throw new Error('The news file is too large.');
    return JSON.parse(body);
}

function createWhatsNew({ file, version, bundled, connected, fetchCitadel = fetchCitadelNews }) {
    const readSeen = () => {
        try {
            const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
            return Array.isArray(saved) ? saved : [];
        } catch {
            return []; // Not written yet, or damaged: showing the news again does no harm.
        }
    };
    const keys = news => [
        ...(news?.manager || []).map(item => `manager:${item.id}`),
        ...(news?.citadel || []).map(item => `citadel:${item.id}`),
    ];

    let citadel = []; // the last good read

    return {
        async get() {
            const manager = cleanNews(bundled());
            try {
                citadel = cleanNews(await fetchCitadel());
            } catch (error) {
                console.warn(`[RSM] Citadel news not read: ${error.message}`);
            }
            const seen = new Set(readSeen());
            return {
                version, manager, citadel,
                connected: await connected(),
                show: keys({ manager, citadel }).some(key => !seen.has(key)),
            };
        },
        seen(news) {
            const all = [...new Set([...readSeen(), ...keys(news)])].slice(-200);
            fs.writeFileSync(file, JSON.stringify(all), 'utf8');
        },
    };
}

module.exports = { createWhatsNew, cleanNews, fetchCitadelNews };
