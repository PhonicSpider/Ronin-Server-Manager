'use strict';

// Process discovery and resource sampling for Windows, built on PowerShell +
// Get-CimInstance (WMI/CIM) instead of the wmic.exe command-line tool.
//
// Microsoft is removing WMIC from Windows 11 24H2/25H2 (it is no longer
// installable as a Feature on Demand), so every `wmic ...` call RSM used to make
// -- finding a server's real PID after launch, re-linking servers at startup,
// reading CPU time -- silently returns nothing on updated machines and servers
// never reach "Online". The WMI data is unchanged; only the CLI is going away.

const {
    runPowerShellScript,
    escapePowerShellLiteral,
    parseProcessId,
} = require('./powershell-safety');

const DEFAULT_SAMPLE_INTERVAL_MILLISECONDS = 2000;
const HUNDRED_NANOSECONDS_PER_MILLISECOND = 10000;

// WQL string literals escape backslash and single quote with a backslash.
function escapeWqlLiteral(text) {
    return String(text).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

// Embeds a WQL filter inside a PowerShell single-quoted string.
function wqlFilterArgument(filterText) {
    return `'${escapePowerShellLiteral(filterText)}'`;
}

// Runs a script that prints a JSON array; returns the parsed array, or null if
// the query itself failed (so callers can tell "no results" from "could not ask").
async function runJsonArrayQuery(script) {
    const scriptResult = await runPowerShellScript(script);
    if (scriptResult.error) return null;
    const outputText = scriptResult.stdout.trim();
    if (outputText === '') return [];
    try {
        const parsedOutput = JSON.parse(outputText);
        return Array.isArray(parsedOutput) ? parsedOutput : [parsedOutput];
    } catch {
        return null;
    }
}

const PROCESS_PROJECTION = `ForEach-Object { [PSCustomObject]@{ processId = [int]$_.ProcessId; parentProcessId = [int]$_.ParentProcessId; name = [string]$_.Name; commandLine = [string]$_.CommandLine } }`;

// Every running process with this image name (e.g. "RustDedicated.exe").
// Resolves [{ processId, parentProcessId, commandLine }] or null on query failure.
function listProcessesByImageName(imageName) {
    const filter = wqlFilterArgument(`Name='${escapeWqlLiteral(imageName)}'`);
    return runJsonArrayQuery(
        `$found = @(Get-CimInstance -ClassName Win32_Process -Filter ${filter} -ErrorAction SilentlyContinue | ${PROCESS_PROJECTION})\nConvertTo-Json -InputObject $found -Compress`
    );
}

// Direct children of a process (used to find the real game under the PowerShell bridge).
function listChildProcesses(parentProcessId) {
    const validatedId = parseProcessId(parentProcessId);
    if (validatedId === null) return Promise.resolve([]);
    return runJsonArrayQuery(
        `$found = @(Get-CimInstance -ClassName Win32_Process -Filter 'ParentProcessId=${validatedId}' -ErrorAction SilentlyContinue | ${PROCESS_PROJECTION})\nConvertTo-Json -InputObject $found -Compress`
    );
}

// Running Windows services: [{ serviceName, pathName, processId }].
function listRunningServices() {
    return runJsonArrayQuery(
        `$found = @(Get-CimInstance -ClassName Win32_Service -Filter 'State=''Running''' -ErrorAction SilentlyContinue | ForEach-Object { [PSCustomObject]@{ serviceName = [string]$_.Name; pathName = [string]$_.PathName; processId = [int]$_.ProcessId } })\nConvertTo-Json -InputObject $found -Compress`
    );
}

// Each wanted process with everything it started added in: a batch file or
// launcher uses almost nothing, the game under it does the work. A "child" older
// than its parent belongs to an earlier process that had the same number.
function sumProcessTrees(rows, processIds) {
    const byId = new Map(rows.map(row => [row.processId, row]));
    const children = new Map();
    for (const row of rows) {
        const parent = byId.get(row.parentProcessId);
        if (!parent || parent === row || row.startedAt < parent.startedAt) continue;
        if (!children.has(parent.processId)) children.set(parent.processId, []);
        children.get(parent.processId).push(row);
    }
    return processIds.filter(processId => byId.has(processId)).map((processId) => {
        const tree = [byId.get(processId)];
        const seen = new Set([processId]);
        for (let index = 0; index < tree.length; index++) {
            for (const child of children.get(tree[index].processId) || []) {
                if (!seen.has(child.processId)) { seen.add(child.processId); tree.push(child); }
            }
        }
        return {
            processId,
            workingSetBytes: tree.reduce((total, row) => total + row.workingSetBytes, 0),
            cpuTime100ns: tree.reduce((total, row) => total + row.cpuTime100ns, 0),
            processIds: [...seen],
        };
    });
}

// Memory + cumulative CPU time for a set of process trees in ONE query.
// Missing ids are simply absent; null means the query itself failed.
async function sampleProcesses(processIds) {
    const validatedIds = [...new Set(processIds.map(parseProcessId).filter(processId => processId !== null))];
    if (validatedIds.length === 0) return [];
    const rows = await runJsonArrayQuery(
        `$found = @(Get-CimInstance -ClassName Win32_Process -Property ProcessId,ParentProcessId,WorkingSetSize,KernelModeTime,UserModeTime,CreationDate -ErrorAction SilentlyContinue | ForEach-Object { [PSCustomObject]@{ processId = [int]$_.ProcessId; parentProcessId = [int]$_.ParentProcessId; workingSetBytes = [double]$_.WorkingSetSize; cpuTime100ns = [double]($_.KernelModeTime + $_.UserModeTime); startedAt = if ($_.CreationDate) { [double]$_.CreationDate.ToFileTimeUtc() } else { 0 } } })\nConvertTo-Json -InputObject $found -Compress`
    );
    return rows && sumProcessTrees(rows, validatedIds);
}

// One shared timer for every monitored server. watch() registers a pid and
// calls back on each tick with:
//   { workingSetBytes, cpuPercent }  -- process is alive (cpuPercent is null on the first tick)
//   null                             -- the query SUCCEEDED and the process is gone
// A failed query is skipped entirely: it must never be mistaken for a dead server.
function createProcessSampler({ intervalMilliseconds = DEFAULT_SAMPLE_INTERVAL_MILLISECONDS, logicalCoreCount, sample: query = sampleProcesses }) {
    const watchers = new Map(); // processId -> { callbacks:Set, previousCpuTime, previousSampleAt }
    let timerHandle = null;
    let isSampling = false;

    async function sampleAll() {
        if (isSampling || watchers.size === 0) return;
        isSampling = true;
        try {
            // A server can start while the query is running; it is not in the answer,
            // which says nothing about whether it is alive.
            const queried = [...watchers];
            const samples = await query(queried.map(([processId]) => processId));
            if (samples === null) return;
            const sampledAt = Date.now();
            const samplesByProcessId = new Map(samples.map(sample => [sample.processId, sample]));

            for (const [processId, watcher] of queried) {
                if (watchers.get(processId) !== watcher) continue;
                const sample = samplesByProcessId.get(processId);
                let result = null;
                if (sample) {
                    let cpuPercent = null;
                    if (watcher.previousSampleAt !== null) {
                        const elapsed100ns = (sampledAt - watcher.previousSampleAt) * HUNDRED_NANOSECONDS_PER_MILLISECOND;
                        const cpuDelta100ns = sample.cpuTime100ns - watcher.previousCpuTime;
                        cpuPercent = elapsed100ns > 0
                            ? Math.max(0, Math.min(100, Math.round((cpuDelta100ns / elapsed100ns / logicalCoreCount) * 100)))
                            : 0;
                    }
                    watcher.previousCpuTime = sample.cpuTime100ns;
                    watcher.previousSampleAt = sampledAt;
                    result = { workingSetBytes: sample.workingSetBytes, cpuPercent, processIds: sample.processIds };
                }
                for (const callback of [...watcher.callbacks]) {
                    try { callback(result); } catch (callbackError) { console.error('[RSM] process sampler callback failed:', callbackError.message); }
                }
            }
        } finally {
            isSampling = false;
        }
    }

    function ensureTimer() {
        if (timerHandle === null) timerHandle = setInterval(sampleAll, intervalMilliseconds);
    }

    function stopTimerIfIdle() {
        if (watchers.size === 0 && timerHandle !== null) {
            clearInterval(timerHandle);
            timerHandle = null;
        }
    }

    // Returns a function that stops watching.
    function watch(processId, callback) {
        const validatedId = parseProcessId(processId);
        if (validatedId === null) return () => {};
        if (!watchers.has(validatedId)) {
            watchers.set(validatedId, { callbacks: new Set(), previousCpuTime: 0, previousSampleAt: null });
        }
        const watcher = watchers.get(validatedId);
        watcher.callbacks.add(callback);
        ensureTimer();

        return function stopWatching() {
            watcher.callbacks.delete(callback);
            if (watcher.callbacks.size === 0) watchers.delete(validatedId);
            stopTimerIfIdle();
        };
    }

    return { watch };
}

// When a running process started, in milliseconds since 1970, or null.
async function processStartTime(processId) {
    const validatedId = parseProcessId(processId);
    if (validatedId === null) return null;
    const filter = wqlFilterArgument(`ProcessId=${validatedId}`);
    const found = await runJsonArrayQuery(
        `$found = @(Get-CimInstance -ClassName Win32_Process -Filter ${filter} -ErrorAction SilentlyContinue | ForEach-Object { [DateTimeOffset]::new($_.CreationDate).ToUnixTimeMilliseconds() })\nConvertTo-Json -InputObject $found -Compress`
    );
    return Number(found?.[0]) || null;
}

module.exports = {
    processStartTime,
    listProcessesByImageName,
    listChildProcesses,
    listRunningServices,
    sampleProcesses,
    sumProcessTrees,
    createProcessSampler,
};
