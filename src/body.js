// Bodies and uniforms on screen. The shapes come from assets/players.bin; this
// turns them into meshes that follow a skeleton, blends the folds of the cloth
// by pose, and paints uniforms, skin and gear in the shader.
// Local space: +z forward, +x the player's left, feet at y = 0, standard height.
import * as THREE from 'three';
import { B, BONES, Rig } from './rig.js';
import { deltas, kit, nums, points, unfold } from './assets.js';
import { foldPoses } from './moves.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), made = new Map();
export const memo = (k, f) => { if (!made.has(k)) made.set(k, f()); return made.get(k); };
const attr = (a, n, norm) => new THREE.BufferAttribute(a, n, norm);

// ---- Skeleton --------------------------------------------------------------
// Bone matrices straight from the pose solver, without a scene object per bone.
const M4 = new THREE.Matrix4(), ONE = V(1, 1, 1), S1 = V();
export class Bones extends THREE.Skeleton {
  constructor(rig) { super(BONES.map(() => new THREE.Object3D()), rig.inverse); this.rig = rig; this.head = 1; }
  update() {
    const { rig, boneMatrices: out } = this; for (let i = 0; i < rig.p.length; i++) M4.compose(rig.p[i], rig.q[i], i === B.head ? S1.setScalar(this.head) : ONE).multiply(rig.inverse[i]).toArray(out, i * 16);
    if (this.boneTexture) this.boneTexture.needsUpdate = true;
  }
}
const FREE = new THREE.Matrix4();
export function skinned(geo, mat, bones) { const m = new THREE.SkinnedMesh(geo, mat); m.bindMode = 'detached'; m.bind(bones, FREE); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; return m; }

// ---- Folds -----------------------------------------------------------------
// How each arm and leg lies against the trunk, which decides how the cloth folds.
const A = V(), C = V(), Q = new THREE.Quaternion(), QI = new THREE.Quaternion(), ARM = [1, 1, 1, 0.5, 0.5, 0.5, 0.5, 0.35], LEG = [1, 1, 1, 0.6, 0.6, 0.6, 0.2, 0.2];
function feel(rig, legs, out) { // out: eight numbers for the right side, eight for the left
  const { q } = rig, root = q[legs ? B.pelvis : B.chest]; QI.copy(root).invert(); C.set(0, 0, 1).applyQuaternion(Q.copy(q[B.pelvis]).invert().multiply(q[B.chest])); // the chest seen from the hips: turned, leaning
  for (let s = 0; s < 2; s++) { const n = s ? 'L' : 'R', m = s ? 1 : -1, o = s * 8, a = q[B[(legs ? 'thigh' : 'upper') + n]], b = q[B[(legs ? 'shin' : 'fore') + n]]; A.set(0, 1, 0).applyQuaternion(a).applyQuaternion(QI); out[o] = A.x * m; out[o + 1] = A.y; out[o + 2] = A.z; A.set(0, 1, 0).applyQuaternion(b).applyQuaternion(QI); out[o + 3] = A.x * m; out[o + 4] = A.y; out[o + 5] = A.z; out[o + 6] = C.x * m; out[o + 7] = C.y; }
  return out;
}
const now = new Float32Array(16), w = new Float32Array(32);
// Picks the three nearest key poses for each side: [layer, how much, size] into six vectors.
export function fold(rig, wear, out) {
  const { keys, scale } = wear, n = keys.length, by = wear.legs ? LEG : ARM; feel(rig, wear.legs, now);
  for (let s = 0; s < 2; s++) {
    let a = 0, b = 0, c = 0, d = 0, ia = 0, ib = 0, ic = 0; for (let i = 0; i < n; i++) { let e = 0; for (let k = 0; k < 8; k++) e += by[k] * (now[s * 8 + k] - keys[i][s * 8 + k]) ** 2; const v = 1 / (e * e + 1e-4); if (v > a) { d = c; c = b; ic = ib; b = a; ib = ia; a = v; ia = i; } else if (v > b) { d = c; c = b; ic = ib; b = v; ib = i; } else if (v > c) { d = c; c = v; ic = i; } else if (v > d) d = v; }
    a -= d; b -= d; c -= d; const t = a + b + c || 1; out[s * 3].set(ia, a / t, scale[ia]); out[s * 3 + 1].set(ib, b / t, scale[ib]); out[s * 3 + 2].set(ic, c / t, scale[ic]); // taking the fourth away keeps the change smooth
  }
}

