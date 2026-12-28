// A ball player: one skin over a skeleton. Poses only say where the hips, hands
// and feet are; elbows and knees are solved each frame (two-bone IK).
// Local space: +z is forward, +x is the player's left, feet at y = 0. Poses are
// written for the standard body and scaled to the player's height.
import * as THREE from 'three';
import { B, BONES, FORE, SHIN, THIGH, UPPER, bodyGeometry, gloveGeometry, headGeometry, inverses, kitMaterial, kitUniforms, memo, proportions, restArm, restLeg } from './body.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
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
const WOOD = { ash: ['#d3a566', '#d3a566'], maple: ['#a5673a', '#a5673a'], black: ['#1d1a18', '#1d1a18'], half: ['#d3a566', '#1d1a18'] };
const batGeo = (k) => memo('bat' + k, () => paint(lathe([[0.001, -0.3], [0.055, -0.298], [0.08, -0.28], [0.082, -0.25], [0.06, -0.215], [0.042, -0.19], [0.04, 0.0], [0.041, 0.42], [0.042, 0.6], [0.05, 0.9], [0.068, 1.25], [0.092, 1.6], [0.106, 1.9], [0.112, 2.2], [0.111, 2.4], [0.1, 2.47], [0.07, 2.5], [0.045, 2.485], [0.001, 2.48]], 20),
  (x, y) => (y > -0.18 && y < 0.5 ? '#2a2622' : WOOD[k][y > 1.15 ? 1 : 0])));

