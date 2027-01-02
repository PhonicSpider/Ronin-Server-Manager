'use strict';

// The portal's one-paste "connection code" ("rsm1." + base64url JSON), and the
// rules for changing the saved portal settings.

const MAX_LENGTH = 4096;
const SLUG = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;
// The portal lets an organisation's short name begin with a hyphen.
const ORG_SLUG = /^[A-Za-z0-9_-]{1,100}$/;
const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];
const INCOMPLETE = 'That is not a complete connection code. Copy it again from the portal.';

const label = value => typeof value === 'string' ? value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 100) : '';

function portalOrigin(value) {
    let url;
    try { url = new URL(value); } catch { return null; }
    const secure = url.protocol === 'https:' || (url.protocol === 'http:' && LOOPBACK.includes(url.hostname));
    const bare = url.pathname === '/' && !url.search && !url.hash && !url.username && !url.password;
    return secure && bare ? url : null;
}

// { settings, host } or { error }.
function parseConnectionCode(text) {
    const code = typeof text === 'string' ? text.replace(/\s+/g, '') : '';
    const parts = code.length <= MAX_LENGTH ? code.match(/^rsm(\d+)\.([A-Za-z0-9_-]+)={0,2}$/) : null;
    if (!parts) return { error: INCOMPLETE };
    if (parts[1] !== '1') return { error: 'This code comes from a newer portal. Update Server Manager, then try again.' };

    let data;
    try { data = JSON.parse(Buffer.from(parts[2], 'base64url').toString('utf8')); } catch { return { error: INCOMPLETE }; }
    const url = portalOrigin(data?.url);
    const valid = url
        && ORG_SLUG.test(data.org) && SLUG.test(data.machine)
        && typeof data.token === 'string' && /^[\x21-\x7E]{1,512}$/.test(data.token);
    if (!valid) return { error: INCOMPLETE };

    return {
        host: url.host,
        settings: {
            portalUrl: url.origin, orgSlug: data.org, machSlug: data.machine, agentToken: data.token,
            citadelApiUrl: '', orgName: label(data.orgName), machineName: label(data.machineName),
        },
    };
}

// Where the token would be sent. Addresses typed without a scheme mean https.
function destinations(settings) {
    return [settings.portalUrl, settings.citadelApiUrl || settings.portalUrl].map(value => {
        const text = String(value || '').trim();
        try { return new URL(text.includes('://') ? text : `https://${text}`).origin; } catch { return text; }
    });
}

// Saved settings changed by hand under "Advanced". The window never sees the
// saved token, so an empty box means "keep it", but only for the same addresses.
function mergeSettings(stored, typed) {
    const merged = { ...stored };
    for (const key of ['portalUrl', 'citadelApiUrl', 'orgSlug', 'machSlug']) merged[key] = String(typed[key] ?? '').trim();
    const token = String(typed.agentToken ?? '').trim();
    const sameAddresses = destinations(stored).join() === destinations(merged).join();
    merged.agentToken = token || (sameAddresses ? stored.agentToken : '');
    if (merged.orgSlug !== stored.orgSlug || merged.machSlug !== stored.machSlug) {
        merged.orgName = '';
        merged.machineName = '';
    }
    // A different portal or machine starts with nothing allowed.
    if (!sameAddresses || merged.orgSlug !== stored.orgSlug || merged.machSlug !== stored.machSlug) {
        delete merged.allowSettingsEdit;
        delete merged.allowServerChanges;
        delete merged.allowUpkeepChanges;
        delete merged.allowHealthReport;
    }
    return merged;
}

module.exports = { parseConnectionCode, mergeSettings };
