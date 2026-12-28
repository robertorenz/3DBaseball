// Caps, helmets, masks, shoes, gloves and catcher's gear, shaped around the body
// they are worn on. Everything is in the rest pose, in feet, for the left side.
// Each piece: { pos, idx, part: what a point belongs to, at: where it is on that
// part (for painting), bone or W: what carries it }.
import { Field } from './field.mjs';
import { clip, largest, normals, remesh, rims } from './mesh.mjs';
import { Tree } from './tree.mjs';
export const PART = { belt: 0, sock: 1, upper: 2, sole: 3, crown: 4, bill: 5, shell: 6, steel: 7, pad: 8, leather: 9, web: 10, chest: 11, guard: 12, hair: 13 };
const { sin, cos, abs, min, max, hypot, atan2, PI } = Math, clamp = (v, a, b) => max(a, min(b, v)), step = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); }, mix = (a, b, k) => a + (b - a) * k;
export const smin = (a, b, k) => { const h = max(0, k - abs(a - b)) / k; return min(a, b) - h * h * k * 0.25; }, smax = (a, b, k) => -smin(-a, -b, k), sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const rod = (p, a, b, ra, rb = ra) => { const d = sub(b, a), e = sub(p, a), t = clamp(dot(e, d) / dot(d, d), 0, 1); return hypot(e[0] - d[0] * t, e[1] - d[1] * t, e[2] - d[2] * t) - mix(ra, rb, t); }, egg = (p, c, r) => { const q = [(p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2]], l = hypot(...q), g = hypot(q[0] / r[0], q[1] / r[1], q[2] / r[2]) || 1e-6; return (l * (l - 1)) / g; };

