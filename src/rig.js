// The skeleton. A pose says where the hips, hands and feet are and which way the
// trunk turns; this works out where every bone goes (two-bone IK for the limbs).
// Local space: +z is forward, +x is the player's left, feet at y = 0. Everything
// is written for a player 5 ft 8 1/2 in tall and scaled to the real height.
import * as THREE from 'three';

export const TALL = 68.6; // inches
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), qt = () => new THREE.Quaternion();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), step = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

// ---- Bones -----------------------------------------------------------------
// Helper bones keep joints full: cuff, elbow, hip and knee turn half as far as
// the joint they sit on; delt/arm and turn/wrist share out the twist of a limb.
export const CORE = ['pelvis', 'spine', 'waist', 'chest', 'neck', 'head'];
export const LIMB = ['clav', 'cuff', 'delt', 'arm', 'upper', 'elbow', 'fore', 'turn', 'wrist', 'hand', 'hip', 'thigh', 'knee', 'shin', 'foot', 'toe'];
export const BONES = [...CORE, ...LIMB.map((b) => b + 'R'), ...LIMB.map((b) => b + 'L')];
export const B = Object.fromEntries(BONES.map((n, i) => [n, i]));
const O = Object.fromEntries(LIMB.map((n, i) => [n, i])), LR = [CORE.length, CORE.length + LIMB.length];

// ---- Poses -----------------------------------------------------------------
// A pose is a flat list of numbers, so poses can be blended.
//   hip: pelvis position        hipYaw, tilt, list: which way the pelvis turns, tips and leans sideways
//   yaw, lean, side: the chest  head: [turn from the chest, nod down], nod: head to the side
//   hr hl: palms   er el: which way the elbows point   roll: hands turned over
//   fr fl: ankles  feet: toes out  knees: which way knees point  pitch: heels up
//   bat: direction of the bat, knob to barrel
export const SLOT = { hip: [0, 3], hipYaw: [3], lean: [4], side: [5], yaw: [6], head: [7, 2], hr: [9, 3], hl: [12, 3], fr: [15, 3], fl: [18, 3], feet: [21, 2], bat: [23, 3], er: [26, 3], el: [29, 3], knees: [32, 2], tilt: [34], list: [35], roll: [36, 2], pitch: [38, 2], nod: [40] };
export const SIZE = 41, Z_SLOTS = [2, 11, 14, 17, 20];
const BASE = { hip: [0, 3.05, 0], hipYaw: 0, lean: 0.03, side: 0, yaw: 0, head: [0, 0.02], hr: [-0.8, 2.62, 0.16], hl: [0.8, 2.62, 0.16], fr: [-0.36, 0.22, -0.02], fl: [0.36, 0.22, -0.02], feet: [-0.22, 0.22], bat: [0, 1, 0], roll: [0.35, 0.35], nod: 0 };
const E = new THREE.Euler(), Q0 = qt();
export function pose(o) {
  const p = { ...BASE, ...o };
  if (o.grip) { const n = Math.hypot(...p.bat), d = p.bat.map((v) => v / n); p.bat = d; p.hl = o.grip; p.hr = o.grip.map((v, i) => v + d[i] * 0.31); } // both hands on the bat, right hand on top
  p.tilt ??= p.lean * 0.55; p.list ??= p.side * 0.3; Q0.setFromEuler(E.set(p.lean, p.yaw, p.side, 'YXZ'));
  p.er ??= V(-0.42, -0.62, -0.62).applyQuaternion(Q0).toArray(); p.el ??= V(0.42, -0.62, -0.62).applyQuaternion(Q0).toArray();
  p.knees ??= p.feet.map((f) => f * 0.7 + p.hipYaw * 0.3);
  p.pitch ??= [p.fr, p.fl].map((f) => Math.min(1.1, Math.max(0, f[1] - 0.24) * 0.8));
  const out = new Float32Array(SIZE); for (const k in SLOT) out.set([].concat(p[k]), SLOT[k][0]); return out;
}

