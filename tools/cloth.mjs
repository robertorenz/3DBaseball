// Drapes clothes on a moving body (position-based dynamics with small steps).
// The body turns from its rest pose into the wanted pose while the cloth follows,
// then everything settles, so folds end up where real ones would.
import { edges, ends, neighbors } from './mesh.mjs';

class Hash { // points in a grid of cells
  constructor(size, n) { this.s = size; this.m = 1; while (this.m < n * 2) this.m <<= 1; this.head = new Int32Array(this.m); this.next = new Int32Array(n); }
  k(x, y, z) { return ((Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 0) & (this.m - 1); }
  fill(p, n) { this.head.fill(-1); const { s } = this; for (let i = 0; i < n; i++) { const k = this.k(Math.floor(p[i * 3] / s), Math.floor(p[i * 3 + 1] / s), Math.floor(p[i * 3 + 2] / s)); this.next[i] = this.head[k]; this.head[k] = i; } }
}

export class Cloth {
  // thick: how far from each body point the cloth stays
  // rest: shape at rest; pull: how strongly each point follows the body (1 = fixed); long(a, b): extra length of an edge
  constructor({ rest, idx, pull, long = () => 1, bend = 2e-5, stretch = 0, thick, friction = 0.45, self = true, hems = [] }) {
    Object.assign(this, { idx, pull, thick, friction, bend, stretch, self }); this.n = rest.length / 3; this.x = Float64Array.from(rest); this.v = new Float64Array(rest.length); this.o = new Float64Array(rest.length); this.rest = Float64Array.from(rest);
    const E = [], F = [], D = (a, b) => Math.hypot(rest[a * 3] - rest[b * 3], rest[a * 3 + 1] - rest[b * 3 + 1], rest[a * 3 + 2] - rest[b * 3 + 2]);
    for (const [e, ts] of edges(idx)) { const [a, b] = ends(e); E.push([a, b, D(a, b) * long(a, b)]); if (ts.length === 2) { const o = (t) => [idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]].find((v) => v !== a && v !== b), c = o(ts[0]), d = o(ts[1]); F.push([c, d, D(c, d) * long(c, d)]); } }
    for (const r of hems) if (r.length > 8) r.forEach((a, i) => { for (const n of [2, 4]) { const b = r[(i + n) % r.length]; E.push([a, b, D(a, b)]); } }); // hems are sewn double: they bend in wide curves
    const mix = (l) => { let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; }; mix(E); mix(F); // no favorite direction
    this.E = Int32Array.from(E.flatMap((e) => [e[0], e[1]])); this.EL = Float64Array.from(E, (e) => e[2]); this.F = Int32Array.from(F.flatMap((e) => [e[0], e[1]])); this.FL = Float64Array.from(F, (e) => e[2]);
    this.w = Float64Array.from(pull, (p) => (p >= 1 ? 0 : 1)); this.gap = 0.72 * (this.EL.reduce((a, b) => a + b, 0) / this.EL.length); this.hash = new Hash(this.gap * 1.6, this.n);
    const near = neighbors(this.n, idx); this.kin = near.map((a, i) => { const s = new Set([i, ...a]); for (const j of a) for (const k of near[j]) s.add(k); return s; });
  }
  // body(t): { pos, nor, goal } at time t: the body's points and normals, and where the cloth would be if it were painted on.
  run(body, { time = 2.4, move = 1.3, fps = 60, sub = 12, gravity = 32, quiet = 0.5, log } = {}) {
    const frames = Math.round(time * fps), dt = 1 / fps / sub, { x, v, o, n, w, E, EL, F, FL, pull, friction } = this; let B = body(0), hashB = null; const K = 7, cand = new Int32Array(n * K), cn = new Uint8Array(n); let pairs = new Int32Array(0);
    const soft = Float64Array.from(pull, (p) => (p >= 1 ? 1 : 1 - Math.pow(1 - Math.min(p, 0.999), 1 / sub))), as = this.stretch / (dt * dt), ab = this.bend / (dt * dt);
    for (let f = 0; f < frames; f++) {
      const at = (f + 1) / fps, moving = at <= move + 1.5 / fps, N = moving ? body(Math.min(1, at / move)) : B, m = B.pos.length / 3, calm = at > time - quiet;
      // which body points each cloth point may touch during this frame
      const R = 0.13; if (!hashB) hashB = new Hash(R, m); if (moving || f % 6 === 0) { hashB.fill(N.pos, m); const s = R; for (let i = 0; i < n; i++) { let c = 0; const best = [], X = x[i * 3], Y = x[i * 3 + 1], Z = x[i * 3 + 2], cx = Math.floor(X / s), cy = Math.floor(Y / s), cz = Math.floor(Z / s); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let d = -1; d < 2; d++) for (let j = hashB.head[hashB.k(cx + a, cy + b, cz + d)]; j >= 0; j = hashB.next[j]) { const q = (N.pos[j * 3] - X) ** 2 + (N.pos[j * 3 + 1] - Y) ** 2 + (N.pos[j * 3 + 2] - Z) ** 2; if (q < R * R) best.push([q, j]); } best.sort((p, q) => p[0] - q[0]); for (const [, j] of best) { if (c === K) break; let dup = false; for (let q = 0; q < c; q++) if (cand[i * K + q] === j) dup = true; if (!dup) cand[i * K + c++] = j; } cn[i] = c; } }
      if (this.self && f % 2 === 0) { const h = this.hash, g = this.gap * 1.6, l = []; h.fill(x, n); for (let i = 0; i < n; i++) { const X = x[i * 3], Y = x[i * 3 + 1], Z = x[i * 3 + 2], cx = Math.floor(X / h.s), cy = Math.floor(Y / h.s), cz = Math.floor(Z / h.s); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let d = -1; d < 2; d++) for (let j = h.head[h.k(cx + a, cy + b, cz + d)]; j >= 0; j = h.next[j]) if (j > i && !this.kin[i].has(j) && (x[j * 3] - X) ** 2 + (x[j * 3 + 1] - Y) ** 2 + (x[j * 3 + 2] - Z) ** 2 < g * g) l.push(i, j); } pairs = Int32Array.from(l); }
      const damp = calm ? 0.985 : 0.9975;
      for (let s = 0; s < sub; s++) {
        const k0 = s / sub, k1 = (s + 1) / sub, P = B.pos, Q = N.pos, nr = N.nor, G0 = B.goal, G1 = N.goal; o.set(x);
        for (let i = 0; i < n; i++) { const a = i * 3; if (!w[i]) { for (let c = 0; c < 3; c++) x[a + c] = G0[a + c] + (G1[a + c] - G0[a + c]) * k1; continue; } v[a + 1] -= gravity * dt; for (let c = 0; c < 3; c++) x[a + c] += v[a + c] * dt; }
        const link = (I, L, al) => { for (let e = 0; e < L.length; e++) { const i = I[e * 2], j = I[e * 2 + 1], W = w[i] + w[j]; if (!W) continue; const a = i * 3, b = j * 3, dx = x[a] - x[b], dy = x[a + 1] - x[b + 1], dz = x[a + 2] - x[b + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9, q = (l - L[e]) / (W + al) / l, p = q * w[i], r = q * w[j]; x[a] -= dx * p; x[a + 1] -= dy * p; x[a + 2] -= dz * p; x[b] += dx * r; x[b + 1] += dy * r; x[b + 2] += dz * r; } };
        link(F, FL, ab); link(E, EL, as);
        const gg = this.gap * this.gap; for (let e = 0; e < pairs.length; e += 2) { const i = pairs[e], j = pairs[e + 1], a = i * 3, b = j * 3, dx = x[a] - x[b], dy = x[a + 1] - x[b + 1], dz = x[a + 2] - x[b + 2], d = dx * dx + dy * dy + dz * dz; if (d >= gg || d < 1e-12) continue; const W = w[i] + w[j]; if (!W) continue; const l = Math.sqrt(d), q = (0.5 * (this.gap - l)) / l / W; x[a] += dx * q * w[i]; x[a + 1] += dy * q * w[i]; x[a + 2] += dz * q * w[i]; x[b] -= dx * q * w[j]; x[b + 1] -= dy * q * w[j]; x[b + 2] -= dz * q * w[j]; }
        for (let i = 0; i < n; i++) {
          const a = i * 3; if (!w[i]) continue; const sf = soft[i]; if (sf) for (let c = 0; c < 3; c++) x[a + c] += (G0[a + c] + (G1[a + c] - G0[a + c]) * k1 - x[a + c]) * sf;
          for (let c = 0; c < cn[i]; c++) {
            const id = cand[i * K + c], b = id * 3, thick = this.thick[id], bx = P[b] + (Q[b] - P[b]) * k1, by = P[b + 1] + (Q[b + 1] - P[b + 1]) * k1, bz = P[b + 2] + (Q[b + 2] - P[b + 2]) * k1, nx = nr[b], ny = nr[b + 1], nz = nr[b + 2], ex = x[a] - bx, ey = x[a + 1] - by, ez = x[a + 2] - bz, h = ex * nx + ey * ny + ez * nz; if (h >= thick || h < -0.11) continue; const t2 = ex * ex + ey * ey + ez * ez - h * h; if (t2 > 0.0042) continue;
            const p = (thick - h) * (h < -0.02 ? 0.5 : 1); x[a] += nx * p; x[a + 1] += ny * p; x[a + 2] += nz * p;
            const mx = x[a] - o[a] - (Q[b] - P[b]) / sub, my = x[a + 1] - o[a + 1] - (Q[b + 1] - P[b + 1]) / sub, mz = x[a + 2] - o[a + 2] - (Q[b + 2] - P[b + 2]) / sub, mn = mx * nx + my * ny + mz * nz, tx = mx - mn * nx, ty = my - mn * ny, tz = mz - mn * nz, tl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1e-9, q = Math.min(1, (friction * p) / tl + 0.02); x[a] -= tx * q; x[a + 1] -= ty * q; x[a + 2] -= tz * q;
          }
          for (let c = 0; c < 3; c++) { const u = ((x[a + c] - o[a + c]) / dt) * damp; v[a + c] = u > 14 ? 14 : u < -14 ? -14 : u; }
        }
      }
      B = N; if (log && f % 30 === 29) { let e = 0; for (let i = 0; i < n * 3; i++) e += v[i] * v[i]; log(`t ${at.toFixed(1)} speed ${Math.sqrt(e / n).toFixed(3)}`); }
    }
    return x;
  }
}