// ---- Building blocks -------------------------------------------------------
class Mesh {
  constructor() { this.pos = []; this.idx = []; this.part = []; this.at = []; }
  put(p, part, at = [0, 0, 0]) { this.pos.push(...p); this.part.push(part); this.at.push(...at); return this.part.length - 1; }
  // A sheet of points: f(i, j) -> [point, at]. wrap: the last column meets the first.
  sheet(n, m, part, f, { wrap = false, flip = false } = {}) { const o = this.part.length, w = n + (wrap ? 0 : 1); for (let j = 0; j <= m; j++) for (let i = 0; i < w; i++) { const [p, at] = f(i / n, j / m, i, j); this.put(p, part, at); } for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = o + j * w + i, b = o + j * w + ((i + 1) % w), c = b + w, d = a + w, far = (p, q) => hypot(...[0, 1, 2].map((k) => this.pos[p * 3 + k] - this.pos[q * 3 + k])), T = far(a, c) <= far(b, d) ? [a, b, c, a, c, d] : [a, b, d, b, c, d]; if (flip) T.reverse(); this.idx.push(...T); } return this; }
  tube(line, r, part, { sides = 7, closed = false } = {}) { // a round bar along a line of points
    const n = line.length; let U = null; const ring = line.map((p, i) => { const a = line[closed ? (i + n - 1) % n : max(0, i - 1)], b = line[closed ? (i + 1) % n : min(n - 1, i + 1)], d = sub(b, a), l = hypot(...d), t = d.map((v) => v / l); if (!U) U = abs(t[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0]; let k = dot(U, t); U = U.map((v, c) => v - t[c] * k); k = hypot(...U); U = U.map((v) => v / k); const V = [t[1] * U[2] - t[2] * U[1], t[2] * U[0] - t[0] * U[2], t[0] * U[1] - t[1] * U[0]], R = typeof r === 'function' ? r(i / (n - 1)) : r; return [p, U, V, R]; });
    this.sheet(sides, closed ? n : n - 1, part, (u, v, i, j) => { const [p, A, B, R] = ring[j % n], a = (i / sides) * PI * 2; return [p.map((c, k) => c + (A[k] * cos(a) + B[k] * sin(a)) * R), [a, v, 0]]; }, { wrap: true }); if (!closed) for (const e of [0, n - 1]) { const c = this.put(ring[e][0], part, [0, e ? 1 : 0, 0]), o = this.part.length - 1 - sides * n + e * sides; for (let i = 0; i < sides; i++) { const a = o + i, b = o + ((i + 1) % sides); e ? this.idx.push(a, b, c) : this.idx.push(b, a, c); } } return this;
  }
  join(o) { const n = this.part.length; this.pos.push(...o.pos); this.part.push(...o.part); this.at.push(...o.at); this.idx.push(...[...o.idx].map((v) => v + n)); return this; }
}
const gradient = (g, q, e = 0.01) => [g(q[0] + e, q[1], q[2]) - g(q[0] - e, q[1], q[2]), g(q[0], q[1] + e, q[2]) - g(q[0], q[1] - e, q[2]), g(q[0], q[1], q[2] + e) - g(q[0], q[1], q[2] - e)].map((v) => v / (2 * e));
const onto = (g, q, n = 2, most = 0.03) => { for (let i = 0; i < n; i++) { const d = g(...q), G = gradient(g, q), l = dot(G, G) || 1, k = clamp(d / Math.sqrt(l), -most, most) / Math.sqrt(l); q = q.map((v, j) => v - G[j] * k); } return q; };
const seam = (f, e) => (q) => { for (let i = 0; i < 6; i++) { const h = f(...q), c = e(...q), H = gradient(f, q), E = gradient(e, q), a = dot(H, H), b = dot(H, E), d = dot(E, E), det = a * d - b * b + 0.02 * a * d, l = (d * h - b * c) / det, m = (a * c - b * h) / det, D = H.map((v, k) => v * l + E[k] * m), k = min(1, 0.025 / (hypot(...D) || 1)); q = q.map((v, j) => v - D[j] * k); } return q; };
// Casts a shape from a distance function: triangles of side L on f = 0, kept where edge < 0. lip: how far the cut edge folds inward.
export function mold(f, box, L, { edge = null, h = 0.02, lip = 0, rounds = 7 } = {}) {
  let raw = largest(Field.from(f, box, h).surface()); if (edge) raw = largest(clip(raw, edge)); const m = remesh(raw, L, { project: (q) => onto(f, q), rim: edge ? seam(f, edge) : undefined, rounds }), pos = [...m.pos], idx = [...m.idx];
  if (lip) { const n = normals(m.pos, m.idx); for (const r of rims(m.idx)) { const o = pos.length / 3; for (const v of r) { const p = [0, 1, 2].map((k) => pos[v * 3 + k]), g = gradient(f, p), l = hypot(...g) || 1; pos.push(...p.map((c, k) => c - (g[k] / l) * lip)); } r.forEach((v, i) => { const a = i, b = (i + 1) % r.length; idx.push(v, o + a, o + b, v, o + b, r[b]); }); } }
  return { pos, idx };
}
// Splits points along sharp edges, so flat sides stay flat and corners crisp.
export function crease(m, deg = 48) {
  const n = m.pos.length / 3, F = [], at = Array.from({ length: n }, () => []), lim = cos((deg * PI) / 180), out = { pos: [], idx: m.idx.slice(), part: [], at: [], from: [], nor: [] };
  for (let t = 0; t < m.idx.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => { const v = m.idx[t + k] * 3; return [m.pos[v], m.pos[v + 1], m.pos[v + 2]]; }), u = sub(b, a), v = sub(c, a), q = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = hypot(...q); F.push([q[0], q[1], q[2], l]); for (let k = 0; k < 3; k++) at[m.idx[t + k]].push(t + k); }
  for (let v = 0; v < n; v++) { const g = []; for (const c of at[v]) { const f = F[(c / 3) | 0], d = f[3] || 1e-12; let best = null, top = lim; for (const e of g) { const l = hypot(e.n[0], e.n[1], e.n[2]) || 1e-12, q = (e.n[0] * f[0] + e.n[1] * f[1] + e.n[2] * f[2]) / (l * d); if (q > top) { top = q; best = e; } } if (!best || f[3] < 1e-10) { if (!best) g.push(best = { n: [0, 0, 0], c: [] }); } for (let k = 0; k < 3; k++) best.n[k] += f[k]; best.c.push(c); }
    for (const e of g) { const id = out.part.length, l = hypot(...e.n) || 1; out.pos.push(m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]); out.nor.push(...e.n.map((q) => q / l)); out.part.push(m.part[v]); out.at.push(m.at[v * 3], m.at[v * 3 + 1], m.at[v * 3 + 2]); out.from.push(v); for (const c of e.c) out.idx[c] = id; } }
  return out;
}

