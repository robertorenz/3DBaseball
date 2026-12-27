// The players' bodies. Each part is sculpted once, at a standard size, and then
// fitted to the build of the player who wears it: height, shoulders, belly,
// arms, legs, face. Uniform details (numbers, stripes, belts, seams) are drawn
// by the material, using where each point sits on the standard body.
// Units are feet; the standard body is 5 ft 8 1/2 in. +z is forward.
import * as THREE from 'three';
import { block, cut, egg, join, mix, rod, sculpt, smooth } from './sculpt.js';

const TALL = 68.6, AX = 0.469, AY = 0.883; // the arms hang out and down along (AX, -AY)
export const UPPER = 1.0, FORE = 0.98, THIGH = 1.5, SHIN = 1.5;
const SX = 0.565, SY = 4.53, HX = 0.25, HY = 3.0; // shoulder and hip joints
const LD = (() => { const l = Math.hypot(0.17, 2.98); return [0.17 / l, -2.98 / l]; })(); // legs stand slightly apart

// What each triangle is made of. Up to 11 it is a plain color from the kit; the
// rest have details drawn by the material below.
const M = { plain: 0, skin: 1, hair: 2, main: 3, trim: 4, jersey: 5, pants: 6, leather: 7, shoe: 8, hand: 9, dark: 10, bill: 11, top: 20, legs: 21, cap: 22, face: 23, boot: 24, helmet: 25, gear: 26 };

// ---- Skeleton --------------------------------------------------------------
export const BONES = ['pelvis', 'spine', 'chest', 'neck'];
for (const s of ['R', 'L']) for (const b of ['delt', 'half', 'upper', 'elbow', 'fore', 'hand', 'hip', 'thigh', 'knee', 'shin', 'foot']) BONES.push(b + s);
export const B = Object.fromEntries(BONES.map((n, i) => [n, i]));
const I3 = new THREE.Matrix4();
const frame = (y, z) => { const Y = new THREE.Vector3(...y), Z = new THREE.Vector3(...z); return new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(Y, Z), Y, Z); };
const ARM = { R: frame([-AX, -AY, 0], [0, 0, -1]), L: frame([AX, -AY, 0], [0, 0, -1]) }, LEG = { R: frame([-LD[0], LD[1], 0], [0, 0, 1]), L: frame([LD[0], LD[1], 0], [0, 0, 1]) };
export const restArm = (s) => new THREE.Quaternion().setFromRotationMatrix(ARM[s]), restLeg = (s) => new THREE.Quaternion().setFromRotationMatrix(LEG[s]);
function rest(b) { // where every bone sits before the player moves
  const at = {}, put = (n, x, y, z, f = I3) => (at[n] = f.clone().setPosition(x, y, z));
  put('pelvis', 0, 3.08, 0); put('spine', 0, 3.2, 0); put('chest', 0, 3.2, 0); put('neck', 0, 4.94, 0.05);
  for (const s of ['R', 'L']) {
    const g = s === 'L' ? 1 : -1, x = g * SX * b.shoulder, h = g * HX * b.hip, arm = (n, t) => put(n + s, x + g * AX * t, SY - AY * t, 0, ARM[s]), leg = (n, t, f = LEG[s]) => put(n + s, h + g * LD[0] * t, HY + LD[1] * t, 0, f);
    arm('delt', 0); arm('half', 0); arm('upper', 0); arm('elbow', UPPER); arm('fore', UPPER); arm('hand', UPPER + FORE);
    leg('hip', 0); leg('thigh', 0); leg('knee', THIGH); leg('shin', THIGH); leg('foot', THIGH + SHIN, I3);
  }
  return at;
}

// ---- Build -----------------------------------------------------------------
// Turns height, weight and softness (0 = all muscle) into body proportions.
export function proportions({ ht = 73, wt = 200, soft = 0.2 } = {}) {
  const m = ((wt * 703) / (ht * ht) / 25.4 - 1) * 1.05, k = ht / TALL, fat = Math.max(0, soft);
  return { k, shoulder: 1 + m * (0.62 - fat * 0.2) + 0.015, chest: 1 + m * 0.85, waist: 1 + m * (0.55 + fat * 0.75) - 0.015, hip: 1 + m * 0.8, belly: Math.max(0, fat * 0.75 + m * 0.9 - 0.22), arm: 1 + m * (1.35 - fat * 0.35), leg: 1 + m * 1.05, neck: 1 + m * 0.85, head: mix(1, 1 / k, 0.55) * (1 + m * 0.2) };
}
const curve = (y, p) => { let i = 0; while (i < p.length - 2 && y > p[i + 1][0]) i++; return mix(p[i][1], p[i + 1][1], smooth(p[i][0], p[i + 1][0], y)); };
// How much a point belongs to an arm or a leg, and how far along it is.
function region(x, y) {
  const ax = Math.abs(x), dx = ax - SX, dy = y - SY, t = dx * AX - dy * AY, out = dx * AY + dy * AX, u = (ax - HX) * LD[0] + (y - HY) * LD[1];
  const arm = y > 2.6 && t > -0.22 ? smooth(-0.2, 0.2, t) * smooth(-0.31, -0.215, out) : 0;
  return { arm, leg: y < 3.05 && ax < 0.8 && !arm ? (1 - smooth(2.5, 3.05, y)) * mix(smooth(-0.02, 0.13, ax), 1, 1 - smooth(2.25, 2.6, y)) : 0, t, out, u };
}
function fitter(b) { // moves a point of the standard body to where it is on this build
  const wide = [[3.05, b.hip], [3.5, b.waist], [4.1, b.chest], [4.55, b.shoulder], [4.86, b.neck], [5.2, b.neck]], deep = [[3.05, b.hip], [3.5, mix(1, b.waist, 1.1)], [4.2, mix(1, b.chest, 1.15)], [4.55, mix(1, b.chest, 0.9)], [4.86, b.neck]];
  return (x, y, z, o) => {
    const r = region(x, y), s = x < 0 ? -1 : 1, body = 1 - Math.max(r.arm, r.leg), dip = (y - 3.56) / (y > 3.56 ? 0.42 : 0.27), sag = b.belly * Math.exp(-dip * dip);
    let X = x * (curve(y, wide) + sag * 0.16), Y = y, Z = z * (curve(y, deep) + sag * 0.1) + sag * 0.42 * smooth(-0.12, 0.26, z);
    if (body < 1) {
      let ax, ay, k;
      if (r.arm) { k = mix(mix(b.shoulder, b.arm, smooth(-0.1, 0.45, r.t)), mix(1, b.arm, 0.45), smooth(1.15, 1.8, r.t)); ax = SX * b.shoulder + AX * r.t + AY * r.out * k; ay = SY - AY * r.t + AX * r.out * k; }
      else { const px = Math.abs(x) - HX - LD[0] * r.u, py = y - HY - LD[1] * r.u; k = mix(b.leg, mix(1, b.leg, 0.5), smooth(1.7, 2.8, r.u)); ax = HX * b.hip + LD[0] * r.u + px * k; ay = HY + LD[1] * r.u + py * k; }
      X = X * body + s * ax * (1 - body); Y = Y * body + ay * (1 - body); Z = Z * body + z * k * (1 - body);
    }
    o[0] = X; o[1] = Y; o[2] = Z;
  };
}
// Which bones pull on a point, and how hard (up to four).
function weights(x, y) {
  const r = region(x, y), s = x < 0 ? 'R' : 'L', w = {}, add = (n, v) => { if (v > 0.002) w[n] = (w[n] || 0) + v; };
  const chain = (v, t, cur, list) => { for (const [a, b, n] of list) { const k = smooth(a, b, t); if (k < 1) { add(n, v * k); v *= 1 - k; break; } cur = n; } add(cur, v); };
  if (r.arm) chain(r.arm, r.t, 'delt' + s, [[0.3, 0.52, 'half' + s], [0.54, 0.76, 'upper' + s], [0.85, 1, 'elbow' + s], [1, 1.15, 'fore' + s]]);
  if (r.leg) { const g = Math.min(1, r.leg * 2 - 1); if (r.leg <= 0.5) { add('pelvis', 1 - r.leg * 2); add('hip' + s, r.leg * 2); } else if (r.u < 1.2) { add('hip' + s, 1 - g); add('thigh' + s, g); } else chain(1, r.u, 'thigh' + s, [[1.26, 1.5, 'knee' + s], [1.5, 1.74, 'shin' + s]]); }
  const left = 1 - r.arm; if (!r.leg && left > 0) chain(left, y, 'pelvis', [[3.22, 3.5, 'spine'], [3.5, 3.9, 'chest'], [4.76, 5, 'neck']]);
  const l = Object.entries(w).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = l.reduce((q, e) => q + e[1], 0);
  return l.map(([n, v]) => [B[n], v / sum]);
}

