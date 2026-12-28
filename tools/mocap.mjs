// Turns a recorded motion into the game's poses. Only directions are taken from
// the recording; bone lengths are our own, so hands and feet land where they should.
//   const r = recording('124_01.bvh', person(human, recipe('athletic'))); r.at(358) // the pose in frame 358, ready for src/moves.js
// It was used while making the poses in src/moves.js; the build does not need it.
import { loadBVH, mul } from './bvh.mjs';
import './three.mjs';
const T = await import('three'), { B, pose } = await import('../src/rig.js');
const V = (a) => new T.Vector3(...a), tr = (m) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
const quat = (m) => new T.Quaternion().setFromRotationMatrix(new T.Matrix4().set(m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, 0, 0, 0, 1)), turn = (m) => { const e = new T.Euler().setFromQuaternion(quat(m), 'YXZ'); return [e.y, e.x, e.z]; };
export function recording(file, p, { face = 0, origin = [0, 0] } = {}) { // face: turn everything by this much; origin: x, z of the figure's feet
  const b = loadBVH(file), Z = b.at(0), Q = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), face), qm = new T.Matrix4().makeRotationFromQuaternion(Q).elements, G = [qm[0], qm[4], qm[8], qm[1], qm[5], qm[9], qm[2], qm[6], qm[10]];
  const L = p.rig.side, legs = (o) => ['Left', 'Right'].reduce((s, d) => s + V(o[d + 'UpLeg'].p).distanceTo(V(o[d + 'Leg'].p)) + V(o[d + 'Leg'].p).distanceTo(V(o[d + 'Foot'].p)), 0) / 2, k = (L[0].th + L[0].sh) / legs(Z); let low = 1e9; for (let f = 1; f < b.frames; f += 5) { const o = b.at(f); low = Math.min(low, o.LeftFoot.p[1], o.RightFoot.p[1]); }
  const at = (f) => {
    const o = b.at(f), P = (n) => V(o[n].p).multiplyScalar(k).applyQuaternion(Q).sub(V([origin[0], low * k - 0.22, origin[1]])), R = (n) => mul(mul(G, mul(o[n].r, tr(Z[n].r))), tr(G)), rr = (n) => turn(mul(G, mul(mul(o[n].r, tr(Z[n].r)), [1, 0, 0, 0, 1, 0, 0, 0, 1])));
    const pel = rr('Hips'), ch = rr('Spine1'), hd = rr('Head'), hip = P('LeftUpLeg').add(P('RightUpLeg')).multiplyScalar(0.5), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), near = (a, r) => r + wrap(a - r);
    const c = { hip: hip.toArray(), hipYaw: pel[0], tilt: pel[1], list: pel[2], yaw: near(ch[0], pel[0]), lean: ch[1], side: ch[2], fr: P('RightFoot').toArray(), fl: P('LeftFoot').toArray() }; c.head = [wrap(hd[0] - ch[0]), hd[1]];
    const foot = ['RightFoot', 'LeftFoot'].map(rr); c.feet = foot.map((q) => q[0]); c.pitch = foot.map((q) => Math.max(0, q[1])); c.knees = ['Right', 'Left'].map((s) => { const a = P(s + 'UpLeg'), m = P(s + 'Leg'), e = P(s + 'Foot'), d = e.clone().sub(a).normalize(), q = m.sub(a); q.addScaledVector(d, -q.dot(d)); return q.length() > 0.12 ? Math.atan2(q.x, q.z) : pel[0]; });
    p.rig.solve(pose({ ...c, hr: [-0.6, 3, 0.4], hl: [0.6, 3, 0.4] }), {}); const sh = [0, 1].map((s) => p.rig.p[s ? B.cuffL : B.cuffR].clone()); // shoulders, from our own trunk
    [['Right', 'hr', 'er'], ['Left', 'hl', 'el']].forEach(([s, h, e], i) => { const a = P(s + 'Arm'), m = P(s + 'ForeArm'), w = P(s + 'FingerBase'), u = m.clone().sub(a).normalize(), v = w.clone().sub(m).normalize(), S = sh[i], el = S.clone().addScaledVector(u, L[i].up), hand = el.clone().addScaledVector(v, L[i].fo + 0.28), d = hand.clone().sub(S).normalize(), q = el.clone().sub(S); q.addScaledVector(d, -q.dot(d)).normalize(); c[h] = hand.toArray(); c[e] = q.toArray(); });
    return c;
  };
  return { at, frames: b.frames, dt: b.dt, k, raw: b };
}
export { pose };
