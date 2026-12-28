// What a player wears and holds besides the uniform: belt, socks, shoes, hats,
// masks, gloves, armor, long hair and the bat. The shapes come from
// assets/players.bin; colors, seams, laces and logos are painted in the shader.
import * as THREE from 'three';
import { B } from './rig.js';
import { kit, nums, points } from './assets.js';
import { AO, lods, memo, NOISE, SHEEN, smooth } from './body.js';

const P = { belt: 0, sock: 1, upper: 2, sole: 3, crown: 4, bill: 5, shell: 6, steel: 7, pad: 8, leather: 9, web: 10, chest: 11, guard: 12, hair: 13, wood: 14, loop: 15 };
const step = (a, b, v) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); }, mix = (a, b, k) => a + (b - a) * k, PI = Math.PI;

// ---- Putting pieces together -----------------------------------------------
const open = (d) => { const n = d.n, q = nums(d.nor), nor = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) nor[i * 3 + k] = q[i * 4 + k] / 127; return { n, pos: points(d), nor, shade: nums(d.shade), part: nums(d.part), at: points(d.at), lod: d.lod.map(nums), w: d.w && { i: nums(d.w.i), w: nums(d.w.w) } }; };
const piece = (name) => memo('piece' + name, () => open(kit.gear[name]));
class Set3 { // several pieces as one mesh, on the same bones as the body
  constructor() { this.v = { position: [], normal: [], shade: [], part: [], at: [], skinIndex: [], skinWeight: [] }; this.lod = [[], [], []]; this.n = 0; }
  // by: how far to move it; flip: the right-hand copy; bones: one bone, or (x, y, z, i) => [[bone, share], …]
  add(p, { by = [0, 0, 0], flip = false, bones = B.head } = {}) {
    const o = this.n, v = this.v, m = flip ? -1 : 1; for (let i = 0; i < p.n; i++) {
      const x = p.pos[i * 3] + by[0], y = p.pos[i * 3 + 1] + by[1], z = p.pos[i * 3 + 2] + by[2]; v.position.push(x * m, y, z); v.normal.push(p.nor[i * 3] * m, p.nor[i * 3 + 1], p.nor[i * 3 + 2]); v.shade.push(p.shade ? p.shade[i] : 255); v.part.push(p.part.length ? p.part[i] : p.part); v.at.push(p.at[i * 3], p.at[i * 3 + 1], p.at[i * 3 + 2]);
      if (p.w) for (let k = 0; k < 4; k++) { v.skinIndex.push(p.w.i[i * 4 + k]); v.skinWeight.push(p.w.w[i * 4 + k]); } else { const b = typeof bones === 'number' ? [[bones, 1]] : bones(x, y, z, i); let left = 255; for (let k = 0; k < 4; k++) { const s = b[k] ? (k === b.length - 1 ? left : Math.round(b[k][1] * 255)) : 0; left -= s; v.skinIndex.push(b[k] ? b[k][0] : 0); v.skinWeight.push(s); } }
    }
    for (let l = 0; l < 3; l++) { const a = p.lod[l] || p.lod[0], out = this.lod[l]; for (let t = 0; t < a.length; t += 3) flip ? out.push(a[t] + o, a[t + 2] + o, a[t + 1] + o) : out.push(a[t] + o, a[t + 1] + o, a[t + 2] + o); } this.n += p.n; return this;
  }
  done() {
    const g = new THREE.BufferGeometry(), v = this.v, set = (n, A, size, norm) => g.setAttribute(n, new THREE.BufferAttribute(A.from(v[n]), size, norm)); set('position', Float32Array, 3); set('normal', Float32Array, 3); set('at', Float32Array, 3); set('shade', Uint8Array, 1, true); set('part', Uint8Array, 1); set('skinIndex', Uint8Array, 4); set('skinWeight', Uint8Array, 4, true); return lods(g, this.lod);
  }
}
const off = (build, n) => build.j[n].map((v, i) => v - kit.ref.j[n][i]); // how far this body's joint is from the one the gear was made on
const side = (n) => [[n + 'L', false], [n + 'R', true]];

