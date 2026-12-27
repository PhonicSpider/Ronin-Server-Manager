'use strict';

const test = require('node:test');
const assert = require('node:assert');

const WITH_NAMES = ['7-days-to-die', 'ark', 'ark-survival-ascended', 'conan-exiles', 'counter-strike-2', 'dont-starve-together', 'garrys-mod',
    'left-4-dead-2', 'minecraft', 'palworld', 'project-zomboid', 'rust', 'soulmask', 'space-engineers', 'squad', 'team-fortress-2', 'terraria', 'tmodloader'];

test('each game that can name its players says how to ask and read them', async () => {
    const { ServerTypeRegistry } = await import('../public/configs/index.js');
    assert.deepStrictEqual(Object.keys(ServerTypeRegistry).filter(slug => ServerTypeRegistry[slug].players).sort(), WITH_NAMES);
    for (const slug of WITH_NAMES) {
        const spec = ServerTypeRegistry[slug].players;
        assert.strictEqual(typeof spec.parse, 'function', slug);
        assert.ok(spec.command || ['palworld', 'vrage'].includes(spec.via), slug);
        for (const action of spec.actions) assert.match(action.command, /\{(name|id)\}/, `${slug}: ${action.label} must act on the chosen player`);
    }
});
