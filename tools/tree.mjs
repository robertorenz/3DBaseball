// Finds the nearest point on a mesh, and what a ray hits. A box tree over triangles.
export class Tree {
  constructor(pos, idx, leaf = 6) {
    this.pos = pos; this.idx = idx; const n = idx.length / 3, c = new Float32Array(n * 3), bb = new Float32Array(n * 6);
    for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) { const a = pos[idx[t * 3] * 3 + k], b = pos[idx[t * 3 + 1] * 3 + k], d = pos[idx[t * 3 + 2] * 3 + k]; bb[t * 6 + k] = Math.min(a, b, d); bb[t * 6 + 3 + k] = Math.max(a, b, d); c[t * 3 + k] = (a + b + d) / 3; }
    const order = this.order = Int32Array.from({ length: n }, (_, i) => i); this.box = []; this.kid = []; this.bb = bb;
    const build = (s, e) => {
      const id = this.kid.length; this.kid.push(null); const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (let i = s; i < e; i++) { const t = order[i]; for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], bb[t * 6 + k]); b[k + 3] = Math.max(b[k + 3], bb[t * 6 + 3 + k]); lo[k] = Math.min(lo[k], c[t * 3 + k]); hi[k] = Math.max(hi[k], c[t * 3 + k]); } }
      this.box.push(...b); if (e - s <= leaf) { this.kid[id] = [-1, s, e]; return id; }
      const ax = hi[0] - lo[0] > hi[1] - lo[1] ? (hi[0] - lo[0] > hi[2] - lo[2] ? 0 : 2) : hi[1] - lo[1] > hi[2] - lo[2] ? 1 : 2, part = order.subarray(s, e); part.sort((a, d) => c[a * 3 + ax] - c[d * 3 + ax]);
      const m = (s + e) >> 1, L = build(s, m), R = build(m, e); this.kid[id] = [L, R, 0]; return id;
    };
    build(0, n); this.box = Float32Array.from(this.box);
  }
  // Nearest point: { d2, t: triangle, u, v, w: weights of its corners, x, y, z }
  near(x, y, z, max2 = Infinity, out = {}) {
    const { pos, idx, box, kid, order } = this; let best = max2; out.t = -1; const st = [0], dist = (b) => { let d = 0; b *= 6; const q = [x, y, z]; for (let k = 0; k < 3; k++) { const v = q[k] < box[b + k] ? box[b + k] - q[k] : q[k] > box[b + 3 + k] ? q[k] - box[b + 3 + k] : 0; d += v * v; } return d; };
    while (st.length) {
      const b = st.pop(); if (dist(b) >= best) continue; const k = kid[b]; if (k[0] >= 0) { const l = dist(k[0]), r = dist(k[1]); if (l < r) st.push(k[1], k[0]); else st.push(k[0], k[1]); continue; }
      for (let i = k[1]; i < k[2]; i++) { const t = order[i], h = closest(x, y, z, pos, idx[t * 3] * 3, idx[t * 3 + 1] * 3, idx[t * 3 + 2] * 3); if (h[0] < best) { best = h[0]; out.t = t; out.d2 = h[0]; out.u = h[1]; out.v = h[2]; out.w = h[3]; out.x = h[4]; out.y = h[5]; out.z = h[6]; } }
    }
    return out;
  }
  hits(ox, oy, oz, dx, dy, dz, far) { // does a ray hit anything within far?
    const { pos, idx, box, kid, order } = this, st = this.st ||= new Int32Array(128); let sp = 0; st[sp++] = 0; const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz;
    while (sp) {
      const b = st[--sp], q = b * 6; let a0 = (box[q] - ox) * ix, a1 = (box[q + 3] - ox) * ix, lo = Math.min(a0, a1), hi = Math.max(a0, a1); a0 = (box[q + 1] - oy) * iy; a1 = (box[q + 4] - oy) * iy; lo = Math.max(lo, Math.min(a0, a1)); hi = Math.min(hi, Math.max(a0, a1)); a0 = (box[q + 2] - oz) * iz; a1 = (box[q + 5] - oz) * iz; lo = Math.max(lo, Math.min(a0, a1)); hi = Math.min(hi, Math.max(a0, a1));
      if (hi < Math.max(lo, 0) || lo > far) continue; const k = kid[b]; if (k[0] >= 0) { st[sp++] = k[0]; st[sp++] = k[1]; continue; }
      for (let i = k[1]; i < k[2]; i++) {
        const t = order[i] * 3, A = idx[t] * 3, B = idx[t + 1] * 3, C = idx[t + 2] * 3, e1x = pos[B] - pos[A], e1y = pos[B + 1] - pos[A + 1], e1z = pos[B + 2] - pos[A + 2], e2x = pos[C] - pos[A], e2y = pos[C + 1] - pos[A + 1], e2z = pos[C + 2] - pos[A + 2];
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-12) continue; const f = 1 / det, sx = ox - pos[A], sy = oy - pos[A + 1], sz = oz - pos[A + 2], u = f * (sx * px + sy * py + sz * pz); if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = f * (dx * qx + dy * qy + dz * qz); if (v < 0 || u + v > 1) continue; const h = f * (e2x * qx + e2y * qy + e2z * qz); if (h > 1e-5 && h < far) return h;
      }
    }
    return 0;
  }
}
function closest(x, y, z, P, A, B, C) { // Ericson, Real-Time Collision Detection 5.1.5
  const ax = P[A], ay = P[A + 1], az = P[A + 2], abx = P[B] - ax, aby = P[B + 1] - ay, abz = P[B + 2] - az, acx = P[C] - ax, acy = P[C + 1] - ay, acz = P[C + 2] - az, apx = x - ax, apy = y - ay, apz = z - az;
  const fin = (u, v, w) => { const px = ax + abx * v + acx * w, py = ay + aby * v + acy * w, pz = az + abz * v + acz * w; return [(x - px) ** 2 + (y - py) ** 2 + (z - pz) ** 2, u, v, w, px, py, pz]; };
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz; if (d1 <= 0 && d2 <= 0) return fin(1, 0, 0);
  const bpx = x - P[B], bpy = y - P[B + 1], bpz = z - P[B + 2], d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz; if (d3 >= 0 && d4 <= d3) return fin(0, 1, 0);
  const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return fin(1 - v, v, 0); }
  const cpx = x - P[C], cpy = y - P[C + 1], cpz = z - P[C + 2], d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz; if (d6 >= 0 && d5 <= d6) return fin(0, 0, 1);
  const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return fin(1 - w, 0, w); }
  const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); return fin(0, 1 - w, w); }
  const k = 1 / (va + vb + vc), v = vb * k, w = vc * k; return fin(1 - v - w, v, w);
}