// Belt, socks and shoes: the same for everybody on a body type. high: pants end below the knee.
export const kitGeometry = (build, high) => memo(build.name + 'kit' + !!high, () => {
  const S = new Set3(), d = build.data.belt, p = points(d), i = nums(d.idx), UP = [-0.068, -0.066, -0.05, 0.05, 0.066, 0.068], n = p.length / 3, at = new Float32Array(n * 3); for (let k = 0; k < n; k++) { at[k * 3] = Math.atan2(p[k * 3], p[k * 3 + 2] + 0.03); at[k * 3 + 1] = UP[k % 6]; } S.add({ n, pos: p, nor: smooth(p, i), part: P.belt, at, lod: [i], w: { i: nums(d.w.i), w: nums(d.w.w) } });
  const C = kit.skin.calf, q = points(build.data.skin.calf), c0 = nums(C.lod[0]), nor = smooth(q, c0), m = q.length / 3, sa = new Float32Array(m * 3), { knee: K, ankle: A } = build.j; for (let k = 0; k < m; k++) { const x = Math.abs(q[k * 3]), y = q[k * 3 + 1], t = (K[1] - y) / (K[1] - A[1]); sa[k * 3] = Math.atan2(x - mix(K[0], A[0], t), q[k * 3 + 2] - mix(K[2], A[2], t)); sa[k * 3 + 1] = y - A[1]; sa[k * 3 + 2] = y - K[1]; const out = mix(0.013, -0.045, high ? step(K[1] - 0.46, K[1] - 0.32, y) : step(A[1] + 0.3, A[1] + 0.55, y)); for (let c = 0; c < 3; c++) q[k * 3 + c] += nor[k * 3 + c] * out; } // slimmer under the pants, so it never shows through
  S.add({ n: m, pos: q, nor, part: P.sock, at: sa, lod: C.lod.map(nums), w: { i: nums(C.w.i), w: nums(C.w.w) } });
  const by = off(build, 'ankle'), z0 = build.j.ball[2]; for (const [s, flip] of side('')) S.add(piece('shoe'), { by, flip, bones: (x, y, z) => { const k = step(z0 - 0.07, z0 + 0.09, z); return [[B['foot' + s], 1 - k], [B['toe' + s], k]]; } }); return S.done();
});
// kind: cap, helmet, guarded (helmet with a jaw guard), mask (catcher), umpire
export const hatGeometry = (build, kind) => memo(build.name + kind, () => { const S = new Set3(), by = off(build, 'head'); for (const n of { cap: ['cap'], helmet: ['helmet'], guarded: ['helmet', 'jaw'], mask: ['mask'], umpire: ['cap', 'frame'] }[kind]) S.add(piece(n), { by }); return S.done(); });
export const gloveGeometry = (build, kind) => memo(build.name + kind, () => new Set3().add(piece(kind), { by: off(build, 'wrist'), bones: B.handL }).done());
export const armorGeometry = (build) => memo(build.name + 'armor', () => {
  const S = new Set3().add(open(build.data.chest)), by = off(build, 'knee'), K = build.j.knee[1], A = build.j.ankle[1]; for (const [s, flip] of side('')) S.add(piece('shin'), { by, flip, bones: (x, y) => (y > K - 0.2 ? [[B['knee' + s], 1]] : y < A + 0.09 ? [[B['foot' + s], 1]] : [[B['shin' + s], 1]]) }); return S.done();
});

