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
const M = { plain: 0, skin: 1, hair: 2, main: 3, trim: 4, jersey: 5, pants: 6, leather: 7, shoe: 8, hand: 9, dark: 10, bill: 11, shirt: 20, legs: 21, cap: 22, face: 23, boot: 24, helmet: 25, gear: 26, arm: 27, neck: 28, belt: 29, peak: 31, mask: 32 };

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
  return { k, shoulder: 1.07 + m * (0.66 - fat * 0.2), chest: 1.03 + m * 0.9, waist: 0.98 + m * (0.55 + fat * 0.75), hip: 1 + m * 0.8, belly: Math.max(0, fat * 0.75 + m * 0.9 - 0.22), arm: 1.08 + m * (1.4 - fat * 0.35), leg: 1.03 + m * 1.05, neck: 1.03 + m * 0.85, head: 1.2 * mix(1, 1 / k, 0.55) * (1 + m * 0.22) };
}
const curve = (y, p) => { let i = 0; while (i < p.length - 2 && y > p[i + 1][0]) i++; return mix(p[i][1], p[i + 1][1], smooth(p[i][0], p[i + 1][0], y)); };
// How much a point belongs to an arm or a leg, and how far along it is.
function region(x, y) {
  const ax = Math.abs(x), dx = ax - SX, dy = y - SY, t = dx * AX - dy * AY, out = dx * AY + dy * AX, u = (ax - HX) * LD[0] + (y - HY) * LD[1];
  const arm = y > 2.6 && t > -0.22 ? smooth(-0.2, 0.2, t) * smooth(-0.31, -0.215, out) : 0;
  return { arm, leg: y < 3.05 && ax < 0.8 && !arm ? (1 - smooth(2.5, 3.05, y)) * mix(smooth(-0.04, 0.2, ax), 1, 1 - smooth(2.1, 2.62, y)) : 0, t, out, u };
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
// Each shape is one half of the body, mirrored by using |x|. Cloth is kept
// smooth, with a few broad folds where real cloth would gather.
const armAt = (ax, y) => [(ax - SX) * AX - (y - SY) * AY, (ax - SX) * AY + (y - SY) * AX]; // along the arm, across it
const legAt = (ax, y) => [(ax - HX) * LD[0] + (y - HY) * LD[1], (ax - HX) * -LD[1] + (y - HY) * LD[0]];
const fold = (v) => { const k = Math.sin(v); return Math.sqrt(k * k + 0.06) - 0.7; }; // broad ridges, narrow valleys
const HEM = 0.76, CUFF = 1.84, LONG = 2.92; // where sleeves, short pants and long pants end
// Openings (collars, sleeves, hats) are cut by the material: sculpted edges would be ragged.

// Above zero inside the collar: a round neck hole with a short V in front.
const collar = (ax, y, z) => -join((Math.hypot(ax / 0.222, (z + 0.035) / 0.215) - 1) * 0.2 + Math.max(0, mix(4.765, 4.6, smooth(-0.12, 0.12, z)) - y), (ax - (y - 4.49) * 0.52) * 0.88 + smooth(0.05, -0.05, z), 0.07);
function torso(x, y, z) {
  let d = egg(x, y, z, 0, 4.1, -0.02, 0.485, 0.62, 0.325);                           // ribs
  d = join(d, egg(x, y, z, 0.2, 4.27, 0.13, 0.25, 0.2, 0.165), 0.12);                 // chest
  d = join(d, egg(x, y, z, 0.27, 4.2, -0.12, 0.25, 0.38, 0.19), 0.14);                // back
  d = join(d, rod(x, y, z, 0.5, 4.545, -0.03, 0.1, 4.755, -0.05, 0.14, 0.135), 0.13);   // shoulders up to the neck
  return join(d, egg(x, y, z, 0, 3.42, 0, 0.425, 0.6, 0.3), 0.2);                     // waist
}
function shirt(X, y, z) {
  const x = Math.abs(X), [t, o] = armAt(x, y), a = Math.atan2(x, z), side = 0.9 * smooth(0.12, -0.12, X);
  let d = join(torso(x, y, z), egg(x, y, z, 0, 3.29, 0, 0.452, 0.17, 0.322), 0.12);   // cloth spills over the belt
  const sleeve = cut(rod(t, o, z, 0, 0.0, 0, HEM + 0.1, 0.004, 0, 0.178, 0.192), t - HEM - 0.05, 0.01);
  d = join(d, sleeve, 0.12);
  d -= 0.02 * smooth(3.75, 3.3, y) * fold(a * 4.5 + side + Math.sin(y * 7 + side) * 0.7);
  d -= 0.009 * smooth(0.2, 0.36, x) * smooth(3.45, 3.75, y) * smooth(4.25, 3.95, y) * smooth(0.15, 0, t) * fold(y * 9 - x * 7 + side);
  d -= 0.012 * smooth(0.1, 0.35, t) * smooth(0.08, -0.1, o) * fold(t * 11 + z * 5 + side);
  d -= 0.012 * smooth(-0.09, -0.05, collar(x, y, z));                                   // the collar stands up a little
  return cut(d, 3.17 - y + 0.02 * smooth(0.36, 0.2, Math.hypot(x, z)), 0.05);
}
function arms(X, y, z) {
  const x = Math.abs(X), [t, o] = armAt(x, y);
  let d = rod(t, o, z, 0.3, 0, 0, 1, 0, 0, 0.138, 0.106);
  d = join(d, egg(t, o, z, 0.6, 0.0, 0.05, 0.3, 0.125, 0.105), 0.07); d = join(d, egg(t, o, z, 0.55, 0.0, -0.05, 0.32, 0.122, 0.11), 0.07); // biceps, triceps
  d = join(d, rod(t, o, z, 1, 0, 0, 1.9, 0, 0, 0.108, 0.064), 0.06);
  d = join(d, egg(t, o, z, 1.23, 0.022, 0.012, 0.31, 0.128, 0.122), 0.1);              // forearm
  return cut(d, 0.45 - t, 0.02);
}
function neck(X, y, z) {
  const x = Math.abs(X); let d = rod(x, y, z, 0, 4.5, -0.05, 0, 5.25, 0.005, 0.195, 0.178);
  d = join(d, rod(x, y, z, 0.085, 4.78, 0.115, 0.14, 5.2, -0.02, 0.03, 0.05), 0.1);
  d = join(d, torso(x, y, z) + 0.035, 0.07);
  return cut(cut(d, -0.075 - collar(x, y, z), 0.01), 4.3 - y, 0.02);
}
function stocking(t, o, z) {
  const k = rod(t, o, z, 1.6, 0, 0, 2.98, 0, 0, 0.142, 0.092); return join(k, egg(t, o, z, 1.98, 0.008, -0.05, 0.44, 0.148, 0.142), 0.1);
}
function hips(x, y, z) {
  let d = egg(x, y, z, 0, 3.02, 0.0, 0.435, 0.34, 0.3);
  return join(d, egg(x, y, z, 0.2, 2.86, -0.13, 0.225, 0.27, 0.215), 0.12);
}
function pants(long) {
  return (X, y, z) => {
    const x = Math.abs(X), [t, o] = legAt(x, y), a = Math.atan2(z, o), side = X < 0 ? 1.1 : 0, sock = long ? 0 : stocking(t, o, z);
    let d = rod(t, o, z, 0, 0, 0, 1.5, 0, 0.015, 0.258, 0.158);
    d = join(d, egg(t, o, z, 0.6, 0.04, 0.075, 0.6, 0.205, 0.19), 0.12); d = join(d, egg(t, o, z, 0.62, 0, -0.09, 0.52, 0.185, 0.155), 0.12);
    d = join(d, egg(t, o, z, 1.47, 0, 0.06, 0.15, 0.13, 0.125), 0.07);                 // knee
    if (long) {
      const shin = rod(t, o, z, 1.5, 0, 0, 3.05, 0, 0, 0.15, 0.136) - 0.016 * smooth(2.6, 2.9, t), calf = egg(t, o, z, 1.94, 0.008, -0.06, 0.46, 0.163, 0.162);
      d = join(d, join(shin, calf, 0.1), 0.06);
      d -= 0.024 * smooth(2.3, 2.75, t) * fold(t * 12.5 + Math.sin(a + side) * 0.9);
    } else {
      d = join(d, rod(t, o, z, 1.5, 0, 0, 1.8, 0, -0.01, 0.172, 0.17), 0.06); d = join(d, egg(t, o, z, 1.72, 0, -0.01, 0.11, 0.182, 0.182), 0.05); // gathered below the knee
      d -= 0.012 * smooth(1.6, 1.75, t) * fold(a * 4 + side);
    }
    d -= 0.014 * Math.exp(-(((t - 1.52) / 0.2) ** 2)) * smooth(0.1, -0.12, z) * fold(t * 17 + o * 5);
    d -= 0.013 * smooth(0.75, 0.3, t) * smooth(0.12, -0.12, o) * fold(t * 9 - z * 5 + side);
    d = cut(d, t - (long ? LONG + 0.05 : CUFF), 0.025);
    if (!long) d = join(d, sock, 0.02);
    d = join(hips(x, y, z), d, 0.1);
    return cut(d, y - 3.105, 0.02);
  };
}
const beltR = (x, z) => (Math.hypot(x / 0.437, z / 0.303) - 1) * 0.35;
const belt = (x, y, z) => cut(cut(beltR(x, z) - 0.012, Math.abs(y - 3.135) - 0.058, 0.014), -0.05 - beltR(x, z), 0.01);
// Catcher's gear, worn over the uniform.
function vest(X, y, z) {
  const x = Math.abs(X), s = torso(x, y, z), w = 0.45 - 0.16 * smooth(3.75, 3.2, y) - 0.12 * smooth(4.35, 4.72, y), rib = Math.abs(((y * 4.6) % 1) - 0.5) * 2;
  let d = cut(s - 0.085 + 0.03 * smooth(0.72, 1, rib), Math.max(x - w, 0.03 - z), 0.06);
  d = join(d, cut(rod(x, y, z, 0.3, 4.62, 0.13, 0.52, 4.62, 0.0, 0.12, 0.13), x - 0.6, 0.04), 0.03); // shoulder caps
  return cut(cut(d, Math.max(3.14 - y - x * 0.25, y - 4.76 + x * 0.2), 0.05), collar(x, y, z) + 0.03, 0.03);
}
function guards(X, y, z) {
  const [t, o] = legAt(Math.abs(X), y), s = Math.min(rod(t, o, z, 1.2, 0, 0.02, 1.8, 0, 0.01, 0.215, 0.185), rod(t, o, z, 1.7, 0, 0.0, 2.95, 0, 0.01, 0.185, 0.12));
  const rib = Math.abs(((t * 3.6) % 1) - 0.5) * 2; let d = cut(s - 0.035 + 0.024 * smooth(0.78, 1, rib) * smooth(1.75, 1.85, t), Math.max(1.22 - t, t - 2.9), 0.05);
  d = join(d, egg(t, o, z, 1.5, 0, 0.17, 0.2, 0.19, 0.12), 0.05); d = join(d, rod(t, o, z, 1.7, 0, 0.15, 2.8, 0, 0.1, 0.075, 0.05), 0.07);
  return cut(d, -z - 0.01 + 0.05 * Math.cos(o * 9), 0.03);
}

// Head: origin at the top of the neck. The eyes and the mouth are drawn by the
// material, so they stay sharp at any distance.
function skull(X, y, z) {
  const x = Math.abs(X);
  let d = egg(x, y, z, 0, 0.485, -0.05, 0.288, 0.31, 0.335);
  d = join(d, egg(x, y, z, 0, 0.25, 0.055, 0.215, 0.27, 0.222), 0.13);
  d = join(d, rod(x, y, z, 0.15, 0.125, -0.02, 0.05, 0.035, 0.16, 0.07, 0.07), 0.1);        // jaw
  d = join(d, egg(x, y, z, 0, 0.015, 0.195, 0.08, 0.055, 0.062), 0.06);                     // chin
  d = join(d, egg(x, y, z, 0.13, 0.225, 0.165, 0.085, 0.075, 0.08), 0.09);                  // cheeks
  d = join(d, rod(x, y, z, 0.03, 0.44, 0.25, 0.165, 0.435, 0.185, 0.036, 0.03), 0.07);      // brow
  d = cut(d, -egg(x, y, z, 0.108, 0.345, 0.325, 0.07, 0.05, 0.055), 0.05);                  // eyes sit back a little,
  d = join(d, egg(x, y, z, 0.108, 0.345, 0.2, 0.068, 0.056, 0.068), 0.018);                 // and are round
  d = join(d, rod(x, y, z, 0, 0.4, 0.262, 0, 0.24, 0.33, 0.026, 0.04), 0.05);               // nose
  d = join(d, egg(x, y, z, 0, 0.23, 0.335, 0.047, 0.04, 0.044), 0.03); d = join(d, egg(x, y, z, 0.043, 0.218, 0.303, 0.03, 0.028, 0.036), 0.025);
  d = join(d, egg(x, y, z, 0, 0.12, 0.215, 0.11, 0.075, 0.07), 0.08);                       // mouth
  d = join(d, egg(x, y, z, 0, 0.142, 0.278, 0.07, 0.017, 0.02), 0.022); d = join(d, egg(x, y, z, 0, 0.103, 0.272, 0.056, 0.022, 0.024), 0.022);
  d = join(d, egg(x, y, z, 0.292, 0.325, -0.035 - (y - 0.325) * 0.25, 0.032, 0.092, 0.062), 0.022); d = cut(d, -egg(x, y, z, 0.326, 0.335, -0.022, 0.022, 0.056, 0.033), 0.018); // ears
  return join(d, rod(x, y, z, 0, -0.02, -0.045, 0, 0.16, -0.05, 0.118, 0.158), 0.07);
}
const line = (x, y, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))); return [Math.hypot(x - ax - dx * t, y - ay - dy * t), t]; };
const brows = (X, y, z) => { const x = Math.abs(X), [p, i] = line(x, y, 0.052, 0.414, 0.13, 0.43), [q, j] = line(x, y, 0.13, 0.43, 0.186, 0.405); return cut(skull(X, y, z) - 0.013, Math.max(Math.min(p - mix(0.017, 0.016, i), q - mix(0.016, 0.006, j)), 0.05 - z), 0.012); };
const ear = (x, y, z) => egg(x, y, z, 0.3, 0.325, -0.03, 0.09, 0.115, 0.088);
const HAIR = {
  short: (X, y, z) => { const x = Math.abs(X), front = mix(-0.115, 0.075, smooth(0.33, 0.43, y)), low = 0.2 - 0.15 * smooth(-0.1, -0.22, z); return cut(cut(skull(X, y, z) - 0.012 - 0.016 * smooth(0.1, 0.35, y), Math.max(low - y, z - front), 0.018), -ear(x, y, z), 0.012); },
  full: (X, y, z) => { const x = Math.abs(X), front = mix(-0.1, 0.05, smooth(0.33, 0.45, y)), low = 0.12 - 0.12 * smooth(-0.08, -0.2, z); return cut(cut(skull(X, y, z) - 0.048 - 0.008 * Math.sin(y * 30 + Math.atan2(x, z) * 6), Math.max(low - y, z - front), 0.045), -ear(x, y, z), 0.03); },
  long: (X, y, z) => { const x = Math.abs(X), a = Math.atan2(x, -z), d = cut(skull(X, y, z) - 0.045, Math.max(0.05 - y, z - 0.03), 0.04); return join(d, join(rod(x, y, z, 0.17, 0.3, -0.2, 0.17, -0.27, -0.24, 0.115, 0.05), rod(x, y, z, 0, 0.3, -0.27, 0.02, -0.36, -0.3, 0.13, 0.07), 0.08) - 0.008 * fold(a * 7 + y * 2), 0.08); },
  locs: (X, y, z) => { const a = Math.atan2(X, -z - 0.05), n = Math.round(a / 0.34), q = n * 0.34, r = 0.3 + 0.025 * Math.cos(n * 7), d = rod(X, y, z, Math.sin(q) * 0.27, 0.36, -0.05 - Math.cos(q) * 0.3, Math.sin(q) * (r + 0.03), -0.2 - 0.07 * Math.sin(n * 5), -0.06 - Math.cos(q) * (r + 0.03), 0.05, 0.036); return join(cut(d - 0.005 * Math.sin(y * 60), Math.abs(q) - 1.5, 0.02), cut(skull(X, y, z) - 0.035, Math.max(0.16 - y, z - 0.04), 0.03), 0.03); },
};
const lips = (x, y, z) => egg(x, y, z, 0, 0.122, 0.29, 0.078, 0.034, 0.09);
const BEARD = {
  full: (X, y, z) => { const x = Math.abs(X), d = skull(X, y, z) - 0.026 - 0.028 * smooth(0.1, -0.03, y) * smooth(0.02, 0.18, z), top = mix(0.186, 0.135, smooth(0.04, 0.11, x)) + 0.2 * smooth(0.15, 0.245, x); return cut(cut(cut(d, Math.max(y - top, -0.12 - y, 0.015 - z), 0.025), -lips(x, y, z), 0.012), -ear(x, y, z), 0.01); },
  goatee: (X, y, z) => { const x = Math.abs(X), d = skull(X, y, z) - 0.02 - 0.012 * smooth(0.06, -0.02, y); return cut(cut(d, Math.max(y - 0.183, -0.07 - y, x - 0.105 + 0.03 * smooth(0.05, -0.03, y), 0.1 - z), 0.03), -lips(x, y, z), 0.012); },
  mustache: (X, y, z) => { const x = Math.abs(X), [p, i] = line(x, y, 0, 0.176, 0.1, 0.138); return cut(skull(X, y, z) - 0.022, Math.max(p - mix(0.026, 0.013, i), 0.1 - z), 0.014); },
};
// Headgear. rim is the edge of a cap, a little lower at the back.
const rim = (y, z) => y - 0.44 - z * 0.22;
function crown(x, y, z) {
  let d = join(egg(x, y, z, 0, 0.51, -0.05, 0.328, 0.345, 0.378), egg(x, y, z, 0, 0.62, 0.075, 0.248, 0.222, 0.25), 0.12);
  return join(cut(d, -rim(y, z) - 0.06, 0.016), egg(x, y, z, 0, 0.862, -0.03, 0.034, 0.02, 0.034), 0.012);
}
// A thin curved plate: at(i, j) gives its middle, i across and j outward (0..1).
function plate(at, N, K, thick) {
  const o = { pos: [], nor: [], ao: [], idx: [] }, a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), P = (i, j) => at(Math.max(0, Math.min(1, i)), Math.max(0, Math.min(1, j)));
  for (const s of [1, -1]) {
    const base = o.pos.length / 3;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= K; j++) {
      const u = i / N, v = j / K, p = P(u, v); a.set(...P(u + 0.02, v)).sub(b.set(...P(u - 0.02, v))); n.set(...P(u, v + 0.02)).sub(b.set(...P(u, v - 0.02))); n.cross(a).normalize(); if (n.y < 0) n.negate();
      const edge = Math.min(1, (1 - v) * K) * 0.7 + 0.3; o.pos.push(p[0], p[1] + s * thick * edge, p[2]); o.nor.push(n.x * s, n.y * s, n.z * s); o.ao.push(s > 0 ? 1 : 0.4);
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < K; j++) { const q = base + i * (K + 1) + j, r = q + K + 1; s > 0 ? o.idx.push(q, q + 1, r, r, q + 1, r + 1) : o.idx.push(q, r, q + 1, r, r + 1, q + 1); }
  }
  for (let i = 0; i <= N; i++) { const p = P(i / N, 1), n = Math.hypot(p[0], p[2]) || 1; for (const s of [1, -1]) { o.pos.push(p[0] + (p[0] / n) * 0.004, p[1] + s * thick * 0.75, p[2] + (p[2] / n) * 0.004); o.nor.push(p[0] / n, s * 0.3, p[2] / n); o.ao.push(0.02); } } // front edge
  const e = (N + 1) * (K + 1) * 2; for (let i = 0; i < N; i++) o.idx.push(e + i * 2, e + i * 2 + 1, e + i * 2 + 2, e + i * 2 + 2, e + i * 2 + 1, e + i * 2 + 3);
  return o;
}
const bill = (len, wide, root, y0) => plate((u, v) => {
  const a = (u - 0.5) * Math.PI, s = Math.sin(a), c = Math.cos(a), x = mix(wide * s, wide * 0.97 * Math.sign(s) * Math.abs(s) ** 0.8, v), z = mix(root * c - 0.05, root * c - 0.05 + len * c ** 0.55, v);
  const out = Math.max(0, z - root + 0.05); return [x, y0 - mix(0.5, 1.15, v) * x * x - 0.1 * out - 0.16 * out * out, z];
}, 26, 7, 0.013);
function shell(X, y, z) { // batting helmet with two ear flaps
  const x = Math.abs(X); let d = join(egg(x, y, z, 0, 0.5, -0.05, 0.374, 0.42, 0.43), egg(x, y, z, 0, 0.6, 0.09, 0.285, 0.29, 0.28), 0.12);
  d = join(d, egg(x, y, z, 0.29, 0.29, -0.03, 0.092, 0.26, 0.24), 0.06);
  return cut(d, 0.03 + 0.17 * smooth(-0.08, -0.26, z) - y, 0.03);
}
function mask(X, y, z) { // catcher's helmet, open at the face
  const x = Math.abs(X); let d = join(egg(x, y, z, 0, 0.47, -0.05, 0.38, 0.445, 0.44), egg(x, y, z, 0, 0.12, 0.09, 0.285, 0.23, 0.27), 0.16);
  d = join(d, block(x, y, z, 0, 0.29, 0.26, 0.25, 0.24, 0.12, 0.1), 0.05);
  return cut(d, 0.17 * smooth(-0.05, -0.3, z) - 0.15 - y, 0.03);
}