// ---- Shapes ----------------------------------------------------------------
const armAt = (ax, y) => [(ax - SX) * AX - (y - SY) * AY, (ax - SX) * AY + (y - SY) * AX]; // along the arm, across it
const legAt = (ax, y) => [(ax - HX) * LD[0] + (y - HY) * LD[1], (ax - HX) * -LD[1] + (y - HY) * LD[0]];

function jersey(x, y, z) {
  x = Math.abs(x);
  let d = egg(x, y, z, 0, 4.02, -0.03, 0.485, 0.7, 0.315);
  d = join(d, egg(x, y, z, 0.2, 4.26, 0.125, 0.24, 0.21, 0.155), 0.12);
  d = join(d, egg(x, y, z, 0.24, 4.28, -0.14, 0.25, 0.34, 0.165), 0.16);
  d = join(d, egg(x, y, z, 0, 3.3, 0.0, 0.462, 0.8, 0.322), 0.15);
  d = join(d, rod(x, y, z, 0.47, 4.57, -0.03, 0.09, 4.83, -0.05, 0.12, 0.125), 0.12);
  const [t, o] = armAt(x, y), a = Math.hypot(Math.min(0, t), o, z), sleeve = cut(a - mix(0.182, 0.212, smooth(0, 0.66, t)), t - 0.67, 0.045);
  d = join(d, sleeve, 0.13);
  // Cloth gathers above the belt and pulls from the armpit.
  d += 0.012 * smooth(3.85, 3.3, y) * Math.sin(Math.atan2(x, z) * 11 + Math.sin(y * 9)) + 0.007 * smooth(0.25, 0.05, Math.abs(x - 0.44)) * smooth(3.5, 3.9, y) * smooth(4.4, 4.1, y) * Math.sin(y * 34 - x * 20);
  return cut(d, 3.19 - y, 0.03);
}
function arms(x, y, z) {
  x = Math.abs(x); const [t, o] = armAt(x, y);
  let d = rod(t, o, z, 0, 0, 0, 1, 0, 0, 0.155, 0.105);
  d = join(d, egg(t, o, z, 0.58, 0, 0.045, 0.29, 0.112, 0.1), 0.08); d = join(d, egg(t, o, z, 0.48, -0.01, -0.05, 0.32, 0.112, 0.105), 0.08); // biceps, triceps
  d = join(d, rod(t, o, z, 1, 0, 0, 1.86, 0, 0, 0.106, 0.071), 0.06);
  return join(d, egg(t, o, z, 1.24, 0.012, 0, 0.3, 0.123, 0.112), 0.09);
}
const neck = (x, y, z) => join(rod(x, y, z, 0, 4.5, -0.05, 0, 5.2, 0.0, 0.19, 0.162), rod(Math.abs(x), y, z, 0.1, 4.62, 0.14, 0.13, 5.15, -0.03, 0.045, 0.05), 0.08);
const top = (x, y, z) => join(join(jersey(x, y, z), arms(x, y, z), 0.012), neck(x, y, z), 0.02);

function hips(x, y, z) {
  let d = egg(x, y, z, 0, 3.05, 0.0, 0.44, 0.36, 0.3);
  d = join(d, egg(x, y, z, 0.2, 2.87, -0.14, 0.235, 0.27, 0.215), 0.12);
  return cut(d, y - 3.3, 0.02);
}
function belt(x, y, z) { const r = Math.hypot(x / 0.445, z / 0.305); return cut((r - 1) * 0.32, Math.abs(y - 3.14) - 0.06, 0.02); }
function legs(long) {
  return (x, y, z) => {
    x = Math.abs(x); const [t, o] = legAt(x, y), a = Math.atan2(z, o);
    let d = rod(t, o, z, 0, 0, 0, 1.5, 0, 0, 0.292, 0.195);
    d = join(d, egg(t, o, z, 0.62, 0.02, 0.08, 0.6, 0.2, 0.17), 0.12); d = join(d, egg(t, o, z, 0.7, 0, -0.1, 0.5, 0.19, 0.14), 0.12);
    const knee = Math.exp(-(((t - 1.5) / 0.24) ** 2)), fold = 0.009 * knee * Math.sin(t * 36 + 2.2 * Math.sin(a * 2)) + 0.007 * smooth(0.6, 0.2, t) * smooth(-0.1, 0.1, t) * Math.sin(t * 30 + a * 2);
    if (long) {
      const shin = rod(t, o, z, 1.5, 0, 0, 2.95, 0, 0, 0.19, 0.162), calf = egg(t, o, z, 1.95, 0, -0.06, 0.4, 0.17, 0.15);
      d = join(d, join(shin, calf, 0.1), 0.05) + fold + 0.011 * smooth(2.2, 2.75, t) * Math.sin(t * 27 + 1.6 * Math.sin(a * 2 + 1));
      d = cut(d, t - 2.93, 0.012);
    } else {
      d = join(d, rod(t, o, z, 1.5, 0, 0, 1.9, 0, 0, 0.195, 0.168), 0.05) + fold; d = cut(d, t - 1.86, 0.03);
      let k = rod(t, o, z, 1.5, 0, 0, 2.98, 0, 0, 0.15, 0.09); k = join(k, egg(t, o, z, 1.98, 0, -0.055, 0.42, 0.142, 0.135), 0.1); d = join(d, k, 0.012);
    }
    return join(join(hips(x, y, z), d, 0.1), belt(x, y, z), 0.008);
  };
}