// ---- Hair ------------------------------------------------------------------
// Hair that shows below the cap: hanging locks, or locs.
export const hairGeometry = (build, kind) => memo(build.name + kind + 'hair', () => {
  let seed = kind === 'locs' ? 7 : 5; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), S = new Set3(), [, hy, hz] = build.j.head, locs = kind === 'locs', rows = locs ? 2 : 3, N = locs ? 17 : 15;
  for (let r = 0; r < rows; r++) for (let i = 0; i < N; i++) {
    const a = mix(1.62, 2 * PI - 1.62, (i + 0.5 + (r % 2) * 0.5) / N) + (rnd() - 0.5) * 0.08, y0 = hy + 0.14 - r * 0.045, y1 = hy - (locs ? 0.36 : 0.24) - rnd() * 0.1 + Math.abs(Math.cos(a)) * -0.02, wide = locs ? 0.017 : 0.036, flat = locs ? 0.017 : 0.014, curl = (rnd() - 0.5) * 0.1, M = 7, K = 6, p = [], at = [], idx = [], s0 = rnd() * 9;
    const line = (t) => { const y = mix(y0, y1, t), k = step(0, 0.5, t), rx = mix(0.243, 0.225, k) + 0.045 * t * t - r * 0.012, rz = mix(0.315, 0.285, k) + 0.05 * t * t - r * 0.014, b = a + curl * t * t; return [Math.sin(b) * rx + Math.sin(t * 7 + s0) * 0.006, y, hz + 0.03 + Math.cos(b) * rz]; };
    for (let j = 0; j <= M; j++) { const t = j / M, c = line(t), u = [Math.cos(a), 0, -Math.sin(a)], v = [Math.sin(a), 0, Math.cos(a)], w = locs ? wide * (1 - 0.35 * step(0.85, 1, t)) : wide * (1 - 0.8 * step(0.55, 1, t)), f = flat * (1 - 0.5 * step(0.7, 1, t)); for (let k = 0; k < K; k++) { const e = (k / K) * 2 * PI; p.push(...c.map((q, n) => q + u[n] * Math.cos(e) * w + v[n] * Math.sin(e) * f)); at.push(k / K, t, s0 + r * 3 + i); } }
    for (let j = 0; j < M; j++) for (let k = 0; k < K; k++) { const q = j * K + k, w = j * K + ((k + 1) % K); idx.push(q, w, w + K, q, w + K, q + K); } const e = p.length / 3; p.push(...line(1.02)); at.push(0, 1, s0); for (let k = 0; k < K; k++) idx.push(M * K + k, M * K + ((k + 1) % K), e); const q = Float32Array.from(p), nor = smooth(q, idx); let sign = 0; for (let k = 0; k < K; k++) sign += nor[k * 3] * (q[k * 3] - line(0)[0]) + nor[k * 3 + 2] * (q[k * 3 + 2] - line(0)[2]); if (sign < 0) { idx.reverse(); for (let k = 0; k < nor.length; k++) nor[k] *= -1; }
    S.add({ n: q.length / 3, pos: q, nor, part: P.hair, at, lod: [idx, idx, r ? [] : idx], shade: Uint8Array.from({ length: q.length / 3 }, (_, k) => 255 * mix(0.45 - r * 0.08, 0.85 - r * 0.1, Math.floor(k / K) / M)) }, { bones: (x, y) => { const k = 0.6 * step(hy, hy - 0.3, y); return [[B.head, 1 - k], [B.neck, k]]; } });
  } return S.done();
});

// ---- Bat -------------------------------------------------------------------
const PROFILE = [[0, 0.0], [0, 0.06], [0.012, 0.08], [0.03, 0.084], [0.048, 0.078], [0.075, 0.052], [0.12, 0.042], [0.5, 0.0395], [0.8, 0.042], [1.05, 0.052], [1.3, 0.07], [1.55, 0.089], [1.8, 0.1015], [2.05, 0.107], [2.45, 0.108], [2.65, 0.105], [2.74, 0.096], [2.775, 0.08], [2.785, 0.055], [2.76, 0.04], [2.735, 0.0]];
export const batGeometry = () => memo('bat', () => { // from the knob up; the left hand holds it 0.27 above the end
  const g = new THREE.LatheGeometry(PROFILE.map(([d, r]) => new THREE.Vector2(r, d)), 18), p = g.attributes.position, n = p.count, at = new Float32Array(n * 3); for (let i = 0; i < n; i++) { at[i * 3] = Math.atan2(p.getX(i), p.getZ(i)); at[i * 3 + 1] = p.getY(i); at[i * 3 + 2] = Math.hypot(p.getX(i), p.getZ(i)); } g.setAttribute('at', new THREE.BufferAttribute(at, 3)); g.setAttribute('part', new THREE.BufferAttribute(new Uint8Array(n).fill(P.wood), 1)); g.setAttribute('shade', new THREE.BufferAttribute(new Uint8Array(n).fill(255), 1, true)); g.translate(0, -0.27, 0); return g;
});
export const WOOD = { ash: ['#d6ab6c', '#d6ab6c'], maple: ['#8d4f27', '#8d4f27'], black: ['#1c1b1c', '#1c1b1c'], half: ['#d6ab6c', '#241c18'] };

