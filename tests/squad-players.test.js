'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { parsePlayerListOutput } = require('../src/servers/player-list-parser');

const header = '----- Active Players -----';
const after = '----- Recently Disconnected Players [Max of 15] -----';

test('an empty Squad server is nobody, not unknown', () => {
    assert.deepStrictEqual(parsePlayerListOutput(`${header}\n${after}\n`), { online: 0, max: null, players: [] });
});

test('counts only the Squad players who are still connected', () => {
    const text = [
        header,
        'ID: 0 | Online IDs: EOS: 0002aa steam: 765000 | Name: Ada | Team ID: 1 | Squad ID: N/A',
        'ID: 1 | Online IDs: EOS: 0002bb steam: 765001 | Name: Bo | Team ID: 2 | Squad ID: 1',
        after,
        'ID: 2 | Online IDs: EOS: 0002cc steam: 765002 | Since Disconnect: 01m.05s | Name: Cy',
    ].join('\n');
    assert.deepStrictEqual(parsePlayerListOutput(text), { online: 2, max: null, players: ['Ada', 'Bo'] });
});
