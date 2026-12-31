'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');

test('a refreshed server list keeps when each running server started', async () => {
    const { keepStartTimes } = await import(pathToFileURL(path.join(__dirname, '..', 'public', 'server-list.js')));
    const before = [{ id: 'mc', status: 'Online', startedAt: 1000 }, { id: 'old', status: 'Online', startedAt: 2000 }];
    const after = keepStartTimes(before, [{ id: 'mc', status: 'Online' }, { id: 'old', status: 'Offline' }, { id: 'new', status: 'Offline' }]);
    assert.deepStrictEqual(after, [{ id: 'mc', status: 'Online', startedAt: 1000 }, { id: 'old', status: 'Offline' }, { id: 'new', status: 'Offline' }]);
});
