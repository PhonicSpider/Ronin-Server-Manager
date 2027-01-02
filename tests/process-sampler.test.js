'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createProcessSampler } = require('../src/system/windows-processes');

test('a server that starts while a sample is in flight is not reported as gone', async () => {
    let finishQuery;
    let queries = 0;
    const sampler = createProcessSampler({
        intervalMilliseconds: 5,
        logicalCoreCount: 4,
        sample: (ids) => new Promise(resolve => {
            queries++;
            finishQuery = () => resolve(ids.map(processId => ({ processId, workingSetBytes: 1, cpuTime100ns: 0 })));
        }),
    });
    const first = [];
    const second = [];
    const stopFirst = sampler.watch(100, result => first.push(result));
    while (!queries) await new Promise(resolve => setTimeout(resolve, 2));
    const stopSecond = sampler.watch(200, result => second.push(result));
    finishQuery();
    await new Promise(resolve => setImmediate(resolve));
    stopFirst();
    stopSecond();
    assert.strictEqual(first.length, 1);
    assert.deepStrictEqual(second, []);
});
