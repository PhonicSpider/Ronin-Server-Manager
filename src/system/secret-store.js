'use strict';

// Protects secrets (the Citadel agent token, the REST API key) when they are
// written to disk. Electron's safeStorage encrypts with the Windows Data
// Protection API, so the stored value can only be decrypted by the same Windows
// user on the same machine -- a copied or backed-up settings file is useless to
// anyone else. Previously both secrets sat in plaintext JSON.
//
// Uses the asynchronous safeStorage methods: the synchronous ones are deprecated
// in Electron 45 and removed in 46. Both families share the same key store and
// ciphertext, so values written by older RSM versions still decrypt here and
// values written here still decrypt in older versions.
//
// Stored form:  "enc:v1:<base64 ciphertext>"
// Legacy plaintext values (written by older RSM versions) still load, and are
// re-written encrypted the first time they are read.

const ENCRYPTED_PREFIX = 'enc:v1:';

function createSecretStore(safeStorage) {
    async function isAvailable() {
        try { return await safeStorage.isAsyncEncryptionAvailable(); } catch { return false; }
    }

    function isEncrypted(storedValue) {
        return typeof storedValue === 'string' && storedValue.startsWith(ENCRYPTED_PREFIX);
    }

    // Returns the value to write to disk. Falls back to plaintext only when the
    // platform offers no encryption, rather than losing the secret.
    async function protect(plainText) {
        if (!plainText) return '';
        if (isEncrypted(plainText) || !(await isAvailable())) return plainText;
        const cipherBuffer = await safeStorage.encryptStringAsync(plainText);
        return ENCRYPTED_PREFIX + cipherBuffer.toString('base64');
    }

    // Returns { secret, shouldRewrite } for whatever is on disk. shouldRewrite is
    // true when the stored form should be replaced: a legacy plaintext value that
    // can now be encrypted, or ciphertext the OS key store wants refreshed.
    // A value that cannot be decrypted (settings copied from another PC/user)
    // yields an empty secret so the user is asked to re-enter it instead of the
    // app sending garbage.
    async function reveal(storedValue) {
        if (!storedValue) return { secret: '', shouldRewrite: false };
        if (!isEncrypted(storedValue)) return { secret: storedValue, shouldRewrite: await isAvailable() };
        try {
            const cipherBuffer = Buffer.from(storedValue.slice(ENCRYPTED_PREFIX.length), 'base64');
            const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(cipherBuffer);
            return { secret: result, shouldRewrite: Boolean(shouldReEncrypt) };
        } catch (error) {
            console.warn(`[RSM] Could not decrypt a stored secret (${error.message}) -- it must be entered again.`);
            return { secret: '', shouldRewrite: false };
        }
    }

    return { isAvailable, isEncrypted, protect, reveal };
}

module.exports = { createSecretStore, ENCRYPTED_PREFIX };
