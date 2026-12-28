// The pitcher-batter duel: what a swing does, and how the computer pitches
// and hits. Both sides use the same contact model.
import { ZONE, inZone, gauss, clamp, lerp, PITCHES, PITCH_KEYS, PLATE_Z } from './config.js';
import { launch } from './physics.js';

// A batted ball, with the numbers that made it so another computer can redo it.
export const fly = (arc) => ({ arc, traj: launch(arc) });

// Cursor half-size in feet for a batter.
export function cursorSize(batter, level, power) {
  const k = (0.85 + batter.contact * 0.35) * level.cursor * (power ? 0.68 : 1);
  return { rx: 0.62 * k, ry: 0.4 * k };
}

// ball and bat are {x, y} on the plate plane. te is timing error scaled so
// that -1 is the earliest and +1 the latest swing that can touch the ball.
export function contact({ ball, bat, te, size, batter, power, mph = 92, rng }) {
  const dx = (ball.x - bat.x) / size.rx, dy = (ball.y - bat.y) / size.ry;
  const d = Math.hypot(dx, dy);
  if (d > 1 || Math.abs(te) > 1) return { hit: false, d, te, dy };
  const from = { x: ball.x, y: Math.max(0.4, ball.y), z: PLATE_Z - 1 };
  const pull = batter.bats === 'R' ? -1 : 1;

  // Barely touched: usually fouled straight back.
  if (d > 0.7 && rng() < 0.74) {
    const back = 180 + gauss(rng) * 28;
    return { hit: true, tip: true, ev: 55 + rng() * 25, la: 25 + rng() * 45, spray: back, d, te, dy, q: 0.1, ...fly({ from, ev: 55 + rng() * 20, la: 30 + rng() * 40, spray: back }) };
  }
  const q = clamp((1 - 0.62 * d * d) * (1 - 0.55 * te * te), 0, 1);
  const top = 96 + batter.power * 15 + (power ? 5 : 0) + (mph - 92) * 0.15;
  const ev = clamp(top * (0.46 + 0.54 * q) + gauss(rng) * 3, 35, 119);
  const la = clamp(11 + dy * 44 + gauss(rng) * 6, -55, 80);
  const spray = pull * -te * 60 + ball.x * 7 + gauss(rng) * 7;
  return { hit: true, ev, la, spray, d, te, dy, q, ...fly({ from, ev, la, spray, curve: spray * 0.09 }) };
}

// A bunt needs no timing: the bat is held out and the ball runs into it.
// Holding it left of the ball sends the bunt left; under the ball pops it up.
export const buntSize = (batter, level) => { const s = cursorSize(batter, level, false); return { rx: s.rx * 1.15, ry: s.ry * 0.95 }; };
export function bunt({ ball, bat, size, batter, mph = 92, rng }) {
  const dx = (ball.x - bat.x) / size.rx, dy = (ball.y - bat.y) / size.ry, d = Math.hypot(dx, dy);
  if (d > 1) return { hit: false, d, te: 0, dy, bunt: true };
  const loose = 1.3 - batter.contact * 0.5; // softer hands keep it fair and short
  const ev = clamp(22.5 + (mph - 90) * 0.25 + d * 5 + gauss(rng) * 4.5 * loose, 14, 52);
  const la = clamp(-16 + dy * 34 + gauss(rng) * 11 * loose, -60, 75);
  const spray = -dx * 62 + gauss(rng) * 18 * loose;
  return { hit: true, bunt: true, ev, la, spray, d, te: 0, dy, q: 0.12, ...fly({ from: { x: ball.x, y: Math.max(0.5, ball.y), z: PLATE_Z - 1.2 }, ev, la, spray }) };
}

// ---- Computer pitcher ------------------------------------------------------
export function choosePitch({ pitcher, balls, strikes, batter, last, level, rng }) {
  const w = { fastball: 40, sinker: 14, slider: 20, curve: 13, change: 13 };
  if (balls >= 3) { w.fastball += 40; w.curve = 4; }
  if (strikes === 2) { w.slider += 14; w.curve += 12; w.change += 8; }
  if (last) w[last] *= 0.6;
  let sum = 0; for (const k of PITCH_KEYS) sum += w[k];
  let r = rng() * sum, type = 'fastball';
  for (const k of PITCH_KEYS) { r -= w[k]; if (r <= 0) { type = k; break; } }

  const chase = strikes === 2 && balls < 2 ? 0.45 : balls >= 3 ? 0 : strikes > balls ? 0.28 : 0.12;
  const mid = (ZONE.top + ZONE.bottom) / 2;
  let x, y;
  if (rng() < chase) {
    const away = batter.bats === 'R' ? 1 : -1;
    if (type === 'fastball') { x = (rng() - 0.5) * 1.2; y = ZONE.top + 0.35; }
    else if (type === 'curve' || type === 'change') { x = (rng() - 0.5); y = ZONE.bottom - 0.4; }
    else { x = away * 1.15; y = ZONE.bottom + 0.2; }
  } else {
    const edge = balls >= 3 ? 0.35 : 0.68;
    x = (rng() < 0.5 ? -1 : 1) * edge * (0.4 + rng() * 0.6);
    y = mid + (rng() < 0.55 ? -1 : 1) * edge * (0.3 + rng() * 0.7);
  }
  return throwAt({ pitcher, type, x, y, miss: 0.6 * level.cpuPitch, effort: 1, rng });
}

