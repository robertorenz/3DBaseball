// One body, ready to pose: MakeHuman's shape measured in feet at the standard
// height, its joints in the form src/rig.js wants, and skin weights for our bones.
import './three.mjs';
const { B, Rig, TALL } = await import('../src/rig.js');
export const FT = TALL / 12, SOLE = 0.075; // shoes lift the body this much
export const BODY = 13380; // vertices of the body itself; the rest is helpers
const sub = (a, b) => a.map((v, i) => v - b[i]), add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0), len = (a) => Math.hypot(...a), unit = (a) => { const l = len(a) || 1; return a.map((v) => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const step = (a, b, v) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); };

export function person(human, recipe) {
  const P = human.shape(recipe); let lo = 1e9, hi = -1e9; for (let i = 0; i < BODY; i++) { lo = Math.min(lo, P[i * 3 + 1]); hi = Math.max(hi, P[i * 3 + 1]); }
  const k = FT / (hi - lo), J = human.joints(P), pos = new Float32Array(P.length); for (let i = 0; i < P.length; i += 3) { pos[i] = P[i] * k; pos[i + 1] = (P[i + 1] - lo) * k + SOLE; pos[i + 2] = P[i + 2] * k; }
  const at = (v) => [v[0] * k, (v[1] - lo) * k + SOLE, v[2] * k];
  const pair = (n) => { const a = at(J[n + '_l'].head), b = at(J[n + '_r'].head); return [(a[0] - b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]; }, mid = (n) => { const a = at(J[n].head); return [0, a[1], a[2]]; };
  const j = { spine: mid('spine_01'), waist: mid('spine_02'), chest: mid('spine_03'), neck: mid('neck_01'), head: mid('head'), clav: pair('clavicle'), shoulder: pair('upperarm'), elbow: pair('lowerarm'), wrist: pair('hand'), hip: pair('thigh'), knee: pair('calf'), ankle: pair('foot'), ball: pair('ball') };
  j.pelvis = [0, j.hip[1], j.hip[2]]; const mcp = pair('middle_01'), x = unit(sub(pair('index_01'), pair('pinky_01'))), w = sub(mcp, j.wrist), y = unit(add(w, x, -dot(w, x))), palm = cross(y, x); // x runs along the knuckles, where a bat lies
  j.fingers = mcp; j.thumb = x; j.grip = add(add(j.wrist, y, dot(w, y) * 0.94), palm, 0.078);
  return { pos, j, rig: new Rig(j), J: Object.fromEntries(Object.entries(J).map(([n, b]) => [n, { head: at(b.head), tail: at(b.tail) }])), scale: k };
}

// Up to four of our bones for every vertex, from MakeHuman's weights.
export function weigh(human, p) {
  const W = Array.from({ length: BODY }, () => ({})); for (const b in human.weights) for (const [v, w] of human.weights[b]) if (v < BODY) W[v][b] = w;
  const out = { index: new Uint8Array(BODY * 4), weight: new Float32Array(BODY * 4) }, along = (q, a, b) => { const d = sub(b, a); return dot(sub(q, a), d) / dot(d, d); };
  for (let i = 0; i < BODY; i++) {
    const q = [p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2]], w = {}, g = (n) => W[i][n] || 0, put = (n, v) => { if (v > 0) w[B[n]] = (w[B[n]] || 0) + v; };
    put('pelvis', g('Root')); put('waist', g('spine_02')); put('neck', g('neck_01')); put('head', g('head')); let pel = g('pelvis'), sp = g('spine_01'), chest = g('spine_03');
    for (const [e, S, m] of [['_l', 'L', 1], ['_r', 'R', -1]]) {
      const f = (n) => [j(n)[0] * m, j(n)[1], j(n)[2]], j = (n) => p.j[n]; let clav = g('clavicle' + e), up = g('upperarm' + e), fo = g('lowerarm' + e), th = g('thigh' + e), ca = g('calf' + e), ft = g('foot' + e); const hand = Object.keys(W[i]).filter((n) => n.endsWith(e) && /^(hand|index|middle|ring|pinky|thumb)/.test(n)).reduce((s, n) => s + W[i][n], 0);
      const cuff = Math.min(up, clav + chest); if (cuff) { const c = Math.min(clav, cuff); clav -= c; chest -= cuff - c; up -= cuff; put('cuff' + S, 2 * cuff); }
      const el = Math.min(up, fo); up -= el; fo -= el; put('elbow' + S, 2 * el);
      const hip = Math.min(pel + sp, th); if (hip) { const c = Math.min(pel, hip); pel -= c; sp -= hip - c; th -= hip; put('hip' + S, 2 * hip); }
      const kn = Math.min(th, ca); th -= kn; ca -= kn; put('knee' + S, 2 * kn); put('clav' + S, clav); put('thigh' + S, th); put('shin' + S, ca); put('foot' + S, ft); put('toe' + S, g('ball' + e));
      if (up) { const a = 2 * step(0.1, 0.8, along(q, f('shoulder'), f('elbow'))); put('delt' + S, up * Math.max(0, 1 - a)); put('arm' + S, up * (1 - Math.abs(a - 1))); put('upper' + S, up * Math.max(0, a - 1)); }
      if (fo) { const a = 2 * Math.max(0, Math.min(1, (along(q, f('elbow'), f('wrist')) - 0.12) / 0.82)); put('fore' + S, fo * Math.max(0, 1 - a)); put('turn' + S, fo * (1 - Math.abs(a - 1))); put('wrist' + S, fo * Math.max(0, a - 1)); }
      put('hand' + S, hand);
    }
    put('pelvis', pel); put('spine', sp); put('chest', chest);
    const top = Object.entries(w).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((s, x) => s + x[1], 0) || 1; top.forEach(([b, v], n) => { out.index[i * 4 + n] = +b; out.weight[i * 4 + n] = v / sum; });
  }
  return out;
}

// Moves points with the skeleton, as the graphics card will.
export function matrices(rig) { // 3x4 for every bone
  const M = new Float32Array(rig.p.length * 12); rig.p.forEach((p, i) => { const m = mat.compose(p, rig.q[i], one).multiply(rig.inverse[i]).elements; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) M[i * 12 + r * 4 + c] = m[c * 4 + r]; }); return M;
}
const T = await import('three'), mat = new T.Matrix4(), one = new T.Vector3(1, 1, 1);
export function skin(pos, W, M, out = new Float32Array(pos.length), turnOnly = false) {
  for (let i = 0; i < pos.length / 3; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; let a = 0, b = 0, c = 0;
    for (let n = 0; n < 4; n++) { const w = W.weight[i * 4 + n]; if (!w) continue; const m = W.index[i * 4 + n] * 12, t = turnOnly ? 0 : 1; a += w * (M[m] * x + M[m + 1] * y + M[m + 2] * z + M[m + 3] * t); b += w * (M[m + 4] * x + M[m + 5] * y + M[m + 6] * z + M[m + 7] * t); c += w * (M[m + 8] * x + M[m + 9] * y + M[m + 10] * z + M[m + 11] * t); }
    out[i * 3] = a; out[i * 3 + 1] = b; out[i * 3 + 2] = c;
  }
  return out;
}