// ---- Body types ------------------------------------------------------------
const POSES = memo('poses', foldPoses), HIDE = new THREE.MeshBasicMaterial({ visible: false });
export const level = (mat, n) => [0, 1, 2].map((i) => (i === n ? mat : HIDE)); // each mesh holds three levels of detail; one is shown
export function lods(g, lists) { const all = lists.map((l) => (typeof l[0] === 'string' ? nums(l) : l)), n = all.reduce((s, a) => s + a.length, 0), idx = new Uint16Array(n); let o = 0; all.forEach((a, i) => { idx.set(a, o); g.addGroup(o, a.length, i); o += a.length; }); g.setIndex(attr(idx, 1)); return g; }
export function smooth(pos, idx, same) { // normals; same: points that share a place across a seam
  const n = new Float32Array(pos.length); for (let i = 0; i < idx.length; i += 3) { const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const k of [a, b, c]) { n[k] += x; n[k + 1] += y; n[k + 2] += z; } }
  if (same) for (const [a, b] of same) for (let k = 0; k < 3; k++) n[a * 3 + k] = n[b * 3 + k] = n[a * 3 + k] + n[b * 3 + k]; for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; } return n;
}
const twins = (n) => memo('twins' + n, () => { const p = points(kit.builds[Object.keys(kit.builds)[0]].skin[n]), seen = new Map(), out = []; for (let i = 0; i < p.length / 3; i++) { const k = p[i * 3].toFixed(4) + p[i * 3 + 1].toFixed(4) + p[i * 3 + 2].toFixed(4); if (seen.has(k)) out.push([seen.get(k), i]); else seen.set(k, i); } return out; });

export class Build {
  static of(name) { return memo('build' + name, () => new Build(name)); }
  static near(ht, wt, soft, arm) { // the closest body type for a player
    const mass = (wt * 703) / (ht * ht), all = kit.builds, pick = arm && mass < 27 ? 'tall' : soft > 0.62 && mass > 29.5 ? 'heavy' : mass > 29 ? 'big' : mass > 26.6 ? 'strong' : mass > 24.6 ? 'athletic' : 'lean'; return Build.of(all[pick] ? pick : Object.keys(all)[0]);
  }
  constructor(name) { this.name = name; this.data = kit.builds[name]; this.j = this.data.j; this.flat = this.j.ankle[1] - 0.22; }
  rig() { return new Rig(this.j); }
  wear(kind) { // shirt, long or high
    return memo(this.name + kind, () => {
      const d = this.data.wear[kind], g = new THREE.BufferGeometry(), rig = this.rig(), legs = kind !== 'shirt', keys = d.poses.map((n) => { const s = POSES[n]; rig.solve(s.c, { flat: this.flat, ...s.o }); return feel(rig, legs, new Float32Array(16)); });
      g.setAttribute('position', attr(points(d), 3)); g.setAttribute('rest', attr(points(d.rest), 3)); g.setAttribute('skinIndex', attr(nums(d.w.i), 4)); g.setAttribute('skinWeight', attr(nums(d.w.w), 4, true)); lods(g, d.lod); g.setAttribute('normal', attr(new Float32Array(d.n * 3), 3)); g.setAttribute('edge', attr(legs ? new Float32Array(d.n).fill(9) : collar(g.attributes.rest.array, nums(d.lod[0]), this.j.neck), 1));
      // Folds as pictures: one layer per pose, one texel per point; first the moves and shade, then the directions.
      const W = 128, H = Math.ceil(d.n / W), K = d.poses.length, src = unfold(d), S = W * H * 4, px = new Uint8Array(S * K * 2); for (let l = 0; l < K; l++) for (let c = 0; c < 7; c++) for (let i = 0, a = (l * 7 + c) * d.n, b = (c < 4 ? l * S + c : (l + K) * S + c - 4); i < d.n; i++) px[b + i * 4] = src[a + i];
      const tex = new THREE.DataArrayTexture(px, W, H, K * 2); tex.needsUpdate = true; return { geometry: g, tex, keys, legs, scale: d.scale, layers: K };
    });
  }
}

// How far each point of a jersey is from the edge of the collar, so the band can follow it. Only near the neck; 9 elsewhere.
function collar(p, idx, neck) {
  const n = p.length / 3, sides = new Map(), out = new Float32Array(n).fill(9), near = (i) => Math.abs(p[i * 3]) < 0.75 && p[i * 3 + 1] > neck[1] - 0.8; for (let t = 0; t < idx.length; t++) { const a = idx[t], b = idx[t % 3 === 2 ? t - 2 : t + 1], k = Math.min(a, b) * n + Math.max(a, b); sides.set(k, (sides.get(k) || 0) + 1); }
  const rim = [...sides].filter(([, c]) => c === 1).map(([k]) => [Math.floor(k / n), k % n]).filter(([a, b]) => near(a) && near(b));
  for (let i = 0; i < n; i++) if (near(i)) for (const [a, b] of rim) { let l = 0, t = 0, r = 0; for (let c = 0; c < 3; c++) { const d = p[b * 3 + c] - p[a * 3 + c]; l += d * d; t += (p[i * 3 + c] - p[a * 3 + c]) * d; } t = Math.max(0, Math.min(1, t / (l || 1))); for (let c = 0; c < 3; c++) r += (p[i * 3 + c] - p[a * 3 + c] - (p[b * 3 + c] - p[a * 3 + c]) * t) ** 2; out[i] = Math.min(out[i], Math.sqrt(r)); }
  return out;
}