// ---- A body to pose --------------------------------------------------------
// j: where the joints are before anything moves, for the left side and the middle:
// { pelvis, spine, waist, chest, neck, head, clav, shoulder, elbow, wrist, grip, fingers, thumb, hip, knee, ankle, ball }
const PARTS = ['clav', 'shoulder', 'elbow', 'wrist', 'grip', 'fingers', 'thumb', 'hip', 'knee', 'ankle', 'ball'];
const basis = (x, y, z) => qt().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
const flipX = (a) => [-a[0], a[1], a[2]];
export class Rig {
  constructor(j) {
    this.j = j; const C = CORE.map((n) => V(...j[n])); this.up = C.map((v, i) => (i ? v.clone().sub(C[i - 1]) : v)); // each joint from the one below it
    this.side = [0, 1].map((s) => { // 0 right, 1 left
      const g = (n) => V(...(s ? j[n] : flipX(j[n]))), o = { s: s ? 1 : -1 }; for (const n of PARTS) o[n] = g(n);
      const limb = (a, b, c) => { const d = c.clone().sub(a).normalize(), e = b.clone().sub(a), p = e.addScaledVector(d, -e.dot(d)).normalize(), h = d.clone().cross(p), f = (u, v) => { const y = v.clone().sub(u).normalize(); return basis(h, y, h.clone().cross(y)); }; return [f(a, b), f(b, c)]; };
      [o.A, o.F] = limb(o.shoulder, o.elbow, o.wrist); [o.T, o.S] = limb(o.hip, o.knee, o.ankle);
      o.up = o.elbow.distanceTo(o.shoulder); o.fo = o.wrist.distanceTo(o.elbow); o.th = o.knee.distanceTo(o.hip); o.sh = o.ankle.distanceTo(o.knee);
      const x = o.thumb.clone().normalize(), w = o.fingers.clone().sub(o.wrist), y = w.addScaledVector(x, -w.dot(x)).normalize(); o.H = basis(x, y, x.clone().cross(y)); o.g = o.grip.clone().sub(o.wrist).applyQuaternion(o.H.clone().invert());
      o.phi = twist(o.F, x); o.arm = o.shoulder.clone().sub(o.clav); o.root = o.clav.clone().sub(C[3]); o.seat = o.hip.clone().sub(C[0]); o.foot = o.ball.clone().sub(o.ankle);
      o.A1 = o.A.clone().invert(); o.T1 = o.T.clone().invert(); o.halfA = qt().slerp(o.A, 0.5); o.halfT = qt().slerp(o.T, 0.5); return o;
    });
    this.p = BONES.map(() => V()); this.q = BONES.map(qt); this.hand = [V(), V()]; this.rest();
    this.inverse = BONES.map((n, i) => new THREE.Matrix4().compose(this.p[i], this.q[i], ONE).invert());
  }
  rest() { // the pose the body was sculpted in
    const j = this.j, put = (i, p, q) => { this.p[i].copy(p); q ? this.q[i].copy(q) : this.q[i].identity(); };
    CORE.forEach((n, i) => put(i, V(...j[n])));
    this.side.forEach((o, s) => {
      const b = LR[s], half = (a, c) => qt().slerpQuaternions(a, c, 0.5);
      for (const [n, p, q] of [['clav', o.clav], ['cuff', o.shoulder, o.halfA], ['delt', o.shoulder, o.A], ['arm', o.shoulder, o.A], ['upper', o.shoulder, o.A], ['elbow', o.elbow, half(o.A, o.F)], ['fore', o.elbow, o.F], ['turn', o.elbow, o.F], ['wrist', o.elbow, o.F], ['hand', o.wrist, o.H], ['hip', o.hip, o.halfT], ['thigh', o.hip, o.T], ['knee', o.knee, half(o.T, o.S)], ['shin', o.knee, o.S], ['foot', o.ankle], ['toe', o.ball]]) put(b + O[n], p, q);
    });
  }

