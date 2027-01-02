'use strict';

// Windows readings made inside the app. No other program is started, which
// security tools watch for, and nothing here takes more than a few milliseconds.

const ADAPTER_ROW = 1352;                    // sizeof(MIB_IF_ROW2)
const HARDWARE = 1;                          // InterfaceAndOperStatusFlags
const FILTER = 2;                            // a driver layer repeating an adapter's traffic
const LOOPBACK = 24;                         // IF_TYPE_SOFTWARE_LOOPBACK
const UP = 1;                                // IfOperStatusUp
const ESTABLISHED = 5;                       // MIB_TCP_STATE_ESTAB
const TCP_ROWS = { 4: { size: 24, state: 0, owner: 20 }, 6: { size: 56, state: 48, owner: 52 } };
const FAMILIES = { 4: 2, 6: 23 };            // AF_INET, AF_INET6
const TCP_TABLE_OWNER_PID_ALL = 5;
const INSUFFICIENT_BUFFER = 122;

// The adapters in a MIB_IF_TABLE2, without repeated driver layers and loopback.
function adapterRows(table) {
    return Array.from({ length: table.readUInt32LE(0) }, (_, index) => {
        const at = 8 + index * ADAPTER_ROW;
        return {
            type: table.readUInt32LE(at + 1128), flags: table[at + 1152], status: table.readUInt32LE(at + 1156),
            txBits: table.readBigUInt64LE(at + 1192), rxBits: table.readBigUInt64LE(at + 1200),
            rx: Number(table.readBigUInt64LE(at + 1208)), tx: Number(table.readBigUInt64LE(at + 1280)),
        };
    }).filter(row => !(row.flags & FILTER) && row.type !== LOOPBACK);
}

// Total bytes received and sent by the real adapters.
function sumAdapterBytes(table) {
    const rows = adapterRows(table);
    const hardware = rows.filter(row => row.flags & HARDWARE);
    const counted = hardware.length ? hardware : rows.filter(row => row.status === UP);
    return counted.reduce((total, row) => ({ rx: total.rx + row.rx, tx: total.tx + row.tx }), { rx: 0, tx: 0 });
}

// The process id of every established connection in a MIB_TCPTABLE_OWNER_PID (or TCP6).
function establishedOwners(table, version) {
    const { size, state, owner } = TCP_ROWS[version];
    const owners = [];
    for (let index = 0; index < table.readUInt32LE(0); index++) {
        const at = 4 + index * size;
        if (table.readUInt32LE(at + state) === ESTABLISHED) owners.push(table.readUInt32LE(at + owner));
    }
    return owners;
}

let library = null;