// What the face paint says at each point of the skin: brow, lips, beard, hair, red, lashes, mustache, goatee.
const mask = (c) => memo('mask' + c, () => { const m = kit.map, px = nums(m[c < 4 ? 'a' : 'b']), uv = nums(kit.skin.skin.uv), n = uv.length / 2, out = new Float32Array(n); for (let i = 0; i < n; i++) { const x = Math.round(((uv[i * 2] - m.u) / m.w) * m.W - 0.5), y = Math.round(((uv[i * 2 + 1] - m.v) / m.h) * m.H - 0.5); if (x >= 0 && y >= 0 && x < m.W && y < m.H) out[i] = px[(y * m.W + x) * 4 + (c & 3)] / 255; } return out; });
const shared = (n, f) => memo('attr' + n, f), CAPLINE = (y, z, h) => y - h[1] - 0.127 - 0.2 * (z - h[2] + 0.274); // above 0: under the hat
// A player's own head, neck, arms and hands: the body type, plus a mix of two faces, plus how the hands are held.
// hold: bat, ball, loose, or one (a bat in the left hand only). hair, beard: how thick, in feet; style: [whole beard, goatee, mustache]; gloved: leave out the left hand.
export function skinGeometry(build, { faces = [], hold = 'loose', lid = 0.16, hair = 0, beard = 0, style = [0, 0, 0], gloved = false }) {
  const S = kit.skin.skin, p = points(build.data.skin.skin), g = new THREE.BufferGeometry(), idx = nums(S.lod[0]), h = build.j.head; for (const [f, k] of faces) { const d = face(f, 'skin'); for (let i = 0; i < p.length; i++) p[i] += d[i] * k; }
  const blink = memo('blink', () => deltas(kit.blink.skin)); for (let i = 0; i < p.length; i++) p[i] += blink[i] * lid;
  if (hold !== 'loose') { const one = hold === 'one', d = memo('hand' + (one ? 'bat' : hold), () => deltas(kit.hands[one ? 'bat' : hold])); for (let i = 0; i < p.length; i++) { const x = p[i - (i % 3)]; if (one ? x > 0 : !gloved || x < 0) p[i] += d[i]; } }
  let nor = smooth(p, idx, twins('skin'));
  if (hair || beard) { const H = mask(3), D = mask(2), G = mask(7), M = mask(6); for (let i = 0; i < p.length / 3; i++) { const y = p[i * 3 + 1], under = 1 - step01(-0.045, 0.0, CAPLINE(y, p[i * 3 + 2], h)), r = 0.7 + 0.6 * fuzz(i), t = H[i] * hair * under * r + Math.max(D[i] * style[0], G[i] * style[1], M[i] * style[2]) * beard * r; if (t) for (let c = 0; c < 3; c++) p[i * 3 + c] += nor[i * 3 + c] * t; } for (const [a, b] of twins('skin')) for (let c = 0; c < 3; c++) p[b * 3 + c] = p[a * 3 + c]; nor = smooth(p, idx, twins('skin')); }
  const S1 = tucked(build); for (let i = 0; i < S1.length; i++) if (S1[i]) for (let c = 0; c < 3; c++) p[i * 3 + c] -= nor[i * 3 + c] * S1[i];
  if (gloved) { const w = build.j.wrist, e = build.j.elbow, d = w.map((v, i) => v - e[i]), l = d.reduce((s, v) => s + v * v, 0); for (let i = 0; i < p.length; i += 3) if (p[i] > 1 && ((p[i] - e[0]) * d[0] + (p[i + 1] - e[1]) * d[1] + (p[i + 2] - e[2]) * d[2]) / l > 1.03) p.set(w, i); }
  g.setAttribute('position', attr(p, 3)); g.setAttribute('uv', shared('uv', () => attr(nums(S.uv), 2))); g.setAttribute('skinIndex', shared('si', () => attr(nums(S.w.i), 4))); g.setAttribute('skinWeight', shared('sw', () => attr(nums(S.w.w), 4, true))); g.setAttribute('shade', shared('light' + build.name, () => attr(nums(build.data.light), 1, true))); g.setAttribute('blink', shared('blink', () => attr(blink, 3)));
  g.setAttribute('normal', attr(nor, 3)); const L = memo('skinlods', () => lods(new THREE.BufferGeometry(), S.lod)); g.setIndex(L.index); for (const q of L.groups) g.addGroup(q.start, q.count, q.materialIndex); return g;
}
// Arms and neck are a little slimmer where the jersey covers them, so they never show through it.
const SLEEVE = 0.62, tucked = (build) => memo('tucked' + build.name, () => { const p = points(build.data.skin.skin), { shoulder: s, elbow: e, neck: n } = build.j, d = e.map((v, i) => v - s[i]), up = Math.hypot(...d), out = new Float32Array(p.length / 3); for (let i = 0; i < out.length; i++) { const x = Math.abs(p[i * 3]), y = p[i * 3 + 1], z = p[i * 3 + 2]; out[i] = x > 0.6 ? 0.045 * (1 - step01(up * SLEEVE - 0.13, up * SLEEVE - 0.01, ((x - s[0]) * d[0] + (y - s[1]) * d[1] + (z - s[2]) * d[2]) / up)) : 0.03 * (1 - step01(-0.1, -0.02, y - n[1] - 0.095 + (z - n[2] + 0.2) * 0.5)); } return out; });
const step01 = (a, b, v) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); }, fuzz = (i) => { const s = Math.sin(i * 12.9898) * 43758.5453; return s - Math.floor(s); };
const face = (f, k) => memo('face' + f + k, () => deltas(kit.faces[f][k]));
export function eyeGeometry(build, faces = []) {
  const p = points(build.data.skin.eyes), S = kit.skin.eyes, g = new THREE.BufferGeometry(), i = nums(S.lod[0]), n = p.length / 3, ball = new Float32Array(p.length); for (const [f, k] of faces) { const d = face(f, 'eyes'); for (let c = 0; c < p.length; c++) p[c] += d[c] * k; }
  for (const m of [1, -1]) { const lo = [9, 9, 9], hi = [-9, -9, -9]; for (let v = 0; v < n; v++) if (p[v * 3] * m > 0) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], p[v * 3 + c]); hi[c] = Math.max(hi[c], p[v * 3 + c]); } const r = (hi[0] - lo[0]) / 2; for (let v = 0; v < n; v++) if (p[v * 3] * m > 0) { ball[v * 3] = (p[v * 3] - (lo[0] + hi[0]) / 2) / r; ball[v * 3 + 1] = (p[v * 3 + 1] - (lo[1] + hi[1]) / 2) / r; ball[v * 3 + 2] = (p[v * 3 + 2] - hi[2]) / r + 1; } }
  g.setAttribute('position', attr(p, 3)); g.setAttribute('ball', attr(ball, 3)); g.setIndex(attr(i, 1)); g.setAttribute('normal', attr(ball.slice(), 3)); return rigid(g, B.head);
}
export function rigid(g, bone) { const n = g.attributes.position.count; g.setAttribute('skinIndex', attr(new Uint8Array(n * 4).fill(bone), 4)); g.setAttribute('skinWeight', attr(Uint8Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 255)), 4, true)); return g; }

