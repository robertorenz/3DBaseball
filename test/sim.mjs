// Plays complete games with the computer on both sides, using the real
// game modules. Used by the tests and the balance report.
import { Game } from '../src/rules.js';
import { Jump, Play, TICK } from '../src/play.js';
import { makePitch } from '../src/physics.js';
import { bunt, buntSize, choosePitch, cpuBunt, cpuBuntPlan, cpuSteal, cpuSwing, contact, cursorSize, fatigue } from '../src/duel.js';
import { chargeIn } from '../src/play.js';
import { TEAMS, LEVELS, inZone, makeRng } from '../src/config.js';

const WINDUP_T = 1.15; // pitcher's first move to release, as in figure.js

export function simGame(seed, { innings = 9, level = 'pro', onPlay, onSteal, onBunt } = {}) {
  const rng = makeRng(seed), L = { ...LEVELS[level], cursor: 1.1 };
  const g = new Game({ away: TEAMS[seed % 6], home: TEAMS[(seed + 1 + (seed % 5)) % 6], innings });
  const S = { pitches: 0, pa: 0, swings: 0, whiffs: 0, chases: 0, balls: 0, inPlay: 0, fouls: 0, sb: 0, cs: 0, bunts: 0, kinds: {} };
  const live = (o) => { const p = new Play({ defense: g.defense(), runners: g.bases, outs: g.outs, rng, ...o }); let n = 0; while (!p.over && n++ < 6000) p.step(TICK); if (!p.over) throw new Error('play never ended'); return p; };
  let plan = null;
  let last = null, expected = 92, guard = 0;
  const count = (k) => { S.kinds[k] = (S.kinds[k] || 0) + 1; S.pa++; last = null; };
  while (!g.over && guard++ < 6000) {
    if (g.sideOver) { g.advanceHalf(); continue; }
    if (fatigue(g.pitcher) > 0.5) { const i = g.field.pitchers.findIndex((p) => !p.used); if (i > 0) g.changePitcher(1 - g.half, i); }
    const b = g.batter;
    if (!g.balls && !g.strikes) plan = cpuBuntPlan({ g, rng });
    const from = cpuSteal({ g, rng }), jump = from.length ? new Jump({ bases: g.bases, from, rng }) : null;
    const pitch = makePitch(choosePitch({ pitcher: g.pitcher, balls: g.balls, strikes: g.strikes, batter: b, last, level: L, rng }));
    last = pitch.type; S.pitches++;
    const zone = inZone(pitch.tx, pitch.ty);
    if (jump) for (let t = 0; t < WINDUP_T + pitch.T; t += TICK) jump.step(TICK);
    // After a pitch that isn't hit, any stealing runner still on base plays it out.
    const took = (kind) => {
      const before = g.bases, r = g.pitch(kind); if (['walk', 'strikeout'].includes(r.type)) count(r.type);
      if (!jump || g.over || g.sideOver) return;
      const stay = g.bases.map((p, i) => (p && p === before[i] ? p : null)); if (!jump.list.some((j) => stay[j.start - 1] === j.player)) return;
      const moved = g.bases.map((p, i) => (stay[i] ? null : p)), p = live({ steal: true, jump, runners: stay, lefty: b.bats === 'L' }), R = p.result;
      R.bases = R.bases.map((q, i) => q || moved[i]); for (const s of R.steals) s.out ? S.cs++ : s.to > s.from && S.sb++;
      onSteal?.(p, g); g.steal(R);
    };
    const hold = plan && g.strikes < 2 ? cpuBunt({ pitch, batter: b, level: L, rng }) : null;
    if (plan && g.strikes < 2) {
      expected = expected * 0.6 + pitch.mph * 0.4; if (!hold) { took(zone ? 'called' : 'ball'); continue; }
      S.bunts++; const c = bunt({ ball: { x: pitch.tx, y: pitch.ty }, bat: { x: pitch.tx + hold.ex, y: pitch.ty + hold.ey }, size: buntSize(b, L), batter: b, mph: pitch.mph, rng });
      if (!c.hit) { took('swinging'); continue; }
      const p = live({ traj: c.traj, batter: b, bunt: true, jump, shift: chargeIn(pitch.T) }); onBunt?.(p, c, g);
      if (p.result.kind !== 'foul') count(p.result.kind); else if (g.strikes === 2) count('strikeout'); g.play(p.result); continue;
    }
    const sw = cpuSwing({ pitch: { ...pitch, stuff: g.pitcher.stuff }, batter: b, balls: g.balls, strikes: g.strikes, level: L, expected, rng });
    expected = expected * 0.6 + pitch.mph * 0.4;
    if (!sw) { if (!zone) S.balls++; took(zone ? 'called' : 'ball'); continue; }
    S.swings++; if (!zone) S.chases++;
    const c = contact({ ball: { x: pitch.tx, y: pitch.ty }, bat: { x: pitch.tx + sw.ex, y: pitch.ty + sw.ey }, te: sw.te, size: cursorSize(b, L, sw.power), batter: b, power: sw.power, mph: pitch.mph, rng });
    if (!c.hit) { S.whiffs++; took('swinging'); continue; }
    const p = live({ traj: c.traj, batter: b, jump });
    onPlay?.(p, c, g);
    if (p.result.kind === 'foul') { S.fouls++; g.play(p.result); continue; }
    S.inPlay++; count(p.result.kind); g.play(p.result);
  }
  if (!g.over) throw new Error('game never ended');
  return { g, S };
}
