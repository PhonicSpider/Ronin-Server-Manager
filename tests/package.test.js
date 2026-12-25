'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { build } = require('../package.json');

const root = path.join(__dirname, '..');

test('every module the app loads is put in the installer', () => {
    for (const file of build.files.filter((entry) => entry.endsWith('.js'))) {
        for (const [, name] of fs.readFileSync(path.join(root, file), 'utf8').matchAll(/require\('\.\/([\w-]+)(?:\.js)?'\)/g)) {
            assert.ok(build.files.includes(`${name}.js`), `${file} needs ${name}.js`);
        }
    }
});

// RSM's page is loaded over file://. With this fuse off the packaged app
// cannot open it (ERR_FILE_NOT_FOUND inside app.asar).
test('the fuses leave the app able to open its own page', () => {
    assert.notStrictEqual(build.electronFuses.grantFileProtocolExtraPrivileges, false);
});