// Catcher's gear, worn over the uniform.
function vest(x, y, z) {
  const s = jersey(x, y, z), w = 0.47 - 0.2 * smooth(3.7, 3.15, y) - 0.1 * smooth(4.25, 4.68, y), pad = Math.abs(((y * 5.2) % 1) - 0.5) * 2;
  return cut(cut(s - 0.075 + 0.02 * smooth(0.7, 1, pad), Math.max(Math.abs(x) - w, 0.02 - z), 0.05), Math.max(3.12 - y, y - 4.66 + Math.abs(x) * 0.25), 0.05);
}
const shinLegs = legs(false);
function guards(x, y, z) {
  const [t, o] = legAt(Math.abs(x), y), s = Math.min(shinLegs(x, y, z), rod(t, o, z, 1.4, 0, 0.02, 2.95, 0, 0.01, 0.2, 0.125));
  const pad = Math.abs(((t * 4.4) % 1) - 0.5) * 2, d = cut(s - 0.055 + 0.02 * smooth(0.8, 1, pad) * smooth(1.9, 1.7, t), Math.max(1.2 - t, t - 2.92), 0.04);
  return cut(join(d, egg(t, o, z, 1.5, 0, 0.2, 0.17, 0.17, 0.11), 0.05), -z - 0.03 + 0.05 * Math.cos(o * 9), 0.03);
}