// Lettering, drawn once to a canvas and laid onto the shirt and cap.
function lettering(w, h, lines) { // lines: [text, font, center y, size, widest, color, outline, center x]
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  for (const [text, font, y, size, max, color, outline, cx = w / 2] of lines) {
    x.font = font.replace('*', size); const wide = x.measureText(text).width; if (wide > max) x.font = font.replace('*', Math.floor((size * max) / wide)); if (outline) { x.lineWidth = size * 0.06; x.strokeStyle = outline; x.strokeText(text, cx, y, max); }
    x.fillStyle = color; x.fillText(text, cx, y, max);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const NUM = '"Barlow Condensed", sans-serif';

// ---- Poses -----------------------------------------------------------------
// Flat layout so poses can be blended: hip3 hipYaw lean side yaw headYaw
// headPitch, right hand3, left hand3, right foot3, left foot3, foot yaws, bat3
const BASE = { hip: [0, 3.08, 0], hipYaw: 0, lean: 0.04, side: 0, yaw: 0, head: [0, 0], hr: [-0.68, 2.62, 0.2], hl: [0.68, 2.62, 0.2], fr: [-0.42, 0.22, 0], fl: [0.42, 0.22, 0], feet: [-0.2, 0.2], bat: [0, 1, 0] };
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
  crouch: pose({ hip: [0, 0.9, -0.6], lean: 0.76, head: [0, -0.56], hr: [-0.55, 1.35, 0.1], hl: [0.12, 2.1, 1.35], fr: [-0.72, 0.22, 0.05], fl: [0.72, 0.22, 0.05], feet: [-0.6, 0.6] }),
  umpire: pose({ hip: [0, 2.5, -0.3], lean: 0.62, head: [0, -0.45], hr: [-0.62, 1.85, 0.55], hl: [0.62, 1.85, 0.55], fr: [-0.8, 0.22, 0], fl: [0.8, 0.22, 0.2], feet: [-0.4, 0.4] }),
  stance: pose({ hip: [-0.12, 2.72, -0.05], lean: 0.24, yaw: -0.38, hipYaw: -0.1, head: [1.35, 0.05], grip: [-0.72, 4.35, 0.55], bat: [-0.35, 0.9, -0.28], fr: [-0.95, 0.22, 0], fl: [0.95, 0.22, 0.1], feet: [-0.05, 0.5] }),
  load: pose({ hip: [-0.36, 2.7, -0.05], lean: 0.24, yaw: -0.62, hipYaw: -0.28, head: [1.6, 0.05], grip: [-1.0, 4.45, 0.35], bat: [-0.2, 0.9, 0.1], fr: [-0.95, 0.22, 0], fl: [0.7, 0.5, 0.15], feet: [-0.05, 0.4] }),
  bunt: pose({ hip: [0.1, 2.45, 0.1], lean: 0.3, yaw: 0.95, hipYaw: 0.5, head: [0.4, 0.05], hl: [0.75, 3.2, 1.0], hr: [0.75, 3.3, 2.1], bat: [0, 0.1, 1], fr: [-0.7, 0.22, -0.1], fl: [0.95, 0.22, 0.3], feet: [0.6, 0.9] }),
  set: pose({ hip: [0, 3.05, 0], hipYaw: -0.5, yaw: -0.55, head: [0.5, -0.05], hr: [-0.42, 3.95, 0.62], hl: [-0.3, 3.95, 0.72], fr: [-0.1, 0.22, 0], fl: [0.35, 0.22, 0.5], feet: [-1.1, -0.4] }),
  hip: pose({ hip: [0.08, 3.06, 0], hipYaw: 0.12, yaw: 0.06, lean: 0.02, side: -0.03, hr: [-0.6, 3.0, 0.04], hl: [0.86, 2.66, 0.1], fr: [-0.5, 0.22, 0.08], fl: [0.36, 0.22, -0.05], feet: [-0.35, 0.2] }),
  bat: pose({ hip: [-0.05, 3.06, 0], hipYaw: -0.1, yaw: -0.05, lean: 0.0, hr: [-0.6, 3.0, 0.05], hl: [0.62, 3.55, 0.72], bat: [0.12, 0.72, -0.68], fr: [-0.38, 0.22, -0.05], fl: [0.5, 0.22, 0.12], feet: [-0.2, 0.4] }),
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
const tA = V(), tB = V(), tC = V(), tD = V(), tE = V(), X = V(), Y = V(), Z = V(), Q = new THREE.Quaternion(), F4 = new THREE.Matrix4(), EU = new THREE.Euler();
const REST = [restArm('R'), restArm('L')], LEG0 = [restLeg('R'), restLeg('L')], SIDE = ['R', 'L'], REACH = new THREE.Sphere(V(0, 3, 1), 9);
export class Figure {
  constructor({ team, home, player, kind = 'player' }) {
    const ump = kind === 'umpire', L = this.looks = player.look || { hair: 'short', hairColor: '#2a1b12', face: { jaw: 0, long: 0, nose: 0 } }, K = team.kit || {};
    this.player = player; this.kind = kind; this.b = proportions(player); this.k = this.b.k; this.made = new Map();
    const shirt = home ? '#f4f1e6' : team.main, ink = home ? team.main : '#f6f3e8', rim = home ? K.rim || team.trim : team.main;
    const colors = ump ? { jersey: '#26343f', pants: '#767d80', main: '#161c22', trim: '#161c22', bill: '#161c22', shoe: '#17191b' }
      : { jersey: shirt, pants: home ? '#f1eee3' : '#b4bbbe', main: team.main, trim: team.trim, bill: K.bill === 'trim' ? team.trim : team.main, shoe: L.shoe === 'main' ? team.main : L.shoe || team.main };
    const dim = new THREE.Color(team.main).lerp(new THREE.Color('#0b0f14'), 0.62), shade = ump ? '#0c0f12' : home ? team.main : K.sleeve || dim; // shirt worn under the jersey
    Object.assign(colors, { skin: player.skin, hair: L.hairColor, hand: player.skin, dark: '#24282b', leather: kind === 'catcher' ? '#5b3118' : L.mitt || '#8a4b22' });
    const back = ump ? null : this.back = lettering(288, 320, [[player.last?.toUpperCase() || '', `700 *px ${NUM}`, 34, 54, 230, ink, null], [String(player.num), `800 *px ${NUM}`, 196, 236, 256, ink, rim]]);
    const front = ump ? null : memo('team' + team.id + home, () => lettering(512, 256, [[team.name, '400 *px Yellowtail, cursive', 84, 158, 480, ink, rim], [team.name[0], K.block ? `800 *px ${NUM}` : '400 *px Yellowtail, cursive', 212, 96, 84, K.bill === 'trim' ? '#f4f1e6' : team.trim, null, 45]]));
    this.u = kitUniforms(colors, { back, team: front, umpire: ump, under: L.sleeves, band: L.band, pin: home && K.pin, raglan: K.raglan, piping: K.piping, stripe: K.stripe, sockBand: L.socks || kind === 'catcher' ? 1 : -1, stubble: L.stubble, black: L.black, iris: L.iris, shade, cuffs: shade === K.sleeve ? team.main : team.trim, mood: L.mood ?? 0.3, slant: L.slant }); this.u.lid.value = this.lid = L.lid ?? 0.82;
    this.skinMat = kitMaterial(this.u); this.mat = kitMaterial(this.u);

    this.root = new THREE.Group(); this.root.scale.setScalar(this.k);
    this.bones = BONES.map((n) => { const x = new THREE.Bone(); x.name = n; this.root.add(x); return x; });
    this.skeleton = new THREE.Skeleton(this.bones, inverses(this.b));
    const add = (x) => { x.castShadow = x.receiveShadow = true; this.root.add(x); return x; };
    this.body = add(new THREE.SkinnedMesh(new THREE.BufferGeometry(), this.skinMat)); this.body.bind(this.skeleton, new THREE.Matrix4()); this.body.boundingSphere = REACH;
    this.head = add(new THREE.Mesh(new THREE.BufferGeometry(), this.mat)); this.head.scale.setScalar(this.b.head);
    this.glove = add(new THREE.Mesh(gloveGeometry(kind, true), this.mat)); this.glove.scale.setScalar(0.97 / this.k);
    this.bat = add(new THREE.Mesh(batGeo(L.bat || 'ash'), shiny)); this.bat.scale.setScalar(1 / this.k);

    this.cur = P.stand.slice(); this.goal = P.stand.slice(); this.base = 'stand';
    this.clip = null; this.ct = 0; this.phase = Math.random() * 6; this.sway = Math.random() * 6; this.blink = Math.random() * 4;
    this.reach = null; this.run = 0; this.mirror = false; this.root.visible = false;
    this.handR = V(); this.handL = V(); this.far = true; this.gear({ glove: !ump });
  }
  dispose() { for (const g of this.made.values()) g.dispose(); this.back?.dispose(); this.skeleton.dispose(); this.skinMat.dispose(); this.mat.dispose(); this.made.clear(); }
  setMirror(on) { this.mirror = on; this.root.scale.x = on ? -this.k : this.k; this.u.flip.value = on ? -1 : 1; }
  gear({ helmet = false, bat = false, glove = true }) {
    this.hat = helmet ? 'helmet' : this.kind === 'player' ? 'cap' : 'mask'; this.armor = this.kind === 'catcher' && !helmet ? 'catcher' : 'player';
    this.bat.visible = bat; this.glove.visible = glove; this.grip = bat;
    const g = this.looks.gloves, c = helmet && g ? (g === 'main' ? this.u.pal.value[3] : new THREE.Color(g)) : this.u.pal.value[1]; this.u.pal.value[9].copy(c); this.u.gloved.value = +!!(helmet && g);
    this.shape();
  }
  // Figures far from the camera use lighter geometry.
  shape(far = this.far) {
    this.far = far; const make = (k, f) => { if (!this.made.has(k)) this.made.set(k, f()); return this.made.get(k); };
    this.body.geometry = make('body' + this.armor + this.grip + far, () => bodyGeometry({ b: this.b, look: this.looks, kind: this.armor, grip: this.grip, far }));
    this.head.geometry = make(this.hat + far, () => headGeometry({ look: this.looks, hat: this.hat, far })); this.glove.geometry = gloveGeometry(this.kind, far);
  }
  detail(cam, tall) { // tall: picture height in pixels
    const px = (6 * tall) / (2 * Math.max(1, cam.position.distanceTo(this.root.position)) * Math.tan((cam.fov * Math.PI) / 360)), far = px < (this.far ? 150 : 125);
    if (far !== this.far) this.shape(far);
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
  rebase(d) { this.root.translateZ(d * this.k); for (const i of Z_SLOTS) this.cur[i] -= d; }
  toLocal(p, out) {
    out.copy(p).sub(this.root.position); out.applyAxisAngle(UP, -this.root.rotation.y).divideScalar(this.k);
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
    if (!this.far) this.look(dt);
    this.solve();
  }
  // Blinks every few seconds and lets the eyes wander a little.
  look(dt) {
    this.blink -= dt; if (this.blink < -0.16) { this.blink = 1.5 + Math.random() * 4; this.u.gaze.value.set((Math.random() - 0.5) * 0.014, (Math.random() - 0.5) * 0.006); }
    this.u.lid.value = this.lid * (this.blink < 0 ? Math.abs(this.blink + 0.08) / 0.08 : 1);
  }

  solve() {
    const c = this.cur, b = this.b, J = this.bones, hip = tA.set(c[0], c[1], c[2]);
    const pelvis = J[B.pelvis], chest = J[B.chest], spine = J[B.spine], neck = J[B.neck];
    pelvis.position.copy(hip); pelvis.rotation.set(c[4] * 0.25, c[3], 0, 'YXZ');
    chest.position.copy(hip).y += 0.12; chest.rotation.set(c[4], c[6], c[5], 'YXZ'); chest.updateMatrix();
    spine.position.copy(chest.position); spine.quaternion.slerpQuaternions(pelvis.quaternion, chest.quaternion, 0.5);
    this.head.position.set(0, 1.74, 0.05).applyMatrix4(chest.matrix);
    this.head.rotation.set(c[4] * 0.55 + (c[8] < 0 ? c[8] * 0.45 : -c[8]), c[6] + c[7], 0, 'YXZ');
    neck.position.copy(this.head.position); neck.quaternion.slerpQuaternions(chest.quaternion, this.head.quaternion, 0.5);

    for (let s = 0; s < 2; s++) {
      const side = s ? 1 : -1, o = 9 + s * 3, n = SIDE[s], arm = (k) => J[B[k + n]];
      const sh = tE.set(side * 0.565 * b.shoulder, 1.33, 0).applyMatrix4(chest.matrix), hand = (s ? this.handL : this.handR).set(c[o], c[o + 1], c[o + 2]);
      if (s && this.reach) hand.lerp(this.reach, this.reachK ?? 1);
      this.limb(arm('upper'), arm('elbow'), arm('fore'), sh, hand, UPPER, FORE, tC.set(side * 0.7, -0.9, -0.45).applyAxisAngle(UP, c[6]));
      // The shoulder swings with the arm but doesn't twist with it.
      const delt = arm('delt'), half = arm('half'); delt.position.copy(sh); half.position.copy(sh);
      delt.quaternion.multiplyQuaternions(chest.quaternion, REST[s]); Y.set(0, 1, 0).applyQuaternion(delt.quaternion); Z.set(0, 1, 0).applyQuaternion(arm('upper').quaternion);
      delt.quaternion.premultiply(Q.setFromUnitVectors(Y, Z)); half.quaternion.slerpQuaternions(delt.quaternion, arm('upper').quaternion, 0.5);
      const fist = arm('hand'); fist.position.copy(hand); fist.quaternion.copy(arm('fore').quaternion); fist.scale.setScalar(s && this.glove.visible ? 0.01 : 1);
      if (this.bat.visible) { // wrap the hand around the handle
        Z.set(-c[23], -c[24], -c[25]).normalize(); Y.set(0, 1, 0).applyQuaternion(fist.quaternion); Y.addScaledVector(Z, -Y.dot(Z));
        if (Y.lengthSq() > 0.01) { Y.normalize(); fist.quaternion.setFromRotationMatrix(F4.makeBasis(X.crossVectors(Y, Z), Y, Z)); }
      }
      if (s && this.glove.visible) {
        this.glove.position.copy(hand);
        if (this.reach || this.base === 'crouch') this.glove.quaternion.setFromEuler(EU.set(-0.25, 0, 0));
        else { F4.makeRotationFromQuaternion(fist.quaternion).extractBasis(X, Y, Z); this.glove.quaternion.setFromRotationMatrix(F4.makeBasis(Z, Y, X.negate())); }
      }

      const hp = tE.set(side * 0.25 * b.hip, -0.08, 0).applyAxisAngle(UP, c[3]).add(hip), f = 15 + s * 3, foot = tB.set(c[f], c[f + 1], c[f + 2]);
      this.limb(arm('thigh'), arm('knee'), arm('shin'), hp, foot, THIGH, SHIN, tC.set(side * (0.12 + Math.max(0, 2.6 - c[1]) * 0.45), 0.15, 1).applyAxisAngle(UP, c[3]));
      const root = arm('hip'), ft = arm('foot'); root.position.copy(hp); root.quaternion.multiplyQuaternions(pelvis.quaternion, LEG0[s]).slerp(arm('thigh').quaternion, 0.5);
      ft.position.copy(foot); ft.rotation.set(Math.min(1.1, Math.max(0, foot.y - 0.24) * 0.8), c[21 + s] + c[3] * 0.4, 0, 'YXZ');
    }
    if (this.bat.visible) { this.bat.quaternion.setFromUnitVectors(UP, tD.set(c[23], c[24], c[25]).normalize()); this.bat.position.copy(this.handL); }
  }
  // Two bones from one point to another, bending toward the pole. Both turn on
  // the same hinge, so the skin over the joint folds cleanly.
  limb(a, m, z, from, to, L1, L2, pole) {
    const d = Z.copy(to).sub(from); let L = d.length(); const max = L1 + L2 - 0.01;
    if (L > max) { to.copy(from).addScaledVector(d, max / L); L = max; d.normalize(); } else d.divideScalar(L || 1);
    const x = (L1 * L1 - L2 * L2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, L1 * L1 - x * x)), p = pole.addScaledVector(d, -pole.dot(d)).normalize();
    const j = tD.copy(from).addScaledVector(d, x).addScaledVector(p, h), hinge = X.crossVectors(d, p);
    const turn = (q, y) => q.setFromRotationMatrix(F4.makeBasis(hinge, y, p.crossVectors(hinge, y)));
    a.position.copy(from); turn(a.quaternion, Y.copy(j).sub(from).normalize());
    z.position.copy(j); turn(z.quaternion, Y.copy(to).sub(j).normalize());
    m.position.copy(j); m.quaternion.slerpQuaternions(a.quaternion, z.quaternion, 0.5);
  }
  handWorld(out, left) { return this.root.localToWorld(out.copy(left ? this.handL : this.handR)); }
}