// Loaded on first use, so the module can be required on any system.
function windows() {
    if (library) return library;
    const koffi = require('koffi');
    const iphlpapi = koffi.load('iphlpapi.dll');
    library = {
        koffi,
        getIfTable: iphlpapi.func('uint32 __stdcall GetIfTable2(_Out_ void **table)'),
        freeTable: iphlpapi.func('void __stdcall FreeMibTable(void *memory)'),
        getUdpTable: iphlpapi.func('uint32 __stdcall GetExtendedUdpTable(void *table, _Inout_ uint32 *size, int order, uint32 family, int kind, uint32 reserved)'),
        getTcpTable: iphlpapi.func('uint32 __stdcall GetExtendedTcpTable(void *table, _Inout_ uint32 *size, int order, uint32 family, int kind, uint32 reserved)'),
    };
    const kernel32 = koffi.load('kernel32.dll');
    const advapi32 = koffi.load('advapi32.dll');
    const powrprof = koffi.load('powrprof.dll');
    const wevtapi = koffi.load('wevtapi.dll');
    Object.assign(library, {
        logicalDrives: kernel32.func('uint32 __stdcall GetLogicalDrives()'),
        driveType: kernel32.func('uint32 __stdcall GetDriveTypeW(str16 root)'),
        diskSpace: kernel32.func('int __stdcall GetDiskFreeSpaceExW(str16 root, void *freeToCaller, void *total, void *free)'),
        volume: kernel32.func('int __stdcall GetVolumeInformationW(str16 root, void *name, uint32 nameSize, void *serial, void *component, void *flags, void *system, uint32 systemSize)'),
        memory: kernel32.func('int __stdcall GlobalMemoryStatusEx(void *status)'),
        localFree: kernel32.func('void * __stdcall LocalFree(void *memory)'),
        lastError: kernel32.func('uint32 __stdcall GetLastError()'),
        regOpen: advapi32.func('int32 __stdcall RegOpenKeyExW(intptr_t root, str16 key, uint32 options, uint32 access, _Out_ void **handle)'),
        regEnum: advapi32.func('int32 __stdcall RegEnumValueW(void *handle, uint32 index, void *name, _Inout_ uint32 *nameLength, void *reserved, void *type, void *data, _Inout_ uint32 *size)'),
        regClose: advapi32.func('int32 __stdcall RegCloseKey(void *handle)'),
        regValue: advapi32.func('int32 __stdcall RegGetValueW(intptr_t root, str16 key, str16 name, uint32 kinds, void *type, void *data, _Inout_ uint32 *size)'),
        activeScheme: powrprof.func('uint32 __stdcall PowerGetActiveScheme(void *root, _Out_ void **scheme)'),
        acValue: powrprof.func('uint32 __stdcall PowerReadACValueIndex(void *root, void *scheme, void *group, void *setting, _Out_ uint32 *value)'),
        eventQuery: wevtapi.func('void * __stdcall EvtQuery(void *session, str16 path, str16 query, uint32 flags)'),
        eventNext: wevtapi.func('int __stdcall EvtNext(void *results, uint32 count, _Out_ void **event, uint32 timeout, uint32 flags, _Out_ uint32 *returned)'),
        eventRender: wevtapi.func('int __stdcall EvtRender(void *context, void *event, uint32 flags, uint32 size, void *buffer, _Out_ uint32 *used, _Out_ uint32 *properties)'),
        eventClose: wevtapi.func('int __stdcall EvtClose(void *handle)'),
    });
    return library;
}

