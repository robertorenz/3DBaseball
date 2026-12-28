// Cuts clothes around a body: a loose skin a little way out from it, trimmed at
// the neck, sleeves, belt and legs, in even triangles ready to be draped.
import { Tree } from './tree.mjs';
import { Field } from './field.mjs';
import { clip, largest, normals, remesh, rims } from './mesh.mjs';
const step = (a, b, v) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); }, mix = (a, b, k) => a + (b - a) * k;
export const CLOTH = 0.047; // side of a triangle, feet
export const BELT = (z) => 3.29 - z * 0.13; // height of the belt, a little lower in front
export const SLEEVE = 0.62; // how far down the upper arm the sleeves reach (also in src/body.js)
export const COLLAR = (x, z, neck) => neck[1] + 0.095 - (z - neck[2] + 0.2) * 0.5 - 0.12 * Math.exp(-((x / 0.085) ** 2)) * step(0, 0.2, z); // height of the neckline: round, with a dip at the top button (src/body.js draws the band along it)

export function solidBody(pos, idx) { const nor = normals(pos, idx), tree = new Tree(pos, idx); return { pos, idx, nor, tree, field: (box, h) => Field.solid(tree, box, h, nor) }; }
const gradient = (g, q, e = 0.012) => [g(q[0] + e, q[1], q[2]) - g(q[0] - e, q[1], q[2]), g(q[0], q[1] + e, q[2]) - g(q[0], q[1] - e, q[2]), g(q[0], q[1], q[2] + e) - g(q[0], q[1], q[2] - e)].map((v) => v / (2 * e));
const onto = (g, q, n = 3, most = 0.03) => { for (let i = 0; i < n; i++) { const d = g(...q), G = gradient(g, q), l = G[0] ** 2 + G[1] ** 2 + G[2] ** 2 || 1, k = Math.max(-most, Math.min(most, d / Math.sqrt(l))) / Math.sqrt(l); q = q.map((v, j) => v - G[j] * k); } return q; };
export function cut(hull, edge, box, L) { // hull(x,y,z) = 0 is the cloth, edge < 0 the part to keep
  const both = (q) => { for (let i = 0; i < 6; i++) { // onto the cloth and the cut at once
    const h = hull(...q), e = edge(...q), H = gradient(hull, q), E = gradient(edge, q), dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2], a = dot(H, H), b = dot(H, E), c = dot(E, E), det = a * c - b * b + 0.02 * a * c, l = (c * h - b * e) / det, m = (a * e - b * h) / det, d = H.map((v, k) => v * l + E[k] * m), k = Math.min(1, 0.025 / (Math.hypot(...d) || 1)); q = q.map((v, j) => v - d[j] * k); } return q; };
  const raw = largest(clip(largest(Field.from(hull, box, 0.026).surface()), edge));
  const m = remesh(raw, L, { project: (q) => onto(hull, q, 2), rim: both, rounds: 9 }); return { pos: Float64Array.from(m.pos), idx: m.idx, rims: rims(m.idx) };
}