// Hands. m points out of the palm, a toward the thumb, y along the arm.
const chain = (m, y, a, pts, k) => { let f = 9; for (let i = 0; i < pts.length - 1; i++) { const p = pts[i], q = pts[i + 1], s = rod(m, y, a, p[0], p[1], p[2], q[0], q[1], q[2], p[3], q[3]); f = i ? join(f, s, k) : s; } return f; };
function fist(m, y, a) { // closed around a bat that passes through the origin along a
  let d = join(rod(m, y, a, -0.005, -0.23, 0, -0.018, -0.15, 0, 0.088, 0.084), block(m, y, a, -0.05, -0.055, 0.0, 0.052, 0.125, 0.135, 0.05), 0.05);
  d = join(d, egg(m, y, a, 0.03, -0.12, 0.06, 0.05, 0.07, 0.06), 0.04);
  for (const [c, r, l] of [[0.1, 0.041, 0], [0.034, 0.042, 0.008], [-0.033, 0.041, 0.004], [-0.097, 0.036, -0.008]]) d = join(d, chain(m, y, a, [[-0.066, 0.035, c, r], [0.0, 0.092 + l, c, r], [0.08, 0.035, c, r * 0.95], [0.055, -0.045, c, r * 0.85]], 0.012), 0.01);
  return join(d, chain(m, y, a, [[0.035, -0.12, 0.09, 0.044], [0.088, -0.03, 0.125, 0.042], [0.098, 0.05, 0.075, 0.034]], 0.02), 0.02);
}
function palm(m, y, a) { // relaxed, fingers slightly curled
  let d = join(rod(m, y, a, 0, -0.24, 0, 0, -0.14, 0, 0.05, 0.062), block(m, y, a, 0.0, -0.045, 0.0, 0.044, 0.125, 0.118, 0.042), 0.06);
  d = join(d, egg(m, y, a, 0.03, -0.09, 0.075, 0.045, 0.085, 0.055), 0.04);
  for (const [c, r, l, k] of [[0.084, 0.037, 0.0, 0.0], [0.028, 0.039, 0.02, 0.012], [-0.029, 0.038, 0.01, 0.022], [-0.083, 0.032, -0.03, 0.03]]) d = join(d, chain(m, y, a, [[-0.004, 0.06, c, r], [0.018 + k, 0.155 + l, c * 1.06, r], [0.066 + k * 1.5, 0.215 + l, c * 1.04, r * 0.92], [0.11 + k * 1.2, 0.225 + l * 0.8, c, r * 0.82]], 0.014), 0.012);
  return join(d, chain(m, y, a, [[0.03, -0.09, 0.09, 0.044], [0.068, 0.01, 0.142, 0.04], [0.09, 0.09, 0.138, 0.032]], 0.02), 0.025);
}
// Shoes: origin at the ankle.
function boot(x, y, z) {
  let d = join(rod(x, y, z, 0, -0.07, -0.13, 0.015, -0.125, 0.3, 0.132, 0.1), egg(x, y, z, 0.018, -0.135, 0.33, 0.13, 0.105, 0.185), 0.08);
  d = join(d, rod(x, y, z, 0, -0.06, -0.06, 0, 0.1, -0.045, 0.132, 0.125), 0.05); d = join(d, rod(x, y, z, 0, 0.03, 0.06, 0.005, -0.045, 0.2, 0.075, 0.075), 0.05); // collar, tongue
  d = cut(d, y - 0.1, 0.025); d = cut(d, -0.17 - y, 0.01);
  const out = join(egg(x, 0, z, 0.018, 0, 0.27, 0.15, 1, 0.27), egg(x, 0, z, 0, 0, -0.1, 0.128, 1, 0.175), 0.1), sole = cut(out, Math.abs(y + 0.188) - 0.04 - 0.012 * smooth(0.35, 0.55, z), 0.018);
  return join(d, sole, 0.006);
}
// Glove: wrist at the bottom, fingers up, pocket facing +z, thumb at -x.
function mitt(x, y, z) {
  let d = join(egg(x, y, z, 0, 0.02, -0.03, 0.23, 0.2, 0.15), egg(x, y, z, 0.03, 0.24, -0.04, 0.31, 0.28, 0.14), 0.1);
  for (const [a, b, h, r] of [[-0.1, -0.12, 0.8, 0.088], [0.03, 0.035, 0.84, 0.09], [0.155, 0.185, 0.79, 0.088], [0.265, 0.315, 0.68, 0.082]]) d = join(d, chain(x, y, z, [[a, 0.3, -0.06, r * 1.12], [(a + b) / 2, 0.6, -0.04, r * 1.05], [b, h, 0.08, r * 0.92]], 0.03), 0.035);
  d = join(d, chain(x, y, z, [[-0.18, 0.05, 0, 0.115], [-0.36, 0.34, 0.06, 0.105], [-0.4, 0.62, 0.15, 0.085]], 0.03), 0.05);
  d = join(d, egg(x, y, z, -0.27, 0.56, 0.07, 0.17, 0.22, 0.05), 0.02); // web
  return cut(d, -egg(x, y, z, -0.04, 0.36, 0.17, 0.25, 0.31, 0.16), 0.07);
}
function bigMitt(x, y, z) { // catcher's
  const r = Math.hypot(x, y - 0.33), edge = Math.hypot(r - 0.35, z - 0.04) - 0.12;
  let d = join(egg(x, y, z, 0, 0.31, -0.06, 0.43, 0.43, 0.15), edge, 0.07); d = join(d, egg(x, y, z, 0, -0.03, -0.03, 0.2, 0.17, 0.14), 0.08);
  d = cut(d, -block(x, y, z, -0.17, 0.74, 0.05, 0.022, 0.2, 0.3, 0.02), 0.03);
  return cut(d, -egg(x, y, z, 0, 0.33, 0.17, 0.25, 0.26, 0.15), 0.06);
}

