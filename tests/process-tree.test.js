'use strict';

// A server started by a batch file does its work in the processes under it.
const test = require('node:test');
const assert = require('node:assert');
const { sumProcessTrees } = require('../src/system/windows-processes');

const row = (processId, parentProcessId, mb, cpu, startedAt) => ({ processId, parentProcessId, workingSetBytes: mb, cpuTime100ns: cpu, startedAt });

test('adds up a server and everything it started, however deep', () => {
    const rows = [row(10, 1, 10, 1, 100), row(20, 10, 9, 2, 101), row(30, 20, 815, 50, 102), row(99, 1, 500, 9, 50)];
    assert.deepStrictEqual(sumProcessTrees(rows, [10]), [{ processId: 10, workingSetBytes: 834, cpuTime100ns: 53, processIds: [10, 20, 30] }]);
});

test('leaves out a process whose parent number was used again, and missing servers', () => {
    // 40 started before 10 existed, so its parent was an earlier process numbered 10.
    const rows = [row(10, 1, 10, 1, 100), row(40, 10, 700, 7, 20)];
    assert.deepStrictEqual(sumProcessTrees(rows, [10, 77]), [{ processId: 10, workingSetBytes: 10, cpuTime100ns: 1, processIds: [10] }]);
});
