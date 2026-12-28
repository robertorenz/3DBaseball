// A block of space sampled on a grid: distance to a surface, or any smooth field.
export class Field {
  constructor(box, h) { this.h = h; this.o = box.slice(0, 3); this.n = [0, 1, 2].map((k) => Math.ceil((box[k + 3] - box[k]) / h) + 1); this.v = new Float32Array(this.n[0] * this.n[1] * this.n[2]); }
  static from(f, box, h) { const g = new Field(box, h); g.each((x, y, z, i) => { g.v[i] = f(x, y, z); }); return g; }
  each(fn) { const [a, b, c] = this.n, { o, h } = this; let i = 0; for (let z = 0; z < c; z++) for (let y = 0; y < b; y++) for (let x = 0; x < a; x++, i++) fn(o[0] + x * h, o[1] + y * h, o[2] + z * h, i); return this; }
  // Signed distance to a closed mesh (negative inside).
  static solid(tree, box, h, normals) {
    const g = new Field(box, h), [a, b, c] = g.n, hit = {}, P = tree.pos, I = tree.idx; let i = 0;
    for (let z = 0; z < c; z++) for (let y = 0; y < b; y++) { let last = Infinity; for (let x = 0; x < a; x++, i++) {
      const px = g.o[0] + x * h, py = g.o[1] + y * h, pz = g.o[2] + z * h; tree.near(px, py, pz, last === Infinity ? Infinity : (last + h * 1.01) ** 2, hit); const t = hit.t * 3, nx = hit.u * normals[I[t] * 3] + hit.v * normals[I[t + 1] * 3] + hit.w * normals[I[t + 2] * 3], ny = hit.u * normals[I[t] * 3 + 1] + hit.v * normals[I[t + 1] * 3 + 1] + hit.w * normals[I[t + 2] * 3 + 1], nz = hit.u * normals[I[t] * 3 + 2] + hit.v * normals[I[t + 1] * 3 + 2] + hit.w * normals[I[t + 2] * 3 + 2];
      const d = Math.sqrt(hit.d2); last = d; g.v[i] = (px - hit.x) * nx + (py - hit.y) * ny + (pz - hit.z) * nz < 0 ? -d : d; } }
    return g;
  }
  blur(s) { // gaussian, s in feet
    const r = Math.ceil((2.6 * s) / this.h), k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-0.5 * (((i - r) * this.h) / s) ** 2)), t = k.reduce((a, b) => a + b, 0), K = k.map((v) => v / t), [a, b, c] = this.n, S = [1, a, a * b], N = this.n;
    for (let ax = 0; ax < 3; ax++) { const line = new Float32Array(N[ax]), st = S[ax], u = (ax + 1) % 3, w = (ax + 2) % 3; for (let p = 0; p < N[u]; p++) for (let q = 0; q < N[w]; q++) { const base = p * S[u] + q * S[w]; for (let m = 0; m < N[ax]; m++) line[m] = this.v[base + m * st]; for (let m = 0; m < N[ax]; m++) { let v = 0; for (let e = -r; e <= r; e++) v += K[e + r] * line[Math.max(0, Math.min(N[ax] - 1, m + e))]; this.v[base + m * st] = v; } } }
    return this;
  }
  at(x, y, z) {
    const { o, h, n, v } = this, fx = Math.max(0, Math.min(n[0] - 1.001, (x - o[0]) / h)), fy = Math.max(0, Math.min(n[1] - 1.001, (y - o[1]) / h)), fz = Math.max(0, Math.min(n[2] - 1.001, (z - o[2]) / h)), i = fx | 0, j = fy | 0, k = fz | 0, a = fx - i, b = fy - j, c = fz - k, s = n[0], t = n[0] * n[1], q = i + j * s + k * t;
    const m = (p) => (v[p] * (1 - a) + v[p + 1] * a) * (1 - b) + (v[p + s] * (1 - a) + v[p + s + 1] * a) * b; return m(q) * (1 - c) + m(q + t) * c;
  }
  // The surface where the field is zero, as triangles (surface nets).
  surface() {
    const [a, b, c] = this.n, { v, o, h } = this, id = new Int32Array(v.length).fill(-1), pos = [], idx = [], S = [1, a, a * b]; const cor = [0, 1, a, a + 1, a * b, a * b + 1, a * b + a, a * b + a + 1];
    for (let z = 0; z < c - 1; z++) for (let y = 0; y < b - 1; y++) for (let x = 0; x < a - 1; x++) {
      const q = x + y * a + z * a * b; let m = 0; for (let k = 0; k < 8; k++) if (v[q + cor[k]] < 0) m |= 1 << k; if (m === 0 || m === 255) continue; let sx = 0, sy = 0, sz = 0, n = 0;
      for (let e = 0; e < 12; e++) { const [i, j] = EDGE[e], p = v[q + cor[i]], r = v[q + cor[j]]; if (p < 0 === r < 0) continue; const t = p / (p - r); sx += (i & 1) + t * ((j & 1) - (i & 1)); sy += ((i >> 1) & 1) + t * (((j >> 1) & 1) - ((i >> 1) & 1)); sz += (i >> 2) + t * ((j >> 2) - (i >> 2)); n++; }
      id[q] = pos.length / 3; pos.push(o[0] + (x + sx / n) * h, o[1] + (y + sy / n) * h, o[2] + (z + sz / n) * h);
    }
    for (let z = 1; z < c - 1; z++) for (let y = 1; y < b - 1; y++) for (let x = 1; x < a - 1; x++) { const q = x + y * a + z * a * b, s = v[q] < 0; for (let ax = 0; ax < 3; ax++) { if (v[q + S[ax]] < 0 === s) continue; const u = S[(ax + 1) % 3], w = S[(ax + 2) % 3], A = id[q - u - w], Bb = id[q - w], C = id[q], D = id[q - u]; if (s) idx.push(A, Bb, C, A, C, D); else idx.push(A, C, Bb, A, D, C); } }
    return { pos: Float64Array.from(pos), idx };
  }
}
const EDGE = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