// ---- Hats ------------------------------------------------------------------
export const CAPLINE = (z) => 5.445 + 0.2 * (z + 0.13); // the lower edge of a cap on the reference head
const C = [0, 5.5, 0.15];
export function hats(solid) { // solid: the reference body
  const near = solid.field([-0.62, 4.95, -0.5, 0.62, 6.15, 0.95], 0.024), soft = new Field([-0.62, 4.95, -0.5, 0.62, 6.15, 0.95], 0.024); soft.v.set(near.v); soft.blur(0.045);
  const dir = (a, t) => [sin(a) * cos(t), sin(t), cos(a) * cos(t)], reach = (field, a, t) => { const d = dir(a, t); let lo = 0.1, hi = 0.75; for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; field.at(C[0] + d[0] * m, C[1] + d[1] * m, C[2] + d[2] * m) < 0 ? (lo = m) : (hi = m); } return lo; };
  const table = (field, off) => { const A = 72, T = 40, g = new Float32Array(A * (T + 1)), low = -0.95, hi = PI / 2; for (let i = 0; i < A; i++) for (let j = 0; j <= T; j++) { const a = (i / A) * 2 * PI, t = low + ((hi - low) * j) / T; g[j * A + i] = reach(field, a, t) + off(a > PI ? a - 2 * PI : a, t); } // smooth it a little, more around than up
    for (let r = 0; r < 3; r++) { const s = g.slice(); for (let j = 0; j <= T; j++) for (let i = 0; i < A; i++) { const u = max(0, j - 1), v = min(T, j + 1); g[j * A + i] = (s[j * A + i] * 4 + s[j * A + ((i + 1) % A)] + s[j * A + ((i + A - 1) % A)] + s[u * A + i] + s[v * A + i]) / 8; } }
    return (a, t) => { const x = ((((a / (2 * PI)) % 1) + 1) % 1) * A, y = clamp(((t - low) / (hi - low)) * T, 0, T - 1e-6), i = x | 0, j = y | 0, u = x - i, v = y - j, q = (I, J) => g[J * A + (I % A)]; return mix(mix(q(i, j), q(i + 1, j), u), mix(q(i, j + 1), q(i + 1, j + 1), u), v); }; };
  const P = (R, a, t, k = 0) => { const d = dir(a, t), r = R(a, t) + k; return [C[0] + d[0] * r, C[1] + d[1] * r, C[2] + d[2] * r]; };
  const rim = (R, a, line) => { let lo = -0.9, hi = 1.0; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2, p = P(R, a, m); p[1] < line(a, p) ? (lo = m) : (hi = m); } return lo; };
  const deg = (v) => (v * PI) / 180, bump = (a, m, w) => { let d = abs(a - m); d = min(d, 2 * PI - d); return Math.exp(-(d * d) / (2 * w * w)); };
  // A dome above a line, with its edge folded in.
  const dome = (M, R, line, part, n, m, thick) => { const T = Array.from({ length: n }, (_, i) => rim(R, (i / n) * 2 * PI, line)); M.sheet(n, m, part, (u, v, i) => { const a = u * 2 * PI, t = mix(T[i % n], PI / 2 - 0.02, 1 - (1 - v) ** 1.15), p = P(R, a, t); return [p, [a > PI ? a - 2 * PI : a, v, 0]]; }, { wrap: true }); const top = M.put(P(R, 0, PI / 2), part, [0, 1, 0]), o = top - n; for (let i = 0; i < n; i++) M.idx.push(o + i, o + ((i + 1) % n), top);
    M.sheet(n, 2, PART.pad, (u, v, i, j) => { const a = u * 2 * PI, t = T[i % n]; return [P(R, a, t + (j === 2 ? 0.2 : 0), j ? -thick : 0), [a, -v, 1]]; }, { wrap: true, flip: true }); return T; };
  // The bill: from the edge of the dome forward, arched from side to side.
  const bill = (M, R, T, n, { wide, long, half, drop, arch, thick, part }) => { const N = T.length, tr = (a) => { const x = ((((a / (2 * PI)) % 1) + 1) % 1) * N, i = x | 0; return mix(T[i % N], T[(i + 1) % N], x - i); }, S = 22, W = 6; const end = P(R, wide, tr(wide), 0), front = P(R, 0, tr(0), 0);
    const at = (s, t) => { const a = s * wide, p = P(R, a, tr(a), -0.006), f = s * 0.5 * PI, x1 = half * sin(f) * (abs(s) > 0.999 ? end[0] / half : 1), z1 = end[2] + (front[2] + long - end[2]) * max(0, cos(f)) ** 0.62, y1 = p[1] - (drop + arch * x1 * x1) * (1 - abs(s) ** 8); return [mix(p[0], x1, t), mix(p[1], y1, t ** 0.85), mix(p[2], z1, t)]; };
    for (const side of [1, -1]) M.sheet(S, W, part, (u, v) => { const s = u * 2 - 1, p = at(s, v); return [[p[0], p[1] + side * thick * 0.5, p[2]], [s, v, side]]; }, { flip: side > 0 }); M.sheet(S, 1, part, (u, v) => { const s = u * 2 - 1, p = at(s, 1); return [[p[0], p[1] + (0.5 - v) * thick, p[2]], [s, 1, 0]]; }, { flip: true }); };

  const cap = new Mesh(), Rc = table(near, (a, t) => { const f = step(0.15, 0.9, cos(a)); return 0.026 + 0.012 * step(0.5, 1.4, t) + f * 0.052 * step(0.12, 0.5, t) * step(1.25, 0.7, t); }); { const T = dome(cap, Rc, (a, p) => CAPLINE(p[2]), PART.crown, 48, 9, 0.014); bill(cap, Rc, T, 0, { wide: deg(63), long: 0.235, half: 0.3, drop: 0.035, arch: 0.55, thick: 0.014, part: PART.bill }); const b = P(Rc, 0, PI / 2); cap.sheet(8, 2, PART.crown, (u, v) => { const a = u * 2 * PI, r = [0.022, 0.018, 0.001][Math.round(v * 2)]; return [[b[0] + sin(a) * r, b[1] + [0, 0.01, 0.014][Math.round(v * 2)], b[2] + cos(a) * r], [a, 1, 1]]; }, { wrap: true }); }
  const wrapA = (a) => (a > PI ? a - 2 * PI : a), Rh = table(soft, (a, t) => 0.074 + 0.012 * step(0.3, 1.3, t)), flap = (a) => step(deg(54), deg(68), a) * step(deg(130), deg(114), a);
  const helmet = new Mesh(); { const line = (q) => { const a = wrapA(q), back = step(deg(112), deg(150), abs(a)), ear = step(deg(48), deg(74), abs(a)) * (1 - back); return mix(mix(mix(5.548, 5.485, ear), 5.35, back), 5.262, flap(a)); }, T = dome(helmet, Rh, line, PART.shell, 72, 11, 0.045); bill(helmet, Rh, T, 0, { wide: deg(56), long: 0.165, half: 0.285, drop: 0.022, arch: 0.38, thick: 0.02, part: PART.shell }); }
  // The jaw guard some hitters bolt to the ear flap.
  const jaw = new Mesh(); { const L = [[0.334, 5.35, 0.2, 0.05], [0.334, 5.33, 0.28, 0.06], [0.3, 5.28, 0.37, 0.058], [0.236, 5.234, 0.448, 0.05], [0.16, 5.206, 0.505, 0.036]], pt = (t) => { const x = t * (L.length - 1), i = min(L.length - 2, x | 0), k = x - i; return L[i].map((v, c) => mix(v, L[i + 1][c], k)); }; const N = 12, out = (t, v, th) => { const p = pt(t), q = pt(min(1, t + 0.05)), b = pt(max(0, t - 0.05)), d = sub(q, b), l = hypot(d[0], d[2]), n = [d[2] / l, 0, -d[0] / l], h = p[3] * (1 - max(0, t - 0.86) * 3.2) * (v * 2 - 1), bow = 0.018 * (1 - (v * 2 - 1) ** 2); return [p[0] + n[0] * (bow + th), p[1] + h, p[2] + n[2] * (bow + th)]; };
    jaw.sheet(N, 4, PART.shell, (u, v) => [out(u, v, 0.012), [9, v, u]], { flip: true }); jaw.sheet(N, 4, PART.pad, (u, v) => [out(u, v, -0.012), [9, v, u]]); for (const e of [0, 1]) jaw.sheet(N, 1, PART.shell, (u, v) => [out(u, e, 0.012 - v * 0.024), [9, e, u]], { flip: !e }); jaw.sheet(4, 1, PART.shell, (u, v) => [out(1, u, 0.012 - v * 0.024), [9, u, 1]], { flip: true }); }
  // The catcher's helmet reaches down to the jaw on both sides; a steel cage closes the front.
  const Rm = table(soft, (a, t) => 0.088 + 0.014 * step(-0.2, 1, cos(a)) * step(-0.1, 0.8, t)), mask = new Mesh(); dome(mask, Rm, (q) => { const a = abs(wrapA(q)), side = step(deg(40), deg(64), a), back = step(deg(112), deg(150), a); return mix(mix(5.61, 5.175, side), 5.3, back); }, PART.shell, 72, 12, 0.05);
  const face = (a, y) => { const k = (y - 5.36) / 0.3, r = 1 - 0.16 * k * k - 0.06 * step(5.3, 5.05, y); return [sin(a) * 0.352 * r, y, C[2] + cos(a) * (0.475 * r)]; }, arc = (y, a0, a1, n = 13) => Array.from({ length: n }, (_, i) => { const a = mix(a0, a1, i / (n - 1)); return face(a, typeof y === 'function' ? y(a) : y); }), post = (a, y0, y1, n = 7) => Array.from({ length: n }, (_, i) => face(a, mix(y0, y1, i / (n - 1))));
  const cage = (M, top, wide) => { const r = 0.0085; for (const y of [top, 5.385, 5.312, 5.238, 5.165]) M.tube(arc((a) => y - 0.012 * (1 - cos(a * 1.4)), -wide, wide), r, PART.steel); for (const a of [-0.2, 0.2]) M.tube(post(a, 5.385, 5.12), r, PART.steel); for (const a of [-0.62, 0.62]) M.tube(post(a, top, 5.1), r, PART.steel); };
  cage(mask, 5.555, deg(60)); mask.tube(arc((a) => 5.09 + 0.05 * abs(a) ** 2, -deg(58), deg(58), 15), 0.034, PART.pad, { sides: 8 });
  const frame = new Mesh(); cage(frame, 5.56, deg(56)); { const N = 40, ring = Array.from({ length: N }, (_, i) => { const u = (i / N) * 2 * PI, a = sin(u) * deg(57) * (1 - 0.1 * cos(u)), y = 5.335 + 0.285 * cos(u); const p = face(a, y); return [p[0] * 0.97, p[1], p[2] - 0.03]; }); frame.tube(ring, 0.036, PART.pad, { sides: 8, closed: true });
    const Rs = table(soft, () => 0.052); for (const [y, h] of [[5.46, 0.022], [5.3, 0.022]]) frame.sheet(26, 1, PART.pad, (u, v) => { const a = mix(deg(58), deg(302), u), t = rim(Rs, a, () => y + (v - 0.5) * 2 * h); return [P(Rs, a, t), [a, v, 2]]; }); frame.sheet(1, 10, PART.pad, (u, v) => { const t = mix(rim(Rs, PI, () => 5.3), 1.9, v), over = t > PI / 2, a = over ? 0 : PI, p = P(Rs, a, over ? PI - t : t); return [[(0.5 - u) * 0.05, p[1] + 0.012 * v, p[2]], [0, v, 2]]; }); }
  return { cap, helmet, jaw, mask, frame };
}

