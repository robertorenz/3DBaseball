// A ball player built from simple parts. Poses only say where the hips, hands
// and feet are; elbows and knees are solved each frame (two-bone IK).
// Local space: +z is forward, +x is the player's left, feet at y = 0.
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const UPPER = 1.0, FORE = 0.98, THIGH = 1.5, SHIN = 1.5;
const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
const shiny = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.05 });

// ---- Geometry helpers ------------------------------------------------------
export function paint(geo, color) { // color: css string or (x, y, z) => css string
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, c = new Float32Array(p.count * 3), k = new THREE.Color();
  for (let i = 0; i < p.count; i += 3) {
    const y = (Math.min(p.getY(i), p.getY(i + 1), p.getY(i + 2)) + Math.max(p.getY(i), p.getY(i + 1), p.getY(i + 2))) / 2, // middle of the row: keeps stripes level
      z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3, x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3;
    k.set(typeof color === 'function' ? color(x, y, z) : color);
    for (let j = 0; j < 3; j++) { c[(i + j) * 3] = k.r; c[(i + j) * 3 + 1] = k.g; c[(i + j) * 3 + 2] = k.b; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
export function merge(list) {
  const out = new THREE.BufferGeometry();
  for (const n of ['position', 'normal', 'color']) {
    const a = new Float32Array(list.reduce((s, g) => s + g.attributes[n].array.length, 0)); let o = 0;
    for (const g of list) { a.set(g.attributes[n].array, o); o += g.attributes[n].array.length; }
    out.setAttribute(n, new THREE.BufferAttribute(a, 3));
  }
  return out;
}
const lathe = (pts, seg = 14) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
const ball = (r, sx, sy, sz, x = 0, y = 0, z = 0, a = 14, b = 10) => new THREE.SphereGeometry(r, a, b).scale(sx, sy, sz).translate(x, y, z);
function limb(r0, r1, L, color, bulge = 0) {
  const pts = [[0.001, -r0 * 0.9]];
  for (let i = 1; i < 4; i++) { const a = (i / 4) * Math.PI / 2; pts.push([r0 * Math.sin(a), -r0 * 0.9 * Math.cos(a)]); }
  for (let i = 0; i <= 10; i++) { const k = i / 10; pts.push([r0 + (r1 - r0) * k + bulge * Math.sin(Math.PI * Math.min(1, k * 1.3)), L * k]); }
  for (let i = 1; i < 4; i++) { const a = (i / 4) * Math.PI / 2; pts.push([r1 * Math.cos(a), L + r1 * 0.9 * Math.sin(a)]); }
  pts.push([0.001, L + r1 * 0.9]);
  return paint(lathe(pts, 12), color);
}

const cache = new Map();
const memo = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };

function parts(u) {
  const { jersey, pants, main, trim, skin, kind } = u, key = Object.values(u).join();
  const gear = kind === 'catcher';
  return memo(key, () => {
    const torso = [paint(lathe([[0.001, -0.06], [0.36, -0.05], [0.4, 0.1], [0.43, 0.45], [0.53, 1.0], [0.56, 1.28], [0.5, 1.5], [0.3, 1.66], [0.17, 1.72], [0.001, 1.73]], 20).scale(1, 1, 0.7),
      (x, y) => (y > 1.62 ? trim : jersey))];
    torso.push(paint(new THREE.CylinderGeometry(0.14, 0.17, 0.3, 10).translate(0, 1.78, 0.03), skin));
    if (!gear && kind !== 'umpire') torso.push(paint(new THREE.BoxGeometry(0.035, 1.2, 0.02).translate(0, 0.72, 0.352).rotateX(0.04), trim));
    if (gear) torso.push(paint(ball(0.55, 0.92, 1.25, 0.5, 0, 0.85, 0.2), (x, y) => (Math.abs((y * 5) % 1) < 0.22 ? trim : main)));
    const pelvis = [paint(ball(0.44, 1, 0.8, 0.8, 0, -0.06, 0), pants), paint(new THREE.CylinderGeometry(0.43, 0.44, 0.13, 20).scale(1, 1, 0.8).translate(0, 0.1, 0), '#1b1d20')];

    const face = [paint(ball(0.33, 0.93, 1.16, 1, 0, 0.3, 0.02, 18, 14), skin), paint(ball(0.05, 0.8, 1, 1.2, 0, 0.27, 0.35), skin)];
    for (const s of [-1, 1]) {
      face.push(paint(ball(0.036, 1.1, 0.9, 0.6, s * 0.115, 0.34, 0.316, 8, 6), '#17130f'));
      face.push(paint(ball(0.07, 0.45, 1, 0.8, s * 0.31, 0.29, 0), skin));
    }
    face.push(paint(ball(0.335, 0.97, 0.9, 0.98, 0, 0.31, -0.035), (x, y, z) => (y > 0.16 && z < 0.02 ? '#2a1c14' : skin)));
    const lid = (o, r) => [paint(new THREE.SphereGeometry(r, 18, 9, 0, 6.29, 0, Math.PI / 2).scale(0.97, 0.98, 1.06).translate(0, 0.4, 0), main),
      paint(new THREE.CylinderGeometry(0.3, 0.3, 0.03, 18, 1, false, -Math.PI / 2, Math.PI).scale(1, 1, 1.35).rotateX(0.16).translate(0, 0.41, 0.17), o)];
    const cap = merge([...face, ...lid(trim, 0.355), paint(ball(0.035, 1, 0.6, 1, 0, 0.755, 0), trim)]);
    const helmet = merge([...face, ...lid(main, 0.39), paint(ball(0.2, 0.42, 1, 0.95, 0.33, 0.3, 0.02), main), paint(ball(0.2, 0.42, 1, 0.95, -0.33, 0.3, 0.02), main)]);
    let head = cap;
    if (gear || kind === 'umpire') {
      const cage = [];
      for (const y of [0.1, 0.24, 0.38]) cage.push(paint(new THREE.TorusGeometry(0.37, 0.022, 5, 16, Math.PI).rotateX(Math.PI / 2).translate(0, y, 0.06), '#24282b'));
      for (const x of [-0.14, 0.14]) cage.push(paint(new THREE.BoxGeometry(0.03, 0.4, 0.03).translate(x, 0.24, 0.41), '#24282b'));
      head = merge([...face, paint(new THREE.SphereGeometry(0.39, 18, 10, 0, 6.29, 0, 1.9).translate(0, 0.34, -0.03).scale(1, 1, 1), (x, y, z) => (z > 0.12 && y < 0.55 ? '#24282b' : main)), ...cage]);
    }
    const hand = (g) => merge([g, paint(ball(0.125, 0.9, 1.25, 0.75, 0, FORE + 0.06, 0), skin)]);
    return {
      torso: merge(torso), pelvis: merge(pelvis), head, helmet,
      upper: limb(0.2, 0.15, UPPER, (x, y) => (y < 0.6 ? jersey : y < 0.7 ? trim : skin), 0.02),
      fore: hand(limb(0.145, 0.095, FORE, (x, y) => (y > 0.76 && y < 0.88 ? main : skin), 0.02)),
      thigh: limb(0.3, 0.205, THIGH, pants, 0.03),
      shin: limb(0.205, 0.115, SHIN, (x, y) => (gear ? (y > 0.05 ? main : pants) : y < 0.6 ? pants : y > 0.75 && y < 0.9 ? trim : main), 0.03),
      foot: merge([paint(ball(0.16, 0.95, 0.72, 2.25, 0, -0.07, 0.17), '#17191b'), paint(new THREE.BoxGeometry(0.25, 0.05, 0.62).translate(0, -0.19, 0.17), '#e9e6dc')]),
    };
  });
}
const gloveGeo = memo('glove', () => merge([
  paint(ball(0.29, 0.95, 1.12, 0.42, 0, 0.16, 0), '#8a4b22'), paint(ball(0.2, 0.9, 1.05, 0.4, 0, 0.17, 0.06), '#5e3014'),
  paint(ball(0.1, 0.8, 1.7, 0.8, -0.27, 0.1, 0.05), '#8a4b22')]));
const batGeo = memo('bat', () => paint(lathe([[0.001, -0.3], [0.075, -0.29], [0.075, -0.25], [0.043, -0.2], [0.043, 0.6], [0.07, 1.3], [0.108, 1.9], [0.112, 2.35], [0.09, 2.48], [0.001, 2.5]], 12), (x, y) => (y < 0.45 ? '#26211c' : '#c99a5b')));

function textTexture(text, color, outline, w, h, font) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  x.lineWidth = h * 0.09; x.strokeStyle = outline; x.strokeText(text, w / 2, h * 0.54, w * 0.94);
  x.fillStyle = color; x.fillText(text, w / 2, h * 0.54, w * 0.94);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const backGeo = memo('back', () => new THREE.CylinderGeometry(0.555, 0.48, 0.72, 10, 1, true, Math.PI - 0.62, 1.24).scale(1, 1, 0.72).translate(0, 0.98, 0));
const chestGeo = memo('chest', () => new THREE.CylinderGeometry(0.57, 0.545, 0.26, 10, 1, true, -0.72, 1.44).scale(1, 1, 0.72).translate(0, 1.14, 0));

// ---- Poses -----------------------------------------------------------------
// Flat layout so poses can be blended: hip3 hipYaw lean side yaw headYaw
// headPitch, right hand3, left hand3, right foot3, left foot3, foot yaws, bat3
const BASE = { hip: [0, 3.08, 0], hipYaw: 0, lean: 0.04, side: 0, yaw: 0, head: [0, 0], hr: [-0.72, 2.75, 0.25], hl: [0.72, 2.75, 0.25], fr: [-0.42, 0.22, 0], fl: [0.42, 0.22, 0], feet: [-0.2, 0.2], bat: [0, 1, 0] };
export function pose(o) {
  const p = { ...BASE, ...o };
  if (o.grip) { // both hands on the bat, right hand on top
    const n = Math.hypot(...p.bat), d = p.bat.map((v) => v / n);
    p.hl = o.grip; p.hr = o.grip.map((v, i) => v + d[i] * 0.3); p.bat = d;
  }
  return Float32Array.from([...p.hip, p.hipYaw, p.lean, p.side, p.yaw, ...p.head, ...p.hr, ...p.hl, ...p.fr, ...p.fl, ...p.feet, ...p.bat]);
}
const Z_SLOTS = [2, 11, 14, 17, 20];

export const POSES = {
  stand: pose({}),
  ready: pose({ hip: [0, 2.4, -0.35], lean: 0.8, head: [0, -0.62], hr: [-0.55, 2.0, 0.95], hl: [0.55, 2.0, 0.95], fr: [-0.95, 0.22, 0], fl: [0.95, 0.22, 0.1], feet: [-0.4, 0.4] }),
  crouch: pose({ hip: [0, 1.25, -0.35], lean: 0.32, head: [0, -0.15], hr: [-0.55, 1.35, 0.1], hl: [0.12, 2.1, 1.35], fr: [-0.72, 0.22, 0.05], fl: [0.72, 0.22, 0.05], feet: [-0.6, 0.6] }),
  umpire: pose({ hip: [0, 2.5, -0.3], lean: 0.62, head: [0, -0.45], hr: [-0.62, 1.85, 0.55], hl: [0.62, 1.85, 0.55], fr: [-0.8, 0.22, 0], fl: [0.8, 0.22, 0.2], feet: [-0.4, 0.4] }),
  stance: pose({ hip: [-0.12, 2.72, -0.05], lean: 0.24, yaw: -0.38, hipYaw: -0.1, head: [1.35, 0.05], grip: [-0.72, 4.35, 0.55], bat: [-0.35, 0.9, -0.28], fr: [-0.95, 0.22, 0], fl: [0.95, 0.22, 0.1], feet: [-0.05, 0.5] }),
  load: pose({ hip: [-0.36, 2.7, -0.05], lean: 0.24, yaw: -0.62, hipYaw: -0.28, head: [1.6, 0.05], grip: [-1.0, 4.45, 0.35], bat: [-0.2, 0.9, 0.1], fr: [-0.95, 0.22, 0], fl: [0.7, 0.5, 0.15], feet: [-0.05, 0.4] }),
  bunt: pose({ hip: [0.1, 2.45, 0.1], lean: 0.3, yaw: 0.95, hipYaw: 0.5, head: [0.4, 0.05], hl: [0.75, 3.2, 1.0], hr: [0.75, 3.3, 2.1], bat: [0, 0.1, 1], fr: [-0.7, 0.22, -0.1], fl: [0.95, 0.22, 0.3], feet: [0.6, 0.9] }),
  set: pose({ hip: [0, 3.05, 0], hipYaw: -0.5, yaw: -0.55, head: [0.5, -0.05], hr: [-0.42, 3.95, 0.62], hl: [-0.3, 3.95, 0.72], fr: [-0.1, 0.22, 0], fl: [0.35, 0.22, 0.5], feet: [-1.1, -0.4] }),
  joy: pose({ hr: [-0.9, 6.3, 0.2], hl: [0.9, 6.3, 0.2], head: [0, 0.25], lean: -0.05 }),
};
const P = POSES;
// Squared to bunt with the barrel at bl, in the batter's local space.
export function holdBunt(bl) {
  const y = Math.max(1.5, Math.min(4.6, bl.y)), z = Math.max(1.7, Math.min(3.5, bl.z)), p = POSES.bunt, low = Math.max(0, 3 - y);
  p[1] = 2.6 - low * 0.35; p[4] = 0.28 + low * 0.16;
  p[12] = 0.75; p[13] = y + 0.12; p[14] = z - 1.75; p[9] = 0.75; p[10] = y + 0.02; p[11] = z - 0.75;
  p[23] = 0.03; p[24] = -0.08; p[25] = 1;
}
export const PITCH_RELEASE = 1.15, PITCH_HOLD = 0.5;
export const CLIPS = {
  pitch: [
    [0, P.set],
    [0.5, pose({ hip: [0, 3.1, 0.05], hipYaw: -1.55, yaw: -1.7, lean: 0.08, head: [1.6, 0], hr: [-0.72, 4.2, 0.02], hl: [-0.7, 4.2, 0.22], fr: [0, 0.22, 0], fl: [-0.75, 1.85, 0.42], feet: [-1.5, -1.3] })],
    [0.9, pose({ hip: [0, 2.6, 1.9], hipYaw: -1.0, yaw: -1.65, lean: 0.02, side: -0.1, head: [1.55, 0], hr: [-0.75, 4.9, 0.4], hl: [0.05, 4.5, 3.9], fr: [0, 0.26, 0.05], fl: [0.05, 0.3, 4.4], feet: [-1.4, 0] })],
    [1.02, pose({ hip: [0, 2.5, 2.6], hipYaw: -0.25, yaw: -0.75, lean: 0.12, side: 0.12, head: [0.7, 0], hr: [-1.55, 5.1, 1.75], hl: [0.75, 4.2, 3.5], fr: [-0.05, 0.4, 0.2], fl: [0.05, 0.22, 4.7], feet: [-1, 0] })],
    [1.15, pose({ hip: [0, 2.5, 3.1], hipYaw: 0.05, yaw: 0.25, lean: 0.45, side: 0.22, head: [-0.2, -0.35], hr: [-1.25, 5.55, 4.75], hl: [0.85, 3.6, 3.5], fr: [-0.2, 0.7, 0.8], fl: [0.05, 0.22, 4.8], feet: [-0.6, 0] })],
    [1.36, pose({ hip: [0.1, 2.45, 3.6], hipYaw: 0.3, yaw: 0.95, lean: 1.0, head: [-0.7, -0.8], hr: [0.75, 2.3, 4.9], hl: [1.05, 3.1, 3.1], fr: [-0.7, 1.5, 2.2], fl: [0.05, 0.22, 4.8], feet: [-0.3, 0] })],
    [1.75, pose({ hip: [0, 2.6, 4.3], lean: 0.6, head: [0, -0.45], hr: [-0.5, 2.4, 5.2], hl: [0.6, 2.5, 5.2], fr: [-0.85, 0.22, 4.4], fl: [0.55, 0.22, 4.7] })],
  ],
  throw: [
    [0, pose({ hip: [0, 2.9, 0], yaw: -0.5, hr: [-0.4, 3.9, 0.7], hl: [0.1, 3.9, 0.8] })],
    [0.17, pose({ hip: [0, 2.8, -0.1], hipYaw: -0.8, yaw: -1.35, side: -0.05, head: [1.3, 0], hr: [-1.0, 5.1, -0.9], hl: [0.4, 4.6, 1.5], fr: [-0.3, 0.22, -0.8], fl: [0.2, 0.4, 1.3], feet: [-1.3, 0] })],
    [0.34, pose({ hip: [0, 2.65, 0.6], yaw: 0.35, lean: 0.35, head: [-0.3, -0.2], hr: [-0.95, 5.5, 2.0], hl: [0.8, 3.5, 0.7], fr: [-0.4, 0.4, -0.6], fl: [0.2, 0.22, 1.6], feet: [-0.8, 0] })],
    [0.55, pose({ hip: [0, 2.6, 0.8], yaw: 0.9, lean: 0.8, head: [-0.6, -0.5], hr: [0.6, 2.4, 1.9], hl: [0.9, 3.1, 0.3], fr: [-0.6, 0.7, 0.3], fl: [0.2, 0.22, 1.6] })],
    [0.85, P.stand],
  ],
};
export const SWING_CONTACT = 0.13;
// bl: where the ball is met, in the batter's local space.
export function swingClip(bl) {
  const gy = 3.05 * 0.45 + (bl.y + 0.35) * 0.55, g = [0.32, Math.max(1.9, Math.min(3.9, gy)), 1.3];
  const d = [bl.x - g[0], bl.y - g[1], bl.z - g[2]], n = Math.hypot(...d) || 1;
  const dir = [d[0] / n, Math.max(-0.6, Math.min(0.35, d[1] / n)), Math.max(0.5, d[2] / n)];
  const low = Math.max(0, 2.5 - bl.y) * 0.22;
  return [
    [0, P.load],
    [0.07, pose({ hip: [0, 2.68, 0], hipYaw: 0.45, yaw: 0.02, lean: 0.26 + low, head: [0.85, -0.1], grip: [-0.45, (g[1] + 4.1) / 2, 1.05], bat: [-1, 0.25, 0.3], fr: [-0.92, 0.24, 0], fl: [1.15, 0.22, 0.1], feet: [0.2, 0.7] })],
    [0.13, pose({ hip: [0.16, 2.66 - low, 0], hipYaw: 0.95, yaw: 0.7, lean: 0.24 + low, head: [0.05, -0.4], grip: g, bat: dir, fr: [-0.85, 0.32, 0.05], fl: [1.2, 0.22, 0.1], feet: [0.7, 0.9] })],
    [0.2, pose({ hip: [0.22, 2.7, 0], hipYaw: 1.2, yaw: 1.35, lean: 0.14, head: [-0.3, -0.2], grip: [1.15, 3.7, 1.0], bat: [1, 0.12, 0.25], fr: [-0.8, 0.4, 0.05], fl: [1.2, 0.22, 0.1], feet: [1, 0.9] })],
    [0.34, pose({ hip: [0.22, 2.78, 0], hipYaw: 1.4, yaw: 1.85, lean: 0.0, head: [-0.4, 0.05], grip: [0.95, 4.75, -0.1], bat: [-0.1, 0.25, -1], fr: [-0.75, 0.45, 0.1], fl: [1.2, 0.22, 0.1], feet: [1.1, 0.9] })],
    [0.9, pose({ hip: [0.2, 2.85, 0], hipYaw: 1.35, yaw: 1.75, head: [-0.3, 0.1], grip: [0.9, 4.6, -0.05], bat: [-0.1, 0.35, -1], fr: [-0.7, 0.4, 0.1], fl: [1.2, 0.22, 0.1], feet: [1.1, 0.9] })],
  ];
}
const smooth = (k) => k * k * (3 - 2 * k);
function sampleClip(clip, t, out) {
  let i = 0; while (i < clip.length - 2 && t > clip[i + 1][0]) i++;
  const [t0, a] = clip[i], [t1, b] = clip[i + 1], k = Math.max(0, Math.min(1, (t - t0) / (t1 - t0)));
  const e = k * 0.6 + smooth(k) * 0.4; // mostly linear so fast motions keep their snap
  for (let j = 0; j < a.length; j++) out[j] = a[j] + (b[j] - a[j]) * e;
}
function runPose(ph, amt, out) {
  const s = Math.sin(ph), c = Math.cos(ph), S = 1.5 * amt;
  const p = pose({ hip: [0, 2.92 + Math.abs(c) * 0.16, 0], lean: 0.12 + 0.24 * amt, yaw: s * 0.3 * amt, hipYaw: -s * 0.15,
    head: [-s * 0.2, -0.2], fr: [-0.24, 0.24 + Math.max(0, c) * 1.25 * amt, s * S - 0.1], fl: [0.24, 0.24 + Math.max(0, -c) * 1.25 * amt, -s * S - 0.1],
    hr: [-0.62, 3.3 - s * 0.5 * amt, 0.35 - s * 0.95 * amt], hl: [0.62, 3.3 + s * 0.5 * amt, 0.35 + s * 0.95 * amt], feet: [0, 0], bat: [0, 1, 0] });
  out.set(p);
}

// ---- Figure ----------------------------------------------------------------
const tA = V(), tB = V(), tC = V(), tD = V(), tQ = new THREE.Quaternion(), tE = new THREE.Euler();
export class Figure {
  constructor({ team, home, player, kind = 'player' }) {
    const ump = kind === 'umpire';
    const u = ump ? { jersey: '#22303c', pants: '#6f777c', main: '#1b242c', trim: '#1b242c', skin: player.skin, kind }
      : { jersey: home ? '#f4f1e6' : team.main, pants: home ? '#f1eee3' : '#b9bfc2', main: team.main, trim: team.trim, skin: player.skin, kind };
    const g = parts(u);
    this.player = player; this.geo = g;
    this.root = new THREE.Group();
    const m = (geo, material = mat) => { const x = new THREE.Mesh(geo, material); x.castShadow = true; x.receiveShadow = true; this.root.add(x); return x; };
    this.torso = m(g.torso); this.pelvis = m(g.pelvis); this.head = m(g.head);
    this.arm = [m(g.upper), m(g.fore), m(g.upper), m(g.fore)];
    this.leg = [m(g.thigh), m(g.shin), m(g.foot), m(g.thigh), m(g.shin), m(g.foot)];
    this.glove = m(gloveGeo); this.bat = m(batGeo, shiny); this.bat.visible = false;
    if (kind === 'catcher') this.glove.scale.setScalar(1.25);
    if (ump) this.glove.visible = false;
    if (!ump) {
      const ink = home ? team.main : '#f6f3e8', edge = home ? team.trim : team.main;
      const mk = (geo, tex) => { const x = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 })); this.torso.add(x); return x; };
      this.back = mk(backGeo, textTexture(String(player.num), ink, edge, 128, 128, '800 104px "Barlow Condensed", sans-serif'));
      if (kind !== 'catcher') this.chest = mk(chestGeo, memo('n' + team.id + home, () => textTexture(team.name, ink, edge, 512, 128, '400 100px Yellowtail, cursive')));
      if (this.chest) this.chest.material.map = this.chest.material.map.clone();
    }
    this.cur = P.stand.slice(); this.goal = P.stand.slice(); this.base = 'stand';
    this.clip = null; this.ct = 0; this.phase = Math.random() * 6; this.sway = Math.random() * 6;
    this.reach = null; this.run = 0; this.mirror = false; this.root.visible = false;
    this.handR = V(); this.handL = V();
  }
  setMirror(on) {
    if (on === this.mirror) return;
    this.mirror = on; this.root.scale.x = on ? -1 : 1;
    for (const d of [this.back, this.chest]) if (d) { const t = d.material.map; t.wrapS = THREE.RepeatWrapping; t.repeat.x = on ? -1 : 1; t.needsUpdate = true; }
  }
  gear({ helmet = false, bat = false, glove = true }) {
    this.head.geometry = helmet ? this.geo.helmet : this.geo.head;
    this.bat.visible = bat; this.glove.visible = glove;
  }
  place(x, z, yaw, y = 0) { this.root.position.set(x, y, z); if (yaw !== undefined) this.root.rotation.y = yaw; }
  face(x, z, dt = 1, rate = 10) {
    const want = Math.atan2(x - this.root.position.x, z - this.root.position.z);
    let d = want - this.root.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
    this.root.rotation.y += d * Math.min(1, dt * rate);
  }
  setBase(name, snap) { this.base = name; if (snap) { this.cur.set(P[name]); this.clip = null; } }
  play(clip, { speed = 1, holdAt = Infinity } = {}) { this.clip = clip; this.ct = 0; this.cspeed = speed; this.holdAt = holdAt; this.fade = 0; }
  // Moves the root forward while keeping the body where it is.
  rebase(d) { this.root.translateZ(d); for (const i of Z_SLOTS) this.cur[i] -= d; }
  toLocal(p, out) {
    out.copy(p).sub(this.root.position); out.applyAxisAngle(UP, -this.root.rotation.y);
    if (this.mirror) out.x = -out.x;
    return out;
  }

  update(dt) {
    const c = this.cur, g = this.goal;
    if (this.clip) {
      this.ct = Math.min(this.ct + dt * this.cspeed, this.holdAt); this.fade = Math.min(1, this.fade + dt * 14);
      sampleClip(this.clip, this.ct, g);
      for (let i = 0; i < c.length; i++) c[i] += (g[i] - c[i]) * (this.fade < 1 ? this.fade : 1);
      if (this.ct >= this.clip.at(-1)[0]) { this.clip = null; this.onEnd?.(); this.onEnd = null; }
    } else {
      let rate = 9;
      if (this.run > 1.5) { this.phase += dt * (5 + this.run * 0.36); runPose(this.phase, Math.min(1, this.run / 21), g); rate = 20; }
      else {
        g.set(P[this.base]); this.sway += dt * 1.8;
        const s = Math.sin(this.sway) * 0.025; g[1] += s; g[10] += s * 1.4; g[13] += s * 1.4;
        if (this.base === 'stance') { g[21 + 2] += Math.sin(this.sway * 1.7) * 0.12; g[21 + 4] += Math.cos(this.sway * 1.7) * 0.1; }
      }
      const k = 1 - Math.exp(-rate * dt);
      for (let i = 0; i < c.length; i++) c[i] += (g[i] - c[i]) * k;
    }
    this.solve();
  }

  solve() {
    const c = this.cur, hip = tA.set(c[0], c[1], c[2]);
    this.pelvis.position.copy(hip); this.pelvis.rotation.set(c[4] * 0.25, c[3], 0, 'YXZ');
    this.torso.position.copy(hip).y += 0.12; this.torso.rotation.set(c[4], c[6], c[5], 'YXZ');
    this.torso.updateMatrix();
    this.head.position.set(0, 1.78, 0.05).applyMatrix4(this.torso.matrix);
    this.head.rotation.set(c[4] * 0.55 + (c[8] < 0 ? c[8] * 0.45 : -c[8]), c[6] + c[7], 0, 'YXZ');

    for (let s = 0; s < 2; s++) {
      const side = s ? 1 : -1, o = 9 + s * 3;
      const sh = V(side * 0.6, 1.42, 0).applyMatrix4(this.torso.matrix);
      const hand = V(c[o], c[o + 1], c[o + 2]);
      if (s && this.reach) hand.lerp(this.reach, this.reachK ?? 1);
      const pole = tC.set(side * 0.7, -0.9, -0.45).applyAxisAngle(UP, c[6]);
      this.bone(this.arm[s * 2], this.arm[s * 2 + 1], sh, hand, UPPER, FORE, pole);
      (s ? this.handL : this.handR).copy(hand);
      if (s) {
        this.glove.position.copy(hand);
        this.glove.quaternion.copy(this.arm[3].quaternion);
        if (this.reach || this.base === 'crouch') this.glove.quaternion.setFromEuler(tE.set(-0.25, 0, 0));
      }
      const hp = V(side * 0.2, -0.08, 0).applyAxisAngle(UP, c[3]).add(hip);
      const f = 15 + s * 3, foot = V(c[f], c[f + 1], c[f + 2]);
      const kp = tC.set(side * (0.12 + Math.max(0, 2.6 - c[1]) * 0.45), 0.15, 1).applyAxisAngle(UP, c[3]);
      this.bone(this.leg[s * 3], this.leg[s * 3 + 1], hp, foot, THIGH, SHIN, kp);
      const ft = this.leg[s * 3 + 2];
      ft.position.copy(foot); ft.rotation.set(Math.min(1.1, Math.max(0, foot.y - 0.24) * 0.8), c[21 + s] + c[3] * 0.4, 0, 'YXZ');
    }
    if (this.bat.visible) {
      tD.set(c[23], c[24], c[25]).normalize();
      this.bat.quaternion.setFromUnitVectors(UP, tD);
      this.bat.position.copy(this.handL);
    }
  }
  bone(a, b, from, to, L1, L2, pole) {
    const d = tB.copy(to).sub(from); let L = d.length(); const max = L1 + L2 - 0.01;
    if (L > max) { to.copy(from).addScaledVector(d, max / L); d.copy(to).sub(from); L = max; }
    d.divideScalar(L || 1);
    const x = (L1 * L1 - L2 * L2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, L1 * L1 - x * x));
    const p = pole.addScaledVector(d, -pole.dot(d)).normalize();
    const j = tD.copy(from).addScaledVector(d, x).addScaledVector(p, h);
    a.position.copy(from); a.quaternion.copy(tQ.setFromUnitVectors(UP, d.copy(j).sub(from).normalize()));
    b.position.copy(j); b.quaternion.copy(tQ.setFromUnitVectors(UP, d.copy(to).sub(j).normalize()));
  }
  handWorld(out, left) { return this.root.localToWorld(out.copy(left ? this.handL : this.handR)); }
}
