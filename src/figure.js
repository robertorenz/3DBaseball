// A ball player: a body type with its own face, dressed for a team, on one
// skeleton. A pose only says where the hips, hands and feet are and how the
// trunk turns; src/rig.js works out the rest every frame.
// Local space: +z is forward, +x is the player's left, feet at y = 0. Poses are
// written for the standard body and scaled to the player's height.
import * as THREE from 'three';
import { SIZE, TALL, Z_SLOTS } from './rig.js';
import { POSES, runPose, sampleClip } from './moves.js';
import { Bones, Build, clothDepth, clothMaterial, clothUniforms, eyeGeometry, eyeMaterial, fold, level, memo, skinGeometry, skinMaterial, skinUniforms, skinned } from './body.js';
import { WOOD, armorGeometry, batGeometry, gearMaterial, gearUniforms, gloveGeometry, hairGeometry, hatGeometry, kitGeometry } from './gear.js';
import { lettering } from './paint.js';
export { CLIPS, PITCH_HOLD, PITCH_RELEASE, PITCH_TRAVEL, SWING_CONTACT, holdBunt, swingClip } from './moves.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), BALL = new THREE.Sphere(), NUM = '"Barlow Condensed", sans-serif';
const HAIR = { short: [0.012, 1], full: [0.034, 1], long: [0.016, 1], locs: [0.014, 1], bald: [0, 0.22] }, BEARD = { full: [0.026, [1, 0, 0]], goatee: [0.015, [0, 1, 0]], mustache: [0.012, [0, 0, 1]] }; // thickness in feet, then how much of it shows
export class Figure {
  constructor({ team, home, player, kind = 'player' }) {
    const ump = kind === 'umpire', catcher = kind === 'catcher', L = this.looks = player.look || {}, K = team.kit || {}, b = this.build = Build.near(player.ht || 73, player.wt || 200, player.soft || 0, player.pos === 'P');
    this.player = player; this.kind = kind; this.k = (player.ht || 73) / TALL; this.rig = b.rig(); this.bones = new Bones(this.rig); this.bones.head = this.k ** -0.4; this.own = []; this.near = -1;
    const shirt = ump ? '#1f2a33' : home ? '#f3f1e8' : team.main, ink = home ? team.main : '#f6f3e8', rim = home ? K.rim || team.trim : team.main, pants = ump ? '#6d7478' : home ? '#f0eee5' : '#aeb5b9', dark = '#15181a', own = (v) => (v === 'main' ? team.main : v);
    const back = ump ? null : this.back = lettering(288, 320, [[player.last?.toUpperCase() || '', `700 *px ${NUM}`, 34, 54, 230, ink, null], [String(player.num), `800 *px ${NUM}`, 196, 236, 256, ink, rim]]), front = ump ? null : memo('team' + team.id + home, () => lettering(512, 256, [[team.name, '400 *px Yellowtail, cursive', 128, 168, 480, ink, rim]])), logo = ump ? null : memo('logo' + team.id, () => lettering(160, 128, [[team.name[0], '400 *px Yellowtail, cursive', 66, 120, 150, K.bill === 'trim' ? '#f6f3e8' : team.trim, K.bill === 'trim' ? team.trim : '#f6f3e8']]));
    this.root = new THREE.Group(); this.root.scale.setScalar(this.k); const add = (m) => { this.root.add(m); return m; };

    // Uniform
    const wear = { shirt: b.wear('shirt'), pants: b.wear(L.socks || catcher ? 'high' : 'long') }; this.cloth = {};
    for (const n in wear) { const u = clothUniforms(b, wear[n], n === 'shirt' ? { base: shirt, trim: ump ? '#10161b' : home ? team.main : team.trim, main: home ? team.main : team.trim, sleeve: !ump && K.raglan ? (home ? team.main : team.trim) : null, pin: home && K.pin && !ump, piping: K.piping && !ump, stripe: K.stripe && !ump, front, back, logo } : { base: pants, trim: ump ? pants : team.trim, main: ump ? pants : team.main, pin: home && K.pin && !ump, piping: K.piping && !ump, stripe: K.stripe && !ump }), mat = clothMaterial(u), mesh = add(skinned(wear[n].geometry, mat, this.bones)); mesh.customDepthMaterial = clothDepth(u); this.cloth[n] = { u, mat, mesh, wear: wear[n] }; this.own.push(mat, mesh.customDepthMaterial); }

    // Skin, face and eyes
    const [hair, crop] = HAIR[L.hair] || HAIR.short, [beard, style] = BEARD[L.beard] || [0, [0, 0, 0]], faces = L.faces || [];
    this.skinU = skinUniforms(b, { skin: player.skin, hair: L.hairColor || '#2a1b12', crop, stubble: L.stubble, under: ump ? dark : team.main, glove: own(L.gloves), sleeves: L.sleeves, band: L.band, bandColor: team.trim, black: L.black && !ump, style }); this.skinMat = skinMaterial(this.skinU); this.skin = add(skinned(new THREE.BufferGeometry(), this.skinMat, this.bones)); this.bare = { faces, hair, beard, style, lid: L.lid ? (0.92 - L.lid) * 1.3 : 0.1 };
    this.eyeMat = eyeMaterial(L.iris || '#4a2a16'); this.eyes = add(skinned(eyeGeometry(b, faces), this.eyeMat, this.bones)); this.eyes.castShadow = false; this.own.push(this.skinMat, this.eyeMat, this.eyes.geometry);

    // Everything else is one material with many parts
    const U = this.gearU = gearUniforms(b, { belt: ump ? dark : team.main, sock: ump ? dark : team.main, stripes: K.stripe && !ump, shoe: ump ? dark : own(L.shoe) || team.main, accent: '#f2efe6', cap: ump ? dark : team.main, bill: ump ? dark : K.bill === 'trim' ? team.trim : team.main, trim: ump ? '#2b3136' : team.trim, block: K.block && !ump, logo, glove: catcher ? '#5b3118' : L.mitt || '#8a4b22', hair: L.hairColor, pants, guards: catcher, wood: WOOD[L.bat], tar: L.band ? 0.95 : 0.6 });
    this.gearMat = gearMaterial(U); this.own.push(this.gearMat); const worn = (g) => add(skinned(g, this.gearMat, this.bones)); this.kit = worn(kitGeometry(b, L.socks || catcher)); this.hatMesh = worn(hatGeometry(b, 'cap')); this.glove = worn(gloveGeometry(b, catcher ? 'mitt' : 'glove')); this.worn = [this.kit, this.hatMesh, this.glove];
    if (catcher) this.worn.push(this.armor = worn(armorGeometry(b))); if (L.hair === 'long' || L.hair === 'locs') this.worn.push(worn(hairGeometry(b, L.hair))); if (catcher) U.uTint.value[10].setRGB(-1, 0, 0); // a mitt has no fingers
    this.bat = add(new THREE.Mesh(batGeometry(), this.gearMat)); this.bat.castShadow = true;

    this.cur = POSES.stand.slice(); this.goal = POSES.stand.slice(); this.base = 'stand'; this.o = { flat: b.flat };
    this.clip = null; this.ct = 0; this.phase = Math.random() * 6; this.sway = Math.random() * 6; this.winkT = 1 + Math.random() * 4; this.gazeT = 0; this.reach = null; this.run = 0; this.mirror = false; this.root.visible = false;
    this.geo = new Map(); this.gear({ glove: !ump }); this.shape(0);
  }
  dispose() { for (const x of this.own) x.dispose(); for (const g of this.geo.values()) g.dispose(); this.back?.dispose(); this.bones.dispose(); }
  setMirror(on) { this.mirror = on; this.root.scale.x = on ? -this.k : this.k; this.cloth.shirt.u.uFlip.value = this.gearU.uFlip.value = +on; } // a left-hander is a right-hander in the mirror, with the lettering turned back
  gear({ helmet = false, bat = false, glove = true }) {
    const catcher = this.kind === 'catcher' && !helmet, L = this.looks; this.bat.visible = bat; this.glove.visible = glove; if (this.armor) { this.armor.visible = catcher; this.gearU.uGuards.value = +catcher; } this.cloth.shirt.u.uStraps.value = +catcher;
    this.hatMesh.geometry = hatGeometry(this.build, helmet ? (L.guard ? 'guarded' : 'helmet') : catcher ? 'mask' : this.kind === 'umpire' ? 'umpire' : 'cap'); this.gearU.uHelm.value = helmet ? 1 : catcher ? 2 : 0; this.skinU.uGloved.value = +(helmet && !!L.gloves);
    this.o.one = bat && !helmet; const hold = this.o.one ? 'one' : bat ? 'bat' : glove && this.player.pos === 'P' ? 'ball' : 'loose', key = hold + glove; if (!this.geo.has(key)) this.geo.set(key, skinGeometry(this.build, { ...this.bare, hold, gloved: glove })); this.skin.geometry = this.geo.get(key);
  }
  // Detail: 0 close by, 1 across the infield, 2 far away.
  shape(n) {
    if (n === this.near) return; this.near = n; const fine = n ? 0 : 1; for (const k in this.cloth) { const c = this.cloth[k]; c.mesh.material = level(c.mat, n); c.u.uNear.value = fine; } this.skin.material = level(this.skinMat, n); this.skinU.uNear.value = this.gearU.uNear.value = fine; const G = level(this.gearMat, n); for (const m of this.worn) m.material = G; this.eyes.visible = n < 2;
  }
  detail(cam, tall, view) { // tall: picture height in pixels. Players outside the picture only cast shadows, so the simplest shape will do
    const px = (6 * tall) / (2 * Math.max(1, cam.position.distanceTo(this.root.position)) * Math.tan((cam.fov * Math.PI) / 360)), s = this.near > 0 ? 1.12 : 1, out = view && !view.intersectsSphere(BALL.set(this.root.position, 7.5)); this.shape(out ? 2 : px > 150 * s ? 0 : px > 55 * s ? 1 : 2);
  }
  place(x, z, yaw, y = 0) { this.root.position.set(x, y, z); if (yaw !== undefined) this.root.rotation.y = yaw; }
  face(x, z, dt = 1, rate = 10) {
    const want = Math.atan2(x - this.root.position.x, z - this.root.position.z); let d = want - this.root.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); this.root.rotation.y += d * Math.min(1, dt * rate);
  }
  setBase(name, snap) { this.base = name; if (snap) { this.cur.set(POSES[name]); this.clip = null; } }
  play(clip, { speed = 1, holdAt = Infinity } = {}) { this.clip = clip; this.ct = 0; this.cspeed = speed; this.holdAt = holdAt; this.fade = 0; }
  rebase(d) { this.root.translateZ(d * this.k); for (const i of Z_SLOTS) this.cur[i] -= d; } // moves the root forward while keeping the body where it is
  toLocal(p, out) { out.copy(p).sub(this.root.position); out.applyAxisAngle(UP, -this.root.rotation.y).divideScalar(this.k); if (this.mirror) out.x = -out.x; return out; }

  update(dt) {
    const c = this.cur, g = this.goal;
    if (this.clip) {
      this.ct = Math.min(this.ct + dt * this.cspeed, this.holdAt); this.fade = Math.min(1, this.fade + dt * 14); sampleClip(this.clip, this.ct, g);
      for (let i = 0; i < SIZE; i++) c[i] += (g[i] - c[i]) * (this.fade < 1 ? this.fade : 1);
      if (this.ct >= this.clip.at(-1)[0]) { this.clip = null; this.onEnd?.(); this.onEnd = null; }
    } else {
      let rate = 9; if (this.run > 1.5) { this.phase += dt * (5 + this.run * 0.36); runPose(this.phase, Math.min(1, this.run / 21), g); rate = 20; }
      else { g.set(POSES[this.base]); this.sway += dt * 1.8; const s = Math.sin(this.sway) * 0.022; g[1] += s; g[10] += s * 1.4; g[13] += s * 1.4; if (this.base === 'stance') { g[23] += Math.sin(this.sway * 1.7) * 0.12; g[25] += Math.cos(this.sway * 1.7) * 0.1; } }
      const k = 1 - Math.exp(-rate * dt); for (let i = 0; i < SIZE; i++) c[i] += (g[i] - c[i]) * k;
    }
    if (!this.near) { // close enough to see the eyes: blink and look around a little
      this.winkT -= dt; if (this.winkT < -0.16) this.winkT = 1.5 + Math.random() * 4; this.skinU.uBlink.value = this.winkT < 0 ? Math.sin((-this.winkT / 0.16) * Math.PI) * 0.9 : 0; this.gazeT -= dt; if (this.gazeT < 0) { this.gazeT = 0.6 + Math.random() * 2.4; this.eyeMat.userData.u.uGaze.value.set((Math.random() - 0.5) * 0.16, (Math.random() - 0.5) * 0.07); }
    }
    this.solve();
  }
  solve() {
    const o = this.o, r = this.rig, c = this.cur; o.bat = this.bat.visible; o.glove = this.glove.visible; o.reach = this.reach; o.reachK = this.reachK ?? 1; o.squat = this.base === 'crouch'; r.solve(c, o);
    for (const k in this.cloth) fold(r, this.cloth[k].wear, this.cloth[k].u.uFold.value);
    if (this.bat.visible) { this.bat.position.copy(r.hand[1]); this.bat.quaternion.setFromUnitVectors(UP, D.set(c[23], c[24], c[25]).normalize()); }
  }
  handWorld(out, left) { return this.root.localToWorld(out.copy(this.rig.hand[left ? 1 : 0])); }
}
const D = V();
