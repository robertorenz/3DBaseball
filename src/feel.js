// How a hit feels: the freeze at contact, the zoom on hard hits, and how the
// camera frames each kind of ball in play. Looks only: nothing in here changes
// where the ball goes or what the play is worth. No rendering code either.
import { clamp, lerp } from './config.js';
import { STEP } from './physics.js';

export const HIT_STOP = 0.045; // seconds the picture holds with the ball on the bat
export const HARD_HIT = 95;    // mph off the bat; anything faster also gets the zoom
const ZOOM_OUT = 0.32;         // seconds for the zoom to fall away

export const solid = (c) => !!c.hit && !c.bunt && !c.tip; // bunts and foul tips barely touch the bat
export const hitStop = (c) => (solid(c) ? HIT_STOP : 0);
export const zoomSize = (c) => (solid(c) && c.ev > HARD_HIT ? 0.13 + 0.11 * clamp((c.ev - HARD_HIT) / 20, 0, 1) : 0);
// t: seconds since contact. Rises during the freeze, then eases back to nothing.
export function zoomAt(t) {
  if (t < 0) return 0;
  if (t < HIT_STOP) { const k = t / HIT_STOP; return k * k * (3 - 2 * k); }
  const k = clamp(1 - (t - HIT_STOP) / ZOOM_OUT, 0, 1); return k * k * (3 - 2 * k);
}

// ---- Camera ------------------------------------------------------------------
// Where the ball comes down, or where it leaves the park.
export function landing(tr) {
  if (tr.land) return { x: tr.land.x, y: 0, z: tr.land.z, t: tr.bounce * STEP };
  const i = tr.overAt >= 0 ? tr.overAt : tr.samples.length - 1, s = tr.samples[i]; return { x: s.x, y: s.y, z: s.z, t: i * STEP };
}
export function shotKind(c) {
  const tr = c?.traj; if (!tr || tr.foul) return 'wide'; if (c.bunt) return 'bunt';
  if (tr.apex > 32) return 'fly'; const l = landing(tr); return Math.hypot(l.x, l.z) > 125 ? 'line' : 'ground';
}
// Fills out with the camera position p, the point it looks at l, the field of
// view f and how quickly to follow, k. land is null once the ball is down.
export function frame(kind, b, land, a, out) {
  const d = Math.hypot(b.x, b.z - 60), { p, l } = out, wide = Math.max(1, 1.2 / a);
  if (kind === 'fly' && land) { // keep the ball and the spot where it comes down in the picture together
    p.x = (b.x * 0.4 + land.x * 0.6) * 0.16; p.y = 36 + Math.min(16, d * 0.045); p.z = 62 - Math.max(0, d - 150) * 0.1;
    const way = (q) => { const x = q.x - p.x, y = q.y - p.y, z = q.z - p.z, n = Math.hypot(x, y, z) || 1; return { x: x / n, y: y / n, z: z / n }; }, u = way(b), v = way(land);
    const mid = { x: u.x + v.x, y: u.y + v.y, z: u.z + v.z }, r = 200 / (Math.hypot(mid.x, mid.y, mid.z) || 1); l.x = p.x + mid.x * r; l.y = p.y + mid.y * r; l.z = p.z + mid.z * r;
    const apart = Math.acos(clamp(u.x * v.x + u.y * v.y + u.z * v.z, -1, 1)) * 57.3; out.f = clamp(apart * 1.3 + 9, 18, 52) * wide; out.k = 4; return out;
  }
  if (kind === 'ground' || kind === 'bunt') { // lower and closer, so infield plays have some depth
    const near = kind === 'bunt' ? 1 : clamp(1 - (d - 150) / 90, 0, 1); // rises back to the wide view if it gets through
    p.x = b.x * lerp(0.16, 0.2, near); p.y = lerp(34 + Math.min(20, d * 0.05), 21 + d * 0.035, near); p.z = lerp(62 - Math.max(0, d - 150) * 0.1, 52, near);
    l.x = b.x * lerp(0.92, 0.84, near); l.y = 2; l.z = Math.min(lerp(-22, -34, near), b.z * 0.93); out.f = clamp(lerp(50 - d * 0.088, 50 - d * 0.075, near), 17, 48) * wide; out.k = 4.5; return out;
  }
  const line = kind === 'line' ? 1 : 0; // a line drive is gone in a moment, so follow it faster and from lower down
  p.x = b.x * 0.16; p.y = lerp(34, 25, line) + Math.min(20, d * 0.05); p.z = 62 - Math.max(0, d - 150) * 0.1;
  l.x = b.x * 0.92; l.y = Math.max(2, b.y * 0.62); l.z = Math.min(-22, b.z * 0.93); out.f = clamp(50 - d * 0.088, 17, 48) * wide; out.k = line ? 6 : 4.5; return out;
}
// Moves one value toward its goal like a well damped spring: it starts and stops
// gently, and ends up in the same place at any frame rate. s: { x, v }
export function spring(s, goal, k, dt) {
  const w = k * 2, y = s.x - goal, m = (s.v + w * y) * dt, e = Math.exp(-w * dt); s.x = goal + (y + m) * e; s.v = (s.v - w * m) * e; return s.x;
}
