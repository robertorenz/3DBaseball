// Plays complete games with the computer on both sides, using the real
// game modules. Used by the tests and the balance report.
import { Game } from '../src/rules.js';
import { Play, TICK } from '../src/play.js';
import { makePitch } from '../src/physics.js';
import { choosePitch, cpuSwing, contact, cursorSize, fatigue } from '../src/duel.js';
import { TEAMS, LEVELS, inZone, makeRng } from '../src/config.js';

export function simGame(seed, { innings = 9, level = 'pro', onPlay } = {}) {
  const rng = makeRng(seed), L = { ...LEVELS[level], cursor: 1.1 };
  const g = new Game({ away: TEAMS[seed % 6], home: TEAMS[(seed + 1 + (seed % 5)) % 6], innings });
  const S = { pitches: 0, pa: 0, swings: 0, whiffs: 0, chases: 0, balls: 0, inPlay: 0, fouls: 0, kinds: {} };
  let last = null, expected = 92, guard = 0;
  const count = (k) => { S.kinds[k] = (S.kinds[k] || 0) + 1; S.pa++; last = null; };
  while (!g.over && guard++ < 6000) {
    if (g.sideOver) { g.advanceHalf(); continue; }
    if (fatigue(g.pitcher) > 0.5) { const i = g.field.pitchers.findIndex((p) => !p.used); if (i > 0) g.changePitcher(1 - g.half, i); }
    const b = g.batter;
    const pitch = makePitch(choosePitch({ pitcher: g.pitcher, balls: g.balls, strikes: g.strikes, batter: b, last, level: L, rng }));
    last = pitch.type; S.pitches++;
    const zone = inZone(pitch.tx, pitch.ty);
    const sw = cpuSwing({ pitch: { ...pitch, stuff: g.pitcher.stuff }, batter: b, balls: g.balls, strikes: g.strikes, level: L, expected, rng });
    expected = expected * 0.6 + pitch.mph * 0.4;
    if (!sw) { if (!zone) S.balls++; const r = g.pitch(zone ? 'called' : 'ball'); if (['walk', 'strikeout'].includes(r.type)) count(r.type); continue; }
    S.swings++; if (!zone) S.chases++;
    const c = contact({ ball: { x: pitch.tx, y: pitch.ty }, bat: { x: pitch.tx + sw.ex, y: pitch.ty + sw.ey }, te: sw.te, size: cursorSize(b, L, sw.power), batter: b, power: sw.power, mph: pitch.mph, rng });
    if (!c.hit) { S.whiffs++; const r = g.pitch('swinging'); if (r.type === 'strikeout') count(r.type); continue; }
    const p = new Play({ traj: c.traj, defense: g.defense(), runners: g.bases, batter: b, outs: g.outs, rng });
    let n = 0; while (!p.over && n++ < 6000) p.step(TICK);
    if (!p.over) throw new Error('play never ended');
    onPlay?.(p, c, g);
    if (p.result.kind === 'foul') { S.fouls++; g.play(p.result); continue; }
    S.inPlay++; count(p.result.kind); g.play(p.result);
  }
  if (!g.over) throw new Error('game never ended');
  return { g, S };
}