  // c: pose. o: { bat, one (bat in the left hand only), glove, reach, reachK, squat, flat } where flat is the ankle height of a foot on the ground
  solve(c, o = {}) {
    const { p, q, side, up } = this, chest = q[B.chest];
    q[0].setFromEuler(E.set(c[34], c[3], c[35], 'YXZ')); chest.setFromEuler(E.set(c[4], c[6], c[5], 'YXZ')); q[1].slerpQuaternions(q[0], chest, 0.35); q[2].slerpQuaternions(q[0], chest, 0.72);
    p[0].set(c[0], c[1], c[2]); for (let i = 1; i < 5; i++) p[i].copy(up[i]).applyQuaternion(q[i - 1]).add(p[i - 1]);
    q[5].setFromEuler(E.set(c[8], c[6] + c[7], c[5] * 0.35 + c[40], 'YXZ')); q[4].slerpQuaternions(chest, q[5], 0.5); p[5].copy(up[5]).applyQuaternion(q[4]).add(p[4]);

    for (let s = 0; s < 2; s++) {
      const k = side[s], b = LR[s], g = 9 + s * 3, hand = this.hand[s].set(c[g], c[g + 1], c[g + 2]);
      if (!s && o.bat && !o.one) { tF.set(c[23], c[24], c[25]).normalize().multiplyScalar(0.31); tF.x += c[12]; tF.y += c[13]; tF.z += c[14]; hand.lerp(tF, step(0.75, 0.5, hand.distanceTo(tG.set(c[12], c[13], c[14])))); } // above the other hand, unless it slides up to bunt
      if (!s) at.copy(hand);
      if (s && o.bat && !o.one) hand.add(short); // the bat comes to the top hand when that one can't reach
      if (s && o.glove && o.reach) hand.lerp(tF.copy(o.reach).addScaledVector(this.fingers(tG, o.reach.y), -0.34), o.reachK ?? 1); // the ball lands in the pocket, not the palm
      // Shoulder blade: rises and slides as the arm goes up, forward or across.
      const clav = q[b + O.clav], root = p[b + O.clav].copy(k.root).applyQuaternion(chest).add(p[3]), sh = tE.copy(k.arm).applyQuaternion(chest).add(root);
      const u = tB.copy(hand).sub(sh), far = u.length() / (k.up + k.fo + 0.3); u.applyQuaternion(Q1.copy(chest).invert()).normalize(); const across = -u.x * k.s;
      const lift = 0.5 * step(-0.35, 1, u.y) - 0.06, fwd = 0.42 * step(0.2, 1, across) + 0.3 * step(0.1, 1, u.z) * step(0.55, 1, far) - 0.3 * step(0.15, 1, -u.z);
      clav.copy(chest).multiply(Q1.setFromEuler(E.set(0, -fwd * k.s, lift * k.s, 'YZX'))); sh.copy(k.arm).applyQuaternion(clav).add(root);

      // Arm: first aim the forearm at the palm, then turn the hand and place the wrist.
      const e = 26 + s * 3, pole = tC.set(c[e], c[e + 1], c[e + 2]), A = q[b + O.upper], F = q[b + O.fore], H = q[b + O.hand], wrist = tD; let el;
      el = this.limb(A, F, sh, tF.copy(hand), k.up, k.fo + k.g.y, pole);
      for (let n = 0; n < 2; n++) {
        this.turnHand(H, s, c, F, o); wrist.copy(hand).sub(tG.copy(k.g).applyQuaternion(H)); el = this.limb(A, F, sh, wrist, k.up, k.fo, pole);
      }
      hand.copy(k.g).applyQuaternion(H).add(wrist); if (!s) short.copy(hand).sub(at);
      p[b + O.cuff].copy(sh); p[b + O.delt].copy(sh); p[b + O.arm].copy(sh); p[b + O.upper].copy(sh); p[b + O.elbow].copy(el); p[b + O.fore].copy(el); p[b + O.turn].copy(el); p[b + O.wrist].copy(el); p[b + O.hand].copy(wrist);
      const delt = q[b + O.delt]; delt.copy(clav).multiply(k.A); Y.set(0, 1, 0).applyQuaternion(delt); Z.set(0, 1, 0).applyQuaternion(A); delt.premultiply(Q1.setFromUnitVectors(Y, Z)); q[b + O.arm].slerpQuaternions(delt, A, 0.5);
      q[b + O.cuff].slerpQuaternions(clav, Q1.multiplyQuaternions(delt, k.A1), 0.5).multiply(k.halfA); // halfway between how the two moved from rest
      q[b + O.elbow].slerpQuaternions(A, F, 0.5); let w = twist(F, X.set(1, 0, 0).applyQuaternion(H)) - k.phi; w = Math.atan2(Math.sin(w), Math.cos(w)); if (w * k.s < -2.4) w += k.s * Math.PI * 2;
      q[b + O.turn].copy(F).multiply(Q1.setFromAxisAngle(UP, w * 0.5)); q[b + O.wrist].copy(F).multiply(Q1.setFromAxisAngle(UP, w));

      // Leg and foot.
      const f = 15 + s * 3, a = c[32 + s], foot = tD.set(c[f], c[f + 1] + (o.flat ?? 0), c[f + 2]), hp = tE.copy(k.seat).applyQuaternion(q[0]).add(p[0]), T = q[b + O.thigh], S = q[b + O.shin];
      const kn = this.limb(T, S, hp, foot, k.th, k.sh, tC.set(Math.sin(a), 0.12, Math.cos(a)));
      p[b + O.hip].copy(hp); p[b + O.thigh].copy(hp); p[b + O.knee].copy(kn); p[b + O.shin].copy(kn); p[b + O.foot].copy(foot);
      q[b + O.hip].slerpQuaternions(q[0], Q1.multiplyQuaternions(T, k.T1), 0.5).multiply(k.halfT);
      q[b + O.knee].slerpQuaternions(T, S, 0.5); const lift2 = c[38 + s]; q[b + O.foot].setFromEuler(E.set(lift2, c[21 + s], 0, 'YXZ')); p[b + O.toe].copy(k.foot).applyQuaternion(q[b + O.foot]).add(foot);
      const near = step(0.35, 0.05, p[b + O.toe].y - k.ball.y); q[b + O.toe].setFromEuler(E.set(lift2 - clamp(lift2, 0, 0.95) * near, c[21 + s], 0, 'YXZ'));
    }
    return this;
  }
  // Which way the hand faces: around the bat, showing the glove, or hanging loose.
  turnHand(H, s, c, F, o) {
    const k = this.side[s]; Y.set(0, 1, 0).applyQuaternion(F);
    if (o.bat && (s || !o.one)) { X.set(c[23], c[24], c[25]).normalize(); Y.addScaledVector(X, -Y.dot(X)); if (Y.lengthSq() < 0.01) Y.set(0, 0, 1).addScaledVector(X, -X.z); Y.normalize(); }
    else if (s && o.glove && (o.reach || o.squat)) { // pocket to the ball
      Y.lerp(this.fingers(tG, this.hand[1].y), o.squat ? 0.85 : 0.8 * (o.reachK ?? 1)).normalize(); Z.set(-0.15, 0.1, -1); Z.addScaledVector(Y, -Z.dot(Y)).normalize(); X.crossVectors(Y, Z);
    } else { X.set(0, 0, -1).applyQuaternion(F).applyAxisAngle(Y, c[36 + s] * k.s); X.addScaledVector(Y, -X.dot(Y)).normalize(); } // thumbs forward, turned in a little
    H.setFromRotationMatrix(M4.makeBasis(X, Y, Z.crossVectors(X, Y)));
  }
  fingers(out, y) { return out.set(0.12, step(1.2, 2.4, y) * 2 - 1 || 0.01, 0.28).normalize(); } // glove fingers up for a high ball, down for a low one
  // Two bones from one point to another, bending toward the pole. Both turn on
  // the same hinge, so the skin over the joint folds cleanly.
  limb(qa, qb, from, to, L1, L2, pole) {
    const d = Z.copy(to).sub(from), max = L1 + L2 - 0.012; let L = d.length(); if (L > max) { to.copy(from).addScaledVector(d, max / L); L = max; } d.normalize();
    const x = (L1 * L1 - L2 * L2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, L1 * L1 - x * x)), n = tH.copy(pole).addScaledVector(d, -pole.dot(d)).normalize(), at = tI.copy(from).addScaledVector(d, x).addScaledVector(n, h), hinge = X.crossVectors(d, n);
    const turn = (q, y) => q.setFromRotationMatrix(M4.makeBasis(hinge, y, n.crossVectors(hinge, y)));
    turn(qa, Y.copy(at).sub(from).normalize()); turn(qb, Y.copy(to).sub(at).normalize()); return at;
  }
}
const short = V(), at = V(), ONE = V(1, 1, 1), UP = V(0, 1, 0), Q1 = qt(), Q2 = qt(), M4 = new THREE.Matrix4(), X = V(), Y = V(), Z = V(), tB = V(), tC = V(), tD = V(), tE = V(), tF = V(), tG = V(), tH = V(), tI = V(), tV = V();
// How far x (a direction across the limb) is turned around it, from the way the joint points.
function twist(frame, x) { tV.copy(x).applyQuaternion(Q2.copy(frame).invert()); return Math.atan2(tV.x, tV.z); }