// Head: origin at the top of the neck.
function skull(x, y, z) {
  const X = x; x = Math.abs(x);
  let d = egg(x, y, z, 0, 0.42, -0.055, 0.262, 0.295, 0.33);
  d = join(d, egg(x, y, z, 0, 0.22, 0.075, 0.2, 0.29, 0.215), 0.12);
  d = join(d, rod(x, y, z, 0.165, 0.09, -0.01, 0.055, 0.005, 0.185, 0.058, 0.062), 0.1);   // jaw and chin
  d = join(d, egg(x, y, z, 0.135, 0.245, 0.185, 0.075, 0.06, 0.07), 0.07);                  // cheekbones
  d = join(d, rod(x, y, z, 0.04, 0.392, 0.262, 0.15, 0.395, 0.215, 0.034, 0.03), 0.06);     // brow
  d = cut(d, -egg(x, y, z, 0.1, 0.325, 0.325, 0.066, 0.045, 0.06), 0.05);                   // eye sockets
  d = join(d, rod(x, y, z, 0.062, 0.347, 0.29, 0.138, 0.345, 0.264, 0.013, 0.012), 0.025);  // eyelids
  d = join(d, rod(x, y, z, 0, 0.36, 0.268, 0, 0.225, 0.335, 0.021, 0.036), 0.045);          // nose
  d = join(d, egg(x, y, z, 0.034, 0.212, 0.302, 0.026, 0.024, 0.032), 0.025);
  d = join(d, egg(x, y, z, 0, 0.132, 0.272, 0.082, 0.02, 0.03), 0.022); d = join(d, egg(x, y, z, 0, 0.094, 0.266, 0.068, 0.024, 0.031), 0.022); // lips
  d = join(d, egg(x, y, z, 0.27, 0.285, -0.03, 0.024, 0.088, 0.058), 0.02); d = cut(d, -egg(x, y, z, 0.297, 0.295, -0.02, 0.018, 0.055, 0.032), 0.02); // ears
  return join(d, rod(X, y, z, 0, -0.05, -0.055, 0, 0.16, -0.05, 0.118, 0.155), 0.07);
}
const eyes = (x, y, z) => egg(Math.abs(x), y, z, 0.1, 0.324, 0.25, 0.04, 0.024, 0.034);
const brows = (x, y, z) => { x = Math.abs(x); return rod(x, y, z, 0.05, 0.387, 0.298, 0.155, 0.397, 0.24, 0.014, 0.01); };
const HAIR = {
  short: (x, y, z) => cut(skull(x, y, z) - 0.03, Math.max(0.17 - y + z * 0.35, z - 0.13 + (y > 0.42 ? -0.1 : 0) + Math.abs(y - 0.36) * 0.1, Math.abs(x) > 0.2 && y < 0.34 && y > 0.1 && z > -0.1 ? z + 0.1 - Math.max(0, z - 0.03) * 2 : -1), 0.03),
  full: (x, y, z) => cut(skull(x, y, z) - 0.046 - 0.006 * Math.sin(y * 50 + x * 20), Math.max(0.06 - y + z * 0.6, z - 0.03 - Math.max(0, y - 0.3) * 0.6), 0.05),
  long: (x, y, z) => { const a = Math.abs(x), d = cut(skull(x, y, z) - 0.06, Math.max(0.0 - y, z - 0.08), 0.05); return join(d, join(rod(a, y, z, 0.13, 0.25, -0.24, 0.15, -0.36, -0.27, 0.12, 0.05), rod(a, y, z, 0, 0.25, -0.27, 0.03, -0.42, -0.31, 0.13, 0.05), 0.06) + 0.012 * Math.sin(a * 70 + y * 6), 0.08); },
  locs: (x, y, z) => { const a = Math.atan2(x, -z - 0.05), n = Math.round(a / 0.36), q = n * 0.36, r = 0.27 + 0.03 * Math.cos(n * 7), d = rod(x, y, z, Math.sin(q) * 0.27, 0.35, -0.05 - Math.cos(q) * 0.3, Math.sin(q) * (r + 0.02), -0.28 - 0.06 * Math.sin(n * 5), -0.06 - Math.cos(q) * (r + 0.02), 0.047, 0.034); return join(cut(d, Math.abs(q) - 1.6, 0.02), cut(skull(x, y, z) - 0.04, Math.max(0.12 - y, z - 0.08), 0.04), 0.04); },
};
const BEARD = {
  full: (x, y, z) => { const a = Math.abs(x), d = skull(x, y, z) - 0.036 - 0.03 * smooth(0.1, -0.05, y) * smooth(0.05, 0.2, z), line = mix(0.188, 0.12, smooth(0.05, 0.12, a)) + 0.2 * smooth(0.17, 0.26, a); return cut(cut(d, Math.max(y - line, -0.16 - y, -0.05 - z), 0.03), -egg(x, y, z, 0, 0.112, 0.3, 0.06, 0.017, 0.09), 0.015); },
  goatee: (x, y, z) => { const d = skull(x, y, z) - 0.028; return cut(cut(d, Math.max(y - 0.185, -0.09 - y, Math.abs(x) - 0.1, 0.1 - z), 0.03), -egg(x, y, z, 0, 0.112, 0.3, 0.056, 0.017, 0.09), 0.015); },
  mustache: (x, y, z) => { const a = Math.abs(x); return rod(a, y, z, 0.012, 0.172, 0.318, 0.1, 0.135, 0.268, 0.024, 0.014); },
};
// Headgear
const slope = (y, z) => y - 0.41 - z * 0.1; // the edge of a cap, a little lower at the back
const crown = (x, y, z) => { const d = join(egg(x, y, z, 0, 0.43, -0.045, 0.3, 0.348, 0.362), egg(x, y, z, 0, 0.5, 0.05, 0.25, 0.25, 0.25), 0.1); return join(cut(d, -slope(y, z), 0.02), egg(x, y, z, 0, 0.777, -0.03, 0.03, 0.02, 0.03), 0.01); };
// The bill of a cap: a thin plate curved down at the sides.
function bill(len, wide) {
  const o = { pos: [], nor: [], ao: [], idx: [] }, N = 22, K = 5, at = (i, j) => { // i around, j outward
    const a = (i / N - 0.5) * Math.PI, k = j / K, x = mix(0.285 * Math.sin(a), wide * Math.sin(a), k), z = mix(0.29 * Math.cos(a) - 0.02, 0.06 + len * Math.cos(a) ** 0.8, k);
    return [x, 0.445 - x * x * 1.5 - Math.max(0, z - 0.2) * 0.16, z];
  };
  for (const s of [1, -1]) {
    const n = o.pos.length / 3; for (let i = 0; i <= N; i++) for (let j = 0; j <= K; j++) { const p = at(i, j), edge = j === K ? 0.35 : 1; o.pos.push(p[0], p[1] + s * 0.013 * edge, p[2]); const u = at(Math.min(N, i + 1), j), v = at(Math.max(0, i - 1), j), q = [-(u[1] - v[1]), u[0] - v[0] || 1e-6, 0], l = Math.hypot(...q); o.nor.push((q[0] / l) * s, (Math.abs(q[1]) / l) * s, 0.12); o.ao.push(s > 0 ? 1 : 0.55); }
    for (let i = 0; i < N; i++) for (let j = 0; j < K; j++) { const a = n + i * (K + 1) + j, b = a + K + 1; s > 0 ? o.idx.push(a, a + 1, b, b, a + 1, b + 1) : o.idx.push(a, b, a + 1, b, b + 1, a + 1); }
  }
  return o;
}
function shell(x, y, z) { // batting helmet with two ear flaps
  const a = Math.abs(x), d = join(egg(x, y, z, 0, 0.43, -0.045, 0.342, 0.385, 0.405), egg(x, y, z, 0, 0.5, 0.06, 0.28, 0.29, 0.275), 0.1);
  let f = join(egg(a, y, z, 0.3, 0.26, 0.01, 0.065, 0.21, 0.19), cut(d, -slope(y, z), 0.02), 0.05); f = cut(f, -egg(a, y, z, 0.36, 0.265, -0.02, 0.09, 0.045, 0.045), 0.02);
  return cut(f, -egg(x, y, z, 0, 0.2, 0.02, 0.268, 0.33, 0.33), 0.02);
}
function mask(x, y, z) { // catcher's hockey-style helmet, open at the face
  let d = join(egg(x, y, z, 0, 0.38, -0.04, 0.35, 0.44, 0.42), egg(x, y, z, 0, 0.1, 0.1, 0.26, 0.24, 0.24), 0.15);
  d = cut(d, -block(x, y, z, 0, 0.27, 0.42, 0.215, 0.19, 0.26, 0.09), 0.03);
  return cut(cut(d, -egg(x, y, z, 0, 0.3, 0, 0.29, 0.37, 0.36), 0.02), -0.08 - y - z * 0.1, 0.03);
}

