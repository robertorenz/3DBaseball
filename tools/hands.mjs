// Bends the fingers. Each finger curls about its own knuckles toward the palm;
// the thumb is turned by hand, in the left hand's frame (x: thumb side, y: fingers, z: back of the hand).
import { BODY } from './person.mjs';
const D = Math.PI / 180, sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
const turn = (axis, deg) => { const [x, y, z] = unit(axis), c = Math.cos(deg * D), s = Math.sin(deg * D), t = 1 - c; return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c]; };
const mm = (a, b) => { const o = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]); return o; }, mv = (m, v) => [0, 3, 6].map((r) => m[r] * v[0] + m[r + 1] * v[1] + m[r + 2] * v[2]);
const about = (R, c) => { const q = mv(R, c); return { R, t: sub(c, q) }; }, then = (a, b) => ({ R: mm(a.R, b.R), t: mv(a.R, b.t).map((v, i) => v + a.t[i]) }); // a after b

// curl: { index, middle, ring, pinky: [knuckle, middle joint, tip], spread }, thumb: three [axis, degrees] turns
export const HOLD = {
  loose: { index: [16, 22, 12], middle: [22, 28, 16], ring: [26, 32, 18], pinky: [28, 34, 18], thumb: [[[0, 0, 1], 0], [[0, 0, 1], 0], [[1, 0, 0], 0]] },
  bat: { index: [54, 78, 50], middle: [58, 82, 52], ring: [62, 82, 52], pinky: [66, 78, 50], thumb: [[[0.1, 1, 0.15], 58], [[0, 0.2, 1], 40], [[0, 0.2, 1], 42]] },
  ball: { index: [30, 34, 22], middle: [30, 36, 22], ring: [62, 70, 40], pinky: [70, 76, 40], thumb: [[[0, 1, 0.1], 62], [[0, 0, 1], 12], [[0, 0, 1], 30]] },
  open: { index: [6, 10, 6], middle: [8, 12, 6], ring: [10, 14, 8], pinky: [12, 16, 8], thumb: [[[0, 0, 1], 0], [[0, 0, 1], 0], [[0, 0, 1], 0]] },
};
export function curl(human, p, holds) { // holds: { R, L } from HOLD
  const pos = p.pos.slice(0, BODY * 3), J = p.J, acc = new Map();
  for (const [e, S] of [['_l', 'L'], ['_r', 'R']]) {
    const h = holds[S], m = S === 'L' ? 1 : -1, x = [p.j.thumb[0] * m, p.j.thumb[1], p.j.thumb[2]], w = p.j.fingers.map((v, i) => (v - p.j.wrist[i]) * (i ? 1 : m)), y = unit(w.map((v, i) => v - x[i] * dot(w, x))), palm = m > 0 ? cross(y, x) : cross(x, y), z = cross(x, y), F = (v) => [0, 1, 2].map((i) => x[i] * v[0] + y[i] * v[1] + z[i] * v[2]);
    const T = {};
    for (const f of ['index', 'middle', 'ring', 'pinky']) { let up = null; ['01', '02', '03'].forEach((n, i) => { const b = J[`${f}_${n}${e}`], d = unit(sub(b.tail, b.head)), a = about(turn(cross(d, palm), h[f][i]), b.head); up = up ? then(up, a) : a; T[`${f}_${n}${e}`] = up; }); }
    { let up = null; ['01', '02', '03'].forEach((n, i) => { const b = J[`thumb_${n}${e}`], [ax, deg] = h.thumb[i], v = F([ax[0] * m, ax[1] * m, ax[2]]) /* mirrored for the right hand */, a = about(turn(v, deg), b.head); up = up ? then(up, a) : a; T[`thumb_${n}${e}`] = up; }); }
    for (const b in T) for (const [v, w] of human.weights[b]) { if (v >= BODY) continue; if (!acc.has(v)) acc.set(v, [0, 0, 0, 0]); const a = acc.get(v), q = [p.pos[v * 3], p.pos[v * 3 + 1], p.pos[v * 3 + 2]], r = mv(T[b].R, q); for (let k = 0; k < 3; k++) a[k] += w * (r[k] + T[b].t[k]); a[3] += w; }
  }
  for (const [v, a] of acc) { const w = Math.min(1, a[3]); for (let k = 0; k < 3; k++) pos[v * 3 + k] = p.pos[v * 3 + k] * (1 - w) + (a[k] / a[3]) * w; }
  return pos;
}
