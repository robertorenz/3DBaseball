// The people in the stands and the seats they sit on. Eight people made by
// tools/crowd.mjs are drawn thousands of times in different clothes. Those far
// from the camera use fewer triangles, and when the crowd cheers they stand up.
import * as THREE from 'three';
import { kit, nums, points } from './assets.js';
import { merge, paint } from './paint.js';

const LOOKS = { // what they can have; repeated entries are more common
  Shirt: ['#ece8dc', '#ece8dc', '#d5d2c8', '#9c2f29', '#1f3f6b', '#2b2f36', '#7fa3bd', '#c9a24a', '#5c6870', '#2f5f4a', '#b5542f', '#33507a'],
  Legs: ['#33435c', '#3f5470', '#8f8468', '#26292e', '#5a5f63', '#6d7f92'], Skin: ['#e2b090', '#e2b090', '#d8a27c', '#cc9468', '#b0774c', '#8c5a3a', '#6b442e', '#dcae8c'],
  Hair: ['#1d1713', '#2a1e16', '#3d2a1c', '#5b3d24', '#8f6b3f', '#4a2f20'], Cap: ['#1f3557', '#7e2320', '#22262b', '#1f3557', '#c8c3b4', '#2c5743'], Shoe: ['#e4e1d8', '#23262a', '#5d6166', '#cfcabb'],
}, NAMES = Object.keys(LOOKS);
const VERT = `
attribute vec3 up, upn, at; attribute vec2 look; uniform float uT, uC; ${NAMES.map((n) => `uniform vec3 u${n}[${LOOKS[n].length}];`).join(' ')}
varying vec3 vDye, vInk, vAt; varying float vSky, vPart, vFlag;
float luck(float k) { return fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233)) + k * 41.7) * 43758.5453); }`;
const STAND = `
float luck0 = luck(0.0), stands = smoothstep(luck0 * 0.8 + 0.03, luck0 * 0.8 + 0.2, uC); vec3 objectNormal = normalize(mix(normal, upn, stands));`;
const MOVE = `
vec3 transformed = mix(position, up, stands); int part = int(look.x + 0.5); bool face = part == 1 || part == 2; float capped = step(luck(3.0), 0.5);
transformed.y += stands * abs(sin(uT * (4.5 + luck0 * 3.0) + luck0 * 40.0)) * 0.24; { float h = max(0.0, transformed.y - 1.9); transformed.x += sin(uT * (0.5 + luck0 * 0.7) + luck0 * 50.0) * 0.022 * h; transformed.z += sin(uT * (0.4 + luck0 * 0.5) + luck0 * 90.0) * 0.012 * h; }
if (part == 4 || face) transformed -= objectNormal * capped * (face ? 0.03 : 0.062) * smoothstep(5.42, 5.52, at.y - at.z * 0.2); if ((part == 5 || part == 6) && capped < 0.5) transformed = vec3(0.0, 1.0, 0.0);
float tone = floor(luck(1.0) * 7.99), shy = 0.82 + 0.25 * luck(6.0); vec3 locks = luck(12.0) < 0.12 ? vec3(0.42, 0.4, 0.38) : uHair[int(luck(2.0) * (tone > 3.5 && tone < 6.5 ? 2.0 : 5.99))], skin = uSkin[int(tone)], tee = uShirt[int(luck(4.0) * 11.99)] * shy;
vDye = part <= 2 ? skin : part == 3 ? vec3(0.8) : part == 4 ? locks : part <= 6 ? uCap[int(luck(5.0) * 5.99)] : part == 7 ? tee : part == 8 ? uLegs[int(luck(7.0) * 5.99)] * shy : part == 9 ? uShoe[int(luck(8.0) * 3.99)] : part == 12 ? (at.y > 0.17 ? vec3(0.85) : luck(11.0) < 0.5 ? vec3(0.5, 0.04, 0.03) : vec3(0.75, 0.73, 0.68)) : vec3(0.7, 0.69, 0.65);
vInk = part == 7 ? (dot(tee, vec3(0.33)) > 0.3 ? vec3(0.05, 0.09, 0.17) : vec3(0.72, 0.7, 0.64)) : locks; vAt = at; vSky = look.y; vPart = look.x; vFlag = part == 7 ? luck(9.0) : luck(10.0);`;
// Eyes, brows, lips, beards, sunglasses and the prints on shirts.
const PAINT = `
{ int part = int(vPart + 0.5); vec3 p = vAt; float fine = 1.0 / max(fwidth(p.x) + fwidth(p.y), 1e-4); vec3 dye = vDye;
  if (part == 1 || part == 2) { float front = smoothstep(0.2, 0.3, p.z); vec2 e = vec2(abs(p.x) - 0.1, p.y - 5.44);
    #define SPOT(c, r) (front * clamp(0.5 + (1.0 - length((e - c) / r)) * min(r.x, r.y) * fine, 0.0, 1.0))
    if (part == 1 && vFlag > 0.55) dye = mix(dye, vInk, 0.62 * smoothstep(0.02, 0.32, p.z) * smoothstep(5.275, 5.225, p.y + abs(p.x) * -0.25) * smoothstep(4.98, 5.04, p.y));
    dye *= mix(vec3(1.0), vec3(1.06, 0.88, 0.84), front * exp(-dot(e - vec2(0.02, -0.12), e - vec2(0.02, -0.12)) * 90.0)); vec2 q = vec2(p.x, p.y - 5.205); float lip = front * clamp(0.5 + (1.0 - length(q / vec2(0.074, 0.03))) * 0.03 * fine, 0.0, 1.0);
    dye = mix(dye, dye * (part == 2 ? vec3(0.82, 0.42, 0.42) : vec3(0.82, 0.6, 0.58)), lip * 0.85); dye *= 1.0 - 0.5 * lip * smoothstep(0.008, 0.0, abs(q.y));
    dye = mix(dye, vInk * 0.8, SPOT(vec2(0.004, 0.064 - abs(e.x) * 0.12), vec2(0.058, part == 1 ? 0.0125 : 0.008)) * 0.85); dye = mix(dye, dye * 0.42, SPOT(vec2(0.0, 0.004), vec2(0.05, 0.024)) * 0.6);
    if (vFlag > 0.28 && vFlag < 0.56) dye = mix(dye, vec3(0.018, 0.02, 0.024), max(SPOT(vec2(0.004, -0.004), vec2(0.072, 0.05)), front * step(abs(e.y - 0.022), 0.012))); }
  else if (part == 3) { vec2 e = vec2(abs(p.x) - 0.1, p.y - 5.44); float d = length(e); dye = vFlag > 0.28 && vFlag < 0.56 ? vec3(0.02) : mix(dye, vec3(0.06, 0.04, 0.03), smoothstep(0.03, 0.022, d)); }
  else if (part == 7) { float chest = step(0.0, p.z) * smoothstep(8.0, 30.0, fine);
    if (vFlag < 0.2) dye = mix(dye, vInk, 0.8 * chest * step(abs(p.x), 0.27) * step(abs(p.y - 4.36), 0.045) * step(0.22, fract(p.x * 9.0 + 0.1))); // a word across the chest
    else if (vFlag < 0.36) dye = mix(dye, vInk, 0.8 * chest * smoothstep(0.01, -0.01, abs(length(vec2(p.x, p.y - 4.28)) - 0.12) - 0.045)); else if (vFlag < 0.5) dye = mix(dye, vInk, 0.75 * mix(0.45, step(0.55, fract(p.y * 3.6)), smoothstep(6.0, 20.0, fine))); // a badge; stripes
    else if (vFlag < 0.56) { vec2 g = step(0.5, fract(p.xy * 4.4)); dye *= 1.0 - 0.3 * g.x - 0.3 * g.y; } }
  diffuseColor.rgb = dye; }`;
