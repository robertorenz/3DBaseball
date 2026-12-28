// Dresses a body: ties the clothes to its bones, then lets them fall into place
// in any pose the game uses.
import { Cloth } from './cloth.mjs';
import { limbs, BELT } from './garment.mjs';
import { neighbors, normals, relax } from './mesh.mjs';
import { matrices, skin, BODY } from './person.mjs';
const { B, BONES, SIZE, SLOT, pose } = await import('../src/rig.js');
const step = (a, b, v) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); };

// Weights for points near a body: those of the nearest skin, evened out.
export function bind(pos, idx, solid, W, { rounds = 24, only } = {}) {
  const n = pos.length / 3, K = BONES.length, all = new Float32Array(n * K), hit = {}; for (let i = 0; i < n; i++) { solid.tree.near(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], Infinity, hit); [hit.u, hit.v, hit.w].forEach((u, c) => { const v = solid.idx[hit.t * 3 + c] * 4; for (let k = 0; k < 4; k++) all[i * K + W.index[v + k]] += u * W.weight[v + k]; }); if (only) only(all.subarray(i * K, i * K + K), pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); }
  const hold = Float32Array.from({ length: n }, (_, i) => 1 - step(0.05, 0.2, Math.abs(pos[i * 3 + 1] - BELT(pos[i * 3 + 2])))); // shirt and pants must move alike at the belt
  return top4(relax(all, neighbors(n, idx), 0.6, rounds, K, hold), n);
}
export function top4(all, n) {
  const K = BONES.length, out = { index: new Uint8Array(n * 4), weight: new Float32Array(n * 4) }; for (let i = 0; i < n; i++) { const l = []; for (let k = 0; k < K; k++) if (all[i * K + k] > 0.004) l.push([all[i * K + k], k]); l.sort((a, b) => b[0] - a[0]); const t = l.slice(0, 4), s = t.reduce((a, b) => a + b[0], 0) || 1; t.forEach(([w, k], c) => { out.index[i * 4 + c] = k; out.weight[i * 4 + c] = w / s; }); } return out;
}
// The pose the body was sculpted in, as numbers the solver understands.
export function sculpted(rig, flat) {
  const c = pose({}), set = (n, v) => c.set([].concat(v), SLOT[n][0]), [R, L] = rig.side, pole = (a, b, d) => { const u = d.clone().sub(a).normalize(), e = b.clone().sub(a); return e.addScaledVector(u, -e.dot(u)).normalize(); }, C = rig.j;
  set('hip', C.pelvis); set('lean', 0); set('tilt', 0); set('head', [0, 0]); set('hr', R.grip.toArray()); set('hl', L.grip.toArray()); set('fr', [R.ankle.x, R.ankle.y - flat, R.ankle.z]); set('fl', [L.ankle.x, L.ankle.y - flat, L.ankle.z]); set('feet', [0, 0]); set('pitch', [0, 0]); set('er', pole(R.shoulder, R.elbow, R.wrist).toArray()); set('el', pole(L.shoulder, L.elbow, L.wrist).toArray()); const k = [R, L].map((o) => { const p = pole(o.hip, o.knee, o.ankle); return Math.atan2(p.x, p.z); }); set('knees', k); set('roll', [0.9, 0.9]); return c;
}
// What each garment lies on. Not the forearm for a shirt: in a bent elbow it would crush the sleeve.
const PARTS = { loose: /^(pelvis|spine|waist|chest|neck|clav|cuff|delt|arm|upper|elbow|hip|thigh)/, shirt: /^(pelvis|spine|waist|chest|neck|clav|cuff|delt|arm|upper|elbow|hip)/, pants: /^(pelvis|spine|waist|hip|thigh|knee|shin|foot|toe)/ };
// piece: { pos, idx, rims }, kind 'shirt' or 'pants', to: { c: pose, o: options }. loose: a shirt worn over the pants. Returns the draped points.
export function drape(p, body, idx, W, piece, Wp, kind, to, opt = {}) {
  const flat = p.j.ankle[1] - 0.22, c0 = sculpted(p.rig, flat), use = []; for (let i = 0; i < BODY; i++) { let s = 0; for (let k = 0; k < 4; k++) if (PARTS[opt.loose ? 'loose' : kind].test(BONES[W.index[i * 4 + k]])) s += W.weight[i * 4 + k]; if (s > 0.5) use.push(i); }
  const L = limbs(p.j), pull = new Float32Array(piece.pos.length / 3), free = kind === 'shirt' ? 0.012 : 0.02; for (let i = 0; i < pull.length; i++) { const y = piece.pos[i * 3 + 1], z = piece.pos[i * 3 + 2]; pull[i] = kind === 'shirt' ? Math.max(free, 0.35 * step(4.72, 4.95, y)) : free; if (opt.loose) continue; const w = Math.abs(y - BELT(z)); pull[i] = w < 0.07 ? 1 : Math.max(pull[i], 0.6 * step(0.12, 0.07, w)); }
  if (kind === 'shirt') for (const r of piece.rims) if (piece.pos[r[0] * 3 + 1] > 4.2 && Math.abs(piece.pos[r[0] * 3]) < 0.4) for (const i of r) pull[i] = 0.5; // collar
  if (kind === 'pants' && opt.high) for (const r of piece.rims.slice(1)) for (const i of r) pull[i] = 1; // tucked in below the knee
  const long = opt.long || ((a, b) => { const d = Math.abs(piece.pos[a * 3 + 1] - piece.pos[b * 3 + 1]), l = Math.hypot(piece.pos[a * 3] - piece.pos[b * 3], d, piece.pos[a * 3 + 2] - piece.pos[b * 3 + 2]) || 1, k = (d / l) ** 2, y = piece.pos[a * 3 + 1], [t] = L.arm(piece.pos[a * 3], y, piece.pos[a * 3 + 2]); return kind === 'shirt' ? 1 + (Math.abs(piece.pos[a * 3]) > 0.62 && t > 0 ? 0.015 : k * 0.07 * step(4.3, 3.8, y)) : 1 + k * (y > 1.9 ? 0.012 : opt.high ? 0.09 : 0.055); });
  const thick = Float64Array.from(use, (v) => (kind === 'shirt' ? 0.012 + 0.04 * step(BELT(body[v * 3 + 2]) + 0.02, BELT(body[v * 3 + 2]) - 0.08, body[v * 3 + 1]) : 0.012)); // the shirt also has to clear the pants
  const cloth = new Cloth({ thick, hems: piece.rims, rest: piece.pos, idx: piece.idx, pull, long, bend: kind === 'shirt' ? 3e-5 : 1.6e-5, friction: 0.45, ...opt.cloth }), c = new Float32Array(SIZE), full = new Float32Array(BODY * 3), nor = new Float32Array(BODY * 3), rest = Float32Array.from(piece.pos);
  const now = (t) => { const k = t * t * (3 - 2 * t); for (let i = 0; i < SIZE; i++) c[i] = c0[i] + (to.c[i] - c0[i]) * k; p.rig.solve(c, { flat, ...to.o, bat: k > 0.5 && to.o?.bat }); const M = matrices(p.rig); skin(body, W, M, full); normals(full, idx, nor); const pos = new Float32Array(use.length * 3), n2 = new Float32Array(use.length * 3); use.forEach((v, i) => { for (let a = 0; a < 3; a++) { pos[i * 3 + a] = full[v * 3 + a]; n2[i * 3 + a] = nor[v * 3 + a]; } }); return { pos, nor: n2, goal: skin(rest, Wp, M), M }; };
  const rim = new Float32Array(rest.length / 3); for (const r of piece.rims) for (const i of r) rim[i] = 1; const x = relax(cloth.run(now, opt.run), neighbors(rest.length / 3, piece.idx), 0.45, 2, 3, rim); return { // evens out creases as small as the triangles
    x, body: skin(body, W, now(1).M), M: now(1).M };
}
export { B, pose };