// Hands: a closed grip. m points out of the palm, a toward the thumb; the bat
// passes through the origin along a.
function fist(m, y, a) {
  let d = join(rod(m, y, a, -0.012, -0.26, 0, -0.02, -0.16, 0, 0.078, 0.084), block(m, y, a, -0.052, -0.06, 0.003, 0.05, 0.12, 0.13, 0.045), 0.05);
  d = join(d, egg(m, y, a, 0.03, -0.12, 0.06, 0.05, 0.07, 0.06), 0.04);
  [[0.098, 0.037, 0], [0.034, 0.039, 0.008], [-0.031, 0.037, 0.004], [-0.092, 0.032, -0.008]].forEach(([c, r, l]) => {
    let f = rod(m, y, a, -0.066, 0.035, c, 0.0, 0.088 + l, c, r, r); f = join(f, rod(m, y, a, 0.0, 0.088 + l, c, 0.077, 0.035, c, r, r * 0.95), 0.012); f = join(f, rod(m, y, a, 0.077, 0.035, c, 0.055, -0.045, c, r * 0.95, r * 0.85), 0.012); d = join(d, f, 0.012);
  });
  return join(d, join(rod(m, y, a, 0.035, -0.12, 0.09, 0.085, -0.03, 0.125, 0.042, 0.04), rod(m, y, a, 0.085, -0.03, 0.125, 0.095, 0.045, 0.075, 0.038, 0.032), 0.02), 0.02);
}
// Shoes: origin at the ankle.
function boot(x, y, z) {
  let d = join(rod(x, y * 1.05, z, 0, -0.1, -0.13, 0.015, -0.14, 0.44, 0.128, 0.105), egg(x, y, z, 0, -0.05, 0.12, 0.112, 0.125, 0.27), 0.08);
  d = join(d, rod(x, y, z, 0, -0.06, -0.05, 0, 0.09, -0.035, 0.125, 0.115), 0.05); d = cut(d, y - 0.09, 0.03);
  const sole = Math.max(rod(x, 0, z, 0, 0, -0.13, 0.015, 0, 0.44, 0.138, 0.118), Math.abs(y + 0.192) - 0.034);
  return join(cut(d, -0.2 - y, 0.01), sole, 0.006);
}
// Glove: wrist at the bottom, fingers up, pocket facing +z, thumb at -x.
function mitt(x, y, z) {
  let d = join(egg(x, y, z, 0, 0.02, -0.03, 0.24, 0.2, 0.15), egg(x, y, z, 0.03, 0.24, -0.04, 0.31, 0.28, 0.14), 0.1);
  for (const [a, b, h, r] of [[-0.11, -0.13, 0.78, 0.082], [0.02, 0.025, 0.82, 0.084], [0.145, 0.175, 0.77, 0.082], [0.26, 0.31, 0.66, 0.078]]) d = join(d, join(rod(x, y, z, a, 0.3, -0.06, (a + b) / 2, 0.6, -0.04, r * 1.12, r * 1.05), rod(x, y, z, (a + b) / 2, 0.6, -0.04, b, h, 0.08, r * 1.05, r * 0.9), 0.03), 0.05);
  d = join(d, join(rod(x, y, z, -0.18, 0.05, 0, -0.36, 0.34, 0.06, 0.115, 0.1), rod(x, y, z, -0.36, 0.34, 0.06, -0.4, 0.6, 0.15, 0.1, 0.08), 0.03), 0.05);
  d = join(d, egg(x, y, z, -0.27, 0.56, 0.06, 0.16, 0.21, 0.05), 0.02); // web
  return cut(d, -egg(x, y, z, -0.04, 0.36, 0.17, 0.25, 0.31, 0.16), 0.07);
}
function bigMitt(x, y, z) { // catcher's
  const r = Math.hypot(x, y - 0.33), rim = Math.hypot(r - 0.35, z - 0.04) - 0.115;
  let d = join(egg(x, y, z, 0, 0.31, -0.06, 0.43, 0.43, 0.15), rim, 0.07); d = join(d, egg(x, y, z, 0, -0.03, -0.03, 0.2, 0.17, 0.14), 0.08);
  d = cut(d, -block(x, y, z, -0.17, 0.74, 0.05, 0.022, 0.2, 0.3, 0.02), 0.03);
  return cut(d, -egg(x, y, z, 0, 0.33, 0.17, 0.25, 0.26, 0.15), 0.06);
}

// ---- Sculpting, once per part and level of detail --------------------------
const cache = new Map();
export const memo = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
const SOFT = { // shape, box, grid size near and far, material
  top: [top, [-1.7, 2.65, -0.6, 1.7, 5.25, 0.6], 0.054, 0.09, M.top], long: [legs(true), [-0.8, -0.05, -0.55, 0.8, 3.36, 0.55], 0.054, 0.09, M.legs], high: [legs(false), [-0.8, -0.05, -0.55, 0.8, 3.36, 0.55], 0.054, 0.09, M.legs],
  vest: [vest, [-0.7, 3.0, -0.2, 0.7, 4.9, 0.7], 0.052, 0.09, M.gear], guards: [guards, [-0.85, 0, -0.3, 0.85, 2.0, 0.5], 0.052, 0.09, M.gear],
};
const RIGID = {
  head: [skull, [-0.36, -0.4, -0.45, 0.36, 0.8, 0.45], 0.023, 0.05, M.face], eyes: [eyes, [-0.18, 0.26, 0.18, 0.18, 0.39, 0.32], 0.012, 0.03, M.plain], brows: [brows, [-0.2, 0.34, 0.18, 0.2, 0.43, 0.34], 0.011, 0.03, M.hair],
  crown: [crown, [-0.4, 0.3, -0.5, 0.4, 0.9, 0.45], 0.026, 0.055, M.cap], shell: [shell, [-0.45, 0, -0.55, 0.45, 0.95, 0.5], 0.026, 0.05, M.helmet], mask: [mask, [-0.5, -0.25, -0.6, 0.5, 0.95, 0.5], 0.028, 0.055, M.helmet],
  fist: [fist, [-0.2, -0.36, -0.22, 0.2, 0.18, 0.22], 0.022, 0.042, M.hand], boot: [boot, [-0.22, -0.3, -0.35, 0.22, 0.2, 0.65], 0.026, 0.05, M.boot], mitt: [mitt, [-0.6, -0.25, -0.3, 0.55, 1.05, 0.35], 0.03, 0.055, M.leather], bigMitt: [bigMitt, [-0.6, -0.3, -0.35, 0.6, 0.95, 0.3], 0.032, 0.055, M.leather],
};
for (const k in HAIR) RIGID['hair-' + k] = [HAIR[k], [-0.46, -0.55, -0.55, 0.46, 0.85, 0.4], 0.028, 0.055, M.hair];
for (const k in BEARD) RIGID['beard-' + k] = [BEARD[k], [-0.34, -0.25, -0.15, 0.34, 0.36, 0.42], 0.02, 0.04, M.hair];

function part(name, far) {
  return memo(name + far, () => {
    const soft = SOFT[name], [f, box, a, b, mat] = soft || RIGID[name], g = sculpt(f, box, far ? b : a); g.mat = mat; g.tint = tints[name];
    if (soft) { g.bi = []; g.bw = []; for (let i = 0; i < g.pos.length; i += 3) { const w = weights(g.pos[i], g.pos[i + 1]); for (let j = 0; j < 4; j++) { g.bi.push(w[j]?.[0] ?? 0); g.bw.push(w[j]?.[1] ?? 0); } } }
    return g;
  });
}
// Small color changes within a part: lips, eyes, the inside of a glove.
const tints = {
  head: (x, y, z) => { const lip = smooth(0.045, 0.015, Math.hypot(x * 0.5, (y - 0.113) * 1.15)) * smooth(0.25, 0.27, z), warm = smooth(0.09, 0.02, Math.hypot(Math.abs(x) - 0.14, y - 0.21)) * smooth(0.1, 0.2, z) * 0.5; return [1 - lip * 0.12, 1 - lip * 0.34 - warm * 0.1, 1 - lip * 0.3 - warm * 0.08]; },
  eyes: (x, y, z) => { const d = Math.hypot(Math.abs(x) - 0.098, y - 0.325); return d < 0.02 && z > 0.25 ? [0.05, 0.03, 0.018] : [0.52, 0.49, 0.45]; },
  mitt: (x, y, z) => { const k = smooth(-0.02, 0.08, z) * smooth(0.36, 0.2, Math.hypot(x + 0.04, (y - 0.36) * 0.8)); return [1 - k * 0.35, 1 - k * 0.42, 1 - k * 0.45]; },
  bigMitt: (x, y, z) => { const k = smooth(0.3, 0.22, Math.hypot(x, y - 0.33)) * (z > -0.05 ? 1 : 0); return [1 + k * 0.5, 1 + k * 0.35, 1 + k * 0.2]; },
};

