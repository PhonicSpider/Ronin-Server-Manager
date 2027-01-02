'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

// main.js cannot be loaded without Electron, so its source is read.
test('deleting a server through the local API forgets its history too', () => {
    const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');
    const body = main.match(/function _apiDeleteServer\(id\) \{[\s\S]*?\r?\n\}/)[0];
    assert.match(body, /usageHistory\.clear\(/);
    assert.match(body, /serverHistory\.forget\(/);
});
