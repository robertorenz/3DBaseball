// Triangle mesh tools: cut along a line, re-triangulate evenly, thin out, smooth.
const KEY = 67108864, key = (a, b) => (a < b ? a * KEY + b : b * KEY + a);
export function normals(pos, idx, out = new Float32Array(pos.length)) {
  out.fill(0); for (let i = 0; i < idx.length; i += 3) { const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const k of [a, b, c]) { out[k] += x; out[k + 1] += y; out[k + 2] += z; } }
  for (let i = 0; i < out.length; i += 3) { const l = Math.hypot(out[i], out[i + 1], out[i + 2]) || 1; out[i] /= l; out[i + 1] /= l; out[i + 2] /= l; } return out;
}
export function edges(idx) { const m = new Map(); for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) { const e = key(idx[t + k], idx[t + (k + 1) % 3]), h = m.get(e); if (h) h.push(t / 3); else m.set(e, [t / 3]); } return m; }
export const ends = (e) => [Math.floor(e / KEY), e % KEY];
export function neighbors(count, idx) { const n = Array.from({ length: count }, () => new Set()); for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) { const a = idx[t + k], b = idx[t + (k + 1) % 3]; n[a].add(b); n[b].add(a); } return n.map((s) => [...s]); }
export function pack(pos, idx) { // drops points nothing uses
  const id = new Map(), p = [], i2 = idx.map((v) => { if (!id.has(v)) { id.set(v, p.length / 3); p.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); } return id.get(v); }); return { pos: Float64Array.from(p), idx: i2, from: [...id.keys()] };
}
export function largest({ pos, idx }) { // the biggest connected piece
  const n = pos.length / 3, up = Int32Array.from({ length: n }, (_, i) => i), find = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; }; for (let t = 0; t < idx.length; t += 3) { up[find(idx[t])] = find(idx[t + 1]); up[find(idx[t + 1])] = find(idx[t + 2]); }
  const c = new Map(); for (let t = 0; t < idx.length; t += 3) { const r = find(idx[t]); c.set(r, (c.get(r) || 0) + 1); } const top = [...c].sort((a, b) => b[1] - a[1])[0][0]; return pack(pos, idx.filter((_, i) => find(idx[i - (i % 3)]) === top));
}
// Keeps the side where f(x, y, z) < 0 and makes a clean edge along f = 0.
export function clip({ pos, idx }, f) {
  const P = [...pos], out = [], n = pos.length / 3, v = Array.from({ length: n }, (_, i) => f(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2])), mid = new Map();
  const cutAt = (a, b) => { const k = key(a, b); if (!mid.has(k)) { const t = v[a] / (v[a] - v[b]); mid.set(k, P.length / 3); for (let j = 0; j < 3; j++) P.push(P[a * 3 + j] + (P[b * 3 + j] - P[a * 3 + j]) * t); } return mid.get(k); };
  for (let t = 0; t < idx.length; t += 3) { const c = [idx[t], idx[t + 1], idx[t + 2]], inn = c.filter((i) => v[i] < 0).length; if (inn === 3) out.push(...c); else if (inn) { const s = inn === 1 ? c.findIndex((i) => v[i] < 0) : c.findIndex((i) => v[i] >= 0), a = c[s], b = c[(s + 1) % 3], d = c[(s + 2) % 3], p = cutAt(a, b), q = cutAt(a, d); if (inn === 1) out.push(a, p, q); else out.push(p, b, d, p, d, q); } }
  return pack(P, out);
}
// Even triangles with sides near L. project: back onto the surface; rim: back onto the cut edge.
export function remesh({ pos, idx }, L, { project = (p) => p, rim = project, rounds = 8, size = null } = {}) {
  const P = []; for (let i = 0; i < pos.length; i += 3) P.push([pos[i], pos[i + 1], pos[i + 2]]); let T = []; for (let i = 0; i < idx.length; i += 3) T.push([idx[i], idx[i + 1], idx[i + 2]]);
  let VT; const index = () => { VT = P.map(() => new Set()); T.forEach((t, i) => t && t.forEach((v) => VT[v].add(i))); }, dist = (a, b) => Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1], P[a][2] - P[b][2]), want = size ? (a, b) => L * size([(P[a][0] + P[b][0]) / 2, (P[a][1] + P[b][1]) / 2, (P[a][2] + P[b][2]) / 2]) : () => L;
  const nor = (a, b, c) => { const [x1, y1, z1] = P[a], [x2, y2, z2] = P[b], [x3, y3, z3] = P[c], x = (y2 - y1) * (z3 - z1) - (z2 - z1) * (y3 - y1), y = (z2 - z1) * (x3 - x1) - (x2 - x1) * (z3 - z1), z = (x2 - x1) * (y3 - y1) - (y2 - y1) * (x3 - x1), l = Math.hypot(x, y, z) || 1e-12; return [x / l, y / l, z / l]; }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const list = () => { const m = new Set(); for (const t of T) if (t) for (let k = 0; k < 3; k++) m.add(key(t[k], t[(k + 1) % 3])); return [...m]; }, both = (a, b) => [...VT[a]].filter((t) => VT[b].has(t)), ring = (v) => { const s = new Set(); for (const t of VT[v]) for (const w of T[t]) if (w !== v) s.add(w); return s; };
  const onRim = (v) => { for (const w of ring(v)) if (both(v, w).length === 1) return true; return false; };
  index();
  for (let r = 0; r < rounds; r++) {
    for (const e of list()) { const [a, b] = ends(e); if (dist(a, b) <= want(a, b) * 1.34) continue; const sh = both(a, b); if (!sh.length) continue; const m = P.length; P.push([0, 1, 2].map((k) => (P[a][k] + P[b][k]) / 2)); VT.push(new Set()); P[m] = sh.length === 1 ? rim(P[m]) : project(P[m]); for (const t of sh) { const c = T[t].find((v) => v !== a && v !== b), k = T[t].indexOf(a), fwd = T[t][(k + 1) % 3] === b, n = T.length; VT[b].delete(t); T[t] = fwd ? [a, m, c] : [m, a, c]; T.push(fwd ? [m, b, c] : [b, m, c]); VT[m].add(t); VT[m].add(n); VT[b].add(n); VT[c].add(n); } }
    for (const e of list()) {
      const [a, b] = ends(e), w = want(a, b); if (dist(a, b) >= w * 0.78) continue; const sh = both(a, b); if (!sh.length) continue; const ra = ring(a), rb = ring(b); let com = 0; for (const v of ra) if (rb.has(v)) com++; if (com !== sh.length) continue; const A = onRim(a), Bb = onRim(b); if (A && Bb && sh.length === 2) continue; if (A && Bb && VT[a].size + VT[b].size < 4) continue;
      const keep = A && !Bb ? a : Bb && !A ? b : a, gone = keep === a ? b : a, at = A === Bb ? [0, 1, 2].map((k) => (P[a][k] + P[b][k]) / 2) : P[keep].slice(), ok = (v) => { for (const t of VT[v]) { if (sh.includes(t)) continue; const [i, j, k] = T[t], n0 = nor(i, j, k), s = P[v]; P[v] = at; const n1 = nor(i, j, k), far = Math.max(dist(i, j), dist(j, k), dist(k, i)); P[v] = s; if (dot(n0, n1) < 0.3 || far > w * 1.45) return false; } return true; };
      if (!ok(a) || !ok(b)) continue; P[keep] = at; for (const t of sh) { for (const v of T[t]) VT[v].delete(t); T[t] = null; } for (const t of VT[gone]) { T[t] = T[t].map((v) => (v === gone ? keep : v)); VT[keep].add(t); } VT[gone].clear();
    }
    const rimv = P.map((_, v) => VT[v].size > 0 && onRim(v));
    for (const e of list()) {
      const [a, b] = ends(e), sh = both(a, b); if (sh.length !== 2) continue; const c = T[sh[0]].find((v) => v !== a && v !== b), d = T[sh[1]].find((v) => v !== a && v !== b); if (c === d || both(c, d).length || ring(c).has(d)) continue; const off = (v, k) => (VT[v].size + (rimv[v] ? 1 : 0) + k - (rimv[v] ? 4 : 6)) ** 2; if (off(a, 0) + off(b, 0) + off(c, 0) + off(d, 0) <= off(a, -1) + off(b, -1) + off(c, 1) + off(d, 1)) continue;
      const k = T[sh[0]].indexOf(a), fwd = T[sh[0]][(k + 1) % 3] === b, n1 = nor(...T[sh[0]]), n2 = nor(...T[sh[1]]), t1 = fwd ? [a, d, c] : [d, a, c], t2 = fwd ? [d, b, c] : [b, d, c], m1 = nor(...t1), m2 = nor(...t2); if (dot(m1, n1) < 0.4 || dot(m2, n2) < 0.4 || dot(m1, m2) < 0.3) continue; VT[b].delete(sh[0]); VT[a].delete(sh[1]); T[sh[0]] = t1; T[sh[1]] = t2; for (const v of t1) VT[v].add(sh[0]); for (const v of t2) VT[v].add(sh[1]);
    }
    for (let s = 0; s < 3; s++) { const N = P.map((p, v) => { if (!VT[v].size) return p; const q = [0, 0, 0]; let c = 0; for (const w of ring(v)) if (!rimv[v] || both(v, w).length === 1) { for (let k = 0; k < 3; k++) q[k] += P[w][k]; c++; } if (!c) return p; const n = [0, 0, 0]; for (const t of VT[v]) { const m = nor(...T[t]); n[0] += m[0]; n[1] += m[1]; n[2] += m[2]; } const l = Math.hypot(...n) || 1, D = [0, 1, 2].map((k) => q[k] / c - p[k]), h = rimv[v] ? 0 : (D[0] * n[0] + D[1] * n[1] + D[2] * n[2]) / (l * l); return [0, 1, 2].map((k) => p[k] + 0.6 * (D[k] - h * n[k])); }); N.forEach((p, v) => { if (VT[v].size) P[v] = rimv[v] ? rim(p) : project(p); }); }
    T = T.filter(Boolean); index();
  }
  return pack(P.flat(), T.flat());
}
// Fewer triangles from the same points: folds edges away, cheapest first. Returns a new triangle list.
export function thin(pos, idx, count, { keep = () => 1 } = {}) {
  const n = pos.length / 3, T = []; for (let i = 0; i < idx.length; i += 3) T.push([idx[i], idx[i + 1], idx[i + 2]]); const VT = Array.from({ length: n }, () => new Set()), Q = new Float64Array(n * 10); let live = T.length; T.forEach((t, i) => t.forEach((v) => VT[v].add(i)));
  const plane = (t) => { const [a, b, c] = t.map((v) => v * 3), ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1e-12; x /= l; y /= l; z /= l; return [x, y, z, -(x * pos[a] + y * pos[a + 1] + z * pos[a + 2]), l / 2]; };
  const addQ = (v, [a, b, c, d], w) => { const q = v * 10; [a * a, a * b, a * c, a * d, b * b, b * c, b * d, c * c, c * d, d * d].forEach((x, i) => { Q[q + i] += x * w; }); }; T.forEach((t) => { const p = plane(t); t.forEach((v) => addQ(v, p, p[4])); });
  for (const [e, ts] of edges(idx)) if (ts.length === 1) { const [a, b] = ends(e), p = plane(T[ts[0]]), ex = pos[b * 3] - pos[a * 3], ey = pos[b * 3 + 1] - pos[a * 3 + 1], ez = pos[b * 3 + 2] - pos[a * 3 + 2]; let x = ey * p[2] - ez * p[1], y = ez * p[0] - ex * p[2], z = ex * p[1] - ey * p[0]; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l; const q = [x, y, z, -(x * pos[a * 3] + y * pos[a * 3 + 1] + z * pos[a * 3 + 2])], w = (ex * ex + ey * ey + ez * ez) * 6; addQ(a, q, w); addQ(b, q, w); } // hold the open edges in place
  const err = (a, b) => { const q = Q, i = a * 10, j = b * 10, x = pos[b * 3], y = pos[b * 3 + 1], z = pos[b * 3 + 2], s = (k) => q[i + k] + q[j + k]; return (s(0) * x * x + 2 * s(1) * x * y + 2 * s(2) * x * z + 2 * s(3) * x + s(4) * y * y + 2 * s(5) * y * z + 2 * s(6) * y + s(7) * z * z + 2 * s(8) * z + s(9)) * keep(a) + 1e-9 * ((pos[a * 3] - x) ** 2 + (pos[a * 3 + 1] - y) ** 2 + (pos[a * 3 + 2] - z) ** 2); };
  const heap = [], ver = new Int32Array(n), up = (i) => { while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } }, push = (h) => { heap.push(h); up(heap.length - 1); }, pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[i], heap[c]] = [heap[c], heap[i]]; i = c; } } return t; };
  const ring = (v) => { const s = new Set(); for (const t of VT[v]) for (const w of T[t]) if (w !== v) s.add(w); return s; }, share = (a, b) => [...VT[a]].filter((t) => VT[b].has(t)), rim = (v) => { for (const w of ring(v)) if (share(v, w).length === 1) return true; return false; }, offer = (a) => { for (const b of ring(a)) { push([err(a, b), a, b, ver[a], ver[b]]); } };
  for (let v = 0; v < n; v++) if (VT[v].size) offer(v);
  while (live > count && heap.length) {
    const [, a, b, va, vb] = pop(); if (ver[a] !== va || ver[b] !== vb || !VT[a].size || !VT[b].size) continue; const sh = share(a, b); if (!sh.length || sh.length > 2) continue; const ra = ring(a), rb = ring(b); let com = 0; for (const v of ra) if (rb.has(v)) com++; if (com !== sh.length) continue; if (rim(a) && sh.length !== 1) continue;
    let bad = false; for (const t of VT[a]) { if (sh.includes(t)) continue; const p = plane(T[t]), q = plane(T[t].map((v) => (v === a ? b : v))); if (p[0] * q[0] + p[1] * q[1] + p[2] * q[2] < 0.35) { bad = true; break; } } if (bad) continue;
    for (const t of sh) { for (const v of T[t]) VT[v].delete(t); T[t] = null; live--; } for (const t of VT[a]) { T[t] = T[t].map((v) => (v === a ? b : v)); VT[b].add(t); } VT[a].clear(); for (let k = 0; k < 10; k++) Q[b * 10 + k] += Q[a * 10 + k]; ver[a]++; ver[b]++; offer(b); for (const v of ring(b)) push([err(v, b), v, b, ver[v], ver[b]]);
  }
  return T.filter(Boolean).flat();
}
export function relax(values, near, k, rounds, size = 1, hold = null) { // smooths values over the mesh
  let v = Float32Array.from(values), w = new Float32Array(v.length); for (let r = 0; r < rounds; r++) { for (let i = 0; i < near.length; i++) { const n = near[i], h = hold ? k * (1 - hold[i]) : k; for (let c = 0; c < size; c++) { let s = 0; for (const j of n) s += v[j * size + c]; w[i * size + c] = v[i * size + c] + h * (s / (n.length || 1) - v[i * size + c]); } } [v, w] = [w, v]; } return v;
}
// The open edges of a mesh, as rings of points in order.
export function rims(idx) {
  const next = new Map(); for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) { const a = idx[t + k], b = idx[t + (k + 1) % 3]; next.set(a * KEY + b, 1); } const go = new Map(); for (const k of next.keys()) { const [a, b] = ends(k); if (!next.has(b * KEY + a)) go.set(a, b); }
  const out = []; while (go.size) { const [s] = go.keys(), r = [s]; let c = go.get(s); go.delete(s); while (c !== s && go.has(c)) { r.push(c); const d = go.get(c); go.delete(c); c = d; } out.push(r); } return out.sort((a, b) => b.length - a.length);
}
