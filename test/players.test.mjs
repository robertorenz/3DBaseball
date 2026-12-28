// Sizes and looks of the players, and the file with their bodies and uniforms.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import '../tools/three.mjs';
import { rims } from '../tools/mesh.mjs';
import { TEAMS, feet, makeRoster } from '../src/config.js';
const { B, Rig } = await import('../src/rig.js'), { foldPoses, CLIPS, sampleClip, swingClip, runPose, POSES } = await import('../src/moves.js'), assets = await import('../src/assets.js');
globalThis.fetch = async (u) => new Response(fs.readFileSync(fileURLToPath(u))); const kit = await assets.load(), { nums, points, deltas } = assets;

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
test('every player gets a face that goes with their skin', () => {
  for (const p of everyone) { const f = p.look.faces; assert.equal(f.length, 2); assert.notEqual(f[0][0], f[1][0]); assert.ok(Math.abs(f[0][1] + f[1][1] - 1) < 1e-9); for (const [i] of f) assert.ok(kit.faces[i], `face ${i}`); }
});
test('the body file is whole: every triangle and every bone exists', () => {
  const good = (lod, n) => { for (const l of lod) { const i = nums(l); assert.equal(i.length % 3, 0); assert.ok(i.every((v) => v < n)); } }, tied = (w, n) => { const i = nums(w.i), k = nums(w.w); assert.equal(k.length, n * 4); for (let v = 0; v < n; v++) assert.equal(k[v * 4] + k[v * 4 + 1] + k[v * 4 + 2] + k[v * 4 + 3], 255); assert.ok(i.every((b) => b < Object.keys(B).length)); };
  assert.deepEqual(Object.keys(kit.builds).sort(), ['athletic', 'big', 'heavy', 'lean', 'strong', 'tall']);
  for (const n of ['skin', 'calf']) { good(kit.skin[n].lod, kit.skin[n].count); tied(kit.skin[n].w, kit.skin[n].count); }
  for (const g of Object.values(kit.gear)) good(g.lod, g.n);
  for (const b of Object.values(kit.builds)) { assert.equal(points(b.skin.skin).length, kit.skin.skin.count * 3); good(b.chest.lod, b.chest.n); tied(b.chest.w, b.chest.n); for (const w of Object.values(b.wear)) { good(w.lod, w.n); tied(w.w, w.n); assert.equal(nums(w.folds).length, w.n * 7 * w.poses.length); for (const p of w.poses) assert.ok(foldPoses()[p], p); } }
});
test('uniforms have no holes: a shirt has four openings, pants have three', () => {
  for (const [name, b] of Object.entries(kit.builds)) for (const [kind, w] of Object.entries(b.wear)) assert.equal(rims([...nums(w.lod[0])]).length, kind === 'shirt' ? 4 : 3, `${name} ${kind}`);
});
test('no head pokes through its cap', () => {
  const cap = points(kit.gear.cap), part = nums(kit.gear.cap.part), h0 = kit.ref.j.head, dome = new Map(), key = (x, y, z) => { const l = Math.hypot(x, y, z); return [Math.round((Math.atan2(x, z) / Math.PI) * 24), Math.round(Math.asin(y / l) * 12)].join(); }, C = [0, 0.182, 0.006];
  for (let i = 0; i < part.length; i++) if (part[i] === 4) { const q = [0, 1, 2].map((k) => cap[i * 3 + k] - h0[k] - C[k]), k = key(...q); dome.set(k, Math.min(dome.get(k) ?? 9, Math.hypot(...q))); }
  for (const b of Object.values(kit.builds)) for (const f of kit.faces) { const p = points(b.skin.skin), d = deltas(f.skin), h = b.j.head; for (let i = 0; i < p.length; i += 3) { const q = [0, 1, 2].map((k) => p[i + k] + d[i + k] - h[k] - C[k]); if (q[1] + C[1] < 0.16 + 0.2 * (q[2] + C[2] + 0.274) || Math.abs(q[0]) > 0.5) continue; const r = dome.get(key(...q)); if (r) assert.ok(Math.hypot(...q) < r + 0.012, `${Math.hypot(...q).toFixed(3)} outside ${r.toFixed(3)} at ${q.map((v) => v.toFixed(2))}`); } }
});
test('every pose can be reached by every body', () => {
  for (const [name, b] of Object.entries(kit.builds)) {
    const rig = new Rig(b.j), flat = b.j.ankle[1] - 0.22, hold = [], check = (c, o, what) => { rig.solve(c, { flat, ...o }); for (const v of rig.p) assert.ok(Number.isFinite(v.x + v.y + v.z), `${name} ${what}`); for (const q of rig.q) assert.ok(Math.abs(q.length() - 1) < 1e-3, `${name} ${what}`); if (o?.bat && !o.one) hold.push([what, rig.hand[0].distanceTo(rig.hand[1])]); for (const [s, i] of [['R', 15], ['L', 18]]) { const a = rig.p[B['foot' + s]]; assert.ok(Math.hypot(a.x - c[i], a.y - c[i + 1] - flat, a.z - c[i + 2]) < 0.22, `${name} ${what}: foot ${s} is off by ${Math.hypot(a.x - c[i], a.y - c[i + 1] - flat, a.z - c[i + 2]).toFixed(2)}`); } };
    for (const [n, s] of Object.entries(foldPoses())) check(s.c, s.o, n); const g = new Float32Array(POSES.stand.length); for (let t = 0; t < 1.95; t += 0.05) { sampleClip(CLIPS.pitch, t, g); check(g, { glove: true }, 'pitch ' + t.toFixed(2)); } for (const y of [1.4, 2.5, 3.6]) for (let t = 0; t < 0.5; t += 0.04) { sampleClip(swingClip({ x: 0.5, y, z: 3 }), t, g); check(g, { bat: true }, `swing ${y} ${t.toFixed(2)}`); } for (let p = 0; p < 6.3; p += 0.3) { runPose(p, 1, g); check(g, {}, 'run ' + p.toFixed(1)); }
    for (const [what, d] of hold) assert.ok(d > 0.12 && d < 0.5, `${name} ${what}: hands ${d.toFixed(2)} apart on the bat`);
  }
});
test('the people in the stands sit on their seats, stand up to cheer and get simpler from afar', () => {
  assert.equal(kit.fans.length, 8);
  for (const f of kit.fans) {
    const [sit, up] = f.pos.map(points), y = (p) => p.filter((_, i) => i % 3 === 1), top = (p) => Math.max(...y(p)), low = (p) => Math.min(...y(p)), [a, b, c] = f.lod.map((l) => nums(l)); assert.equal(sit.length, f.n * 3); assert.equal(up.length, f.n * 3);
    assert.ok(top(sit) > 3.6 && top(sit) < 5, `sits ${top(sit)} ft tall`); assert.ok(top(up) > 5.4 && top(up) < 7.2, `reaches ${top(up)} ft`); for (const p of [sit, up]) assert.ok(Math.abs(low(p)) < 0.12, `feet at ${low(p)}`);
    assert.ok(a.length < 6000 && b.length < a.length / 2.5 && c.length < b.length / 3 && c.length > 150); for (const l of [a, b, c]) assert.ok(l.every((v) => v < f.n)); assert.equal(nums(f.look).length, f.n); assert.equal(nums(f.shade).length, f.n);
  }
});
