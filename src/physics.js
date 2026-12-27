// Ball flight for pitches and batted balls. No rendering code here.
import { GRAVITY, MPH, PLATE_Z, MOUND_Z, PITCHES, wallDist, wallHeight, angleOf, isFair } from './config.js';

export const BALL_R = 0.12;
const DRAG = 0.00192;       // k in a = k v^2, for a baseball at sea level
export const STEP = 1 / 60; // spacing of stored samples

// A pitch with constant acceleration that is guaranteed to cross the plate at
// (tx, ty). Returns a function of time as well as the crossing time.
export function makePitch({ type, mph, tx, ty, hand = 'R', stuff = 0.6, relY = 6.1 }) {
  const p = PITCHES[type], arm = hand === 'R' ? -1 : 1;
  const x0 = arm * 2.0, y0 = relY, z0 = MOUND_Z + 6.2;
  const v0 = mph * MPH, dist = PLATE_Z - z0;
  const T = dist / (v0 * 0.955);
  const az = (2 * (dist - v0 * T)) / (T * T);
  const k = 0.75 + stuff * 0.5;
  const ax = (2 * arm * p.dx * k) / (T * T);
  const ay = -GRAVITY + (2 * p.dy * (p.dy > 0 ? 1 : k)) / (T * T);
  const vx = (tx - x0 - 0.5 * ax * T * T) / T;
  const vy = (ty - y0 - 0.5 * ay * T * T) / T;
  return {
    type, mph, T, tx, ty,
    at(t) {
      return { x: x0 + vx * t + 0.5 * ax * t * t, y: Math.max(BALL_R, y0 + vy * t + 0.5 * ay * t * t), z: z0 + v0 * t + 0.5 * az * t * t };
    },
  };
}

// Runs a batted or loose ball until it stops or leaves the park.
//   ev mph, la launch angle, spray angle from center (degrees, + is right).
export function launch({ from, ev, la, spray, curve = 0 }) {
  const v = ev * MPH, a = (la * Math.PI) / 180, s = (spray * Math.PI) / 180;
  const lift = la > 5 ? 0.00098 : la < 0 ? -0.0002 : 0.0004;
  return simulate(from, { x: v * Math.cos(a) * Math.sin(s), y: v * Math.sin(a), z: -v * Math.cos(a) * Math.cos(s) }, lift, curve);
}

export function simulate(from, vel, lift = 0, curve = 0) {
  const p = { ...from }, v = { ...vel };
  const samples = [{ ...p }];
  const out = { samples, bounce: -1, land: null, over: null, overAt: -1, foul: false, foulAt: -1, wallAt: -1, apex: p.y };
  const sub = 4, h = STEP / sub;
  let rolling = false, decided = false;
  const decide = (fair, i) => { if (!decided) { decided = true; out.foul = !fair; out.foulAt = i; } };

  for (let i = 1; i < 60 * 12; i++) {
    for (let k = 0; k < sub; k++) {
      const sp = Math.hypot(v.x, v.y, v.z), hs = Math.hypot(v.x, v.z);
      if (rolling) {
        const dec = Math.hypot(p.x, p.z + 60) < 95 ? 11 : 17; // dirt is quicker than grass
        const ns = Math.max(0, hs - dec * h);
        if (hs > 0) { v.x *= ns / hs; v.z *= ns / hs; }
        v.y = 0; p.y = BALL_R;
      } else {
        let ax = -DRAG * sp * v.x, ay = -GRAVITY - DRAG * sp * v.y, az = -DRAG * sp * v.z;
        if (hs > 1 && out.bounce < 0) {
          // Magnus lift acts at right angles to the flight; curve pushes sideways.
          const L = lift * sp;
          ay += L * hs; ax -= L * v.y * (v.x / hs); az -= L * v.y * (v.z / hs);
          ax += (-v.z / hs) * curve; az += (v.x / hs) * curve;
        }
        v.x += ax * h; v.y += ay * h; v.z += az * h;
      }
      const ox = p.x, oz = p.z;
      p.x += v.x * h; p.y += v.y * h; p.z += v.z * h;
      if (p.y > out.apex) out.apex = p.y;

      if (!rolling && p.y <= BALL_R && v.y < 0) {
        p.y = BALL_R;
        if (out.bounce < 0) {
          out.bounce = i; out.land = { x: p.x, z: p.z };
          if (Math.hypot(p.x, p.z) > 88) decide(isFair(p.x, p.z), i);
        }
        const steep = Math.min(1, -v.y / (sp + 1));
        const keep = 0.9 - 0.35 * steep;
        v.y *= -0.46; v.x *= keep; v.z *= keep;
        if (v.y < 3.2) { rolling = true; v.y = 0; }
      }
      // Fair or foul on the ground is settled when it passes first or third.
      if (!decided && out.bounce >= 0 && -p.z + Math.abs(p.x) > 127.3) decide(isFair(p.x, p.z), i);

      const r = Math.hypot(p.x, p.z), deg = angleOf(p.x, p.z), w = wallDist(deg);
      if (out.over === null && r >= w - 0.4) {
        const wh = wallHeight(deg);
        if (p.y > wh) {
          const fair = Math.abs(deg) <= 45;
          if (!decided) decide(fair, i);
          out.over = out.foul ? 'foul' : out.bounce >= 0 ? 'double' : 'homer';
          out.overAt = i;
        } else {
          // Bounce off the wall: reflect the outward part of the velocity.
          if (out.wallAt < 0) out.wallAt = i;
          if (!decided) decide(Math.abs(deg) <= 45, i);
          const e = 0.5, n1 = wallDist(deg + e), n0 = wallDist(deg - e);
          const A = ((deg + e) * Math.PI) / 180, B = ((deg - e) * Math.PI) / 180;
          let tx = n1 * Math.sin(A) - n0 * Math.sin(B), tz = -n1 * Math.cos(A) + n0 * Math.cos(B);
          const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
          let nx = -tz, nz = tx; if (nx * p.x + nz * p.z < 0) { nx = -nx; nz = -nz; }
          const vn = v.x * nx + v.z * nz;
          if (vn > 0) { v.x = (v.x - 1.42 * vn * nx) * 0.75; v.z = (v.z - 1.42 * vn * nz) * 0.75; }
          p.x = ox; p.z = oz;
          if (r >= w + 0.5) { p.x *= (w - 1) / r; p.z *= (w - 1) / r; }
        }
      }
    }
    samples.push({ ...p });
    if (out.over && (i > out.overAt + 90 || p.y < 6)) break;
    if (rolling && Math.hypot(v.x, v.z) < 0.4) { decide(isFair(p.x, p.z), i); break; }
  }
  if (!decided) decide(isFair(p.x, p.z), samples.length - 1);
  return out;
}

export const sampleAt = (tr, t) => {
  const f = Math.max(0, t / STEP), i = Math.min(Math.floor(f), tr.samples.length - 1);
  const a = tr.samples[i], b = tr.samples[Math.min(i + 1, tr.samples.length - 1)], k = Math.min(1, f - i);
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k };
};