// ---- Sculpting, once per part and level of detail --------------------------
const cache = new Map();
export const memo = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
const both = (f, ...rest) => (x, y, z) => Math.min(f(x, y, z), ...rest.map((g) => g(x, y, z))); // what else keeps the light out
const longPants = pants(true), shortPants = pants(false);
const SOFT = { // shape, box, grid size near and far, material, neighbors that shade it
  shirt: [shirt, [-1.2, 3.05, -0.55, 1.2, 5.05, 0.55], 0.042, 0.085, M.shirt, both(shirt, neck)], arms: [arms, [-1.7, 2.65, -0.25, 1.7, 4.35, 0.25], 0.036, 0.075, M.arm, both(arms, shirt)], neck: [neck, [-0.35, 4.25, -0.4, 0.35, 5.3, 0.45], 0.034, 0.075, M.neck, both(neck, shirt)],
  long: [longPants, [-0.8, -0.05, -0.55, 0.8, 3.3, 0.55], 0.045, 0.09, M.legs], high: [shortPants, [-0.8, -0.1, -0.55, 0.8, 3.3, 0.55], 0.045, 0.09, M.legs],
  belt: [belt, [-0.52, 3.02, -0.4, 0.52, 3.25, 0.4], 0.03, 0.06, M.belt], vest: [vest, [-0.75, 3.0, -0.25, 0.75, 4.95, 0.7], 0.045, 0.09, M.gear], guards: [guards, [-0.85, 0, -0.3, 0.85, 2.0, 0.55], 0.042, 0.085, M.gear],
};
const headBox = [-0.5, -0.2, -0.62, 0.5, 1.1, 0.5];
const RIGID = {
  head: [skull, [-0.38, -0.3, -0.45, 0.38, 0.84, 0.45], 0.021, 0.045, M.face], brows: [brows, [-0.24, 0.37, 0.02, 0.24, 0.49, 0.36], 0.011, 0.03, M.hair],
  crown: [crown, [-0.42, 0.36, -0.5, 0.42, 1.0, 0.45], 0.026, 0.055, M.cap], shell: [shell, headBox, 0.025, 0.05, M.helmet], mask: [mask, headBox, 0.027, 0.055, M.mask],
  fist: [fist, [-0.2, -0.38, -0.22, 0.2, 0.2, 0.22], 0.021, 0.042, M.hand], palm: [palm, [-0.14, -0.38, -0.2, 0.24, 0.34, 0.24], 0.02, 0.042, M.hand], boot: [boot, [-0.24, -0.3, -0.36, 0.26, 0.2, 0.65], 0.025, 0.05, M.boot], mitt: [mitt, [-0.6, -0.25, -0.3, 0.55, 1.05, 0.35], 0.028, 0.055, M.leather], bigMitt: [bigMitt, [-0.6, -0.3, -0.35, 0.6, 0.95, 0.3], 0.032, 0.055, M.leather],
};
for (const k in HAIR) RIGID['hair-' + k] = [HAIR[k], [-0.46, -0.5, -0.58, 0.46, 0.9, 0.4], 0.026, 0.055, M.hair];
for (const k in BEARD) RIGID['beard-' + k] = [BEARD[k], [-0.36, -0.22, -0.05, 0.36, 0.42, 0.42], 0.018, 0.04, M.hair];

