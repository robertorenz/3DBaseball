// The freeze, the zoom and the camera: what each kind of hit gets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HARD_HIT, HIT_STOP, frame, hitStop, landing, shotKind, spring, zoomAt, zoomSize } from '../src/feel.js';
import { LEVELS } from '../src/config.js';
import { launch } from '../src/physics.js';
const hit = (ev, la, spray = 0, more = {}) => ({ hit: true, ev, la, spray, ...more, traj: launch({ from: { x: 0, y: 2.6, z: -1.7 }, ev, la, spray }) });
const view = () => ({ p: { x: 0, y: 0, z: 0 }, l: { x: 0, y: 0, z: 0 }, f: 0, k: 0 });

test('every solid hit holds for 45 ms; bunts, tips and misses do not', () => {
  assert.equal(HIT_STOP, 0.045); assert.equal(hitStop(hit(70, 10)), 0.045); assert.equal(hitStop(hit(110, 10)), 0.045);
  assert.equal(hitStop(hit(30, -10, 0, { bunt: true })), 0); assert.equal(hitStop(hit(60, 40, 180, { tip: true })), 0); assert.equal(hitStop({ hit: false }), 0);
});
test('only hits over 95 mph zoom, harder ones more', () => {
  assert.equal(HARD_HIT, 95); assert.equal(zoomSize(hit(95, 20)), 0); assert.ok(zoomSize(hit(95.1, 20)) > 0.1); assert.ok(zoomSize(hit(112, 20)) > zoomSize(hit(97, 20))); assert.ok(zoomSize(hit(119, 20)) < 0.3);
});
test('the zoom starts and ends at nothing and peaks as the freeze ends', () => {
  assert.equal(zoomAt(0), 0); assert.ok(Math.abs(zoomAt(HIT_STOP) - 1) < 1e-9); assert.equal(zoomAt(1), 0); assert.equal(zoomAt(9), 0);
});
test('each kind of hit gets its own camera', () => {
  assert.equal(shotKind(hit(88, -5)), 'ground'); assert.equal(shotKind(hit(100, 13)), 'line'); assert.equal(shotKind(hit(92, 38)), 'fly'); assert.equal(shotKind(hit(108, 29)), 'fly');
  assert.equal(shotKind(hit(25, -10, 5, { bunt: true })), 'bunt'); assert.equal(shotKind(hit(90, 30, 80)), 'wide'); assert.equal(shotKind(null), 'wide');
});
test('a fly ball and its landing spot stay in the picture together', () => {
  const c = hit(94, 34, 20), land = landing(c.traj), S = c.traj.samples;
  for (let i = 0; i < c.traj.bounce; i += 10) {
    const o = frame('fly', S[i], land, 16 / 9, view()), dir = (q) => { const v = [q.x - o.p.x, q.y - o.p.y, q.z - o.p.z], n = Math.hypot(...v); return v.map((x) => x / n); }, m = dir(o.l);
    for (const q of [S[i], land]) { const a = Math.acos(Math.min(1, dir(q).reduce((s, x, j) => s + x * m[j], 0))) * 57.3; assert.ok(a < o.f / 2, `${a.toFixed(1)} degrees off in a view of ${o.f.toFixed(1)}`); }
  }
});
test('the camera settles the same way at any frame rate', () => {
  const run = (fps) => { const s = { x: 0, v: 0 }; for (let i = 0; i < fps / 2; i++) spring(s, 100, 4.5, 1 / fps); return s.x; };
  assert.ok(Math.abs(run(30) - run(144)) < 1e-6); assert.ok(run(60) > 90 && run(60) <= 100);
});
test('only Rookie shows the flight path', () => { assert.deepEqual(Object.keys(LEVELS).filter((k) => LEVELS[k].arc), ['rookie']); });
