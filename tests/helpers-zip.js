'use strict';
// Builds small zip files for tests, including ones no honest tool would make.
const zlib = require('zlib');

function makeZip(entries) {
    const local = [];
    const central = [];
    let offset = 0;
    for (const [name, content] of entries) {
        const data = Buffer.from(content);
        const packed = zlib.deflateRawSync(data);
        const label = Buffer.from(name);
        const header = Buffer.alloc(30);
        header.writeUInt32LE(0x04034b50, 0);
        header.writeUInt16LE(8, 8);
        header.writeUInt32LE(zlib.crc32(data), 14);
        header.writeUInt32LE(packed.length, 18);
        header.writeUInt32LE(data.length, 22);
        header.writeUInt16LE(label.length, 26);
        const record = Buffer.alloc(46);
        record.writeUInt32LE(0x02014b50, 0);
        record.writeUInt16LE(8, 10);
        record.writeUInt32LE(zlib.crc32(data), 16);
        record.writeUInt32LE(packed.length, 20);
        record.writeUInt32LE(data.length, 24);
        record.writeUInt16LE(label.length, 28);
        record.writeUInt32LE(offset, 42);
        local.push(header, label, packed);
        central.push(record, label);
        offset += 30 + label.length + packed.length;
    }
    const directory = Buffer.concat(central);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(directory.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...local, directory, end]);
}

module.exports = { makeZip };