const MAT = () => new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
function dressed(time, stir) {
  const m = MAT(), col = Object.fromEntries(NAMES.map((n) => ['u' + n, { value: LOOKS[n].map((c) => new THREE.Color(c)) }]));
  m.userData.colors = col; m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, col, { uT: time, uC: stir });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + VERT).replace('#include <beginnormal_vertex>', STAND).replace('#include <begin_vertex>', MOVE);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vDye, vInk, vAt; varying float vSky, vPart, vFlag;').replace('#include <color_fragment>', PAINT)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vSky; reflectedLight.directDiffuse *= mix(0.5, 1.0, vSky);');
  };
  return m;
}
// One person: three levels of detail that share their points.
const person = (f) => {
  const attr = (a, n, norm) => new THREE.BufferAttribute(a, n, norm), at = points(f.at), look = new Float32Array(f.n * 2), part = nums(f.look), sky = nums(f.shade), eye = 5.44 - f.eye[1]; for (let i = 0; i < f.n; i++) { look[i * 2] = part[i]; look[i * 2 + 1] = sky[i] / 255; if (part[i] <= 6 && part[i]) { at[i * 3 + 1] += eye; if (part[i] <= 3) at[i * 3] *= 0.1 / f.eye[0]; } } // everybody's eyes at the same place for the shader
  const A = { position: attr(points(f.pos[0]), 3), up: attr(points(f.pos[1]), 3), normal: attr(nums(f.nor[0]), 3, true), upn: attr(nums(f.nor[1]), 3, true), at: attr(at, 3), look: attr(look, 2) }, ball = new THREE.Sphere(new THREE.Vector3(0, 3.3, 0.2), 4);
  return f.lod.map((l) => { const g = new THREE.BufferGeometry(); for (const n in A) g.setAttribute(n, A[n]); g.setIndex(attr(nums(l), 1)); g.boundingSphere = ball; return g; });
};
const box = (w, h, d, x, y, z, tilt, c) => paint(new THREE.BoxGeometry(w, h, d).rotateX(tilt).translate(x, y, z), c);
const chairs = () => { const G = '#2f6b4e', D = '#1d4634', plain = [box(1.72, 0.12, 1.2, 0, 1.33, -0.32, -0.05, G), box(1.72, 1.45, 0.1, 0, 2.2, -1.05, -0.12, G)], full = merge([...plain, ...[-1, 1].flatMap((s) => [box(0.12, 0.09, 1.0, s * 0.98, 2.08, -0.5, 0, D), box(0.12, 2.0, 0.22, s * 0.98, 1.05, -0.62, 0, D)])]), far = merge(plain); return [full, full, far]; };