// Collects parts into one geometry.
class Bag {
  constructor(skin) { this.p = []; this.n = []; this.r = []; this.i = []; this.t = []; this.bi = skin && []; this.bw = skin && []; this.x = []; }
  // move(pos, nor) edits both in place; flip turns mirrored triangles back around.
  add(g, { mat = g.mat, move, bone, flip } = {}) {
    const o = this.p.length / 3, p = [0, 0, 0], n = [0, 0, 0];
    for (let i = 0; i < g.pos.length; i += 3) {
      for (let j = 0; j < 3; j++) { p[j] = g.pos[i + j]; n[j] = g.nor[i + j]; } this.r.push(...p); this.i.push(mat, g.ao[i / 3]); this.t.push(...(g.tint ? g.tint(p[0], p[1], p[2]) : [1, 1, 1]));
      move?.(p, n); this.p.push(...p); this.n.push(...n);
      if (this.bi) { if (bone !== undefined) { this.bi.push(bone, 0, 0, 0); this.bw.push(1, 0, 0, 0); } else for (let j = 0; j < 4; j++) { this.bi.push(g.bi[(i / 3) * 4 + j]); this.bw.push(g.bw[(i / 3) * 4 + j]); } }
    }
    for (let i = 0; i < g.idx.length; i += 3) this.x.push(o + g.idx[i], o + g.idx[i + (flip ? 2 : 1)], o + g.idx[i + (flip ? 1 : 2)]);
    return this;
  }
  done() {
    const g = new THREE.BufferGeometry(), f = (n, a, s) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), s));
    f('position', this.p, 3); f('normal', this.n, 3); f('spot', this.r, 3); f('info', this.i, 2); f('tint', this.t, 3); g.setIndex(this.x);
    if (this.bi) { g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(this.bi), 4)); f('skinWeight', this.bw, 4); }
    return g;
  }
}
const soften = (fit) => { // fits a point and its normal to the build
  const a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0], e = 0.004;
  return (p, n) => {
    const [x, y, z] = p, [nx, ny, nz] = n, k = Math.abs(ny) < 0.9 ? [nz, 0, -nx] : [0, -nz, ny], l = Math.hypot(...k), u = k.map((v) => v / l), w = [ny * u[2] - nz * u[1], nz * u[0] - nx * u[2], nx * u[1] - ny * u[0]];
    fit(x, y, z, a); fit(x + u[0] * e, y + u[1] * e, z + u[2] * e, b); fit(x + w[0] * e, y + w[1] * e, z + w[2] * e, c);
    const p1 = b[0] - a[0], p2 = b[1] - a[1], p3 = b[2] - a[2], q1 = c[0] - a[0], q2 = c[1] - a[1], q3 = c[2] - a[2], m = [p2 * q3 - p3 * q2, p3 * q1 - p1 * q3, p1 * q2 - p2 * q1], s = Math.hypot(...m) || 1;
    for (let j = 0; j < 3; j++) { p[j] = a[j]; n[j] = m[j] / s; }
  };
};
const v3 = new THREE.Vector3();
const moved = (m, map, s = 1) => (p, n) => { if (map) { map(p); map(n); } v3.set(p[0] * s, p[1] * s, p[2] * s).applyMatrix4(m).toArray(p); v3.fromArray(n).transformDirection(m).toArray(n); };

// The body below the neck, as one skin over the skeleton.
export function bodyGeometry({ b, look, kind, far }) {
  const g = new Bag(true), at = rest(b), move = soften(fitter(b)), gear = kind === 'catcher';
  for (const n of ['top', gear || look.socks ? 'high' : 'long', ...(gear ? ['vest', 'guards'] : [])]) g.add(part(n, far), { move });
  for (const s of ['R', 'L']) {
    const m = s === 'R'; g.add(part('fist', far), { bone: B['hand' + s], move: moved(at['hand' + s], (v) => { v[0] = m ? v[0] : -v[0]; v[2] = -v[2]; }, 0.9 * mix(1, b.arm, 0.35)), flip: m });
    g.add(part('boot', far), { bone: B['foot' + s], move: moved(at['foot' + s], m && ((v) => { v[0] = -v[0]; }), mix(1, b.leg, 0.2)), flip: m });
  }
  return g.done();
}
export const inverses = (b) => { const at = rest(b); return BONES.map((n) => at[n].clone().invert()); };

// The head, with one of three hats: cap, helmet or mask.
export function headGeometry({ look, hat, far }) {
  const g = new Bag(), F = look.face, face = (p) => { // no two faces quite alike
    const low = smooth(0.3, 0.02, p[1]) * smooth(-0.2, 0, p[1]), nose = smooth(0.06, 0.01, Math.abs(p[0])) * smooth(0.26, 0.33, p[2]) * smooth(0.17, 0.2, p[1]) * smooth(0.4, 0.3, p[1]);
    p[0] *= 1 + F.jaw * low * 0.9; p[1] -= F.long * low * smooth(-0.05, 0.1, p[2]) * 0.3; p[2] += nose * F.nose * 0.3 + F.jaw * 0.05 * low;
  };
  const move = (p) => face(p);
  g.add(part('head', far), { move }); if (!far) g.add(part('eyes', far), { move }).add(part('brows', far), { move });
  const hair = look.hair === 'full' && hat !== 'cap' ? 'short' : look.hair; if (hair !== 'bald' && !(hat === 'mask' && hair === 'short')) g.add(part('hair-' + hair, far), { move: (p) => { face(p); if (p[1] > 0.36) { const k = smooth(0.36, 0.46, p[1]) * 0.16; p[0] *= 1 - k; p[1] -= k * 0.3; p[2] -= (p[2] + 0.05) * k; } } }); // tucked under the hat
  if (look.beard) g.add(part('beard-' + look.beard, far), { move });
  if (hat === 'cap') g.add(part('crown', far)).add(memo('brim', () => bill(0.6, 0.31)), { mat: M.bill }); else if (hat === 'helmet') g.add(part('shell', far)).add(memo('peak', () => bill(0.5, 0.335)), { mat: M.helmet }); else g.add(part('mask', far)).add(cage());
  return g.done();
}
const fromThree = (list) => { const o = { pos: [], nor: [], ao: [], idx: [], mat: M.dark }; for (const q of list) { const n = o.pos.length / 3; o.pos.push(...q.attributes.position.array); o.nor.push(...q.attributes.normal.array); o.idx.push(...[...q.index.array].map((i) => i + n)); } o.ao = Array(o.pos.length / 3).fill(1); return o; };
const cage = () => memo('cage', () => {
  const bar = (pts) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 10, 0.013, 5), list = [];
  for (const y of [0.1, 0.19, 0.28, 0.42]) { const r = y < 0.15 ? 0.36 : 0.395; list.push(bar([[-0.23, y, 0.2], [-0.15, y, r - 0.05], [0, y, r], [0.15, y, r - 0.05], [0.23, y, 0.2]])); }
  for (const x of [-0.075, 0.075]) list.push(bar([[x, 0.02, 0.32], [x, 0.12, 0.37], [x, 0.28, 0.395], [x, 0.44, 0.37]]));
  return fromThree(list);
});
// Sculpts one more part each call, so a game never has to wait for one.
const queue = [false, true].flatMap((far) => [...Object.keys(SOFT), ...Object.keys(RIGID)].map((n) => [n, far]));
export function warm() { const q = queue.shift(); if (q) part(...q); return queue.length; }
export const gloveGeometry = (kind, far) => memo('glove' + kind + far, () => new Bag().add(part(kind === 'catcher' ? 'bigMitt' : 'mitt', far), { move: (p) => { p[1] -= 0.14; } }).done());