// ---- Cloth -----------------------------------------------------------------
const FOLDS = `
uniform highp sampler2DArray uFolds; uniform vec3 uFold[6]; uniform int uLayers; attribute vec3 rest; attribute float edge; varying vec3 vRest; varying float vShade, vEdge;
void crease(out vec3 move, out vec3 way, out float shade) {
  move = way = vec3(0.0); shade = 0.0; float left = smoothstep(-0.12, 0.12, rest.x); ivec2 at = ivec2(gl_VertexID & 127, gl_VertexID >> 7);
  for (int i = 0; i < 6; i++) { float w = uFold[i].y * (i < 3 ? 1.0 - left : left); if (w < 0.002) continue; int l = int(uFold[i].x + 0.5); vec4 a = texelFetch(uFolds, ivec3(at, l), 0), b = texelFetch(uFolds, ivec3(at, l + uLayers), 0); move += (a.xyz * 255.0 - 128.0) / 127.0 * uFold[i].z * w; way += (b.xyz * 255.0 - 128.0) * w; shade += a.w * w; }
}`;
export const NOISE = `
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + 1.0), f.x), f.y), f.z); }
vec3 relief(vec3 N, float h) { vec3 p = -vViewPosition, dx = dFdx(p), dy = dFdy(p), r1 = cross(dy, N), r2 = cross(N, dx); float det = dot(dx, r1); return normalize(abs(det) * N - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2)); }
float line(float d, float w) { float a = fwidth(d) * 0.75; return 1.0 - smoothstep(w - a, w + a, abs(d)); }
float stripes(float u, float k, float w) { float d = (fract(u / k + 0.5) - 0.5) * k, a = fwidth(u); return mix(1.0 - smoothstep(w - a * 0.75, w + a * 0.75, abs(d)), w / k * 1.6, smoothstep(0.02, 0.05, a)); }`;
const CLOTH = `
uniform vec3 uBase, uTrim, uMain, uSleeve, uShoulder, uArm, uHip, uKnee, uNeck; uniform float uUp, uKind, uPin, uPiping, uStripe, uNear, uPrint, uStraps, uFlip; uniform sampler2D uFront, uBack, uLogo; varying vec3 vRest; varying float vShade, vEdge;
float bumps, lit; vec3 dye;
void shirt() {
  vec3 q = vRest, m = vec3(abs(q.x), q.yz); float t = dot(m - uShoulder, uArm); vec3 ax = m - uShoulder - uArm * t;
  float hole = m.x - (uShoulder.x - 0.08 + (uShoulder.y + 0.15 - q.y) * 0.16 + max(0.0, uShoulder.y - 0.45 - q.y) * 1.5), rag = (m.x - 0.2) * 0.82 + (q.y - uShoulder.y - 0.25) * 0.573, seam = uSleeve.x >= 0.0 ? rag : hole, arm = step(0.0, seam);
  dye = uSleeve.x >= 0.0 ? mix(uBase, uSleeve, arm) : uBase;
  if (uPin > 0.5) { float k = 0.08, r = atan(m.x / 0.62, abs(q.z + 0.02) / 0.42) * 0.53, u = mix(mix(r, m.x * 0.8, smoothstep(uShoulder.y - 0.5, uShoulder.y + 0.05, q.y)), atan(ax.z, ax.y) * 0.21, arm); dye = mix(dye, uMain, stripes(u, k, 0.0045)); }
  float front = step(0.0, q.z) * (1.0 - arm), hem = uUp * ${SLEEVE} - t, near = uNear;
  if (uPrint > 0.5) {
    float tx = uFlip > 0.5 ? -q.x : q.x; vec2 a = vec2(tx / 1.1 + 0.5, (q.y - uShoulder.y + 0.72) / 0.55), b = vec2(0.5 - tx / 0.98, (q.y - uShoulder.y + 1.0) / 1.09); vec4 ink = vec4(0.0);
    if (front > 0.5 && a.x > 0.0 && a.x < 1.0 && a.y > 0.0 && a.y < 1.0) ink = texture2D(uFront, a); if (q.z < 0.0 && b.x > 0.0 && b.x < 1.0 && b.y > 0.0 && b.y < 1.0 && arm < 0.5) ink = texture2D(uBack, b);
    vec2 n = vec2((tx - 0.31) / 0.36, (q.y - uShoulder.y + 0.97) / 0.405); if (front > 0.5 && abs(n.x) < 0.5 && abs(n.y) < 0.37) ink = texture2D(uBack, n + vec2(0.5, 0.3875)); // the number again, small
    if (arm > 0.5 && tx > 0.0) { vec2 c = vec2(-atan(ax.z, ax.y) * 0.21, 0.35 - t); float r = length(c), a = fwidth(r); if (r < 0.12) { vec4 g = texture2D(uLogo, c / vec2(0.2, 0.16) + 0.5); vec3 patchy = mix(uMain, uTrim, smoothstep(0.079 - a, 0.079 + a, r)); if (uSleeve.x < 0.0 || r < 0.079) patchy = mix(patchy, g.rgb, g.a); ink = vec4(patchy, 1.0 - smoothstep(0.092 - a, 0.092 + a, r)); } } // team patch on the left sleeve
    dye = mix(dye, ink.rgb, ink.a); bumps += ink.a * 0.0035 * near;
  }
  float edge = q.x + 0.045; if (front > 0.5) { // buttoned front
    bumps += near * (smoothstep(-0.004, 0.004, edge) * 0.004 - line(edge - 0.012, 0.003) * 0.0015); if (uPiping > 0.5) dye = mix(dye, uTrim, line(edge, 0.013));
    float by = (q.y - uShoulder.y + 0.05) / 0.31, k = (fract(by) - 0.5) * 0.31; float r = length(vec2(q.x, k)); if (by < 0.0) { float disc = 1.0 - smoothstep(0.017, 0.021, r); dye = mix(dye, mix(vec3(0.86), dye, 0.25) * (0.9 + 0.1 * smoothstep(0.006, 0.01, r)), disc * near); bumps += disc * 0.005 * near; }
  }
  if (uStraps > 0.5 && q.z < 0.12 && arm < 0.5) { vec2 k = vec2(m.x, q.y - uShoulder.y); float s = max(max(k.y > -0.42 ? line(k.x - 0.02 - (k.y + 0.42) * 0.5, 0.036) : 0.0, k.y < -0.42 && k.y > -1.1 ? line(k.x - 0.02 + (k.y + 0.42) * 0.86, 0.034) : 0.0), 1.0 - smoothstep(0.075, 0.08, length(vec2(k.x, k.y + 0.42)))); dye = mix(dye, vec3(0.014), s); bumps += s * 0.012 * near; } // the harness of the chest protector
  bumps -= near * line(seam, 0.004) * 0.003; // sewn seams
  { float band = vEdge; if (band < 0.06) { float a = fwidth(band) * 0.75; if (uPiping > 0.5) dye = mix(uTrim, dye, smoothstep(0.036 - a, 0.036 + a, band)); bumps += near * (0.004 * smoothstep(0.047, 0.041, band) - 0.0025 * line(band - 0.031, 0.0025)); } } // collar
  if (arm > 0.5) { if (uPiping > 0.5 || uTrim.x < -0.5) dye = mix(dye, uTrim, line(hem - 0.075, 0.016)); if (uStripe > 0.5) dye = mix(dye, uTrim, line(hem - 0.1, 0.022)), dye = mix(dye, uMain, line(hem - 0.045, 0.012)); bumps -= near * line(hem - 0.09, 0.003) * 0.002; }
}
void pants() {
  vec3 q = vRest, m = vec3(abs(q.x), q.yz); dye = uBase; float up = uHip.y - q.y; vec3 a = uHip, b = uKnee, d = normalize(b - a); vec3 r = m - a - d * dot(m - a, d); float side = atan(r.z, r.x) * 0.3;
  if (uPin > 0.5) dye = mix(dye, uMain, stripes(side, 0.08, 0.0045));
  float outer = m.x > uHip.x - 0.1 ? side : 1.0; if (uStripe > 0.5) dye = mix(dye, uMain, line(outer, 0.05)), dye = mix(dye, uTrim, line(outer, 0.02)); else if (uPiping > 0.5) dye = mix(dye, uMain, line(outer, 0.016)); bumps -= uNear * line(outer, 0.003) * 0.003;
  if (q.z < 0.0) { float y = up + 0.06 + m.x * 0.12, x = m.x - 0.31; if (abs(x) < 0.17) bumps -= uNear * line(y, 0.005) * 0.005; } else if (up < 0.33) { float j = q.x - 0.115 * sqrt(max(0.0, 1.0 - pow(max(up, 0.0) / 0.33, 3.0))); bumps += uNear * (smoothstep(-0.003, 0.003, q.x - 0.005) * smoothstep(0.03, 0.0, q.x) * 0.004 - line(j, 0.0025) * 0.003 * step(0.0, q.x)); } // back pockets, fly
}`;
export function clothMaterial(u) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.94, side: THREE.DoubleSide }); mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + FOLDS)
      .replace('#include <beginnormal_vertex>', 'vec3 fMove, fWay; crease(fMove, fWay, vShade); vRest = rest; vEdge = edge; vec3 objectNormal = normalize(fWay);').replace('#include <begin_vertex>', 'vec3 transformed = position + fMove;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>').replace('#include <normal_pars_fragment>', '#include <normal_pars_fragment>' + NOISE + CLOTH)
      .replace('#include <map_fragment>', 'bumps = 0.0; if (uKind < 0.5) shirt(); else pants(); lit = vShade; if (gl_FrontFacing) diffuseColor.rgb = dye; else { diffuseColor.rgb = mix(uBase, vec3(dot(uBase, vec3(0.33))), 0.2) * vec3(0.98, 0.9, 0.88); lit = 0.86; bumps = 0.0; }')
      .replace('#include <normal_fragment_maps>', 'if (uNear > 0.01) { bumps += uNear * 0.0042 * (noise(vRest * vec3(13.0, 9.0, 13.0)) + 0.5 * noise(vRest * 27.0)); normal = relief(normal, bumps); }')
      .replace('#include <aomap_fragment>', AO.replaceAll('vShade', 'lit')).replace('#include <opaque_fragment>', `float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0); outgoingLight += diffuseColor.rgb * rim * 0.16 * lit;\n#include <opaque_fragment>`);
  }; mat.customProgramCacheKey = () => 'cloth'; return mat;
}
// Shade in creases. Pale cloth and skin light up their own folds, so those never go black (Jimenez et al. 2016).
export const AO = 'float open = vShade * vShade * (1.6 - 0.6 * vShade); vec3 own = diffuseColor.rgb; reflectedLight.indirectDiffuse *= max(vec3(open), ((open * (2.0404 * own - 0.3324) - 4.7951 * own + 0.6417) * open + 2.7552 * own + 0.6903) * open); reflectedLight.indirectSpecular *= open; reflectedLight.directDiffuse *= mix(0.72, 1.0, smoothstep(0.1, 0.75, vShade));';
// A glossy thing shows a bit of sky: worked out from the direction alone.
export const SHEEN = `vec3 eyeward = normalize(vViewPosition); float skyward = dot(reflect(-eyeward, normal), (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), shiny = 1.0 - roughnessFactor; vec3 heaven = mix(vec3(0.1, 0.11, 0.07), mix(vec3(0.85, 0.88, 0.9), vec3(0.3, 0.46, 0.7), smoothstep(0.05, 0.9, skyward)), smoothstep(-0.1, 0.08, skyward)); outgoingLight += heaven * shiny * shiny * (0.045 + 0.7 * pow(1.0 - saturate(dot(normal, eyeward)), 5.0)) * vShade;\n`;
export function clothDepth(u) { const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.BasicDepthPacking }); m.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + FOLDS).replace('#include <begin_vertex>', 'vec3 fMove, fWay; crease(fMove, fWay, vShade); vRest = rest; vec3 transformed = position + fMove;'); }; m.customProgramCacheKey = () => 'clothdepth'; return m; }
export function clothUniforms(build, wear, o) {
  const j = build.j, dir = V(...j.elbow).sub(V(...j.shoulder)), up = dir.length(), c = (v) => new THREE.Color(v), U = (value) => ({ value }), NONE = memo('blank', () => { const t = new THREE.DataTexture(new Uint8Array(4), 1, 1); t.needsUpdate = true; return t; });
  return { uFolds: U(wear.tex), uLayers: U(wear.layers), uFold: U(Array.from({ length: 6 }, () => V())), uKind: U(wear.legs ? 1 : 0), uBase: U(c(o.base)), uTrim: U(c(o.trim || o.base)), uMain: U(c(o.main || o.base)), uSleeve: U(o.sleeve ? c(o.sleeve) : new THREE.Color(-1, -1, -1)), uShoulder: U(V(...j.shoulder)), uArm: U(dir.normalize()), uUp: U(up), uHip: U(V(...j.hip)), uKnee: U(V(...j.knee)),
    uPin: U(+!!o.pin), uPiping: U(+!!o.piping), uStripe: U(+!!o.stripe), uNear: U(1), uPrint: U(+!!o.front), uFront: U(o.front || NONE), uBack: U(o.back || NONE), uLogo: U(o.logo || NONE), uNeck: U(V(...j.neck)), uStraps: U(+!!o.straps), uFlip: U(0) };
}

