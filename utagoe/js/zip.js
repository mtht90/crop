// 圧縮なしの ZIP を作る(音声はもともと縮まないので、そのまま入れる)
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(parts) {
  let c = 0xffffffff;
  for (const p of parts) for (let i = 0; i < p.length; i++) c = CRC[(c ^ p[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export class ZipWriter {
  constructor() { this.blobs = []; this.central = []; this.offset = 0; }

  /** data: Uint8Array か、その配列か、文字列 */
  add(name, data) {
    let parts = typeof data === 'string' ? [new TextEncoder().encode(data)] : Array.isArray(data) ? data : [data];
    const size = parts.reduce((s, p) => s + p.length, 0);
    const crc = crc32(parts);
    const nameBytes = new TextEncoder().encode(name);
    const d = new Date();
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);
    h.setUint16(8, 0, true); h.setUint16(10, time, true); h.setUint16(12, date, true);
    h.setUint32(14, crc, true); h.setUint32(18, size, true); h.setUint32(22, size, true);
    h.setUint16(26, nameBytes.length, true); h.setUint16(28, 0, true);
    this.blobs.push(new Uint8Array(h.buffer), nameBytes, ...parts);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint16(12, time, true); c.setUint16(14, date, true);
    c.setUint32(16, crc, true); c.setUint32(20, size, true); c.setUint32(24, size, true);
    c.setUint16(28, nameBytes.length, true); c.setUint32(42, this.offset, true);
    this.central.push(new Uint8Array(c.buffer), nameBytes);
    this.offset += 30 + nameBytes.length + size;
    this.count = (this.count || 0) + 1;
  }

  blob() {
    const cdSize = this.central.reduce((s, p) => s + p.length, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true);
    e.setUint16(8, this.count, true); e.setUint16(10, this.count, true);
    e.setUint32(12, cdSize, true); e.setUint32(16, this.offset, true);
    return new Blob([...this.blobs, ...this.central, new Uint8Array(e.buffer)], { type: 'application/zip' });
  }
}