// ---- Material --------------------------------------------------------------
const VERT = `attribute vec3 spot,tint; attribute vec2 info; uniform vec3 pal[12]; varying vec3 vSpot,vTint; varying vec2 vInfo; varying vec3 vPal;`;
const FRAG = `uniform vec3 pal[12]; uniform sampler2D backMap,teamMap; uniform float flip,under,band,pin,raglan,piping,stripe,sockBand,stubble,black,umpire; varying vec3 vSpot,vTint,vPal; varying vec2 vInfo;
float edge(float a,float v){float w=fwidth(v)*.75+1e-5;return smoothstep(a-w,a+w,v);} // a clean line at any distance
float strip(float a,float b,float v){return edge(a,v)*(1.-edge(b,v));}
float hash(vec3 p){return fract(sin(dot(p,vec3(12.99,78.23,37.72)))*43758.5);}
float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec2 e=vec2(0.,1.);return mix(mix(mix(hash(i),hash(i+e.yxx),f.x),mix(hash(i+e.xyx),hash(i+e.yyx),f.x),f.y),mix(mix(hash(i+e.xxy),hash(i+e.yxy),f.x),mix(hash(i+e.xyy),hash(i+e.yyy),f.x),f.y),f.z);}
vec3 dress(int m,out float rough,out float bump){
  vec3 q=vSpot,c=vPal*vTint; float ax=abs(q.x),fr=step(0.,q.z); rough=.6; bump=0.;
  if(m==20){ // jersey, arms and neck
    float dx=ax-.565,dy=q.y-4.53,t=dx*.469-dy*.883,o=dx*.883+dy*.469; bool arm=t>.04&&o>-.27;
    vec3 jersey=pal[5]; float ang=arm?atan(q.z,o)*.2:q.x; rough=.88;
    vec3 body=mix(jersey,pal[3],pin*(1.-edge(.045,abs(fract(ang*8.+.5)-.5)))*.75);
    bump=(noise(q*vec3(7.,16.,7.)+noise(q*5.)*2.)-.5)*.02*smoothstep(4.3,3.5,q.y)+(noise(q*vec3(12.,9.,12.))-.5)*.008;
    if(arm){
      vec3 sl=mix(body,pal[3],raglan*(q.y>4.2?edge(0.,(ax-.17)*.894+(q.y-4.8)*.447):1.)); sl=mix(sl,pal[4],strip(.6,.7,t)*(1.-umpire)); sl=mix(sl,pal[3],strip(.565,.585,t)*(1.-umpire)); sl*=1.-.14*strip(.045,.057,t);
      float cuff=edge(.664,t); vec3 a=mix(pal[1],pal[3],under); a=mix(a,pal[4],band*strip(1.55,1.7,t));
      c=mix(sl,a,cuff); if(t>.664){rough=mix(.55,.8,under);bump=under*(noise(q*14.)-.5)*.01;}
    } else {
      body=mix(body,pal[3],raglan*edge(0.,(ax-.17)*.894+(q.y-4.8)*.447)*step(4.2,q.y));
      float k=mix((q.y-4.79)*.9,((q.y-4.42)*.5-ax)*.9,smoothstep(-.07,.03,q.z)); // inside the collar
      body=mix(body,pal[4],piping*fr*strip(.05,.07,ax)*step(k,-.02)); body*=1.-.3*fr*(1.-edge(.007,ax));
      body=mix(body,pal[0]*.9,fr*(1.-edge(.016,length(vec2(q.x,mod(q.y+.06,.2)-.1)))));
      body*=1.-.18*(1.-fr)*(1.-edge(.006,abs(q.y-4.47)))*step(ax,.45);
      vec2 uv=vec2(.5-q.x*flip/.92,(q.y-3.5)/1.0); // name and number
      if(fr<.5&&uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.){vec4 p=texture2D(backMap,uv);body=mix(body,p.rgb,p.a);}
      if(fr>.5&&umpire<.5){vec2 w=vec2(.5+q.x*flip/.94,(q.y-3.98)/.3);if(w.x>0.&&w.x<1.&&w.y>0.&&w.y<1.){vec4 p=texture2D(teamMap,vec2(w.x,.375+w.y*.625));body=mix(body,p.rgb,p.a);}
        vec2 n=vec2(.5+(q.x*flip-.24)/.34,(q.y-3.56)/.4);if(n.x>0.&&n.x<1.&&n.y>0.&&n.y<.74){vec4 p=texture2D(backMap,n);body=mix(body,p.rgb,p.a);}}
      body=mix(body,pal[4],strip(-.032,0.,k)); c=mix(body,mix(pal[3],pal[1],edge(.02,k)),edge(0.,k)); if(k>.02){rough=.55;bump=0.;}
    }
  } else if(m==21){ // belt, pants and socks
    float t=(ax-.25)*.05695+(q.y-3.)*-.99838,o=(ax-.25)*.99838+(q.y-3.)*.05695; rough=.9; c=pal[6];
    bump=(noise(q*vec3(8.,13.,8.)+noise(q*4.)*2.)-.5)*.022*(.4+smoothstep(.5,.1,abs(t-1.5))+smoothstep(2.2,2.8,t));
    c=mix(c,pal[3],stripe*step(0.,o)*(1.-edge(.024,abs(q.z+.01)))*edge(.0,t)); c*=1.-.25*(1.-edge(.005,abs(q.z-.13-t*.12)))*step(0.,o)*strip(.0,.32,t); c*=1.-.22*(1.-fr)*(1.-edge(.006,abs(q.y-2.93)))*strip(.12,.32,ax);
    if(sockBand>-.5&&t>1.855){c=mix(pal[3],pal[4],max(strip(2.05,2.12,t),strip(2.17,2.24,t))*sockBand);rough=.85;bump=(noise(q*30.)-.5)*.004;}
    float bl=strip(3.082,3.198,q.y); c=mix(c,vec3(.018,.018,.02),bl); if(bl>.5){rough=.4;bump=0.;}
    c=mix(c,pal[6],bl*(1.-edge(.022,abs(mod(atan(q.x,q.z)+.35,.9)-.45)))); if(q.z>0.&&bl>.5&&ax<.075){float r=max(ax/.07,abs(q.y-3.14)/.05);c=mix(c,vec3(.62,.6,.55),strip(.62,1.,r));rough=.3;}
  } else if(m==22){ // cap
    rough=.85; float a=atan(q.x,q.z+.04)/1.0472; c=pal[3]*(1.-.3*(1.-edge(.012,abs(fract(a+.5+.5)-.5)))); bump=(noise(q*60.)-.5)*.002;
    if(length(q.xz-vec2(0.,-.03))<.034&&q.y>.7)c=pal[11]; vec2 w=vec2(.5+q.x*flip/.22,(q.y-.485)/.19); if(q.z>0.&&w.x>0.&&w.x<1.&&w.y>0.&&w.y<1.){vec4 p=texture2D(teamMap,vec2(w.x*.1875,w.y*.375));c=mix(c,p.rgb,p.a);}
  } else if(m==23){ // face
    c=pal[1]*vTint; rough=.52; float beard=smoothstep(.22,.14,q.y-smoothstep(.1,.24,ax)*.14)*smoothstep(-.06,.04,q.z)*smoothstep(-.14,-.02,q.y)*smoothstep(.02,.045,length(vec2(q.x*.5,q.y-.113)));
    c=mix(c,pal[2],beard*stubble*.5*(.7+.6*noise(q*90.))); c=mix(c,pal[2],smoothstep(.36,.5,q.y)*.0+smoothstep(-.02,-.1,q.z-.1*step(.42,q.y))*smoothstep(.08,.2,q.y)*.55);
    c=mix(c,vec3(.015),black*(1.-smoothstep(.8,1.,length(vec2((ax-.108)/.05,(q.y-.262)/.018))))*fr);
  } else if(m==24){ // shoes
    c=pal[8]; rough=.45; if(q.y<-.158){c=vec3(.78,.77,.73);rough=.7;} else {float s=q.z*.8+q.y; c=mix(c,pal[4],(strip(.02,.055,s)+strip(.095,.13,s))*step(.07,ax)*step(-.14,q.y)*(1.-umpire)); c=mix(c,vec3(.8),(1.-edge(.045,ax))*strip(.1,.3,q.z)*step(.3,fract(q.z*22.))*step(-.06,q.y));}
  } else if(m==25){ // hard hats
    c=pal[3]; rough=.22; vec2 w=vec2(.5+q.x*flip/.24,(q.y-.5)/.22); if(q.z>.1&&w.x>0.&&w.x<1.&&w.y>0.&&w.y<1.&&umpire<.5){vec4 p=texture2D(teamMap,vec2(w.x*.1875,w.y*.375));c=mix(c,p.rgb,p.a);}
  } else if(m==26){ // pads
    c=pal[3]; rough=.5; float p=abs(fract(q.y*5.2)-.5)*2.; if(q.y>2.9){c=mix(c,pal[4],1.-edge(.07,abs(ax-.0)-.0)); c*=1.-.45*smoothstep(.8,1.,p);} else {float t=(3.-q.y);c=mix(c,pal[4],strip(1.44,1.56,t)*0.);c*=1.-.4*smoothstep(.8,1.,abs(fract(t*4.4)-.5)*2.);}
  } else if(m==2){rough=.75;bump=(noise(q*vec3(70.,18.,70.))-.5)*.012;c*=.75+.5*noise(q*vec3(60.,14.,60.));}
  else if(m==7){rough=.55;bump=(noise(q*40.)-.5)*.004;} else if(m==10)rough=.3; else if(m==9)rough=.6; else if(m==11){rough=.8;} else if(m==0)rough=.12;
  return c;
}
vec3 crease(vec3 eye,vec3 n,float h){vec3 a=dFdx(eye),b=dFdy(eye),r=cross(b,n),s=cross(n,a);float d=dot(a,r)*(gl_FrontFacing?1.:-1.);vec3 g=sign(d)*(dFdx(h)*r+dFdy(h)*s);return normalize(abs(d)*n-g);}`;

