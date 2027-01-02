'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSecretStore, ENCRYPTED_PREFIX } = require('../src/system/secret-store');

// Stand-in for Electron's safeStorage: "encrypts" by reversing the text so the
// tests can tell ciphertext from plaintext without needing Windows DPAPI.
function createFakeSafeStorage({ available = true, shouldReEncrypt = false } = {}) {
    return {
        async isAsyncEncryptionAvailable() { return available; },
        async encryptStringAsync(plainText) { return Buffer.from([...plainText].reverse().join('')); },
        async decryptStringAsync(cipherBuffer) {
            const text = cipherBuffer.toString();
            if (text.startsWith('CORRUPT')) throw new Error('decryption failed');
            return { result: [...text].reverse().join(''), shouldReEncrypt };
        },
    };
}

test('protect encrypts a secret and reveal returns it', async () => {
    const store = createSecretStore(createFakeSafeStorage());
    const stored = await store.protect('token-123');
    assert.ok(stored.startsWith(ENCRYPTED_PREFIX));
    assert.ok(!stored.includes('token-123'));
    const { secret, shouldRewrite } = await store.reveal(stored);
    assert.equal(secret, 'token-123');
    assert.equal(shouldRewrite, false);
});

test('protect leaves empty values and already-encrypted values alone', async () => {
    const store = createSecretStore(createFakeSafeStorage());
    assert.equal(await store.protect(''), '');
    assert.equal(await store.protect(undefined), '');
    const stored = await store.protect('abc');
    assert.equal(await store.protect(stored), stored);
});

test('protect falls back to plaintext when the platform has no encryption', async () => {
    const store = createSecretStore(createFakeSafeStorage({ available: false }));
    assert.equal(await store.protect('abc'), 'abc');
});

test('reveal accepts legacy plaintext and asks for a rewrite when encryption is available', async () => {
    const withEncryption = createSecretStore(createFakeSafeStorage());
    assert.deepEqual(await withEncryption.reveal('legacy-plain'), { secret: 'legacy-plain', shouldRewrite: true });
    const withoutEncryption = createSecretStore(createFakeSafeStorage({ available: false }));
    assert.deepEqual(await withoutEncryption.reveal('legacy-plain'), { secret: 'legacy-plain', shouldRewrite: false });
});

test('reveal passes through the key store request to re-encrypt', async () => {
    const store = createSecretStore(createFakeSafeStorage({ shouldReEncrypt: true }));
    const stored = await createSecretStore(createFakeSafeStorage()).protect('abc');
    assert.deepEqual(await store.reveal(stored), { secret: 'abc', shouldRewrite: true });
});

test('reveal returns an empty secret for ciphertext it cannot decrypt', async () => {
    const store = createSecretStore(createFakeSafeStorage());
    const stored = ENCRYPTED_PREFIX + Buffer.from('CORRUPT').toString('base64');
    assert.deepEqual(await store.reveal(stored), { secret: '', shouldRewrite: false });
});

test('reveal returns an empty secret for a missing value', async () => {
    const store = createSecretStore(createFakeSafeStorage());
    assert.deepEqual(await store.reveal(''), { secret: '', shouldRewrite: false });
    assert.deepEqual(await store.reveal(undefined), { secret: '', shouldRewrite: false });
});

test('isAvailable is false when the async check throws', async () => {
    const throwing = { isAsyncEncryptionAvailable: async () => { throw new Error('not ready'); } };
    assert.equal(await createSecretStore(throwing).isAvailable(), false);
});