// ---- Shoes -----------------------------------------------------------------
export function shoe(solid, j) {
  const box = [0.34, -0.06, -0.33, 1.0, 0.72, 0.9], near = solid.field(box, 0.02).blur(0.034), [ax, , az] = j.ankle, toe = (z) => step(az + 0.3, az + 0.62, z);
  const f = (x, y, z) => near.at(x, max(y, 0.1), z) - 0.03 - 0.014 * toe(z) * step(0.24, 0.1, y) - 0.014 * step(0.24, 0.36, y) * step(az + 0.2, az + 0.08, z), edge = (x, y, z) => { const t = z - az; return max(z < az + 0.24 ? y - (0.36 + 0.085 * step(-0.06, -0.17, t) + 0.15 * step(0.04, 0.14, t)) : -1, 0.07 - y); };
  const m = mold(f, box, 0.034, { edge, lip: 0.02, h: 0.02, rounds: 8 }), M = new Mesh(); M.pos = m.pos; M.idx = m.idx; for (let i = 0; i < m.pos.length; i += 3) { M.part.push(PART.upper); M.at.push(m.pos[i] - ax, m.pos[i + 1], m.pos[i + 2] - az); }
  const N = 44, c = [ax + 0.005, az + 0.24], out = Array.from({ length: N }, (_, i) => { const a = (i / N) * 2 * PI, d = [sin(a), cos(a)]; let r = 0.06; for (; r < 0.6; r += 0.002) if (min(near.at(c[0] + d[0] * r, 0.1, c[1] + d[1] * r), near.at(c[0] + d[0] * r, 0.15, c[1] + d[1] * r) + 0.004) > 0.04 + 0.014 * toe(c[1] + d[1] * r)) break; return r; }); for (let k = 0; k < 2; k++) out.splice(0, N, ...out.map((v, i) => (v * 2 + out[(i + 1) % N] + out[(i + N - 1) % N]) / 4));
  const rows = [[0.012, 0.088], [0.016, 0.07], [0.018, 0.036], [0.006, 0.018], [-0.03, 0.016]], ring = (i, w, y) => { const a = (i / N) * 2 * PI, r = out[i % N] + w, z = c[1] + cos(a) * r; return [[c[0] + sin(a) * r, y + 0.018 * step(az + 0.45, az + 0.7, z) * step(0.09, 0.02, y), z], [a, y, z - az]]; };
  M.sheet(N, 4, PART.sole, (u, v, i, q) => ring(i, ...rows[q]), { wrap: true, flip: true }); const o = M.part.length - N, mid = M.put([c[0], 0.016, c[1]], PART.sole, [0, 0, 0.24]); for (let i = 0; i < N; i++) M.idx.push(o + i, mid, o + ((i + 1) % N)); M.sheet(N, 1, PART.sole, (u, v, i) => ring(i, v ? -0.03 : 0.012, 0.088), { wrap: true });
  for (const [x, z] of [[-0.07, 0.5], [0.04, 0.56], [0.12, 0.44], [-0.1, 0.36], [0.1, 0.3], [-0.05, -0.1], [0.06, -0.1]]) M.sheet(4, 1, PART.steel, (u, v) => { const a = u * 2 * PI + 0.78, r = mix(0.028, 0.012, v); return [[ax + x + sin(a) * r, 0.022 - v * 0.03, az + z + cos(a) * r], [0, v, 0]]; }, { wrap: true, flip: true });
  return M;
}

