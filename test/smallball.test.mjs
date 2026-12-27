// Stealing and bunting.
import test from 'node:test'; import assert from 'node:assert/strict';
import { Game } from '../src/rules.js'; import { Jump, Play, TICK, chargeIn, stealers } from '../src/play.js'; import { launch } from '../src/physics.js'; import { bunt, buntSize } from '../src/duel.js';
import { LEVELS, TEAMS, makeRng } from '../src/config.js';
const game = () => new Game({ away: TEAMS[0], home: TEAMS[1], innings: 3 }), from = { x: 0, y: 2.5, z: -1.7 };
const finish = (p, each) => { for (let i = 0; i < 4000 && !p.over; i++) { each?.(p); p.step(TICK); } assert.ok(p.over, 'play ended'); return p.result; };
const steal = (g, list, rng, { pitch = 1.6, each, speed, ...o } = {}) => { const jump = new Jump({ bases: g.bases, from: list, rng }); if (speed) for (const r of jump.list) r.speed = speed; for (let t = 0; t < pitch; t += TICK) jump.step(TICK); const p = new Play({ steal: true, jump, runners: g.bases, defense: g.defense(), outs: g.outs, rng, ...o }); return finish(p, each); };

test('a steal sign only sends runners with an open base ahead', () => {
  const a = 1, _ = null; for (const [b, want] of [[[_, _, _], []], [[a, _, _], [1]], [[_, a, _], [2]], [[_, _, a], [3]], [[a, a, _], [2, 1]], [[a, _, a], [1]], [[_, a, a], []], [[a, a, a], []]]) assert.deepEqual(stealers(b), want);
});
test('fast runners steal far more often than slow ones', () => {
  const rate = (speed) => { let ok = 0; const rng = makeRng(9); for (let i = 0; i < 300; i++) { const g = game(); g.bases = [{ ...g.bat.lineup[4], speed }, null, null]; if (!steal(g, [1], rng).outs) ok++; } return ok / 300; };
  const slow = rate(0.15), mid = rate(0.6), fast = rate(0.95); assert.ok(slow < 0.35 && fast > 0.72 && mid > slow && mid < fast, `${slow} ${mid} ${fast}`);
});
test('letting go of the pitch sooner helps the catcher', () => {
  const outs = (pitch) => { let n = 0; const rng = makeRng(4); for (let i = 0; i < 200; i++) { const g = game(); g.bases = [{ ...g.bat.lineup[0], speed: 0.7 }, null, null]; n += steal(g, [1], rng, { pitch }).outs; } return n; }; assert.ok(outs(1.2) > outs(1.7) + 40);
});
test('stealing keeps the batter up and is not an at bat', () => {
  const g = game(), r = g.bat.lineup[4], b = g.batter; g.bases = [r, null, null]; g.pitch('ball'); g.steal({ steals: [{ player: r, from: 1, to: 2, out: false }], runs: [], outs: 0, errors: 0, bases: [null, r, null] });
  assert.equal(g.batter, b); assert.equal(g.balls, 1); assert.equal(b.st.ab, 0); assert.equal(r.st.sb, 1); assert.equal(g.bases[1], r);
});
test('caught stealing for the third out brings the same batter back next inning', () => {
  const g = game(), r = g.bat.lineup[4], b = g.batter; g.outs = 2; g.bases = [r, null, null]; g.pitch('called'); g.steal({ steals: [{ player: r, from: 1, to: 0, out: true }], runs: [], outs: 1, errors: 0, bases: [null, null, null] });
  assert.ok(g.sideOver); assert.equal(r.st.cs, 1); g.advanceHalf(); g.outs = 3; g.advanceHalf(); assert.equal(g.batter, b); assert.equal(g.strikes, 0);
});
test('stealing home in the last inning can win the game', () => {
  const g = game(); g.inning = 3; g.half = 1; g.newHalf(); const r = g.bat.lineup[2]; g.steal({ steals: [{ player: r, from: 3, to: 4, out: false }], runs: [r], outs: 0, errors: 0, bases: [null, null, null] }); assert.ok(g.over); assert.equal(g.winner, 1);
});
test('a foul bunt with two strikes is a strikeout; an ordinary foul is not', () => {
  const g = game(), b = g.batter; g.play({ kind: 'foul', bunt: true }); g.play({ kind: 'foul', bunt: true }); assert.equal(g.strikes, 2); g.play({ kind: 'foul' }); assert.equal(g.outs, 0); assert.equal(g.play({ kind: 'foul', bunt: true }).type, 'strikeout'); assert.equal(g.outs, 1); assert.equal(b.st.k, 1); assert.equal(g.strikes, 0);
});
test('a sacrifice bunt moves the runner and is not an at bat', () => {
  const rng = makeRng(3); let sacs = 0, hits = 0, n = 0;
  for (let i = 0; i < 200; i++) { const g = game(), b = g.batter, r = g.bat.lineup[4]; g.bases = [r, null, null]; const R = finish(new Play({ bunt: true, traj: launch({ from, ev: 24, la: -14, spray: i % 2 ? 30 : -30 }), runners: g.bases, batter: b, defense: g.defense(), outs: 0, rng, shift: chargeIn(0.45) })); n++; g.play(R); if (R.kind === 'sacbunt') { sacs++; assert.equal(g.bases[1], r); assert.equal(b.st.ab, 0); assert.equal(g.outs, 1); } else if (R.kind === 'single') hits++; else assert.equal(b.st.ab, 1); }
  // The same bunt toward third is a longer throw, so a quick batter beats it out.
  assert.ok(sacs > 80 && (sacs + hits) / n > 0.9, `${sacs} sacrifices, ${hits} singles of ${n}`);
});
test('running wild after a bunt gets the batter thrown out, not extra bases', () => {
  const rng = makeRng(12); let past = 0, extra = 0, safe = 0;
  for (let i = 0; i < 400; i++) { const g = game(), p = new Play({ bunt: true, traj: launch({ from, ev: 25, la: -12, spray: -34 }), runners: g.bases, batter: g.batter, defense: g.defense(), outs: 0, rng, shift: chargeIn(1) }); const R = finish(p, (q) => { if (rng() < 0.004) q.send(); }); if (p.batter.s > 1) past++; if (R.bases[1] || R.bases[2] || R.runs.length) safe++; if (R.hit > 1) extra++; }
  assert.equal(extra, 0); assert.ok(past > 40 && safe / past < 0.35, `${safe} of ${past} took an extra base`);
});
test('where the bat is held steers the bunt', () => {
  const g = game(), size = buntSize(g.batter, LEVELS.pro), side = (dx, dy = 0) => { const rng = makeRng(8); let s = 0, l = 0; for (let i = 0; i < 200; i++) { const c = bunt({ ball: { x: 0, y: 2.5 }, bat: { x: dx, y: 2.5 + dy }, size, batter: g.batter, rng }); assert.ok(c.hit && c.ev < 53); s += c.spray / 200; l += c.la / 200; } return [s, l]; };
  assert.ok(side(-0.3)[0] < -12 && side(0.3)[0] > 12); assert.ok(side(0, -0.25)[1] > side(0, 0.25)[1] + 20); assert.ok(!bunt({ ball: { x: 0, y: 2.5 }, bat: { x: 2, y: 2.5 }, size, batter: g.batter, rng: makeRng(1) }).hit);
});
test('steals, bunts and runners in motion never lose or duplicate a player', () => {
  const rng = makeRng(123);
  for (let i = 0; i < 1500; i++) {
    const g = game(), l = g.bat.lineup, kind = i % 3; g.outs = Math.floor(rng() * 3); g.bases = [0, 1, 2].map((k) => (rng() < 0.55 ? l[4 + k] : null)); const list = stealers(g.bases); if (kind === 0 && !list.length) continue;
    const before = g.bases.filter(Boolean).length + (kind ? 1 : 0), human = i % 2 === 0, each = (p) => { if (human && rng() < 0.01) p.wantBase = 1 + Math.floor(rng() * 4); if (!human && rng() < 0.01) rng() < 0.5 ? p.send() : p.back(); if (human && rng() < 0.02) p.move = { x: rng() * 2 - 1, z: rng() * 2 - 1 }; };
    let R; if (kind === 0) R = steal(g, list, rng, { humanField: human, each, pitch: 1 + rng() });
    else { const jump = list.length ? new Jump({ bases: g.bases, from: list, rng }) : null; for (let t = 0; t < 1.6; t += TICK) jump?.step(TICK); const small = kind === 1; R = finish(new Play({ bunt: small, jump, shift: small ? chargeIn(rng()) : {}, traj: launch({ from, ev: small ? 15 + rng() * 35 : 50 + rng() * 60, la: -30 + rng() * 80, spray: -60 + rng() * 120 }), runners: g.bases, batter: g.batter, defense: g.defense(), outs: g.outs, rng, humanField: human }), each); }
    if (R.kind === 'foul') continue; const on = R.bases.filter(Boolean); assert.ok(g.outs + R.outs <= 3, 'outs ' + i); assert.equal(new Set([...on, ...R.runs]).size, on.length + R.runs.length, 'dup ' + i);
    if (g.outs + R.outs < 3) assert.equal(on.length + R.runs.length + R.outs, before, `count ${i} ${R.kind}`);
  }
});
