// One binary file for everything the game loads: a JSON header, then the numbers.
import fs from 'node:fs';
import zlib from 'node:zlib';
const TYPES = { Float32Array: 'f4', Uint32Array: 'u4', Uint16Array: 'u2', Int16Array: 'i2', Uint8Array: 'u1', Int8Array: 'i1' };
export class Pack {
  constructor() { this.parts = []; this.size = 0; this.head = {}; }
  add(a) { // returns [type, offset, length]
    const pad = (4 - (this.size % 4)) % 4; if (pad) { this.parts.push(Buffer.alloc(pad)); this.size += pad; } const o = this.size, b = Buffer.from(a.buffer, a.byteOffset, a.byteLength); this.parts.push(b); this.size += b.length; return [TYPES[a.constructor.name], o, a.length];
  }
  points(pos, most = 4095) { // positions as steps inside their box
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; pos.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); }); const s = lo.map((v, k) => (hi[k] - v) / most || 1);
    return { lo: lo.map((v) => +v.toFixed(5)), step: s.map((v) => +v.toPrecision(7)), a: this.steps(Uint16Array.from(pos, (v, i) => Math.round((v - lo[i % 3]) / s[i % 3])), [3]) };
  }
  index(idx) { return this.steps(Uint16Array.from(idx), [1, 3]); }
  steps(a, by) { // each number as the step from an earlier one, small ones first: packs much better. by: how far back to look
    let best = null; for (const s of by) { const n = a.length, b = new Uint8Array(n * 2); for (let i = 0; i < n; i++) { const d = ((a[i] - (i >= s ? a[i - s] : 0)) << 16) >> 16, z = ((d << 1) ^ (d >> 15)) & 65535; b[i] = z & 255; b[n + i] = z >> 8; } const size = zlib.gzipSync(b).length; if (!best || size < best.size) best = { b, s, size }; }
    const r = this.add(best.b); return ['d' + best.s, r[1], a.length];
  }
  write(file) { const h = Buffer.from(JSON.stringify(this.head)), n = Buffer.alloc(4), pad = Buffer.alloc((4 - (h.length % 4)) % 4, 32); n.writeUInt32LE(h.length + pad.length); const z = zlib.gzipSync(Buffer.concat([n, h, pad, ...this.parts]), { level: 9 }); fs.writeFileSync(file, z); return { raw: this.size, gz: z.length }; }
}