export const fatigue = (p) => clamp((p.pitches - p.stamina * 0.7) / (p.stamina * 0.6), 0, 1);

// Applies control error, fatigue and effort to an intended target.
export function throwAt({ pitcher, type, x, y, miss, effort = 1, rng }) {
  const tired = fatigue(pitcher);
  const s = miss * PITCHES[type].control * (1.35 - pitcher.control * 0.7) * (1 + tired * 0.8);
  return {
    type,
    mph: pitcher.velo + PITCHES[type].dv - tired * 4 - (1 - effort) * 9 + gauss(rng) * 0.7,
    tx: x + gauss(rng) * s, ty: Math.max(0.15, y + gauss(rng) * s),
    hand: pitcher.throws, stuff: pitcher.stuff * (1 - tired * 0.4),
  };
}

// ---- Computer manager ------------------------------------------------------
// Bases the computer's runners will break from on this pitch.
export function cpuSteal({ g, rng }) {
  const [a, b, c] = g.bases, lead = g.score[g.half] - g.score[1 - g.half];
  const fast = (p) => clamp((p.speed - 0.6) / 0.3, 0, 1), calm = Math.abs(lead) > 4 ? 0.15 : 1;
  if (a && !b && rng() < 0.17 * fast(a) * calm * (g.balls === 3 ? 0.3 : 1)) return [1];
  if (b && !c && g.outs < 2 && rng() < 0.035 * fast(b) * calm) return a ? [2, 1] : [2];
  return [];
}
// Decided once per batter: 'sac' moves a runner over, 'hit' tries to beat it out.
export function cpuBuntPlan({ g, rng }) {
  const b = g.batter, [r1, r2, r3] = g.bases, close = Math.abs(g.score[0] - g.score[1]) <= 2;
  if (g.outs === 0 && (r1 || r2) && !r3 && close && b.power < 0.5 && rng() < 0.2) return 'sac';
  if (!r2 && !r3 && g.outs < 2 && b.speed > 0.72 && rng() < 0.05) return 'hit';
  return null;
}
// Where the computer holds the bat, or null when it pulls back.
export function cpuBunt({ pitch, batter, level, rng }) {
  const { tx: x, ty: y } = pitch;
  if (Math.abs(x) > 1.2 || y < 1.15 || y > 3.95) return null;
  const k = level.cpuBat * (1.25 - batter.contact * 0.4), side = rng() < 0.5 ? -1 : 1;
  return { ex: side * 0.36 + gauss(rng) * 0.2 * k, ey: 0.03 + gauss(rng) * 0.17 * k };
}

// ---- Computer batter -------------------------------------------------------
// Returns null for a take, or the swing's error from a perfect one.
export function cpuSwing({ pitch, batter, balls, strikes, level, expected, rng }) {
  const { tx: x, ty: y } = pitch, zone = inZone(x, y);
  const mid = (ZONE.top + ZONE.bottom) / 2;
  const out = Math.hypot(Math.max(0, Math.abs(x) - 0.93), Math.max(0, Math.abs(y - mid) - 1.05));
  const edge = Math.max(Math.abs(x) / 0.93, Math.abs(y - mid) / 1.05);
  const fool = pitch.type === 'fastball' ? 0 : 0.1 * pitch.stuff;
  let p = zone ? 0.74 - 0.12 * Math.max(0, edge - 0.5)
    : Math.max(0, 0.42 + fool - out * 0.62) * lerp(1.15, 0.8, batter.contact) * level.cpuBat;
  if (strikes === 2) p = zone ? 0.93 : p * 1.35;
  else if (balls === 3 && strikes < 2) p *= zone ? 0.75 : 0.45;
  if (balls === 0 && strikes === 0) p *= 0.72;
  if (rng() > p) return null;

  const skill = level.cpuBat * lerp(1.22, 0.86, batter.contact) * (0.85 + pitch.stuff * 0.3);
  const speed = 1 + (pitch.mph - 91) * 0.012;
  const spread = skill * speed * (0.8 + 0.3 * Math.min(1.6, edge) + out * 0.6);
  // Sitting on one speed makes a slower pitch easy to swing at early.
  const early = clamp((pitch.mph - expected) * 0.022, -0.35, 0.3);
  return {
    ex: gauss(rng) * 0.33 * spread, ey: gauss(rng) * 0.25 * spread + 0.02,
    te: gauss(rng) * 0.42 * spread + early, power: batter.power > 0.6 && strikes < 2 && rng() < 0.3,
  };
}
