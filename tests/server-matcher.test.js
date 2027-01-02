'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { matchServers, parseNetstat, commandLineNamesFolder } = require('../src/servers/server-matcher');

const valheim = (number, extra = {}) => ({
    id: `v${number}`, path: `C:\\Servers\\V${number}\\valheim_server.exe`, workingDir: `C:\\Servers\\V${number}`,
    args: `-name "Test ${number}" -port ${2446 + number * 10}`, ports: [2446 + number * 10], ...extra,
});
const running = (pid, server, args = server.args, name = 'valheim_server.exe') => ({ pid, name, commandLine: `"${server.path}" ${args}` });
const ids = result => Object.fromEntries(result.matches.map(match => [match.serverId, match.pid]));

test('two servers of one game are matched by folder, whatever order they are listed in', () => {
    const [one, two] = [valheim(1), valheim(2)];
    const processes = [running(222, two), running(111, one)];
    assert.deepStrictEqual(ids(matchServers({ servers: [one, two], processes })), { v1: 111, v2: 222 });
    assert.deepStrictEqual(ids(matchServers({ servers: [two, one], processes })), { v1: 111, v2: 222 });
});

test('only the server that is running is shown as running', () => {
    const [one, two] = [valheim(1), valheim(2)];
    const result = matchServers({ servers: [one, two], processes: [running(222, two)] });
    assert.deepStrictEqual(ids(result), { v2: 222 });
    assert.deepStrictEqual(result.unsure, []);
});

test('two servers sharing one folder are told apart by their launch arguments', () => {
    const one = valheim(1);
    const two = { ...valheim(2), path: one.path, workingDir: one.workingDir };
    const processes = [running(222, two), running(111, one)];
    assert.deepStrictEqual(ids(matchServers({ servers: [one, two], processes })), { v1: 111, v2: 222 });
});

test('Minecraft servers run as java.exe and are matched by their jar', () => {
    const minecraft = number => ({ id: `m${number}`, path: `C:\\MC\\S${number}\\server.jar`, workingDir: `C:\\MC\\S${number}`, args: '-Xmx4G', ports: [] });
    const [one, two] = [minecraft(1), minecraft(2)];
    const processes = [two, one].map((server, index) => ({ pid: 500 + index, name: 'java.exe', commandLine: `java -jar "${server.path}" -Xmx4G --nogui` }));
    assert.deepStrictEqual(ids(matchServers({ servers: [one, two], processes })), { m1: 501, m2: 500 });
});

test('a hidden command line is matched by the port the program holds', () => {
    const [one, two] = [valheim(1), valheim(2)];
    const processes = [{ pid: 111, name: 'valheim_server.exe', commandLine: '' }, { pid: 222, name: 'valheim_server.exe', commandLine: '' }];
    const listening = [{ pid: 222, port: 2456 }, { pid: 111, port: 2466 }];
    assert.deepStrictEqual(ids(matchServers({ servers: [one, two], processes, listening })), { v1: 222, v2: 111 });
});

test('when nothing tells them apart, none is guessed', () => {
    const [one, two] = [valheim(1), valheim(2)];
    const processes = [{ pid: 111, name: 'valheim_server.exe', commandLine: '' }, { pid: 222, name: 'valheim_server.exe', commandLine: '' }];
    const result = matchServers({ servers: [one, two], processes });
    assert.deepStrictEqual(result.matches, []);
    assert.deepStrictEqual(result.unsure, ['v1', 'v2']);
});

test('the only server and the only process of a game match without other evidence', () => {
    const result = matchServers({ servers: [valheim(1)], processes: [{ pid: 9, name: 'valheim_server.exe', commandLine: '' }] });
    assert.deepStrictEqual(ids(result), { v1: 9 });
});

test('a program started from another folder is never taken for this server', () => {
    const result = matchServers({ servers: [valheim(1)], processes: [running(222, valheim(2))] });
    assert.deepStrictEqual(result.matches, []);
});

test('a Windows service is matched by its name or path', () => {
    const se = number => ({ id: `s${number}`, path: 'C:\\SE\\SpaceEngineersDedicated.exe', workingDir: `C:\\ProgramData\\SE\\World${number}`, args: '', ports: [] });
    const processes = [1, 2].map(number => ({ pid: number * 10, name: 'SpaceEngineersDedicated.exe', commandLine: '' }));
    const services = [{ serviceName: 'World2', pathName: 'C:\\SE\\SpaceEngineersDedicated.exe', pid: 20 }, { serviceName: 'World1', pathName: 'C:\\SE\\SpaceEngineersDedicated.exe', pid: 10 }];
    const result = matchServers({ servers: [se(1), se(2)], processes, services });
    assert.deepStrictEqual(ids(result), { s1: 10, s2: 20 });
    assert.strictEqual(result.matches[0].serviceName.startsWith('World'), true);
});