function part(name, far) {
  return memo(name + far, () => {
    const soft = SOFT[name], [f, box, a, b, mat, near] = soft || RIGID[name], g = sculpt(f, box, far ? b : a, near); g.mat = mat; g.tint = tints[name];
    if (soft) { g.bi = []; g.bw = []; for (let i = 0; i < g.pos.length; i += 3) { const w = weights(g.pos[i], g.pos[i + 1]); for (let j = 0; j < 4; j++) { g.bi.push(w[j]?.[0] ?? 0); g.bw.push(w[j]?.[1] ?? 0); } } }
    return g;
  });
}
// The inside of a glove is a little darker than its back.
const tints = {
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

// The body below the neck, as one skin over the skeleton. grip: fists for a bat.
export function bodyGeometry({ b, look, kind, grip, far }) {
  const g = new Bag(true), at = rest(b), move = soften(fitter(b)), gear = kind === 'catcher', high = gear || look.socks;
  for (const n of ['shirt', 'arms', 'neck', 'belt', high ? 'high' : 'long', ...(gear ? ['vest', 'guards'] : [])]) g.add(part(n, far), { move });
  for (const s of ['R', 'L']) {
    const m = s === 'R'; g.add(part(grip ? 'fist' : 'palm', far), { bone: B['hand' + s], move: moved(at['hand' + s], (v) => { v[0] = m ? v[0] : -v[0]; v[2] = -v[2]; }, mix(1, b.arm, 0.4)), flip: m });
    g.add(part('boot', far), { bone: B['foot' + s], move: moved(at['foot' + s], m && ((v) => { v[0] = -v[0]; }), 1.08 * mix(1, b.leg, 0.25)), flip: m });
  }
  return g.done();
}
export const inverses = (b) => { const at = rest(b); return BONES.map((n) => at[n].clone().invert()); };

// The head, with one of three hats: cap, helmet or mask.
export function headGeometry({ look, hat, far }) {
  const g = new Bag(), F = look.face, move = (p) => { // no two faces quite alike
    const low = smooth(0.3, 0.05, p[1]) * smooth(-0.2, 0, p[1]), nose = smooth(0.07, 0.01, Math.abs(p[0])) * smooth(0.27, 0.33, p[2]) * smooth(0.17, 0.2, p[1]) * smooth(0.4, 0.3, p[1]);
    p[0] *= 1 + F.jaw * low * 0.8 + nose * F.nose * 1.5; p[1] -= F.long * low * smooth(-0.05, 0.1, p[2]) * 0.22; p[2] += nose * F.nose * 0.25 + F.jaw * 0.05 * low;
  };
  g.add(part('head', far), { move }).add(part('brows', far), { move });
  const hair = look.hair === 'full' && hat !== 'cap' ? 'short' : look.hair;
  if (hair !== 'bald' && !(hat === 'mask' && hair === 'short')) g.add(part('hair-' + hair, far), { move: (p) => { move(p); if (p[1] > 0.38) { const k = smooth(0.38, 0.5, p[1]) * 0.13; p[0] *= 1 - k; p[1] -= k * 0.3; p[2] -= (p[2] + 0.05) * k; } if (hat !== 'cap') { const k = 0.1 * smooth(0.02, 0.14, p[1]); p[0] *= 1 - k; p[2] -= (p[2] + 0.05) * k; } } }); // tucked under the hat
  if (look.beard) g.add(part('beard-' + look.beard, far), { move });
  if (hat === 'cap') g.add(part('crown', far)).add(memo('brim', () => bill(0.47, 0.318, 0.376, 0.532)), { mat: M.bill });
  else if (hat === 'helmet') g.add(part('shell', far)).add(memo('peak', () => bill(0.32, 0.33, 0.42, 0.535)), { mat: M.peak });
  else g.add(part('mask', far)).add(cage());
  return g.done();
}
const fromThree = (list) => { const o = { pos: [], nor: [], ao: [], idx: [], mat: M.dark }; for (const q of list) { const n = o.pos.length / 3; o.pos.push(...q.attributes.position.array); o.nor.push(...q.attributes.normal.array); o.idx.push(...[...q.index.array].map((i) => i + n)); } o.ao = Array(o.pos.length / 3).fill(1); return o; };
const cage = () => memo('cage', () => {
  const bar = (pts) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 12, 0.014, 6), list = [];
  for (const y of [0.13, 0.215, 0.43]) list.push(bar([[-0.22, y, 0.3], [-0.14, y, 0.4], [0, y, 0.44], [0.14, y, 0.4], [0.22, y, 0.3]]));
  for (const x of [-0.17, -0.055, 0.055, 0.17]) { const z = 0.44 - x * x * 2.4; list.push(bar([[x, 0.08, z - 0.05], [x, 0.17, z], [x, x * x > 0.01 ? 0.3 : 0.215, z + 0.004], ...(x * x > 0.01 ? [[x, 0.46, z - 0.03]] : [[x, 0.216, z]])])); }
  return fromThree(list);
});
// Sculpts one more part each call, so a game never has to wait for one.
const queue = [false, true].flatMap((far) => [...Object.keys(SOFT), ...Object.keys(RIGID)].map((n) => [n, far]));
export function warm() { const q = queue.shift(); if (q) part(...q); return queue.length; }
export const gloveGeometry = (kind, far) => memo('glove' + kind + far, () => new Bag().add(part(kind === 'catcher' ? 'bigMitt' : 'mitt', far), { move: (p) => { p[1] -= 0.14; } }).done());

