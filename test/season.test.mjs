import test from 'node:test'; import assert from 'node:assert/strict'; import { simGame } from './sim.mjs';
for (const level of ['rookie', 'pro', 'allstar']) test(`computer games stay realistic at ${level}`, () => {
  let runs = 0, sides = 0, hr = 0, hits = 0, ab = 0;
  for (let s = 1; s <= 40; s++) { const { g, S } = simGame(s, { level }); assert.notEqual(g.score[0], g.score[1]); runs += g.score[0] + g.score[1]; sides += (2 * g.line[0].length) / 9; hr += S.kinds.homer || 0; hits += g.hits[0] + g.hits[1]; ab += S.pa - (S.kinds.walk || 0); }
  assert.ok(runs / sides > 2.2 && runs / sides < 6.5, `runs ${runs / sides}`); assert.ok(hr / sides > 0.3 && hr / sides < 2); assert.ok(hits / ab > 0.2 && hits / ab < 0.32, `avg ${hits / ab}`);
});
