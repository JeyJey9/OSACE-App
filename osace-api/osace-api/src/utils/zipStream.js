// src/utils/zipStream.js
// Pure-JS streaming PKZIP / ZIP64 writer (STORE method 0, UTF-8 + Data Descriptor) with zero external dependencies.
// Supports arbitrary archive sizes (> 4 GB) and > 65,535 entries via PKWARE ZIP64 (APPNOTE 4.5).

const ZIP64_LIMIT_32 = 0xffffffffn;
const ZIP64_LIMIT_16 = 0xffff;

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
  /**
   * @param {import('stream').Writable} outputStream
   * @param {Object} [options]
   * @param {boolean} [options.forceZip64=false] - Force ZIP64 format (use when total size >= 3.5 GiB or single file >= 3.5 GiB)
   */
  constructor(outputStream, options = {}) {
    this.out = outputStream;
    this.forceZip64 = Boolean(options && options.forceZip64);
    this.offset = 0n;
    this.entries = [];
    this.usedNames = new Set();
    this.finalized = false;
  }

  async _write(buf) {
    if (!buf || buf.length === 0) return;
    const canContinue = this.out.write(buf);
    this.offset += BigInt(buf.length);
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
        const onClose = () => {
          cleanup();
          reject(new Error('Output stream closed before drain.'));
        };
        const cleanup = () => {
          this.out.removeListener('drain', onDrain);
          this.out.removeListener('error', onError);
          this.out.removeListener('close', onClose);
        };
        this.out.once('drain', onDrain);
        this.out.once('error', onError);
        this.out.once('close', onClose);
      });
    }
  }

  /**
   * @param {string} rawEntryName
   * @param {AsyncIterable<Buffer>} readableStream
   * @param {Date|string|number} [mtime]
   * @param {Object} [entryOptions]
   * @param {number|bigint} [entryOptions.expectedSize] - Optional expected file size in bytes
   */
  async addStream(rawEntryName, readableStream, mtime = new Date(), entryOptions = {}) {
    if (this.finalized) {
      throw new Error('Cannot add entries after finalize().');
    }

    const entryName = deduplicateEntryName(rawEntryName, this.usedNames);
    const nameBuf = Buffer.from(entryName, 'utf8');
    const { dosTime, dosDate } = toDosTimeDate(mtime instanceof Date ? mtime : new Date(mtime || Date.now()));
    const localHeaderOffset = this.offset;

    const expectedSize = BigInt(Math.max(0, Number(entryOptions?.expectedSize || 0)));
    const useZip64Entry =
      this.forceZip64 ||
      localHeaderOffset >= ZIP64_LIMIT_32 ||
      expectedSize >= ZIP64_LIMIT_32 ||
      this.offset + expectedSize >= ZIP64_LIMIT_32;

    // Local File Header (30 bytes + filename [+ 20-byte ZIP64 extra field]), flags = 0x0808 (bit 3 Data Descriptor + bit 11 UTF-8)
    const lfhExtra = useZip64Entry ? Buffer.alloc(20) : Buffer.alloc(0);
    if (useZip64Entry) {
      lfhExtra.writeUInt16LE(0x0001, 0); // ZIP64 Extended Information Extra Field tag
      lfhExtra.writeUInt16LE(16, 2);     // Data size (2 x 8 bytes)
      lfhExtra.writeBigUInt64LE(0n, 4);  // Uncompressed size (in Data Descriptor)
      lfhExtra.writeBigUInt64LE(0n, 12); // Compressed size (in Data Descriptor)
    }

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);                  // signature
    localHeader.writeUInt16LE(useZip64Entry ? 45 : 20, 4);     // version needed (4.5 for ZIP64, 2.0 standard)
    localHeader.writeUInt16LE(0x0808, 6);                      // general purpose bit flag
    localHeader.writeUInt16LE(0, 8);                           // compression method: 0 (STORE)
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(0, 14);                          // crc32 (in data descriptor)
    localHeader.writeUInt32LE(0, 18);                          // compressed size (in data descriptor)
    localHeader.writeUInt32LE(0, 22);                          // uncompressed size (in data descriptor)
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(lfhExtra.length, 28);            // extra field length

    await this._write(localHeader);
    await this._write(nameBuf);
    if (lfhExtra.length > 0) {
      await this._write(lfhExtra);
    }

    let crc = 0;
    let size = 0n;

    for await (const chunk of readableStream) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      crc = crc32Update(crc, buf);
      size += BigInt(buf.length);
      await this._write(buf);
    }

    const finalCrc = crc >>> 0;

    if (useZip64Entry) {
      // ZIP64 Data Descriptor (24 bytes: sig + crc32 + 8B comp + 8B uncomp)
      const descriptor = Buffer.alloc(24);
      descriptor.writeUInt32LE(0x08074b50, 0);
      descriptor.writeUInt32LE(finalCrc, 4);
      descriptor.writeBigUInt64LE(size, 8);
      descriptor.writeBigUInt64LE(size, 16);
      await this._write(descriptor);
    } else {
      // Standard 32-bit Data Descriptor (16 bytes)
      const descriptor = Buffer.alloc(16);
      descriptor.writeUInt32LE(0x08074b50, 0);
      descriptor.writeUInt32LE(finalCrc, 4);
      descriptor.writeUInt32LE(Number(size) >>> 0, 8);
      descriptor.writeUInt32LE(Number(size) >>> 0, 12);
      await this._write(descriptor);
    }

    this.entries.push({
      nameBuf,
      dosTime,
      dosDate,
      crc: finalCrc,
      size,
      localHeaderOffset,
      useZip64Entry,
    });

    return { entryName, size: Number(size), crc: finalCrc };
  }

  async finalize() {
    if (this.finalized) return;
    this.finalized = true;

    const cdOffset = this.offset;
    let anyZip64Entry = this.forceZip64;

    for (const entry of this.entries) {
      const needZip64Size = entry.size >= ZIP64_LIMIT_32;
      const needZip64Offset = entry.localHeaderOffset >= ZIP64_LIMIT_32;
      const entryNeedsCdZip64 = needZip64Size || needZip64Offset;
      const versionNeeded = (entry.useZip64Entry || entryNeedsCdZip64) ? 45 : 20;
      if (versionNeeded === 45) anyZip64Entry = true;

      // Build ZIP64 extra field for Central Directory strictly per APPNOTE 4.5.3:
      // include only fields whose standard 32-bit value is 0xffffffff, in order: uncomp, comp, offset.
      const extraParts = [];
      if (needZip64Size) {
        const b = Buffer.alloc(16);
        b.writeBigUInt64LE(entry.size, 0);
        b.writeBigUInt64LE(entry.size, 8);
        extraParts.push(b);
      }
      if (needZip64Offset) {
        const b = Buffer.alloc(8);
        b.writeBigUInt64LE(entry.localHeaderOffset, 0);
        extraParts.push(b);
      }

      let cdExtra = Buffer.alloc(0);
      if (extraParts.length > 0) {
        const payload = Buffer.concat(extraParts);
        const header = Buffer.alloc(4);
        header.writeUInt16LE(0x0001, 0);
        header.writeUInt16LE(payload.length, 2);
        cdExtra = Buffer.concat([header, payload]);
      }

      const cdHeader = Buffer.alloc(46);
      cdHeader.writeUInt32LE(0x02014b50, 0); // Central directory signature
      cdHeader.writeUInt16LE(versionNeeded, 4); // Version made by
      cdHeader.writeUInt16LE(versionNeeded, 6); // Version needed
      cdHeader.writeUInt16LE(0x0808, 8);     // Flags: UTF-8 + Data Descriptor
      cdHeader.writeUInt16LE(0, 10);         // Method: STORE
      cdHeader.writeUInt16LE(entry.dosTime, 12);
      cdHeader.writeUInt16LE(entry.dosDate, 14);
      cdHeader.writeUInt32LE(entry.crc, 16);
      cdHeader.writeUInt32LE(needZip64Size ? 0xffffffff : Number(entry.size), 20);
      cdHeader.writeUInt32LE(needZip64Size ? 0xffffffff : Number(entry.size), 24);
      cdHeader.writeUInt16LE(entry.nameBuf.length, 28);
      cdHeader.writeUInt16LE(cdExtra.length, 30); // Extra field len
      cdHeader.writeUInt16LE(0, 32);         // Comment len
      cdHeader.writeUInt16LE(0, 34);         // Disk number start
      cdHeader.writeUInt16LE(0, 36);         // Internal attributes
      cdHeader.writeUInt32LE(0, 38);         // External attributes
      cdHeader.writeUInt32LE(needZip64Offset ? 0xffffffff : Number(entry.localHeaderOffset), 42);

      await this._write(cdHeader);
      await this._write(entry.nameBuf);
      if (cdExtra.length > 0) {
        await this._write(cdExtra);
      }
    }

    const cdSize = this.offset - cdOffset;
    const entryCount = this.entries.length;
    const needsZip64Eocd =
      anyZip64Entry ||
      entryCount >= ZIP64_LIMIT_16 ||
      cdSize >= ZIP64_LIMIT_32 ||
      cdOffset >= ZIP64_LIMIT_32;

    if (needsZip64Eocd) {
      const zip64EocdOffset = this.offset;

      // ZIP64 End of Central Directory Record (56 bytes)
      const z64Eocd = Buffer.alloc(56);
      z64Eocd.writeUInt32LE(0x06064b50, 0);          // signature
      z64Eocd.writeBigUInt64LE(44n, 4);              // size of remaining record (56 - 12)
      z64Eocd.writeUInt16LE(45, 12);                 // version made by
      z64Eocd.writeUInt16LE(45, 14);                 // version needed
      z64Eocd.writeUInt32LE(0, 16);                  // number of this disk
      z64Eocd.writeUInt32LE(0, 20);                  // disk with start of CD
      z64Eocd.writeBigUInt64LE(BigInt(entryCount), 24); // entries on this disk
      z64Eocd.writeBigUInt64LE(BigInt(entryCount), 32); // total entries
      z64Eocd.writeBigUInt64LE(cdSize, 40);          // size of CD
      z64Eocd.writeBigUInt64LE(cdOffset, 48);        // offset of start of CD
      await this._write(z64Eocd);

      // ZIP64 End of Central Directory Locator (20 bytes)
      const z64Locator = Buffer.alloc(20);
      z64Locator.writeUInt32LE(0x07064b50, 0);       // signature
      z64Locator.writeUInt32LE(0, 4);                // disk with ZIP64 EOCD
      z64Locator.writeBigUInt64LE(zip64EocdOffset, 8); // relative offset of ZIP64 EOCD
      z64Locator.writeUInt32LE(1, 16);               // total number of disks
      await this._write(z64Locator);
    }

    // Standard End of Central Directory Record (22 bytes)
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(entryCount >= ZIP64_LIMIT_16 ? ZIP64_LIMIT_16 : entryCount, 8);
    eocd.writeUInt16LE(entryCount >= ZIP64_LIMIT_16 ? ZIP64_LIMIT_16 : entryCount, 10);
    eocd.writeUInt32LE(cdSize >= ZIP64_LIMIT_32 ? 0xffffffff : Number(cdSize), 12);
    eocd.writeUInt32LE(cdOffset >= ZIP64_LIMIT_32 ? 0xffffffff : Number(cdOffset), 16);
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