// Reads the adapter table and hands a copy of it to `read`.
function withIfTable(read) {
    const { koffi, getIfTable, freeTable } = windows();
    const out = [null];
    const failed = getIfTable(out);
    if (failed) throw new Error(`GetIfTable2 failed (${failed}).`);
    try {
        const count = koffi.decode(out[0], 0, 'uint32');
        // A copy: Electron refuses memory borrowed from the library (koffi.view).
        const bytes = koffi.decode(out[0], 0, koffi.array('uint8', 8 + count * ADAPTER_ROW, 'Typed'));
        return read(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    } finally {
        freeTable(out[0]);
    }
}

const adapterBytes = () => withIfTable(sumAdapterBytes);

// Whether each real adapter is connected and how fast its link is (0 when it does not say).
const NO_SPEED = 2n ** 64n - 1n;
const adapters = () => withIfTable((table) => {
    const rows = adapterRows(table);
    const hardware = rows.filter(row => row.flags & HARDWARE);
    return (hardware.length ? hardware : rows).map(({ status, txBits, rxBits }) => {
        const speeds = [txBits, rxBits].filter(bits => bits !== NO_SPEED).map(Number);
        return { up: status === UP, linkBits: speeds.length ? Math.min(...speeds) : 0 };
    });
});

function ownerTable(getTable, version, kind) {
    const size = [0];
    let table = null;
    // The table can grow between asking its size and reading it.
    for (let attempt = 0; attempt < 4; attempt++) {
        const failed = getTable(table, size, 0, FAMILIES[version], kind, 0);
        if (!failed && table) return table;
        if (failed && failed !== INSUFFICIENT_BUFFER) throw new Error(`Reading the port table failed (${failed}).`);
        table = Buffer.alloc(size[0] + 4096);
        size[0] = table.length;
    }
    throw new Error('The connection table kept changing size.');
}

const tcpTable = version => ownerTable(windows().getTcpTable, version, TCP_TABLE_OWNER_PID_ALL);
const establishedConnections = () => [4, 6].flatMap(version => establishedOwners(tcpTable(version), version));

// Where the local port sits in each row (network byte order).
const PORT_ROWS = { tcp: { 4: { size: 24, port: 8, state: 0 }, 6: { size: 56, port: 20, state: 48 } }, udp: { 4: { size: 12, port: 4 }, 6: { size: 28, port: 20 } } };
const LISTENING = 2;                         // MIB_TCP_STATE_LISTEN
const UDP_TABLE_OWNER_PID = 1;

function localPorts(table, { size, port, state }) {
    const ports = [];
    for (let index = 0; index < table.readUInt32LE(0); index++) {
        const at = 4 + index * size;
        if (state === undefined || table.readUInt32LE(at + state) === LISTENING) ports.push(table.readUInt16BE(at + port));
    }
    return ports;
}

// Every TCP port something listens on and every open UDP port, on this PC.
function listeningPorts() {
    const { getUdpTable } = windows();
    return {
        tcp: new Set([4, 6].flatMap(version => localPorts(tcpTable(version), PORT_ROWS.tcp[version]))),
        udp: new Set([4, 6].flatMap(version => localPorts(ownerTable(getUdpTable, version, UDP_TABLE_OWNER_PID), PORT_ROWS.udp[version]))),
    };
}

const DRIVE_FIXED = 3;
const HKLM = -2147483646;                    // HKEY_LOCAL_MACHINE, sign extended
const KEY_READ_64 = 0x20119;                 // KEY_READ | KEY_WOW64_64KEY
const NOT_FOUND = 2;
const MORE_DATA = 234;
const TEXT_VALUE = 0x2;                      // RRF_RT_REG_SZ
const NUMBER_VALUE = 0x10;                   // RRF_RT_REG_DWORD
const SYSTEM_LOG_NEWEST_FIRST = 0x1 | 0x200; // EvtQueryChannelPath | EvtQueryReverseDirection
const NO_MORE_ITEMS = 259;
const RENDER_XML = 1;
const MAX_EVENTS = 50;

const wide = buffer => buffer.toString('utf16le').split('\0')[0];

// Fixed drives only, the ones Vitals lists. A drive that will not answer is left out.
function fixedDrives() {
    const { logicalDrives, driveType, diskSpace, volume } = windows();
    const mask = logicalDrives();
    if (!mask) throw new Error('GetLogicalDrives failed.');
    return Array.from({ length: 26 }, (_, index) => index).filter(index => mask & (1 << index)).flatMap(index => {
        const name = `${String.fromCharCode(65 + index)}:`;
        const root = `${name}\\`;
        if (driveType(root) !== DRIVE_FIXED) return [];
        const total = Buffer.alloc(8);
        const free = Buffer.alloc(8);
        if (!diskSpace(root, null, total, free)) return [];
        const label = Buffer.alloc(522);
        const named = volume(root, label, 261, null, null, null, null, 0);
        return [{ name, label: named ? wide(label) : '', freeBytes: Number(free.readBigUInt64LE()), totalBytes: Number(total.readBigUInt64LE()) }];
    });
}

function memoryStatus() {
    const status = Buffer.alloc(64);         // MEMORYSTATUSEX
    status.writeUInt32LE(status.length, 0);
    if (!windows().memory(status)) throw new Error('GlobalMemoryStatusEx failed.');
    const [totalBytes, availableBytes, commitLimitBytes, commitAvailableBytes] = [8, 16, 24, 32].map(at => Number(status.readBigUInt64LE(at)));
    return { totalBytes, availableBytes, commitLimitBytes, commitAvailableBytes };
}

// False when the key is not there; anything else that fails is an error.
function registryKeyExists(key) {
    const { regOpen, regClose } = windows();
    const handle = [null];
    const failed = regOpen(HKLM, key, 0, KEY_READ_64, handle);
    if (failed === NOT_FOUND) return false;
    if (failed) throw new Error(`RegOpenKeyEx failed (${failed}).`);
    regClose(handle[0]);
    return true;
}

// The text of every value in a key, or nothing when the key is not there.
function registryValues(key) {
    const { regOpen, regClose, regEnum } = windows();
    const handle = [null];
    const missing = regOpen(HKLM, key, 0, KEY_READ_64, handle);
    if (missing === NOT_FOUND) return [];
    if (missing) throw new Error(`RegOpenKeyEx failed (${missing}).`);
    const values = [];
    try {
        const name = Buffer.alloc(2048);
        const data = Buffer.alloc(65536);
        for (let index = 0; ; index++) {
            const size = [data.length];
            const failed = regEnum(handle[0], index, name, [name.length / 2], null, null, data, size);
            if (failed === NO_MORE_ITEMS) break;
            // One value too big to read is left out.
            if (failed === MORE_DATA) continue;
            if (failed) throw new Error(`RegEnumValue failed (${failed}).`);
            values.push(wide(data.subarray(0, size[0])));
        }
    } finally {
        regClose(handle[0]);
    }
    return values;
}

// The value's bytes, or undefined when it is not there.
function registryBytes(key, name, kind) {
    const data = Buffer.alloc(1024);
    const size = [data.length];
    const failed = windows().regValue(HKLM, key, name, kind, null, data, size);
    if (failed === NOT_FOUND) return undefined;
    if (failed) throw new Error(`RegGetValue failed (${failed}).`);
    return data.subarray(0, size[0]);
}

const registryNumber = (key, name) => registryBytes(key, name, NUMBER_VALUE)?.readUInt32LE();
const registryText = (key, name) => { const bytes = registryBytes(key, name, TEXT_VALUE); return bytes && wide(bytes); };

function guid(text) {
    const hex = text.replace(/-/g, '');
    const bytes = Buffer.from(hex, 'hex');
    bytes.writeUInt32LE(parseInt(hex.slice(0, 8), 16), 0);
    bytes.writeUInt16LE(parseInt(hex.slice(8, 12), 16), 4);
    bytes.writeUInt16LE(parseInt(hex.slice(12, 16), 16), 6);
    return bytes;
}

// How long this PC waits on mains power before it sleeps or hibernates (0 is never).
function powerTimeouts() {
    const { activeScheme, acValue, localFree } = windows();
    const scheme = [null];
    if (activeScheme(null, scheme)) throw new Error('PowerGetActiveScheme failed.');
    try {
        const group = guid('238c9fa8-0aad-41ed-83f4-97be242c8f20');
        const seconds = setting => {
            const value = [0];
            const failed = acValue(null, scheme[0], group, guid(setting), value);
            if (failed) throw new Error(`PowerReadACValueIndex failed (${failed}).`);
            return value[0];
        };
        return { sleepSeconds: seconds('29f6c1db-86da-48c5-9fdb-f2b67b1f44da'), hibernateSeconds: seconds('9d7815a6-7ee4-497e-8888-515a05f02364') };
    } finally {
        localFree(scheme[0]);
    }
}

// The XML of each Kernel-Power 41 event of the last few days, newest first.
function powerLossEvents(days) {
    const { eventQuery, eventNext, eventRender, eventClose, lastError } = windows();
    const query = `*[System[Provider[@Name='Microsoft-Windows-Kernel-Power'] and EventID=41 and TimeCreated[timediff(@SystemTime) <= ${Math.round(days * 86_400_000)}]]]`;
    const results = eventQuery(null, 'System', query, SYSTEM_LOG_NEWEST_FIRST);
    if (!results) throw new Error(`EvtQuery failed (${lastError()}).`);
    const found = [];
    try {
        const buffer = Buffer.alloc(65536);
        while (found.length < MAX_EVENTS) {
            const event = [null];
            const returned = [0];
            if (!eventNext(results, 1, event, 1000, 0, returned)) {
                const failed = lastError();
                if (failed !== NO_MORE_ITEMS) throw new Error(`EvtNext failed (${failed}).`);
                break;
            }
            const used = [0];
            const rendered = eventRender(null, event[0], RENDER_XML, buffer.length, buffer, used, [0]);
            eventClose(event[0]);
            if (!rendered) throw new Error('EvtRender failed.');
            found.push(wide(buffer.subarray(0, used[0])));
        }
    } finally {
        eventClose(results);
    }
    return found;
}

module.exports = {
    adapterBytes, adapters, listeningPorts, registryValues, establishedConnections, sumAdapterBytes, establishedOwners,
    fixedDrives, memoryStatus, registryKeyExists, registryNumber, registryText, powerTimeouts, powerLossEvents,
};