// ---- Material --------------------------------------------------------------
const VERT = `attribute vec3 spot,tint; attribute vec2 info; uniform vec3 pal[12]; varying vec3 vSpot,vTint; varying vec2 vInfo; varying vec3 vPal;`;
const FRAG = `uniform vec3 pal[12],iris,shade,cuffs; uniform vec2 gaze; uniform sampler2D backMap,teamMap; uniform float flip,under,band,pin,raglan,piping,stripe,sockBand,stubble,black,umpire,lid,mood,gloved,slant; varying vec3 vSpot,vTint,vPal; varying vec2 vInfo;
float edge(float a,float v){float w=fwidth(v)*.75+1e-5;return smoothstep(a-w,a+w,v);} // a clean line at any distance
float strip(float a,float b,float v){return edge(a,v)*(1.-edge(b,v));}
float hash(vec3 p){return fract(sin(dot(p,vec3(12.99,78.23,37.72)))*43758.5);}
float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec2 e=vec2(0.,1.);return mix(mix(mix(hash(i),hash(i+e.yxx),f.x),mix(hash(i+e.xyx),hash(i+e.yyx),f.x),f.y),mix(mix(hash(i+e.xxy),hash(i+e.yxy),f.x),mix(hash(i+e.xyy),hash(i+e.yyy),f.x),f.y),f.z);}
// soft: how much the surface glows like skin. rim: how much it catches the sky at its edges.
vec3 dress(int m,out float rough,out float bump,out float soft,out float rim){
  bool inner=!gl_FrontFacing; vec3 q=vSpot,c=vPal*vTint; float ax=abs(q.x),fr=step(0.,q.z); rough=.6; bump=0.; soft=0.; rim=.5;
  float dx=ax-.565,dy=q.y-4.53,t=dx*.469-dy*.883,o=dx*.883+dy*.469; // along an arm, across it
  if(m==20){ // jersey
    bool arm=t>.04&&o>-.226; rough=.9; if(arm&&t>.76)discard; bool inside=arm&&t>.55;
    float yoke=(ax-.2)*.894+(q.y-4.8)*.447,ang=arm?atan(q.z,o)*.2:q.x; vec3 body=mix(pal[5],pal[3],pin*(1.-edge(.04,abs(fract(ang*8.+.5)-.5)))*.7);
    bump=(noise(q*vec3(5.,9.,5.))-.5)*.008;
    if(arm){
      c=mix(body,pal[3],raglan*(q.y>4.2?edge(0.,yoke):1.)); float s=1.-umpire; c=mix(c,pal[4],strip(.7,.79,t)*s); c=mix(c,pal[3],strip(.66,.682,t)*s);
    } else {
      body=mix(body,pal[3],raglan*edge(0.,yoke)*step(4.2,q.y));
      float k0=(length(vec2(ax/.222,(q.z+.035)/.215))-1.)*.2+max(0.,mix(4.765,4.6,smoothstep(-.12,.12,q.z))-q.y),k1=(ax-(q.y-4.49)*.52)*.88+smoothstep(.05,-.05,q.z),kh=max(.07-abs(k0-k1),0.)/.07,k=kh*kh*.0175-min(k0,k1); // inside the collar
      if(k>0.&&q.y>4.3)discard; inside=k>-.12; float front=fr*step(k,-.045);
      body=mix(body,pal[4],piping*front*strip(.062,.08,ax)); body*=1.-.28*front*(1.-edge(.0045,abs(ax-.045)))*step(q.x*flip,0.);
      float b=length(vec2(q.x,mod(q.y+.02,.22)-.11)); body=mix(body,mix(vec3(.82,.8,.76),pal[4],.35)*(.7+.3*edge(.008,b)),front*(1.-edge(.0175,b)));
      vec2 uv=vec2(.5-q.x*flip/.92,(q.y-3.52)/1.0); // name and number
      if(fr<.5&&uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.){vec4 p=texture2D(backMap,uv);body=mix(body,p.rgb,p.a);}
      if(fr>.5&&umpire<.5){vec2 w=vec2(.5+q.x*flip/.96,(q.y-3.97)/.32);if(w.x>0.&&w.x<1.&&w.y>0.&&w.y<1.){vec4 p=texture2D(teamMap,vec2(w.x,.375+w.y*.625));body=mix(body,p.rgb,p.a);}
        vec2 n=vec2(.5+(q.x*flip-.23)/.34,(q.y-3.54)/.4);if(n.x>0.&&n.x<1.&&n.y>0.&&n.y<.74){vec4 p=texture2D(backMap,n);body=mix(body,p.rgb,p.a);}}
      c=mix(body,pal[4],edge(-.046,k)); c*=1.-.3*strip(-.05,-.043,k);
    }
    inner=inner&&inside;
  } else if(m==27){ // arms, bare or in sleeves
    float cloth=under; cloth*=1.-edge(1.775,t); c=mix(pal[1],shade,cloth); float wrist=strip(1.56,1.7,t)*band; c=mix(c,cuffs,wrist); cloth=max(cloth,wrist);
    soft=1.-cloth; rough=mix(.52,.82,cloth); c*=1.-.3*under*strip(1.755,1.763,t);
  } else if(m==28){ // neck, with the shirt worn under the jersey
    float hem=q.y-4.765+.12*smoothstep(0.,.2,q.z)*(1.-under*.35)-.05*smoothstep(0.,-.2,q.z); float skin=edge(0.,hem); c=mix(shade,pal[1],skin); c*=1.-.3*strip(-.034,-.028,hem); soft=skin; rough=mix(.85,.52,skin);
  } else if(m==21){ // pants
    float t=(ax-.25)*.05695+(q.y-3.)*-.99838,o=(ax-.25)*.99838+(q.y-3.)*.05695; rough=.92; c=pal[6]; float side=step(0.,o); if(t>2.92)discard;
    bump=(noise(q*vec3(5.,8.,5.))-.5)*.008;
    c=mix(c,pal[3],stripe*side*(1.-edge(.026,abs(q.z+.01)))*edge(.0,t)); c=mix(c,pal[4],stripe*side*strip(.034,.046,abs(q.z+.01))*edge(.0,t));
    c*=1.-.2*(1.-edge(.0045,abs(q.z-.12-t*.12)))*side*strip(-.05,.3,t); // front pockets
    vec2 w=vec2(ax-.215,q.y-2.93); float pocket=max(abs(w.x)-.085,abs(w.y+.03)-.095); c*=1.-.22*(1.-fr)*(1.-edge(.004,abs(pocket))); c=mix(c,vec3(.55),(1.-fr)*(1.-edge(.0095,length(w-vec2(0.,.035)))));
    c*=1.-.2*fr*strip(2.72,3.08,q.y)*(1.-edge(.004,ax)); c*=1.-.2*(sockBand>-.5?strip(1.77,1.778,t):strip(2.86,2.868,t));
    if(sockBand>-.5&&t>1.832){c=mix(pal[3],pal[4],max(strip(2.03,2.1,t),strip(2.15,2.22,t))*sockBand);c*=1.-.35*(1.-smoothstep(1.832,1.87,t));rough=.88;bump=sin(atan(q.z,ax-.25)*46.)*.0008;}
  } else if(m==29){ // belt
    float loop=1.-edge(.02,abs(mod(atan(q.x,q.z)+.35,.9)-.45)); c=mix(umpire>.5?vec3(.02):mix(vec3(.02),pal[3],.35),pal[6],loop); rough=mix(.35,.9,loop);
    if(q.z>0.&&ax<.09){float r=max(ax/.085,abs(q.y-3.135)/.052);c=mix(c,vec3(.72,.7,.64),strip(.6,.97,r));rough=.25;}
  } else if(m==22){ // cap
    float a=atan(q.x,q.z+.05)/1.0472; c=pal[3]; float low=q.y-.44-q.z*.22; if(low<0.)discard; float seam=abs(fract(a+1.)-.5); seam=.5-seam; rough=.88; bump=-.004*(1.-smoothstep(0.,.02,seam)); c*=1.-.25*(1.-edge(.006,seam)); c*=1.-.12*strip(.03,.038,seam)-.12*strip(.03,.036,low);
    vec2 h=vec2(abs(fract(a+.5)-.5)*2.*.33,q.y-.73); c*=1.-.6*(1.-edge(.011,length(h))); // eyelets
    if(length(q.xz-vec2(0.,-.04))<.036&&q.y>.8)c=pal[11];
    vec2 w=vec2(.5+q.x*flip/.25,(q.y-.545)/.21); if(q.z>0.&&w.x>0.&&w.x<1.&&w.y>0.&&w.y<1.){vec4 p=texture2D(teamMap,vec2(w.x*.1875,w.y*.375));c=mix(c,p.rgb,p.a);}
  } else if(m==11){ // bill
    if(vInfo.y<.1)c=mix(pal[4],pal[3],step(distance(pal[4],c),.02)); else {    float r=length(vec2(q.x*1.12,q.z-.12)); rough=.85; c*=1.-.14*(1.-edge(.12,abs(fract(r*19.)-.5)))*step(.3,r)*step(.7,vInfo.y); c*=mix(.6,1.,step(.7,vInfo.y));}
  } else if(m==23){ // face
    c=pal[1]; rough=.5; soft=1.; rim=.35; float s=q.x<0.?-1.:1.;
    c=mix(c,c*vec3(1.05,.8,.74),(1.-smoothstep(.02,.1,length(vec2(ax-.15,q.y-.225))))*fr*.55+(1.-smoothstep(.01,.06,length(vec2(q.x,q.y-.235))))*fr*.45+smoothstep(.27,.31,ax)*.5); // warm cheeks, nose, ears
    float beard=smoothstep(.2,.15,q.y-smoothstep(.1,.25,ax)*.16)*smoothstep(-.04,.05,q.z)*smoothstep(-.12,-.02,q.y)*smoothstep(.03,.05,length(vec2(q.x*.55,q.y-.122)));
    c=mix(c,mix(pal[2],c,.35),beard*stubble*.5);
    c=mix(c,pal[2],smoothstep(.0,-.06,q.z-.06*step(.4,q.y))*smoothstep(.1,.2,q.y+smoothstep(-.08,-.2,q.z)*.12)*(1.-smoothstep(.29,.3,ax))*.7); // short hair at the sides
    c*=1.-.3*smoothstep(.41,.52,q.y); // shade under the hat
    float wide=smoothstep(.085,.0,ax),my=.1225+mood*.024*(ax*ax/.006)*.55-.004*wide; // lips and mouth
    float lip=1.-smoothstep(.75,1.05,length(vec2(ax/.075,(q.y-my)/(q.y>my?.024:.032)))); c=mix(c,c*vec3(.93,.66,.62),lip*.7*fr);
    float gap=.0042*(1.-pow(min(ax/.084,1.),3.)); c=mix(c,pal[1]*vec3(.2,.1,.09),(1.-edge(gap,abs(q.y-my)))*step(ax,.084)*fr); c*=1.-.35*(1.-smoothstep(0.,.02,length(vec2(ax-.09,q.y-my-.002))))*fr;
    if(q.z>.08){ // eyes
      vec2 e=vec2(ax-.108,q.y-.345); float u=e.x/.0625,arch=max(0.,1.-u*u),tilt=slant*.007*u,lo=-.027*pow(arch,.7)+tilt,top=mix(lo,.0345*pow(arch,.55)+tilt,lid),in_=edge(lo,e.y)*(1.-edge(top,e.y))*step(abs(u),1.);
      c=mix(c,vec3(.012),black*(1.-smoothstep(.85,1.,length(vec2((ax-.118)/.048,(q.y-.27)/.0135))))*.92);
      c*=1.-.22*(1.-smoothstep(.0,.012,abs(e.y-top-.017)))*step(abs(u),1.)*lid; c*=1.-.18*(1.-smoothstep(.0,.014,abs(e.y-lo+.008)))*step(abs(u),.9); // folds of the lids
      vec2 g=vec2(e.x-gaze.x*s,e.y-.003-gaze.y); float r=length(g); vec3 eye=vec3(.8,.78,.75)*(.62+.38*smoothstep(.0,.02,top-e.y))*(1.-.15*smoothstep(.6,1.,abs(u)));
      vec3 col=iris*(.75+.9*smoothstep(.01,-.024,g.y)); col=mix(col,vec3(.008),strip(.0235,.05,r)*.85); col=mix(col,vec3(.004),1.-edge(.0125,r)); eye=mix(eye,col,1.-edge(.0275,r));
      eye=mix(eye,vec3(1.6),1.-edge(.0062,length(vec2(q.x-s*.108-gaze.x+.010*flip,e.y-.0135)))); c=mix(c,eye,in_); rough=mix(rough,.16,in_); soft*=1.-in_;
      c=mix(c,vec3(.02,.012,.01),strip(top-.0015,top+.0085*(.55+.45*smoothstep(-1.,.8,u)),e.y)*step(abs(u),1.09)*.95);
    }
  } else if(m==24){ // shoes
    c=pal[8]; rough=.42; if(q.y<-.162){c=vec3(.84,.83,.8);rough=.7; c*=1.-.35*strip(-.2,-.193,q.y);} else {
      float s=q.z*.75+q.y; c=mix(c,pal[4],strip(.03,.085,s)*step(.075,ax)*step(-.15,q.y)*(1.-umpire)); c*=1.-.3*(1.-edge(.004,abs(q.z-.36+ax*ax*3.)))*step(-.14,q.y);
      c=mix(c,vec3(.86),(1.-edge(.05,abs(q.x-.01)))*strip(.06,.27,q.z)*step(.45,fract(q.z*19.))*step(-.08,q.y)); }
  } else if(m==25||m==31||m==32){ // hard hats
    c=pal[3]; rough=.2; rim=1.; float gap=-9.,low=.17*smoothstep(-.08,-.26,q.z);
    if(m==25){vec3 b=abs(q-vec3(0.,.13,.5))-vec3(.51,.28,.255);gap=max(.09-length(max(b,0.))-min(max(b.x,max(b.y,b.z)),0.),.09+low-q.y);gap=max(gap,ax>.2?.034-length(q.yz-vec2(.31,-.03)):-9.);}
    if(m==32){vec3 b=abs(q-vec3(0.,.29,.5))-vec3(.115,.1,.275);gap=max(.085-length(max(b,0.))-min(max(b.x,max(b.y,b.z)),0.),low-.09-q.y);}
    if(gap>0.||m==25&&ax<.25&&q.y<.36&&q.z>-.22)discard; c=mix(c,vec3(.01),(1.-edge(.014,abs(abs(q.x)-.1)))*strip(.12,.2,-q.z)*step(.7,q.y));
    vec2 w=vec2(.5+q.x*flip/.27,(q.y-.6)/.24); if(q.z>.1&&w.x>0.&&w.x<1.&&w.y>0.&&w.y<1.&&umpire<.5){vec4 p=texture2D(teamMap,vec2(w.x*.1875,w.y*.375));c=mix(c,p.rgb,p.a);} if(m==32)c=mix(c,pal[4],strip(.03,.075,ax)*(1.-umpire)*step(q.z,.1)); c*=1.-.55*edge(-.016,gap);
  } else if(m==26){ // pads
    c=pal[3]; rough=.45; rim=.8; if(q.y>2.9){float p=abs(fract(q.y*4.6)-.5)*2.;c=mix(c,pal[4],strip(.075,.1,ax));c*=1.-.5*smoothstep(.82,1.,p);} else {float t=3.-q.y;c=mix(c,pal[4],strip(1.62,1.7,t));c*=1.-.5*smoothstep(.84,1.,abs(fract(t*3.6)-.5)*2.)*step(1.75,t);}
  } else if(m==2){float s=atan(q.x,q.z+.05); rough=.62; bump=sin(s*52.+q.y*9.)*.0011; c*=.86+.22*noise(vec3(s*16.,q.y*5.,1.));}
  else if(m==9){ // hands
    if(gloved>.5){rough=.6;c=mix(c,pal[4],strip(-.225,-.13,q.y)*step(.2,distance(pal[4],pal[9])));c*=1.-.3*strip(-.125,-.118,q.y);} else {soft=1.;rough=.52;c=mix(c,c*vec3(1.04,.84,.78),smoothstep(.02,.2,q.y)*.5);}
  } else if(m==7){ // gloves: laces, seams and a web between thumb and fingers
    rough=.58; rim=.6; bump=(noise(q*22.)-.5)*.0012; c*=mix(.55,1.08,smoothstep(.25,.9,vInfo.y)); vec3 lace=mix(c*1.7,vec3(.62,.45,.27),.55);
    c*=1.-.35*strip(-.075,-.068,q.y)-.35*(1.-edge(.005,abs(q.y-.3-.25*q.x*q.x)))*step(q.z,-.05)*step(-.2,q.x); c=mix(c,lace,strip(-.2,-.12,q.y)*.75);
    float w=step(q.x,-.13)*step(.34,q.y)*step(q.y,.8)*step(-.46,q.x); if(w>.5&&abs(q.z-.07)<.09){vec2 g=abs(fract(mat2(.707,.707,-.707,.707)*q.xy*9.)-.5); c=mix(c,lace,1.-edge(.1,min(g.x,g.y)));c*=1.-.45*strip(.1,.16,min(g.x,g.y));}
    c=mix(c,lace,(1.-edge(.012,abs(q.y-.665-.12*q.x)))*step(.45,fract(q.x*13.))*step(-.18,q.x)*step(q.x,.34));
  } else if(m==10){rough=.25;} else if(m==1){soft=1.;rough=.52;}
  if(inner){c*=.35;rim=0.;soft=0.;rough=.95;} // inside a sleeve or a hat
  return c;
}
vec3 crease(vec3 eye,vec3 n,float h){vec3 a=dFdx(eye),b=dFdy(eye),r=cross(b,n),s=cross(n,a);float d=dot(a,r)*(gl_FrontFacing?1.:-1.);vec3 g=sign(d)*(dFdx(h)*r+dFdy(h)*s);return normalize(abs(d)*n-g);}`;
// Skin lets some light through, so its shadows turn warm instead of gray. Edges
// that face away from the camera pick up a little sky.
const GLOW = `float open=mix(mix(.3,.55,kitSoft),1.,vInfo.y<.1?.8:vInfo.y); reflectedLight.indirectDiffuse*=open; reflectedLight.directDiffuse*=mix(.7,1.,vInfo.y<.1?1.:vInfo.y); reflectedLight.indirectSpecular*=open;
#if NUM_DIR_LIGHTS > 0
  { float nl=dot(normal,directionalLights[0].direction),wrap=smoothstep(-.55,.45,nl)-smoothstep(0.,.9,nl)*.9; reflectedLight.indirectDiffuse+=diffuseColor.rgb*directionalLights[0].color*max(wrap,0.)*open*mix(vec3(.018),vec3(.15,.075,.05),kitSoft); }
#endif
{ float f=pow(1.-saturate(dot(normal,normalize(vViewPosition))),3.); reflectedLight.indirectDiffuse+=(diffuseColor.rgb*.75+.02)*vec3(.72,.86,1.)*f*kitRim*open*(.6+.4*normal.y); }`;