// ---- Gloves ----------------------------------------------------------------
// Worked out in the hand's own frame: x to the thumb, y to the fingers, z to the back of the hand.
export function gloves(j) {
  const w = j.wrist, len = hypot(...j.thumb), X = j.thumb.map((v) => v / len), d = sub(j.fingers, w), k = dot(d, X), y0 = d.map((v, i) => v - X[i] * k), yl = hypot(...y0), Y = y0.map((v) => v / yl), Z = [X[1] * Y[2] - X[2] * Y[1], X[2] * Y[0] - X[0] * Y[2], X[0] * Y[1] - X[1] * Y[0]], place = (p) => [0, 1, 2].map((i) => w[i] + X[i] * p[0] + Y[i] * p[1] + Z[i] * p[2]);
  const STALL = [[[0.075, 0.3, 0.0], [0.135, 0.62, -0.02], [0.158, 0.9, -0.14]], [[-0.01, 0.32, 0.01], [0.008, 0.66, -0.006], [0.018, 0.965, -0.135]], [[-0.095, 0.3, 0.004], [-0.122, 0.63, -0.016], [-0.124, 0.915, -0.145]], [[-0.17, 0.2, -0.012], [-0.248, 0.52, -0.05], [-0.264, 0.8, -0.17]]], THUMB = [[0.09, 0.03, -0.02], [0.29, 0.22, -0.07], [0.41, 0.47, -0.15], [0.425, 0.71, -0.225]];
  const chain = (p, c, r) => { let v = 9; for (let i = 1; i < c.length; i++) v = smin(v, rod(p, c[i - 1], c[i], r[i - 1], r[i]), 0.02); return v; }, along = (c, t) => { const x = t * (c.length - 1), i = min(c.length - 2, x | 0); return c[i].map((v, q) => mix(v, c[i + 1][q], x - i)); };
  const GAP = [0, 1, 2].map((i) => [0.3, 0.62, 0.9].map((t) => along(STALL[i], t).map((v, q) => (v + along(STALL[i + 1], t)[q]) / 2)));
  const glove = (x, y, z) => { const p = [x, y, z]; let v = 9; for (const c of STALL) v = smin(v, chain(p, c, [0.074, 0.08, 0.068]), 0.008); for (const c of GAP) v = smin(v, chain(p, c, [0.05, 0.05, 0.042]), 0.012); v = smin(v, chain(p, THUMB, [0.095, 0.092, 0.086, 0.07]), 0.014); let palm = smin(egg(p, [-0.035, 0.19, -0.014], [0.24, 0.27, 0.105]), rod(p, [-0.17, -0.06, -0.035], [0.09, -0.08, -0.03], 0.09, 0.09), 0.06); palm = smin(palm, rod(p, [-0.2, 0.04, -0.07], [-0.25, 0.34, -0.07], 0.085, 0.074), 0.03); v = smin(v, palm, 0.03); return smax(v, 0.43 - hypot(x - 0.06, y - 0.4, (z + 0.5) * 0.98), 0.045); };
  const line = (x, y, a, b) => { const e = [b[0] - a[0], b[1] - a[1]], t = clamp(((x - a[0]) * e[0] + (y - a[1]) * e[1]) / (e[0] ** 2 + e[1] ** 2), 0, 1); return hypot(x - a[0] - e[0] * t, y - a[1] - e[1] * t); }, W1 = [[0.1, 0.56], [0.15, 0.95]], W2 = [[0.29, 0.5], [0.37, 0.84]];
  const mitt = (x, y, z) => { const p = [x, y, z]; let v = smax(egg(p, [0.03, 0.38, -0.055], [0.385, 0.5, 0.145]), z - 0.075, 0.06); const c = hypot((x - 0.03) / 0.31, (y - 0.38) / 0.4); v = smin(v, (hypot((c - 1) * 0.34, z + 0.1) - 0.098) * 0.9, 0.05); v = smin(v, rod(p, [-0.13, -0.08, -0.04], [0.1, -0.08, -0.04], 0.09), 0.06); v = smax(v, 0.46 - hypot(x - 0.05, y - 0.43, z + 0.55), 0.05); const g = min(line(x, y, ...W1), line(x, y, ...W2)); return v + 0.022 * Math.exp(-((g / 0.022) ** 2)); };
  const cuff = (x, y, z) => -0.075 - y + z * 0.25;
  const make = (f, box, L) => { const m = mold(f, box, L, { h: 0.021, edge: cuff, lip: 0.034 }), M = new Mesh(); M.idx = m.idx; for (let i = 0; i < m.pos.length; i += 3) { const p = [m.pos[i], m.pos[i + 1], m.pos[i + 2]]; M.part.push(PART.leather); M.at.push(...p); M.pos.push(...place(p)); } // the frame turns the same way round, so triangles keep their side
    const R = rims(m.idx).sort((a, b) => b.length - a.length)[0]; if (R) { const c = [0, 1, 2].map((q) => R.reduce((s, v) => s + M.pos[v * 3 + q], 0) / R.length), o = M.part.length; for (const v of R) M.put([M.pos[v * 3], M.pos[v * 3 + 1], M.pos[v * 3 + 2]], PART.pad, [0, 0, 1]); const e = M.put(c, PART.pad, [0, 0, 1]); R.forEach((_, i) => M.idx.push(o + ((i + 1) % R.length), o + i, e)); } return M; };
  const G = make(glove, [-0.42, -0.24, -0.38, 0.6, 1.12, 0.17], 0.037), n = 9; // the web: one curved piece laced between thumb and finger
  const at = (s, t) => { const a = along(STALL[0], 0.36 + t * 0.64), b = along(THUMB, 0.3 + t * 0.72), q = 4 * s * (1 - s); return [mix(a[0], b[0], s), mix(a[1], b[1], s) + 0.05 * q * t, mix(a[2], b[2], s) + 0.03 * q]; };
  for (const side of [1, -1]) G.sheet(n, n, PART.web, (u, v) => { const p = at(u, v); return [place([p[0], p[1], p[2] + side * 0.014]), [u, v, side]]; }, { flip: side < 0 }); G.sheet(n, 1, PART.web, (u, v) => { const p = at(u, 1); return [place([p[0], p[1] + 0.012, p[2] + (0.5 - v) * 0.036]), [u, 1, 0]]; }, { flip: true });
  return { glove: G, mitt: make(mitt, [-0.44, -0.22, -0.32, 0.5, 0.98, 0.16], 0.042) };
}