// Where a point is on the arm or leg nearest to it: distance along, 0..1 for each part.
export function limbs(j) {
  const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0), seg = (a, b) => { const d = sub(b, a), l = Math.hypot(...d), u = d.map((v) => v / l); return (q) => { const e = sub(q, a), t = dot(e, u); return [t, Math.hypot(...e.map((v, i) => v - u[i] * t)), l]; }; };
  const arm = seg(j.shoulder, j.elbow), thigh = seg(j.hip, j.knee), shin = seg(j.knee, j.ankle);
  return { arm: (x, y, z) => arm([Math.abs(x), y, z]), leg: (x, y, z) => { const a = thigh([Math.abs(x), y, z]), b = shin([Math.abs(x), y, z]); return b[0] > 0 ? [a[2] + b[0], b[1], a[2] + b[2]] : [a[0], a[1], a[2] + b[2]]; } };
}
export function jersey(solid, j) {
  const box = [-1.42, 2.95, -0.78, 1.42, 5.2, 0.62], near = solid.field(box, 0.026).blur(0.045), L = limbs(j), up = Math.hypot(...j.elbow.map((v, i) => v - j.shoulder[i])), hem = up * SLEEVE;
  const hull = (x, y, z) => { const [t, r] = L.arm(x, y, z), sleeve = step(-0.02, 0.3, t) * step(0.62, 0.34, r) * step(0.5, 0.72, Math.abs(x)), body = mix(mix(0.112, 0.05, step(3.75, 4.5, y)), 0.02, y > 4.3 && Math.abs(x) < 0.6 ? step(-0.26, -0.02, y - COLLAR(x, z, j.neck)) : 0) * mix(1, 0.34, step(3.52, 3.3, y)) + 0.012 * step(0, 0.3, -z) * step(4.4, 3.9, y); return near.at(x, y, z) - mix(body, mix(0.055, 0.118, step(0.1, 0.66, t)), sleeve); };
  const edge = (x, y, z) => { const [t, r] = L.arm(x, y, z); // r: a wide waist is not a sleeve
    return Math.max(y > 4.2 && Math.abs(x) < 0.5 ? y - COLLAR(x, z, j.neck) : -1, Math.abs(x) > 0.62 && r < 0.55 ? t - hem : -1, BELT(z) - y); };
  return cut(hull, edge, box, CLOTH);
}
export function pants(solid, j, high) {
  const box = [-0.98, 0.02, -0.72, 0.98, 3.55, 0.62], near = solid.field(box, 0.026).blur(0.04), L = limbs(j), knee = Math.hypot(...j.knee.map((v, i) => v - j.hip[i])), end = high ? knee + 0.5 : knee + 1.33;
  const hull = (x, y, z) => { const [t] = L.leg(x, y, z), seat = mix(0.018, 0.045, step(3.24, 2.95, y)), thigh = mix(seat, 0.078, step(0.25, 0.9, t)) * mix(0.3, 1, step(0.02, 0.16, Math.abs(x))), shin = high ? mix(0.085, 0.03, step(knee + 0.22, knee + 0.5, t)) : mix(0.09, 0.128, step(knee + 0.1, knee + 1.1, t)); return near.at(x, y, z) - mix(thigh, shin, step(knee - 0.25, knee + 0.2, t)); };
  const edge = (x, y, z) => { const [t] = L.leg(x, y, z); return Math.max(y - BELT(z) + 0.01, y < 2.2 ? t - end - (high ? 0 : z * 0.06) : -1); };
  return cut(hull, edge, box, CLOTH);
}
// A leather belt around the waist, over shirt and pants alike.
export function belt(solid) {
  const near = solid.field([-0.95, 2.95, -0.75, 0.95, 3.65, 0.7], 0.026).blur(0.05), N = 72, S = [[0.012, -0.068], [0.04, -0.066], [0.046, -0.05], [0.046, 0.05], [0.04, 0.066], [0.012, 0.068]], pos = [], idx = [], c = [0, -0.03];
  for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2, d = [Math.sin(a), Math.cos(a)]; for (const [out, up] of S) { let r = 0.2; for (; r < 1.4; r += 0.004) if (near.at(c[0] + d[0] * r, BELT(c[1] + d[1] * r), c[1] + d[1] * r) > 0.016) break; const x = c[0] + d[0] * (r + out - 0.012), z = c[1] + d[1] * (r + out - 0.012); pos.push(x, BELT(z) + up, z); } }
  const K = S.length; for (let i = 0; i < N; i++) for (let k = 0; k < K - 1; k++) { const a = i * K + k, b = ((i + 1) % N) * K + k; idx.push(a, b, b + 1, a, b + 1, a + 1); } return { pos: Float64Array.from(pos), idx, rims: [] };
}
