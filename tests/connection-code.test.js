'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { parseConnectionCode, mergeSettings } = require('../src/citadel/connection-code');

const FIELDS = { url: 'https://ronincitadel.com', org: 'ronin-empire', machine: 'main-dedi', token: 'a'.repeat(64) };
const code = (changes = {}, prefix = 'rsm1.') => prefix + Buffer.from(JSON.stringify({ ...FIELDS, ...changes })).toString('base64url');

test('a connection code fills in all five settings', () => {
    const result = parseConnectionCode(code({ orgName: 'Ronin Empire', machineName: 'Main Dedi' }));
    assert.deepStrictEqual(result.settings, {
        portalUrl: 'https://ronincitadel.com', orgSlug: 'ronin-empire', machSlug: 'main-dedi',
        agentToken: FIELDS.token, citadelApiUrl: '', orgName: 'Ronin Empire', machineName: 'Main Dedi',
    });
    assert.strictEqual(result.host, 'ronincitadel.com');
});

test('line breaks and spaces picked up while pasting are ignored', () => {
    const wrapped = `  ${code().replace(/(.{20})/g, '$1\r\n ')}  `;
    assert.strictEqual(parseConnectionCode(wrapped).settings.machSlug, 'main-dedi');
});

test('a code from a newer portal asks for an update', () => {
    assert.match(parseConnectionCode(code({}, 'rsm2.')).error, /Update Server Manager/);
});

test('anything that is not a whole code is refused', () => {
    for (const bad of ['', 'hello', 'rsm1.', 'rsm1.!!!!', code().slice(0, 40), 'rsm1.' + 'A'.repeat(9000), undefined, 42]) {
        assert.ok(parseConnectionCode(bad).error, String(bad).slice(0, 20));
    }
});

test('the portal address must be a secure origin and nothing more', () => {
    for (const url of ['http://ronincitadel.com', 'https://ronincitadel.com/orgs', 'https://a@ronincitadel.com', 'https://ronincitadel.com/?x=1', 'ftp://x', 'not a url']) {
        assert.ok(parseConnectionCode(code({ url })).error, url);
    }
    assert.strictEqual(parseConnectionCode(code({ url: 'http://localhost:3000/' })).settings.portalUrl, 'http://localhost:3000');
});

test('names and token cannot carry anything unexpected', () => {
    for (const changes of [{ org: '../x' }, { machine: 'a b' }, { machine: '' }, { token: 'a b' }, { token: '' }, { token: 12 }]) {
        assert.ok(parseConnectionCode(code(changes)).error, JSON.stringify(changes));
    }
    assert.strictEqual(parseConnectionCode(code({ orgName: 'A\nB' })).settings.orgName, 'AB');
});

test('an organisation name the portal allows to start with a hyphen is accepted', () => {
    assert.strictEqual(parseConnectionCode(code({ org: '-ronin' })).settings.orgSlug, '-ronin');
});

const STORED = { enabled: true, portalUrl: 'https://ronincitadel.com', agentToken: 'secret', citadelApiUrl: '', orgSlug: 'o', machSlug: 'm', orgName: 'Org', machineName: 'Box' };

test('an empty token box keeps the saved token', () => {
    assert.strictEqual(mergeSettings(STORED, { ...STORED, agentToken: '' }).agentToken, 'secret');
    assert.strictEqual(mergeSettings(STORED, { ...STORED, agentToken: 'new' }).agentToken, 'new');
});

test('the saved token is never sent to an address it was not made for', () => {
    const typed = { ...STORED, agentToken: '' };
    assert.strictEqual(mergeSettings(STORED, { ...typed, portalUrl: 'https://elsewhere.example' }).agentToken, '');
    assert.strictEqual(mergeSettings(STORED, { ...typed, citadelApiUrl: 'https://elsewhere.example' }).agentToken, '');
    assert.strictEqual(mergeSettings(STORED, { ...typed, portalUrl: 'ronincitadel.com/' }).agentToken, 'secret');
});

test('friendly names are dropped when they no longer describe the machine', () => {
    assert.strictEqual(mergeSettings(STORED, { ...STORED, agentToken: '' }).machineName, 'Box');
    assert.strictEqual(mergeSettings(STORED, { ...STORED, machSlug: 'other' }).machineName, '');
});

test('a different machine starts with the health report switched off', () => {
    const stored = { portalUrl: 'https://a.example', citadelApiUrl: 'https://a.example', orgSlug: 'o', machSlug: 'm', agentToken: 't', allowHealthReport: true };
    assert.strictEqual(mergeSettings(stored, { ...stored, machSlug: 'other' }).allowHealthReport, undefined);
    assert.strictEqual(mergeSettings(stored, stored).allowHealthReport, true);
});
