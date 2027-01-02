'use strict';

// Reads zip files without starting another program. Used for modpacks and server
// files, which come from strangers: sizes and checksums are checked, and names
// are only reported here, never used as paths (minecraft-pack.js checks those).

const fs = require('fs');
const zlib = require('zlib');

const END = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const MAXIMUM_ENTRY_BYTES = 512 * 1024 * 1024;
const MAXIMUM_TOTAL_BYTES = 8 * 1024 * 1024 * 1024;

const damaged = () => new Error('The file is damaged or not a zip file. Download it again.');

function readAt(handle, position, length) {
    const buffer = Buffer.alloc(length);
    if (fs.readSync(handle, buffer, 0, length, position) !== length) throw damaged();
    return buffer;
}

function readDirectory(handle, size) {
    const tail = readAt(handle, Math.max(0, size - 65557), Math.min(size, 65557));
    let at = tail.length - 22;
    while (at >= 0 && tail.readUInt32LE(at) !== END) at -= 1;
    if (at < 0) throw damaged();
    const count = tail.readUInt16LE(at + 10);
    const length = tail.readUInt32LE(at + 12);
    const start = tail.readUInt32LE(at + 16);
    if (count === 0xFFFF || length === 0xFFFFFFFF || start === 0xFFFFFFFF) {
        throw new Error('That zip file is too large for Server Manager to read.');
    }
    if (start + length > size) throw damaged();

    const directory = readAt(handle, start, length);
    const entries = [];
    for (let offset = 0, index = 0; index < count; index += 1) {
        if (offset + 46 > directory.length || directory.readUInt32LE(offset) !== CENTRAL) throw damaged();
        const nameLength = directory.readUInt16LE(offset + 28);
        const name = directory.toString('utf8', offset + 46, offset + 46 + nameLength);
        entries.push({
            name,
            isDirectory: name.endsWith('/'),
            encrypted: Boolean(directory.readUInt16LE(offset + 8) & 1),
            method: directory.readUInt16LE(offset + 10),
            crc: directory.readUInt32LE(offset + 16),
            packed: directory.readUInt32LE(offset + 20),
            size: directory.readUInt32LE(offset + 24),
            offset: directory.readUInt32LE(offset + 42),
        });
        offset += 46 + nameLength + directory.readUInt16LE(offset + 30) + directory.readUInt16LE(offset + 32);
    }
    return entries;
}

function content(handle, entry) {
    if (entry.encrypted) throw new Error('That zip file is password protected.');
    if (entry.size > MAXIMUM_ENTRY_BYTES) throw new Error(`${entry.name} in the zip file is too large.`);
    const header = readAt(handle, entry.offset, 30);
    if (header.readUInt32LE(0) !== LOCAL) throw damaged();
    const packed = readAt(handle, entry.offset + 30 + header.readUInt16LE(26) + header.readUInt16LE(28), entry.packed);
    let data;
    try {
        if (entry.method === 0) data = packed;
        else if (entry.method === 8) data = zlib.inflateRawSync(packed, { maxOutputLength: entry.size || 1 });
        else throw damaged();
    } catch {
        throw damaged();
    }
    if (data.length !== entry.size || zlib.crc32(data) !== entry.crc) throw damaged();
    return data;
}

// { entries, read(name) -> Buffer or null, close() }
function openZip(file) {
    const handle = fs.openSync(file, 'r');
    try {
        const entries = readDirectory(handle, fs.fstatSync(handle).size);
        if (entries.reduce((total, entry) => total + entry.size, 0) > MAXIMUM_TOTAL_BYTES) {
            throw new Error('That zip file is too large for Server Manager to unpack.');
        }
        const byName = new Map(entries.map(entry => [entry.name, entry]));
        return {
            entries,
            read: name => (byName.has(name) ? content(handle, byName.get(name)) : null),
            close: () => fs.closeSync(handle),
        };
    } catch (error) {
        fs.closeSync(handle);
        throw error;
    }
}

module.exports = { openZip };
