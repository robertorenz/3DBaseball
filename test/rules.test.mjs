import test from 'node:test'; import assert from 'node:assert/strict';
import { Game } from '../src/rules.js'; import { Play, TICK } from '../src/play.js'; import { launch, makePitch } from '../src/physics.js';
import { TEAMS, PITCH_KEYS, PLATE_Z, makeRng, MOUND_Z } from '../src/config.js';
const game = (n = 3) => new Game({ away: TEAMS[0], home: TEAMS[1], innings: n });
const out = (kind = 'groundout', o = {}) => ({ kind, outs: 1, runs: [], bases: [null, null, null], hit: 0, errors: 0, ...o });
const run = (g, hit, rng = makeRng(5), o = {}) => { const p = new Play({ traj: launch({ from: { x: 0, y: 2.5, z: -1.7 }, ...hit }), defense: g.defense(), runners: g.bases, batter: g.batter, outs: g.outs, rng, ...o }); for (let i = 0; i < 4000 && !p.over; i++) p.step(TICK); assert.ok(p.over); return p; };

test('four balls walk the batter and three strikes are an out', () => {
  const g = game(); for (let i = 0; i < 3; i++) assert.equal(g.pitch('ball').type, 'ball'); assert.equal(g.pitch('ball').type, 'walk'); assert.ok(g.bases[0]);
  g.pitch('called'); g.pitch('swinging'); assert.equal(g.pitch('swinging').type, 'strikeout'); assert.equal(g.outs, 1); assert.equal(g.strikes, 0);
});
test('fouls never make strike three', () => { const g = game(); for (let i = 0; i < 6; i++) g.pitch('foul'); assert.equal(g.strikes, 2); assert.equal(g.outs, 0); });
test('a walk pushes only forced runners', () => {
  const g = game(), [a, b, c] = g.bat.lineup.slice(4); g.bases = [null, a, null]; for (let i = 0; i < 4; i++) g.pitch('ball'); assert.equal(g.bases[1], a); assert.equal(g.score[0], 0);
  g.bases = [a, b, c]; for (let i = 0; i < 4; i++) g.pitch('ball'); assert.equal(g.score[0], 1); assert.equal(g.bases[2], b);
});
test('three outs change sides and the home team skips a last at bat it does not need', () => {
  const g = game(1); g.outs = 2; g.score = [0, 1]; g.play(out()); assert.ok(g.over); assert.equal(g.winner, 1);
  const h = game(1); h.outs = 2; h.play(out()); assert.ok(h.sideOver); h.advanceHalf(); assert.equal(h.half, 1);
});
test('ties go to extra innings', () => { const g = game(1); g.half = 1; g.newHalf(); g.outs = 2; g.play(out()); assert.ok(!g.over && g.sideOver); g.advanceHalf(); assert.equal(g.inning, 2); });
test('a walk-off single counts one run, a walk-off homer counts all', () => {
  for (const [kind, hit, want] of [['single', 1, 1], ['homer', 4, 3]]) { const g = game(1); g.half = 1; g.newHalf(); const p = g.bat.lineup; g.play({ ...out(kind), outs: 0, hit, runs: [p[5], p[6], p[7]].slice(0, 3) }); assert.ok(g.over); assert.equal(g.score[1], want); }
});
test('every pitch type crosses the plate exactly where aimed', () => {
  for (const type of PITCH_KEYS) for (const [tx, ty] of [[0, 2.5], [-1, 1.2], [0.9, 3.8]]) { const p = makePitch({ type, mph: 92, tx, ty }), q = p.at(p.T); assert.ok(Math.abs(q.x - tx) < 1e-6 && Math.abs(q.y - ty) < 1e-6 && Math.abs(q.z - PLATE_Z) < 1e-6); assert.ok(p.T > 0.35 && p.T < 0.6); assert.ok(p.at(0).z > MOUND_Z); }
});
test('ball flight: homers, fouls and grounders are read correctly', () => {
  const from = { x: 0, y: 2.5, z: -1.7 }; assert.equal(launch({ from, ev: 108, la: 28, spray: 0 }).over, 'homer'); assert.ok(launch({ from, ev: 90, la: 20, spray: 60 }).foul); assert.ok(!launch({ from, ev: 90, la: -4, spray: 10 }).foul);
  const d = Math.hypot(...Object.values(launch({ from, ev: 100, la: 28, spray: 0, curve: 0 }).land)); assert.ok(d > 370 && d < 415, String(d));
});
test('a home run clears the bases', () => { const g = game(), l = g.bat.lineup; g.bases = [l[7], null, l[6]]; const p = run(g, { ev: 110, la: 28, spray: 5 }); assert.equal(p.result.kind, 'homer'); g.play(p.result); assert.equal(g.score[0], 3); assert.deepEqual(g.bases, [null, null, null]); });
test('no play loses or duplicates a player, and outs always add up', () => {
  const rng = makeRng(77);
  for (let i = 0; i < 1500; i++) {
    const g = game(), l = g.bat.lineup; g.outs = Math.floor(rng() * 3); g.bases = [0, 1, 2].map((k) => (rng() < 0.45 ? l[4 + k] : null)); const before = g.bases.filter(Boolean).length + 1;
    const human = i % 3 === 0, p = new Play({ traj: launch({ from: { x: 0, y: 2.5, z: -1.7 }, ev: 50 + rng() * 60, la: -20 + rng() * 75, spray: -60 + rng() * 120 }), defense: g.defense(), runners: g.bases, batter: g.batter, outs: g.outs, rng, humanField: human });
    for (let k = 0; k < 4000 && !p.over; k++) { if (human && rng() < 0.01) p.wantBase = 1 + Math.floor(rng() * 4); if (human && rng() < 0.02) p.move = rng() < 0.5 ? null : { x: rng() * 2 - 1, z: rng() * 2 - 1 }; if (i % 3 === 1 && rng() < 0.008) rng() < 0.5 ? p.send() : p.back(); p.step(TICK); }
    assert.ok(p.over, 'ended ' + i); const R = p.result; if (R.kind === 'foul') continue;
    assert.ok(g.outs + R.outs <= 3, 'outs ' + i); const on = R.bases.filter(Boolean); assert.equal(new Set([...on, ...R.runs]).size, on.length + R.runs.length, 'dup ' + i);
    if (g.outs + R.outs < 3) assert.equal(on.length + R.runs.length + R.outs, before, `count ${i} ${R.kind}`);
  }
});