// ---- Skin ------------------------------------------------------------------
const mapTexture = (k) => memo('map' + k, () => { const m = kit.map, t = new THREE.DataTexture(new Uint8Array(nums(m[k])), m.W, m.H); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; });
export function skinUniforms(build, o) {
  const j = build.j, m = kit.map, U = (value) => ({ value }), c = (v) => new THREE.Color(v), skin = c(o.skin), arm = V(...j.wrist).sub(V(...j.elbow)), len = arm.length();
  return { uMapA: U(mapTexture('a')), uMapB: U(mapTexture('b')), uBox: U(new THREE.Vector4(m.u, m.v, 1 / m.w, 1 / m.h)), uSkin: U(skin), uHair: U(c(o.hair)), uCrop: U(o.crop ?? 1), uStubble: U(o.stubble ?? 0.3), uUnder: U(c(o.under)), uGlove: U(c(o.glove || o.skin)), uSleeves: U(+!!o.sleeves), uGloved: U(0), uBand: U(+!!o.band), uBandC: U(c(o.bandColor || '#ffffff')), uBeard: U(V(...(o.style || [0, 0, 0]))), uBlink: U(0), uHat: U(V(...j.head)), uBlack: U(+!!o.black), uBlackAt: U(new THREE.Vector4(...kit.black[0], ...kit.black[1])), uElbow: U(V(...j.elbow)), uFore: U(arm.normalize()), uLen: U(len), uNeck: U(V(...j.neck)), uNear: U(1) };
}
const SKIN = `
uniform sampler2D uMapA, uMapB; uniform vec4 uBox, uBlackAt; uniform vec3 uBeard, uHat, uSkin, uHair, uUnder, uGlove, uBandC, uElbow, uFore, uNeck; uniform float uCrop, uStubble, uSleeves, uGloved, uBand, uBlack, uLen, uNear; varying float vShade; varying vec3 vRest; varying vec2 vMap;
float bumps, gloss; vec3 dye;
void flesh() {
  vec3 q = vRest, m = vec3(abs(q.x), q.yz); vec2 at = (vMap - uBox.xy) * uBox.zw; bool head = q.y > uNeck.y - 0.12 && m.x < 0.5; float tone = dot(uSkin, vec3(0.3, 0.6, 0.1)); vec4 A = vec4(0.0), B = A; if (head && at.x > 0.0 && at.x < 1.0 && at.y > 0.0 && at.y < 1.0) { A = texture2D(uMapA, at); B = texture2D(uMapB, at); }
  float blotch = noise(q * 26.0) * 0.6 + noise(q * 61.0) * 0.4, grain = noise(q * 420.0), pale = smoothstep(0.08, 0.5, tone); gloss = 0.5;
  dye = uSkin * (0.93 + 0.14 * blotch); dye = mix(dye, dye * vec3(1.12, 0.78, 0.7), B.r * mix(0.35, 0.75, pale)); dye = mix(dye, dye * vec3(1.05, 0.9, 0.86), smoothstep(0.55, 0.9, blotch) * 0.35);
  if (!head) { vec3 e = m - uElbow; float f = dot(e, uFore) / uLen; dye = mix(dye, dye * vec3(1.08, 0.84, 0.78), smoothstep(1.02, 1.3, f) * 0.4 * pale); // hands a little redder
    float cuff = uSleeves > 0.5 ? 0.93 : -9.0; if (f < cuff) { dye = uUnder; gloss = 0.85; bumps += uNear * 0.002 * noise(q * vec3(18.0)); } else if (f > 0.99 && uGloved > 0.5) { dye = uGlove * (0.86 + 0.2 * noise(q * 40.0)); gloss = 0.6; bumps += uNear * 0.0009 * noise(q * 90.0); if (f < 1.12) { dye = mix(uGlove * 0.35, vec3(0.8), step(1.03, f) * step(f, 1.09)); bumps += uNear * 0.004; } else if (noise(q * 11.0 + 3.0) > 0.56) dye = mix(dye, vec3(0.8), 0.75); }
    else if (uBand > 0.5 && f > 0.8 && f < 0.98) { dye = uBandC * (0.9 + 0.1 * grain); gloss = 0.95; bumps += uNear * 0.004 * smoothstep(0.0, 0.02, min(f - 0.8, 0.98 - f)); } }
  vec3 dark = uHair * 0.55; float strand = 0.55 + 0.45 * grain;
  dye = mix(dye, dye * vec3(0.86, 0.56, 0.55) + vec3(0.03, 0.004, 0.006) * pale, A.g * 0.85); gloss = mix(gloss, 0.36, A.g); // lips
  dye = mix(dye, mix(dye * 0.62, uHair * 0.5, 0.5), clamp(A.b * uStubble * 0.55 * strand, 0.0, 0.8)); // shaved beard
  dye = mix(dye, uHair * (0.55 + 0.6 * grain), A.a * uCrop); gloss = mix(gloss, 0.75, A.a * uCrop); dye = mix(dye, mix(dark, dye * 0.4, 0.25), A.r * 0.86); dye = mix(dye, vec3(0.03, 0.016, 0.012), B.g * 0.82);
  float wool = noise(q * vec3(230.0, 70.0, 230.0)), bd = max(A.b * uBeard.x, max(B.a * uBeard.y, B.b * uBeard.z)); bd = smoothstep(0.12, 0.6, bd + (wool - 0.5) * 0.5 * step(0.02, bd)); dye = mix(dye, uHair * (0.45 + 0.75 * wool), bd * 0.94); gloss = mix(gloss, 0.8, bd); bumps += uNear * 0.004 * wool * bd;
  if (vMap.y < 0.14 && vMap.x > 0.75) { dye = vec3(0.09, 0.02, 0.018); gloss = 0.6; } // inside the mouth
  if (uBlack > 0.5 && head) { vec2 d = min(abs(vMap - uBlackAt.xy), abs(vMap - uBlackAt.zw)); dye = mix(dye, vec3(0.02), smoothstep(0.0075, 0.006, d.x) * smoothstep(0.026, 0.022, d.y) * 0.92); }
  float crew = q.y - uNeck.y - 0.138 + (q.z - uNeck.z + 0.2) * 0.5, ca = fwidth(crew) * 0.75; if (m.x < 0.5 && q.y > uNeck.y - 0.6 && crew < ca) { float in1 = 1.0 - smoothstep(-ca, ca, crew); dye = mix(dye, uUnder * (0.85 + 0.15 * smoothstep(-0.032, -0.026, crew)), in1); gloss = mix(gloss, 0.9, in1); bumps += uNear * 0.006 * in1; } // the shirt worn underneath
  bumps += uNear * (0.00022 * grain * (1.0 - A.g) + 0.0016 * A.r + 0.0008 * A.a * uCrop);
}`;
// Light that enters skin comes out redder, which shows where a face turns away from the sun.
const FLESH = `
void RE_Direct_Flesh(const in IncidentLight l, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 c, const in PhysicalMaterial m, inout ReflectedLight r) {
  vec3 was = r.directDiffuse; RE_Direct_Physical(l, p, n, v, c, m, r); float d = saturate(dot(n, l.direction)), pale = smoothstep(0.03, 0.4, m.diffuseColor.g); r.directDiffuse = was + (r.directDiffuse - was) * mix(mix(vec3(1.08, 0.98, 0.94), vec3(1.3, 0.92, 0.8), pale), vec3(1.0), smoothstep(0.0, 0.5, d));
}
#undef RE_Direct
#define RE_Direct RE_Direct_Flesh
`;
export function skinMaterial(u) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.5 }); mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float shade; attribute vec3 blink; uniform float uBlink; uniform vec3 uHat; varying float vShade; varying vec3 vRest; varying vec2 vMap;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += blink * uBlink; vRest = position; vMap = uv; float brow = position.y - uHat.y - 0.127 - 0.2 * (position.z - uHat.z + 0.274); vShade = shade * mix(1.0, mix(1.0, 0.7, smoothstep(-0.13, 0.0, brow)), step(uHat.y - 0.3, position.y) * step(abs(position.x), 0.5));');
    s.fragmentShader = s.fragmentShader.replace('#include <normal_pars_fragment>', '#include <normal_pars_fragment>' + NOISE + SKIN).replace('#include <map_fragment>', 'bumps = 0.0; flesh(); diffuseColor.rgb = dye;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gloss;')
      .replace('#include <normal_fragment_maps>', 'if (uNear > 0.01) normal = relief(normal, bumps);').replace('#include <aomap_fragment>', AO).replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>' + FLESH).replace('#include <opaque_fragment>', SHEEN.replace('0.7 *', '0.3 *') + '#include <opaque_fragment>');
  }; mat.customProgramCacheKey = () => 'skin'; return mat;
}
// Eyes: a wet ball with a colored iris, shaded by the lid above it.
export function eyeMaterial(iris) {
  const u = { uIris: { value: new THREE.Color(iris) }, uGaze: { value: new THREE.Vector2(0, 0) } }, mat = new THREE.MeshStandardMaterial({ roughness: 0.12 }); mat.userData.u = u;
  mat.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 ball; varying vec3 vBall;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBall = ball;');
    s.fragmentShader = s.fragmentShader.replace('#include <normal_pars_fragment>', '#include <normal_pars_fragment>\nuniform vec3 uIris; uniform vec2 uGaze; varying vec3 vBall; float ehash(float n) { return fract(sin(n * 91.7) * 4371.3); }').replace('#include <map_fragment>', `
      vec3 b = normalize(vBall); vec2 e = b.xy - uGaze; float r = length(e), a = atan(e.y, e.x) * 9.0, ray = mix(ehash(floor(a)), ehash(floor(a) + 1.0), smoothstep(0.0, 1.0, fract(a))), w = fwidth(r);
      vec3 white = mix(vec3(0.6, 0.56, 0.53), vec3(0.5, 0.33, 0.29), smoothstep(0.35, 0.95, abs(b.x)) * 0.55), c = uIris * (0.7 + 0.75 * ray * smoothstep(0.14, 0.36, r)); c = mix(c, uIris * 0.22, smoothstep(0.34, 0.45, r));
      c = mix(vec3(0.008), c, smoothstep(0.155 - w, 0.17 + w, r)); diffuseColor.rgb = mix(c, white, smoothstep(0.445 - w, 0.46 + w, r)); float lid = smoothstep(0.34, -0.06, b.y);`)
      .replace('#include <aomap_fragment>', 'float open = mix(0.5, 0.9, lid); reflectedLight.indirectDiffuse *= open; reflectedLight.directDiffuse *= mix(0.42, 0.95, lid); reflectedLight.directSpecular *= 1.6;'); }; mat.customProgramCacheKey = () => 'eye'; return mat;
}
