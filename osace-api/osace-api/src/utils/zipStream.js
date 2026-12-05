// src/utils/zipStream.js
// Pure-JS streaming PKZIP writer (STORE method 0, UTF-8 + Data Descriptor) with zero external dependencies.

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32Update(crc, buf) {
  let c = (crc ^ 0xffffffff) >>> 0;
  for (let i = 0; i < buf.length; i += 1) {
    c = (CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)) >>> 0;
  }
  return (c ^ 0xffffffff) >>> 0;
}

function toDosTimeDate(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

function sanitizeZipEntryName(rawName) {
  const cleaned = String(rawName || 'file')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\.\.\//g, '')
    .replace(/[\x00-\x1f]/g, '_')
    .trim();
  return cleaned || 'file';
}

function deduplicateEntryName(rawName, usedSet) {
  const safe = sanitizeZipEntryName(rawName);
  if (!usedSet.has(safe.toLowerCase())) {
    usedSet.add(safe.toLowerCase());
    return safe;
  }

  const lastSlash = safe.lastIndexOf('/');
  const dir = lastSlash >= 0 ? safe.slice(0, lastSlash + 1) : '';
  const baseFull = lastSlash >= 0 ? safe.slice(lastSlash + 1) : safe;
  const dotIdx = baseFull.lastIndexOf('.');
  const stem = dotIdx > 0 ? baseFull.slice(0, dotIdx) : baseFull;
  const ext = dotIdx > 0 ? baseFull.slice(dotIdx) : '';

  let counter = 2;
  while (counter < 10000) {
    const candidate = `${dir}${stem} (${counter})${ext}`;
    if (!usedSet.has(candidate.toLowerCase())) {
      usedSet.add(candidate.toLowerCase());
      return candidate;
    }
    counter += 1;
  }
  const fallback = `${dir}${stem}-${Date.now()}${ext}`;
  usedSet.add(fallback.toLowerCase());
  return fallback;
}

class StreamingZipWriter {
  constructor(outputStream) {
    this.out = outputStream;
    this.offset = 0;
    this.entries = [];
    this.usedNames = new Set();
    this.finalized = false;
  }

  async _write(buf) {
    if (!buf || buf.length === 0) return;
    const canContinue = this.out.write(buf);
    this.offset += buf.length;
    if (!canContinue) {
      await new Promise((resolve, reject) => {
        const onDrain = () => {
          cleanup();
          resolve();
        };
        const onError = (err) => {
          cleanup();
          reject(err);
        };
        const cleanup = () => {
          this.out.removeListener('drain', onDrain);
          this.out.removeListener('error', onError);
        };
        this.out.once('drain', onDrain);
        this.out.once('error', onError);
      });
    }
  }

  async addStream(rawEntryName, readableStream, mtime = new Date()) {
    if (this.finalized) {
      throw new Error('Cannot add entries after finalize().');
    }

    const entryName = deduplicateEntryName(rawEntryName, this.usedNames);
    const nameBuf = Buffer.from(entryName, 'utf8');
    const { dosTime, dosDate } = toDosTimeDate(mtime instanceof Date ? mtime : new Date(mtime || Date.now()));
    const localHeaderOffset = this.offset;

    // Local File Header (30 bytes + filename), flags = 0x0808 (bit 3 Data Descriptor + bit 11 UTF-8)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4);         // version needed (2.0)
    localHeader.writeUInt16LE(0x0808, 6);     // general purpose bit flag
    localHeader.writeUInt16LE(0, 8);          // compression method: 0 (STORE)
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(0, 14);         // crc32 (in data descriptor)
    localHeader.writeUInt32LE(0, 18);         // compressed size (in data descriptor)
    localHeader.writeUInt32LE(0, 22);         // uncompressed size (in data descriptor)
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);         // extra field length

    await this._write(localHeader);
    await this._write(nameBuf);

    let crc = 0;
    let size = 0;

    for await (const chunk of readableStream) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      crc = crc32Update(crc, buf);
      size += buf.length;
      await this._write(buf);
    }

    const finalCrc = crc >>> 0;
    const finalSize = size >>> 0;

    // Data Descriptor (16 bytes)
    const descriptor = Buffer.alloc(16);
    descriptor.writeUInt32LE(0x08074b50, 0);
    descriptor.writeUInt32LE(finalCrc, 4);
    descriptor.writeUInt32LE(finalSize, 8);
    descriptor.writeUInt32LE(finalSize, 12);
    await this._write(descriptor);

    this.entries.push({
      nameBuf,
      dosTime,
      dosDate,
      crc: finalCrc,
      size: finalSize,
      localHeaderOffset,
    });

    return { entryName, size: finalSize, crc: finalCrc };
  }

  async finalize() {
    if (this.finalized) return;
    this.finalized = true;

    const cdOffset = this.offset;

    for (const entry of this.entries) {
      const cdHeader = Buffer.alloc(46);
      cdHeader.writeUInt32LE(0x02014b50, 0); // Central directory signature
      cdHeader.writeUInt16LE(20, 4);         // Version made by
      cdHeader.writeUInt16LE(20, 6);         // Version needed
      cdHeader.writeUInt16LE(0x0808, 8);     // Flags: UTF-8 + Data Descriptor
      cdHeader.writeUInt16LE(0, 10);         // Method: STORE
      cdHeader.writeUInt16LE(entry.dosTime, 12);
      cdHeader.writeUInt16LE(entry.dosDate, 14);
      cdHeader.writeUInt32LE(entry.crc, 16);
      cdHeader.writeUInt32LE(entry.size, 20);
      cdHeader.writeUInt32LE(entry.size, 24);
      cdHeader.writeUInt16LE(entry.nameBuf.length, 28);
      cdHeader.writeUInt16LE(0, 30);         // Extra field len
      cdHeader.writeUInt16LE(0, 32);         // Comment len
      cdHeader.writeUInt16LE(0, 34);         // Disk number start
      cdHeader.writeUInt16LE(0, 36);         // Internal attributes
      cdHeader.writeUInt32LE(0, 38);         // External attributes
      cdHeader.writeUInt32LE(entry.localHeaderOffset >>> 0, 42);

      await this._write(cdHeader);
      await this._write(entry.nameBuf);
    }

    const cdSize = this.offset - cdOffset;

    // End of Central Directory Record (22 bytes)
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(this.entries.length, 8);
    eocd.writeUInt16LE(this.entries.length, 10);
    eocd.writeUInt32LE(cdSize >>> 0, 12);
    eocd.writeUInt32LE(cdOffset >>> 0, 16);
    eocd.writeUInt16LE(0, 20);

    await this._write(eocd);
    if (typeof this.out.end === 'function') {
      this.out.end();
    }
  }
}

module.exports = {
  StreamingZipWriter,
  crc32Update,
  deduplicateEntryName,
  sanitizeZipEntryName,
};