export class Crowd {
  // seats: { x, y, z, turn: which way the row faces, full: somebody sits here, block, near: may be seen from close up }
  constructor(scene, seats, time) {
    this.stir = { value: 0 }; this.cheer = { value: 0 }; this.blocks = []; this.count = 0; const mat = this.mat = dressed(time, this.stir), fans = kit.fans.map(person), sizes = kit.fans.map((f) => f.size), chair = chairs(), wood = new THREE.MeshLambertMaterial({ vertexColors: true }), by = new Map(), o = new THREE.Object3D(), R = Math.random;
    for (const s of seats) { if (!by.has(s.block)) by.set(s.block, []); by.get(s.block).push(s); }
    let b = 0; for (const list of by.values()) {
      const kinds = list[0].near ? fans.map((_, i) => i) : [0, 3, 6].map((k) => (b * 3 + k) % fans.length), sets = kinds.map(() => []), all = [], room = new THREE.Box3(), spots = []; b++;
      for (const s of list) {
        o.position.set(s.x, s.y, s.z); o.rotation.y = s.turn; o.scale.setScalar(1); o.updateMatrix(); all.push(o.matrix.clone()); room.expandByPoint(o.position); spots.push(s.x, s.y + 2.3, s.z); if (!s.full) continue;
        const k = Math.floor(R() * kinds.length); let t = Math.atan2(-s.x, -60 - s.z) - s.turn; t = Math.atan2(Math.sin(t), Math.cos(t)); // they look toward the mound
        o.rotation.y += Math.max(-0.45, Math.min(0.45, t * 0.7)) + (R() - 0.5) * 0.3; o.position.y += 0.02; o.scale.setScalar(sizes[kinds[k]] * (0.96 + R() * 0.08)); o.updateMatrix(); sets[k].push(o.matrix.clone()); this.count++;
      }
      room.expandByScalar(4); const put = (levels, m, M) => { const x = new THREE.InstancedMesh(levels[2], m, M.length); M.forEach((q, i) => x.setMatrixAt(i, q)); x.levels = levels; x.frustumCulled = false; scene.add(x); return x; };
      this.blocks.push({ room, spots: Float32Array.from(spots), on: -1, all: [put(chair, wood, all), ...sets.map((M, i) => M.length && put(fans[kinds[i]], mat, M)).filter(Boolean)] });
    }
  }
  // Some of them wear the home team's colors.
  wear({ main, trim }) { const u = this.mat.userData.colors, set = (list, c) => list.forEach((q) => q.set(c)); set([2, 3, 4].map((i) => u.uShirt.value[i]), main); u.uShirt.value[5].set(trim); set([0, 1, 3].map((i) => u.uCap.value[i]), main); }
  update(dt) { const c = this.cheer, s = this.stir; s.value += Math.max(-dt * 0.5, Math.min(dt * 1.8, c.value - s.value)); c.value = Math.max(0, c.value - dt * 0.22); }
  // Shows only the blocks in the picture, each with as many triangles as its nearest visible seat deserves. px: height of the picture in pixels
  detail(cam, px, view) {
    const k = (px * 4.4) / (2 * Math.tan((cam.fov * Math.PI) / 360)), wide = this.stir.value > 0.01 ? 4.2 : 3, e = cam.position;
    for (const b of this.blocks) {
      let near = Infinity; if (view.intersectsBox(b.room)) for (let i = 0, s = b.spots; i < s.length; i += 3) {
        const x = s[i], y = s[i + 1], z = s[i + 2]; let inside = true; for (const { normal: n, constant } of view.planes) if (n.x * x + n.y * y + n.z * z + constant < -wide) { inside = false; break; }
        if (inside) near = Math.min(near, (x - e.x) ** 2 + (y - e.y) ** 2 + (z - e.z) ** 2);
      }
      const seen = near < Infinity, size = k / Math.max(6, Math.sqrt(near)), n = size > 150 ? 0 : size > 46 ? 1 : 2; if (seen !== b.seen) { b.seen = seen; for (const m of b.all) m.visible = seen; } if (seen && n !== b.on) { b.on = n; for (const m of b.all) m.geometry = m.levels[n]; }
    }
  }
}
