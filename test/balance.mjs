// Prints league-style averages from simulated games: npm run balance
import { simGame } from './sim.mjs';
const N = +process.argv[2] || 150, level = process.argv[3] || 'pro';
const T = { k: {} }; let runs = 0, teamGames = 0, err = 0, dur = 0, plays = 0, ev = 0, la = 0, maxT = 0; const B = { kinds: {} }, spd = { fast: [0, 0], mid: [0, 0], slow: [0, 0] };
for (let s = 1; s <= N; s++) {
  const { g, S } = simGame(s, { level, onBunt: (p) => { const k = p.result.kind; B.kinds[k] = (B.kinds[k] || 0) + 1; }, onSteal: (p) => { for (const r of p.result.steals) { const k = spd[r.player.speed > 0.8 ? 'fast' : r.player.speed > 0.65 ? 'mid' : 'slow']; k[1]++; if (!r.out) k[0]++; } }, onPlay: (p, c) => { if (p.result.kind !== 'foul') { dur += p.t; plays++; ev += c.ev; la += c.la; maxT = Math.max(maxT, p.t); } } });
  runs += g.score[0] + g.score[1]; err += g.errors[0] + g.errors[1]; teamGames += 2 * g.line[0].length / 9;
  for (const k in S) if (typeof S[k] === 'number') T[k] = (T[k] || 0) + S[k];
  for (const k in S.kinds) T.k[k] = (T.k[k] || 0) + S.kinds[k];
}
const k = T.k, H = (k.single || 0) + (k.double || 0) + (k.triple || 0) + (k.homer || 0), ab = T.pa - k.walk;
const pct = (a, b) => ((100 * a) / b).toFixed(1) + '%';
console.log({
  level, runsPer9: (runs / teamGames).toFixed(2), avg: (H / ab).toFixed(3), babip: ((H - k.homer) / (T.inPlay - k.homer)).toFixed(3),
  K: pct(k.strikeout, T.pa), BB: pct(k.walk, T.pa), HRper9: (k.homer / teamGames).toFixed(2), errPer9: (err / teamGames).toFixed(2),
  dpPer9: ((k.doubleplay || 0) / teamGames).toFixed(2), doubles: pct(k.double, H), triples: pct(k.triple || 0, H),
  whiff: pct(T.whiffs, T.swings), zone: pct(T.pitches - T.balls - T.chases, T.pitches), pitchPerPA: (T.pitches / T.pa).toFixed(2),
  foulRate: pct(T.fouls, T.swings), avgPlay: (dur / plays).toFixed(2), maxPlay: maxT.toFixed(1), ev: (ev / plays).toFixed(1), la: (la / plays).toFixed(1), kinds: k,
  stealsPer9: ((T.sb + T.cs) / teamGames).toFixed(2), stealRate: pct(T.sb, T.sb + T.cs), stealsBySpeed: spd, bunts: B.kinds,
});