test('twenty servers of one game all match', () => {
    const servers = Array.from({ length: 20 }, (_, index) => valheim(index + 1));
    const processes = servers.map((server, index) => running(1000 + index, server)).reverse();
    const result = matchServers({ servers, processes });
    assert.strictEqual(result.matches.length, 20);
    assert.ok(result.matches.every(match => match.pid === 1000 + Number(match.serverId.slice(1)) - 1));
});

test('a folder name is not found inside a longer one', () => {
    assert.strictEqual(commandLineNamesFolder('"c:\\s\\v2\\x.exe"', 'C:\\S\\V'), false);
    assert.strictEqual(commandLineNamesFolder('x.exe -path "C:\\S\\V"', 'C:\\S\\V'), true);
    assert.strictEqual(commandLineNamesFolder('"C:/S/V/x.exe" -a', 'C:\\S\\V'), true);
});

test('netstat lines give the ports each process holds, TCP and UDP', () => {
    const output = [
        '  TCP    0.0.0.0:28016    0.0.0.0:0    LISTENING    40',
        '  TCP    127.0.0.1:5000   1.2.3.4:80   ESTABLISHED  41',
        '  UDP    0.0.0.0:2456     *:*                       42',
        '  UDP    [::]:2457        *:*                       43',
    ].join('\r\n');
    assert.deepStrictEqual(parseNetstat(output), [{ pid: 40, port: 28016 }, { pid: 42, port: 2456 }, { pid: 43, port: 2457 }]);
});

test('a matching port does not override another folder on the command line', () => {
    const result = matchServers({ servers: [valheim(1)], processes: [running(222, valheim(2))], listening: [{ pid: 222, port: 2456 }] });
    assert.deepStrictEqual(result.matches, []);
});

test('the program folder counts for more than a port written in the list', () => {
    const [one, two] = [valheim(1), valheim(2)];
    const listening = [{ pid: 111, port: 2466 }, { pid: 222, port: 2456 }];
    assert.deepStrictEqual(ids(matchServers({ servers: [one, two], processes: [running(111, one), running(222, two)], listening })), { v1: 111, v2: 222 });
});

// Added as "java.exe -jar server.jar": two of these look exactly alike.
const javaServer = number => ({ id: `j${number}`, path: 'C:\\Java\\bin\\java.exe', workingDir: `C:\\MC\\S${number}`, args: '-jar server.jar nogui', ports: [25560 + number] });
const javaProcess = pid => ({ pid, name: 'java.exe', commandLine: '"C:\\Java\\bin\\java.exe" -jar server.jar nogui' });

test('identical Java servers are told apart by the port each one holds', () => {
    const listening = [{ pid: 72, port: 25561 }, { pid: 71, port: 25562 }];
    const result = matchServers({ servers: [javaServer(1), javaServer(2)], processes: [javaProcess(71), javaProcess(72)], listening });
    assert.deepStrictEqual(ids(result), { j1: 72, j2: 71 });
});

test('a Java program holding none of the server ports is left alone', () => {
    const result = matchServers({ servers: [javaServer(1)], processes: [javaProcess(71)] });
    assert.deepStrictEqual(result.matches, []);
});

const shared = (number, port) => ({
    id: `s${number}`, path: 'C:\\SE\\SE.exe', workingDir: `C:\\Data\\W${number}`,
    args: `-console -path "C:\\Data\\W${number}"`, ports: [port],
});
const sharedProcess = (pid, folder) => ({ pid, name: 'se.exe', commandLine: `"C:\\SE\\SE.exe" -console -path "C:\\Data\\${folder}"` });

test('the instance folder counts for more than a port when servers share one program', () => {
    // The port listed for server 2 is really held by server 1.
    const result = matchServers({ servers: [shared(1, 9001), shared(2, 9002)], processes: [sharedProcess(11, 'W1'), sharedProcess(22, 'W2')], listening: [{ pid: 11, port: 9002 }] });
    assert.deepStrictEqual(ids(result), { s1: 11, s2: 22 });
});

test('a program running another instance is not linked, even when it is the only one', () => {
    const result = matchServers({ servers: [shared(1, 9001)], processes: [sharedProcess(33, 'Third')], listening: [{ pid: 33, port: 9001 }] });
    assert.deepStrictEqual(result.matches, []);
});

test('a service started without arguments still matches by its name', () => {
    const result = matchServers({
        servers: [shared(1, 9001)], processes: [{ pid: 44, name: 'se.exe', commandLine: '"C:\\SE\\SE.exe"' }],
        services: [{ serviceName: 'W1', pathName: 'C:\\SE\\SE.exe', pid: 44 }],
    });
    assert.deepStrictEqual(ids(result), { s1: 44 });
});