const blank = memo('blank', () => new THREE.DataTexture(new Uint8Array(4), 1, 1));
export const COLORS = ['plain', 'skin', 'hair', 'main', 'trim', 'jersey', 'pants', 'leather', 'shoe', 'hand', 'dark', 'bill'];
export function kitMaterial(u) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT).replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot=spot;vTint=tint;vInfo=info;vPal=info.x<12.?pal[int(info.x+.5)]:vec3(1.);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG)
      .replace('#include <color_fragment>', 'float kitRough,kitBump; diffuseColor.rgb=dress(int(vInfo.x+.5),kitRough,kitBump);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=kitRough;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=crease(-vViewPosition,normal,kitBump);')
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nfloat open=mix(.35,1.,vInfo.y); reflectedLight.indirectDiffuse*=open; reflectedLight.directDiffuse*=mix(.75,1.,vInfo.y); reflectedLight.indirectSpecular*=open;');
  };
  m.customProgramCacheKey = () => 'kit';
  return m;
}
export function kitUniforms(colors, o) {
  const u = { pal: { value: COLORS.map((c) => new THREE.Color(colors[c] || '#ffffff')) }, backMap: { value: o.back || blank }, teamMap: { value: o.team || blank }, flip: { value: 1 } };
  for (const k of ['under', 'band', 'pin', 'raglan', 'piping', 'stripe', 'sockBand', 'stubble', 'black', 'umpire']) u[k] = { value: +(o[k] || 0) };
  return u;
}