// ---- Paint -----------------------------------------------------------------
export function gearUniforms(build, o) {
  const U = (value) => ({ value }), c = (v) => new THREE.Color(v), T = Array.from({ length: 16 }, () => c('#22262a')), G = new Float32Array(16).fill(0.6), set = (n, col, gloss) => { if (col) T[P[n]].set(col); if (gloss !== undefined) G[P[n]] = gloss; };
  set('belt', o.belt, 0.42); set('sock', o.sock, 0.95); set('upper', o.shoe, 0.4); set('sole', '#e9e7e0', 0.6); set('crown', o.cap, 0.95); set('bill', o.bill, 0.92); set('shell', o.shell || o.cap, 0.2); set('steel', o.steel || '#2a2d31', 0.35); set('pad', o.pad || '#17191b', 0.85); set('leather', o.glove, 0.52); set('web', o.glove, 0.55); set('chest', o.armor || o.cap, 0.7); set('guard', o.armor || o.cap, 0.34); set('hair', o.hair, 0.6); set('wood', o.wood?.[0], 0.3); set('loop', o.pants, 0.95);
  return { uTint: U(T), uGloss: U(G), uTrim: U(c(o.trim)), uLace: U(c(o.lace || '#cda36a')), uAccent: U(c(o.accent || '#f2efe6')), uWood2: U(c(o.wood?.[1] || '#d6ab6c')), uHead: U(new THREE.Vector3(...build.j.head)), uLogo: U(o.logo || memo('noLogo', () => { const t = new THREE.DataTexture(new Uint8Array(4), 1, 1); t.needsUpdate = true; return t; })), uNear: U(1), uStripes: U(+!!o.stripes), uGuards: U(+!!o.guards), uHelm: U(0), uBlock: U(+!!o.block), uTar: U(o.tar ?? 0.5), uFlip: U(0) };
}
const PAINT = `
uniform vec3 uTint[16], uTrim, uLace, uAccent, uWood2, uHead; uniform float uGloss[16], uNear, uStripes, uGuards, uHelm, uBlock, uTar, uFlip; uniform sampler2D uLogo; flat varying float vPart; varying vec3 vAt, vRest; varying float vShade;
float bumps, gloss; vec3 dye;
float gap(float y, vec3 x, vec3 h) { return y < h.y ? mix(x.x, x.y, (y - h.x) / (h.y - h.x)) : mix(x.y, x.z, (y - h.y) / (h.z - h.y)); }
void logo(float y0) { vec2 e = vec2((uFlip > 0.5 ? -vRest.x : vRest.x) / 0.27 + 0.5, (vRest.y - uHead.y - y0) / 0.22); if (vRest.z > uHead.z + 0.12 && e.x > 0.0 && e.x < 1.0 && e.y > 0.0 && e.y < 1.0) { vec4 k = texture2D(uLogo, e); if (uBlock > 0.5 && y0 < 0.27) k.rgb = uTint[4]; dye = mix(dye, k.rgb, k.a); bumps += k.a * 0.006 * uNear; gloss = mix(gloss, 0.8, k.a); } }
void worn() {
  int p = int(vPart + 0.5); vec3 a = vAt, q = vRest; dye = uTint[p]; gloss = uGloss[p]; float n = uNear, grain = noise(q * 150.0);
  if (p == 0) { float k = max(abs(a.x) * 0.42 - 0.056, abs(a.y) - 0.058), l = min(min(abs(abs(a.x) - 0.55), abs(abs(a.x) - 1.3)), min(abs(abs(a.x) - 2.15), abs(abs(a.x) - 3.14159))) * 0.42; if (k < 0.0) { bool frame = k > -0.02; dye = frame ? vec3(0.62, 0.6, 0.54) : dye * 0.7; gloss = frame ? 0.25 : gloss; bumps += frame ? 0.006 * n : 0.0; } else if (l < 0.021) { dye = uTint[15]; gloss = 0.95; bumps += 0.006 * n; } else bumps -= n * line(abs(a.y) - 0.045, 0.002) * 0.001; }
  else if (p == 1) { float rib = sin(a.x * 64.0) * smoothstep(1.6, 0.6, fwidth(a.x * 64.0)); bumps += n * 0.0011 * rib; dye *= 0.93 + 0.07 * rib * n; if (uStripes > 0.5) { dye = mix(dye, uAccent, line(a.y - 0.86, 0.034)); dye = mix(dye, uTrim, max(line(a.y - 0.95, 0.034), line(a.y - 0.77, 0.034))); } if (uGuards > 0.5) { float s = max(max(line(a.z + 0.34, 0.03), line(a.z + 0.66, 0.03)), line(a.z + 0.98, 0.03)); dye = mix(dye, vec3(0.012), s); bumps += s * 0.01 * n; } }
  else if (p == 2) {
    float c = -0.012, x = abs(a.x - c), w = 0.055, rim = 0.36 + 0.085 * smoothstep(-0.06, -0.17, a.z) + 0.15 * smoothstep(0.04, 0.14, a.z); vec3 base = dye, second = uTrim; bumps += n * 0.0008 * grain;
    if (a.z < -0.045 - a.y * 0.12 && a.y < 0.31) { dye = second; } bumps -= n * 0.004 * line(a.z + 0.045 + a.y * 0.12, 0.004) * step(a.y, 0.31);
    if (x > 0.062 && a.z > -0.02 && a.z < 0.3) { float s = a.y - 0.13 - (0.2 - a.z) * 0.55; dye = mix(dye, uAccent, max(line(s, 0.013), line(s - 0.05, 0.013))); }
    if (a.z > 0.1 && a.z < 0.41 && a.y > 0.17) { if (x < w) { dye = base * 0.45; float t = (a.z - 0.13) / 0.043, l = line((fract(t + (a.x - c) * 2.0) - 0.5) * 0.043, 0.0085) * step(0.0, t) * step(t, 6.0); dye = mix(dye, uAccent, l); bumps += l * 0.012 * n; } else if (x < w + 0.022) { dye *= 0.8; bumps += 0.003 * n; } }
    bumps -= n * 0.004 * line(a.z + a.x * a.x * 3.0 - 0.52, 0.004); if (a.z < 0.2 && a.y > rim - 0.022) dye = vec3(0.02); }
  else if (p == 3) { dye = a.y > 0.047 ? uTint[3] : vec3(0.025); bumps -= n * 0.004 * line(a.y - 0.047, 0.004); if (a.y < 0.02) dye = vec3(0.03); }
  else if (p == 4 || p == 5) {
    bumps += n * 0.0006 * noise(q * vec3(210.0, 90.0, 210.0));
    if (p == 5) { if (a.z < -0.5) dye = vec3(0.028, 0.03, 0.032); else { float t = a.y * 7.0; bumps -= n * 0.0022 * line(fract(t) - 0.5, 0.09); dye *= 1.0 - 0.18 * n * line(fract(t) - 0.5, 0.09); } }
    else if (a.z > 0.5) dye = uTint[5];
    else { float r = length(q.xz - uHead.xz), S = 1.0471976, d = abs(fract(a.x / S + 0.5) - 0.5) * S * r, e = (fract(a.x / S) - 0.5) * S * r; if (uBlock > 0.5 && abs(a.x) < S) dye = uAccent; bumps -= n * 0.005 * line(d, 0.003); dye *= 1.0 - 0.25 * n * line(d - 0.013, 0.002) * step(0.4, fract(q.y * 70.0)); float eye = length(vec2(e, (a.y - 0.66) * 0.36)); dye = mix(dye, dye * 0.6, line(eye - 0.013, 0.005)); dye = mix(dye, vec3(0.01), 1.0 - smoothstep(0.007, 0.009, eye)); dye *= 1.0 - 0.3 * line(a.y - 0.035, 0.004) * n; logo(0.262); } }
  else if (p == 6) {
    if (a.x < 8.0) { if (uHelm > 1.5) { if (abs(q.x) < 0.04) dye = uTrim; dye = mix(dye, uTrim, line(abs(q.x) - 0.062, 0.006)); float s = abs(abs(a.x) - 1.02); dye *= 1.0 - 0.8 * line(s, 0.006); bumps -= n * line(s, 0.006) * 0.006; float v = length(vec2((abs(a.x) - 1.75) * 0.33 / 0.05, (fract(a.y * 9.0) - 0.5) / 0.18)); if (a.y > 0.33 && a.y < 0.66) dye = mix(dye, vec3(0.008), 1.0 - smoothstep(0.9, 1.05, v)); }
      else { float h = length((q.zy - vec2(uHead.z + 0.022, uHead.y + 0.066)) / vec2(0.036, 0.044)); if (q.x > 0.2) { dye = mix(dye, vec3(0.006), 1.0 - smoothstep(0.93, 1.05, h)); bumps += n * 0.006 * line(h - 1.2, 0.16); } float v = length(vec2((abs(a.x) - 2.35) * 0.33 / 0.035, (abs(a.y - 0.6) - 0.05) * 0.5 / 0.011)); dye = mix(dye, vec3(0.008), 1.0 - smoothstep(0.85, 1.1, v)); logo(0.272); } }
    else dye = mix(dye, vec3(0.02), 1.0 - smoothstep(0.012, 0.016, length(vec2((a.z - 0.1) * 0.4, (a.y - 0.5) * 0.11)))); }
  else if (p == 8) { bumps += n * 0.003 * grain; if (a.z > 1.5) { dye = mix(dye, uTrim, line(a.y - 0.5, 0.12)); } }
  else if (p == 9 || p == 10) {
    dye *= 0.82 + 0.3 * noise(q * 14.0) + 0.08 * noise(q * 60.0); bumps += n * (0.0022 * noise(q * 120.0) + 0.003 * noise(q * 34.0)); vec3 lace = uLace;
    if (p == 10) { vec2 e = vec2(a.x * 6.0, a.y * 7.0), f = abs(fract(e) - 0.5); float odd = mod(floor(e.x) + floor(e.y), 2.0), strap = max(f.x, f.y); dye *= mix(1.06, 0.8, odd); bumps += n * 0.008 * (1.0 - smoothstep(0.3, 0.5, strap)); dye *= 1.0 - 0.75 * smoothstep(0.4, 0.49, strap); if (a.x < 0.1 || a.x > 0.9 || a.y > 0.93) { float s = fract((a.x < 0.1 || a.x > 0.9 ? a.y : a.x) * 11.0); if (s > 0.35 && s < 0.75) { dye = lace; bumps += 0.007 * n; } } }
    else {
      float y = a.y, g0 = gap(y, vec3(0.0325, 0.0715, 0.088), vec3(0.31, 0.64, 0.93)), g1 = gap(y, vec3(-0.0525, -0.057, -0.053), vec3(0.31, 0.645, 0.94)), g2 = gap(y, vec3(-0.1325, -0.185, -0.194), vec3(0.25, 0.575, 0.857)), d = min(min(abs(a.x - g0), abs(a.x - g1)), abs(a.x - g2)); bool fingers = uTint[10].r >= 0.0;
      if (fingers) { float on = smoothstep(0.33, 0.4, y); dye *= 1.0 - 0.55 * on * (1.0 - smoothstep(0.003, 0.012, d)); bumps -= n * on * 0.008 * (1.0 - smoothstep(0.0, 0.012, d)); if (abs(d) < 0.034 && (abs(y - 0.77) < 0.0095 || abs(y - 0.84) < 0.0095)) { dye = lace; bumps += 0.008 * n; } dye *= 1.0 - 0.35 * n * line(d - 0.026, 0.003) * on; }
      else { float r = length(vec2((a.x - 0.03) / 0.31, (a.y - 0.38) / 0.4)); bumps -= n * 0.006 * line(r - 0.72, 0.03) * step(a.z, -0.02); dye *= 1.0 - 0.45 * line(r - 0.72, 0.02) * step(a.z, -0.02); if (y > 0.55 && a.x > 0.11 && a.x < 0.36) { vec2 f = abs(fract(vec2(a.x, y - a.x * 0.3) * 13.0) - 0.5); dye *= 1.0 - 0.6 * smoothstep(0.38, 0.48, max(f.x, f.y)); bumps += n * 0.006 * (1.0 - smoothstep(0.3, 0.5, max(f.x, f.y))); } if (fract(atan(a.y - 0.38, a.x - 0.03) * 5.0) < 0.3 && abs(r - 1.12) < 0.05) { dye = lace; bumps += 0.007 * n; } }
      if (a.z > -0.03 && y > 0.0 && y < 0.115 && a.x < 0.15) { dye = mix(dye * 0.8, dye, smoothstep(0.0, 0.012, min(y, 0.115 - y))); bumps += 0.007 * n; float o = length(vec2((a.x + 0.02) / 0.07, (y - 0.058) / 0.036)); if (o < 1.0) { dye = o > 0.82 ? uAccent : uTrim; gloss = 0.7; } } // wrist strap and its patch
      if (y < -0.045) { dye = uTrim * 0.7; gloss = 0.8; } if (a.z < -0.05) dye *= 1.0 - 0.28 * exp(-dot(vec2(a.x - 0.05, y - 0.4), vec2(a.x - 0.05, y - 0.4)) * 14.0); } }
  else if (p == 11 || p == 12) { bumps += n * 0.0015 * grain * (p == 11 ? 1.0 : 0.3); float e = min(a.x, 1.0 - a.x); dye = mix(dye, uTrim, line(e - (p == 11 ? 0.03 : 0.075), p == 11 ? 0.011 : 0.018)); if (p == 12) { float r = length(vec2((e - 0.075) * 0.7, (fract(a.y * 3.0) - 0.5) * 0.3)); dye = mix(dye, vec3(0.5), (1.0 - smoothstep(0.009, 0.012, r)) * n); } }
  else if (p == 13) { float s = noise(vec3(a.x * 14.0, a.y * 3.0, a.z * 5.0)), t = noise(vec3(a.x * 40.0, a.y * 7.0, a.z * 9.0)); dye *= 0.55 + 0.55 * s + 0.4 * t; bumps += n * 0.004 * (s + t); }
  else if (p == 14) { float g = noise(vec3(sin(a.x) * a.z * 95.0, a.y * 1.5, cos(a.x) * a.z * 95.0)), f = noise(vec3(a.x * 26.0, a.y * 5.0, 3.0)); if (a.y < 1.42) dye = uWood2; dye *= 0.8 + 0.28 * g + 0.12 * f; float o = length(vec2(a.x * a.z / 0.06, (a.y - 1.86) / 0.17)); if (o < 1.0) dye = mix(dye, vec3(0.03), max(line(o - 0.92, 0.05), step(abs(a.y - 1.86), 0.022) * step(o, 0.7)) * 0.85); if (a.y > 0.34 && a.y < 1.05) { float tar = uTar * smoothstep(0.34, 0.42, a.y) * smoothstep(1.05, 0.9, a.y) * (0.5 + 0.7 * noise(q * 30.0)); dye = mix(dye, vec3(0.035, 0.022, 0.014), clamp(tar, 0.0, 0.92)); gloss = mix(gloss, 0.75, tar); } if (a.y < 0.34 && a.y > 0.09 && uTar > 0.75) { dye = vec3(0.72, 0.7, 0.66) * (0.8 + 0.2 * step(0.5, fract(a.y * 26.0 + a.x * 0.16))); gloss = 0.9; } if (a.y > 2.69) dye *= 0.75; }
}`;
export function gearMaterial(u) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide }); mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float shade, part; attribute vec3 at; varying float vShade; flat varying float vPart; varying vec3 vRest, vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvShade = shade; vRest = position; vAt = at; vPart = part;');
    s.fragmentShader = s.fragmentShader.replace('#include <normal_pars_fragment>', '#include <normal_pars_fragment>' + NOISE + PAINT).replace('#include <map_fragment>', 'bumps = 0.0; worn(); diffuseColor.rgb = dye;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gloss;')
      .replace('#include <normal_fragment_maps>', 'if (uNear > 0.01) normal = relief(normal, bumps);').replace('#include <aomap_fragment>', AO).replace('#include <opaque_fragment>', SHEEN + '#include <opaque_fragment>');
  }; mat.customProgramCacheKey = () => 'gear'; return mat;
}