const blank = memo('blank', () => new THREE.DataTexture(new Uint8Array(4), 1, 1));
export const COLORS = ['plain', 'skin', 'hair', 'main', 'trim', 'jersey', 'pants', 'leather', 'shoe', 'hand', 'dark', 'bill'];
export function kitMaterial(u) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, side: THREE.DoubleSide, shadowSide: THREE.BackSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT).replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot=spot;vTint=tint;vInfo=info;vPal=info.x<12.?pal[int(info.x+.5)]:vec3(1.);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG)
      .replace('#include <color_fragment>', 'float kitRough,kitBump,kitSoft,kitRim; diffuseColor.rgb=dress(int(vInfo.x+.5),kitRough,kitBump,kitSoft,kitRim);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=kitRough;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=crease(-vViewPosition,normal,kitBump);')
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + GLOW);
  };
  m.customProgramCacheKey = () => 'kit';
  return m;
}
export function kitUniforms(colors, o) {
  const u = { pal: { value: COLORS.map((c) => new THREE.Color(colors[c] || '#ffffff')) }, backMap: { value: o.back || blank }, teamMap: { value: o.team || blank }, flip: { value: 1 }, iris: { value: new THREE.Color(o.iris || '#4a2c17') }, shade: { value: new THREE.Color(o.shade || colors.main) }, cuffs: { value: new THREE.Color(o.cuffs || colors.trim) }, gaze: { value: new THREE.Vector2() }, lid: { value: 1 } };
  for (const k of ['under', 'band', 'pin', 'raglan', 'piping', 'stripe', 'sockBand', 'stubble', 'black', 'umpire', 'mood', 'gloved', 'slant']) u[k] = { value: +(o[k] || 0) };
  return u;
}
