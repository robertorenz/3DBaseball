// Sizes, looks and the sculpting kit behind the player models.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TEAMS, feet, makeRoster } from '../src/config.js';
import { egg, join, rod, sculpt } from '../src/sculpt.js';

const rosters = TEAMS.map((t) => makeRoster(t)), everyone = rosters.flatMap((r) => [...r.lineup, ...r.pitchers]);
const spread = (l) => Math.max(...l) - Math.min(...l), mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;

test('every player has a believable height and weight', () => {
  for (const p of everyone) {
    const bmi = (p.wt * 703) / (p.ht * p.ht);
    assert.ok(p.ht >= 66 && p.ht <= 80, `${p.name} is ${feet(p)}`); assert.ok(bmi > 21 && bmi < 36.5, `${p.name}: ${feet(p)}, ${p.wt} lb`); assert.ok(p.soft >= 0 && p.soft <= 1);
  }
});
test('each team has clearly different builds', () => {
  for (const r of rosters) { const l = [...r.lineup, ...r.pitchers]; assert.ok(spread(l.map((p) => p.ht)) >= 7); assert.ok(spread(l.map((p) => p.wt)) >= 80); }
});
test('builds follow the ratings: sluggers are heavier, runners are lighter', () => {
  const hit = rosters.flatMap((r) => r.lineup), wt = (f) => mean(hit.filter(f).map((p) => p.wt));
  assert.ok(wt((p) => p.power > 0.7) > wt((p) => p.power < 0.4) + 30); assert.ok(wt((p) => p.speed > 0.7) < wt((p) => p.speed < 0.35) - 30);
});
test('a team looks the same every time', () => assert.deepEqual(makeRoster(TEAMS[2]), rosters[2]));
test('sculpted shapes are closed, face outward and have the right volume', () => {
  const m = sculpt((x, y, z) => join(egg(x, y, z, 0, 0, 0, 0.5, 0.7, 0.3), rod(x, y, z, 0, 0, 0, 1, 0, 0, 0.15, 0.1), 0.1), [-0.8, -0.9, -0.5, 1.3, 0.9, 0.5], 0.05), edges = new Map(); let vol = 0;
  const P = (i) => m.pos.slice(i * 3, i * 3 + 3);
  for (let i = 0; i < m.idx.length; i += 3) {
    const t = m.idx.slice(i, i + 3), [a, b, c] = t.map(P);
    for (let j = 0; j < 3; j++) { const p = t[j], q = t[(j + 1) % 3], k = Math.min(p, q) + '_' + Math.max(p, q); edges.set(k, (edges.get(k) || 0) + (p < q ? 1 : -1)); }
    vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  assert.ok([...edges.values()].every((n) => n === 0), 'open edges'); assert.ok(vol > 0.44 && vol < 0.5, `volume ${vol}`);
});