// ---- Catcher's armor -------------------------------------------------------
const reach = (g, c, d, lo = 0.02, hi = 1.1) => { for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; g(c[0] + d[0] * m, c[1] + d[1] * m, c[2] + d[2] * m) < 0 ? (lo = m) : (hi = m); } return lo; };
// A padded plate: f(u, v) -> [middle of the limb, direction out, how far out]; its edge folds in.
function plate(M, n, m, part, f, thick) {
  const p = (u, v, k = 0) => { const [c, d, r] = f(u, v); return c.map((q, i) => q + d[i] * (r + k)); }; M.sheet(n, m, part, (u, v) => [p(u, v), [u, v, 0]]); const loop = []; for (let i = 0; i < n; i++) loop.push([i / n, 0]); for (let i = 0; i < m; i++) loop.push([1, i / m]); for (let i = n; i > 0; i--) loop.push([i / n, 1]); for (let i = m; i > 0; i--) loop.push([0, i / m]);
  M.sheet(loop.length, 1, PART.pad, (u, v, i) => { const q = loop[i % loop.length]; return [p(q[0], q[1], -v * thick), [q[0], q[1], 1]]; }, { wrap: true, flip: true });
}
export function chest(solid, j) {
  const near = solid.field([-0.95, 3.0, -0.75, 0.95, 5.25, 0.85], 0.03).blur(0.055), top = j.neck[1], M = new Mesh(), g = (x, y, z) => near.at(x, y, z), waist = 4.2;
  const pads = (v, n) => { const s = v * n, k = abs(s - Math.round(s)); return 0.028 * step(0.0, 0.26, k) - 0.014; }, out = (a, y, side) => { const d = [sin(a), 0, cos(a)], c = [0, y, -0.1]; return [c, d, min(reach(g, c, d), 0.6 / max(0.2, abs(d[0]))) + mix(0.115, mix(0.156, 0.112, step(4.1, 4.7, y)), step(1.6, 1.25, abs(a) * side))]; };
  plate(M, 26, 20, PART.chest, (u, v) => { const a = mix(-1.5, 1.5, u), y = mix(3.33 + 0.12 * (abs(a) / 1.5) ** 2, waist - 0.1 * step(1.0, 1.5, abs(a)), v), r = out(a, y, 1); r[2] += pads(v, 5); return r; }, 0.05);
  plate(M, 20, 8, PART.chest, (u, v) => { const m = 2 * u - 1, a = m * mix(1.12, 0.8, step(0, 0.8, v)), y = mix(waist - 0.012, mix(top - 0.42, top - 0.07, step(0.1, 0.62, abs(m))) - 0.12 * step(0.72, 1, abs(m)), v), r = out(a, y, 1.3); r[2] += pads(v, 2); return r; }, 0.05); return M;
}
export function shin(solid, j) {
  const near = solid.field([0.08, 0.02, -0.4, 1.08, 2.3, 0.85], 0.028).blur(0.035), K = j.knee, A = j.ankle, M = new Mesh(), on = (y) => { const t = clamp((K[1] - y) / (K[1] - A[1]), -0.3, 1.1); return [mix(K[0], A[0], t), y, mix(K[2], A[2], t) - 0.03]; }, g = (x, y, z) => near.at(x, y, z);
  const part = (y0, y1, wide, rows, off, id) => plate(M, 14, rows, PART.guard, (u, v) => { const a = mix(-1, 1, u) * wide(v), y = mix(y0, y1, v) + 0.03 * (1 - (2 * u - 1) ** 2) * (id ? (v - 0.5) * 2 : 0), c = on(y), d = [sin(a), 0, cos(a)]; return [c, d, reach(g, c, d) + off(a, v)]; }, 0.03);
  const round = (v, k) => k * Math.sqrt(max(0, 1 - (2 * v - 1) ** 4)); part(0.4, K[1] - 0.17, (v) => mix(1.05, 1.55, step(0, 0.35, v)), 12, (a, v) => 0.05 + round(v, 0.022) + 0.03 * Math.exp(-((a / 0.26) ** 2)), 0); // shin
  for (const [y0, y1] of [[-0.19, -0.02], [-0.035, 0.145], [0.13, 0.28]]) part(K[1] + y0, K[1] + y1, () => 1.45, 4, (a, v) => 0.105 + round(v, 0.03), 1); // three plates over the knee
  plate(M, 8, 5, PART.guard, (u, v) => { const a = mix(-1.0, 1.0, u), z = mix(A[2] + 0.1, A[2] + 0.36, v), c = [A[0], 0.14, z], d = [sin(a), cos(a), 0.25 * (1 - v)]; return [c, d, reach(g, c, d) + 0.055]; }, 0.02); // flap over the instep
  for (let i = 0; i < M.part.length; i++) M.at[i * 3 + 2] = M.pos[i * 3 + 1] - K[1]; return M;
}
export const tree = (m) => new Tree(Float32Array.from(m.pos), m.idx);
