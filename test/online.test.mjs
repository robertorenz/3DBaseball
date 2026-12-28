// Online play: sharing the score, showing the other side's play, and the server.
import test from 'node:test'; import assert from 'node:assert/strict'; import http from 'node:http'; import { once } from 'node:events';
import { simGame } from './sim.mjs'; import { Game } from '../src/rules.js'; import { Jump, Play, TICK } from '../src/play.js'; import { Mirror, pack, packEvents } from '../src/mirror.js'; import { fly } from '../src/duel.js'; import { launch } from '../src/physics.js';
import { TEAMS, makeRng } from '../src/config.js'; import { cleanCode, newCode, packet, secrets, unpack } from '../src/link.js'; import { relay } from '../relay.mjs';
const wire = (x) => JSON.parse(JSON.stringify(x)), game = () => new Game({ away: TEAMS[0], home: TEAMS[1], innings: 3 });

test('a saved game loads back exactly', () => {
  for (let i = 0; i < 12; i++) { const { g } = simGame(i, { innings: 3 }), h = new Game({ away: g.teams[0].info, home: g.teams[1].info, innings: 3 }); h.load(wire(g.save())); assert.deepEqual(h.save(), g.save()); assert.equal(h.batter.name, g.batter.name); assert.equal(h.pitcher.name, g.pitcher.name); }
});
test('a bad save from another computer only ever becomes numbers', () => {
  const g = game(), s = wire(g.save()), bad = '<img src=x onerror=alert(1)>'; s.i = bad; s.s = [bad, -5]; s.l = [[bad, 1e99], []]; s.t[0].s = 99; s.t[0].l[0] = [bad]; s.t[1].p = 'x'; s.b = [bad, 77, 2]; g.load(s);
  const flat = JSON.stringify(g.save()); assert.ok(!flat.includes('img')); assert.ok(g.batter && g.pitcher); assert.equal(g.inning, 1); assert.deepEqual(g.score, [0, 0]); assert.equal(g.bases[1], null);
});
// Runs a play on one side and shows it on the other with a late, uneven connection.
function both(seed, steal) {
  const rng = makeRng(seed), g = game(), L = g.bat.lineup; g.outs = seed % 3; g.bases = [seed & 1 ? L[6] : null, seed & 2 ? L[7] : null, seed & 4 ? L[8] : null]; let o, o2;
  if (steal) { g.bases = [L[6], null, seed & 1 ? L[8] : null]; const jump = new Jump({ bases: g.bases, from: [1], rng }); for (let t = 0; t < 1.6; t += TICK) jump.step(TICK); o = o2 = { steal: true, jump, runners: g.bases }; }
  else { const c = fly({ from: { x: 0, y: 2.6, z: -1.7 }, ev: 55 + rng() * 55, la: -10 + rng() * 50, spray: -50 + rng() * 100 }); o = { traj: c.traj, runners: g.bases, batter: g.batter }; o2 = { ...o, traj: launch(wire(c.arc)) }; }
  const more = { defense: g.defense(), outs: g.outs, humanField: true }, p = new Play({ ...more, ...o, rng }), snaps = [], m = new Mirror({ ...more, ...o2, rng: Math.random }, snaps, L), post = []; let ev = [], sent = -1, now = 0, seen = [], sentEv = [], jump = 0, last = null;
  for (let i = 0; i < 3600 && !m.over; i++) {
    now += 1 / 60; if (!p.over) { p.step(TICK); p.step(TICK); const e = packEvents(p.events.splice(0)); ev.push(...e); sentEv.push(...e); if (p.over || p.t - sent >= 1 / 30) { post.push({ at: Math.max(post.at(-1)?.at || 0, now + 0.05 + rng() * 0.06), s: wire(pack(p, ev, L)) }); sent = p.t; ev = []; } }
    while (post.length && post[0].at <= now) snaps.push(post.shift().s); m.step(1 / 60); seen.push(...m.events.splice(0).map((e) => e.type));
    const at = m.fielders.map((f) => [f.x, f.z]); if (last) at.forEach(([x, z], k) => (jump = Math.max(jump, Math.hypot(x - last[k][0], z - last[k][1])))); last = at;
  }
  return { p, m, g, seen, sent: sentEv.map((e) => e[0]), jump, late: now - p.t };
}
test('the fielding side sees the same play and the same result', () => {
  const kinds = new Set(); for (let s = 0; s < 240; s++) {
    const { p, m, g, seen, sent, jump, late } = both(s, s % 6 === 5); assert.ok(m.over, `play ${s} ended`); const { first, ...R } = p.result; if (!R.sac) delete R.sac; const Q = { ...m.result }; if (!R.steals) { delete R.steals; delete Q.steals; }
    assert.deepEqual(Q, R); assert.deepEqual(seen, sent); assert.ok(jump < 3.2, `a fielder jumped ${jump} feet`); assert.ok(late < 0.6, `finished ${late} s behind`); kinds.add(R.kind);
    const h = game(); h.load(wire(g.save())); const fix = (r, a, b) => ({ ...r, runs: r.runs.map((x) => b[a.indexOf(x)]), bases: r.bases.map((x) => (x ? b[a.indexOf(x)] : null)), ...(r.steals ? { steals: r.steals.map((x) => ({ ...x, player: b[a.indexOf(x.player)] })) } : {}) }), M = fix(m.result, g.bat.lineup, h.bat.lineup); if (m.steal) { g.steal(p.result); h.steal(M); } else { g.play(p.result); h.play(M); } assert.deepEqual(h.save(), g.save());
  }
  for (const k of ['single', 'double', 'homer', 'foul', 'groundout', 'flyout', 'stolen', 'caught']) assert.ok(kinds.has(k), `${k} was covered`);
});
test('game codes are easy to read and typed any way', () => { for (let i = 0; i < 200; i++) assert.match(newCode(), /^[A-HJ-NP-RT-Z2-46-9]{6}$/); assert.equal(cleanCode(' abc-def '), 'ABCDEF'); assert.equal(cleanCode('abc 23'), null); assert.equal(cleanCode('<script>'), 'SCRIPT'); });
test('broker packets survive being split and joined', () => {
  const big = Array.from({ length: 3000 }, (_, i) => i & 255), all = [...packet(0x30, big), ...packet(0xd0, []), ...packet(0x90, [0, 1, 0])]; let left = new Uint8Array(0); const got = [];
  for (let i = 0; i < all.length; i += 700) { const d = Uint8Array.from([...left, ...all.slice(i, i + 700)]); const [l, r] = unpack(d); got.push(...l); left = r; } assert.deepEqual(got.map((p) => [p.type, p.body.length]), [[3, 3000], [13, 0], [9, 3]]); assert.equal(left.length, 0);
});
test('both players get the same private meeting place from a code', async () => { const [a, b, c] = await Promise.all(['ABC234', 'ABC234', 'ABC235'].map(secrets)); assert.equal(a.topic, b.topic); assert.notEqual(a.topic, c.topic); assert.ok(!a.topic.includes('ABC234')); });

test('the server pairs two players, keeps others out and lets a player back in', async () => {
  const srv = http.createServer().listen(0, '127.0.0.1'); await once(srv, 'listening'); const rooms = relay(srv), { port } = srv.address(), base = `127.0.0.1:${port}`, A = 'a'.repeat(16), B = 'b'.repeat(16), C = 'c'.repeat(16);
  const join = (role, who, room = 'ABC234', origin = `http://${base}`) => { const w = new WebSocket(`ws://${base}/play?room=${room}&role=${role}&who=${who}`, { headers: { origin } }); w.log = []; w.wait = []; w.onmessage = (e) => (w.wait.length ? w.wait.shift()(e.data) : w.log.push(e.data)); w.next = () => (w.log.length ? Promise.resolve(w.log.shift()) : new Promise((r) => w.wait.push(r))); w.onerror = () => {}; w.gone = new Promise((r) => (w.onclose = r)); return w; };
  const lone = join('guest', C, 'ZZZ999'); assert.equal(await lone.next(), '!none'); lone.close();
  const h = join('host', A); await once(h, 'open'); const g = join('guest', B); assert.equal(await h.next(), '!peer'); assert.equal(await g.next(), '!peer');
  const big = JSON.stringify({ x: 'é'.repeat(9000) }); h.send('{"a":1}'); g.send(big); assert.equal(await g.next(), '{"a":1}'); assert.equal(await h.next(), big);
  const third = join('guest', C); assert.equal(await third.next(), '!full'); await third.gone; const thief = join('host', C); assert.equal(await thief.next(), '!taken'); await thief.gone;
  g.close(); assert.equal(await h.next(), '!gone'); const g2 = join('guest', B); assert.equal(await h.next(), '!peer'); assert.equal(await g2.next(), '!peer');
  g2.send('{"y":"' + 'x'.repeat(70000) + '"}'); await g2.gone; assert.equal(await h.next(), '!gone'); // too long: dropped
  const other = join('guest', B, 'ABC234', 'http://evil.example'); await other.gone; assert.equal(h.log.length, 0); // a page from somewhere else
  h.close(); await h.gone; for (let i = 0; i < 50 && rooms.size; i++) await new Promise((r) => setTimeout(r, 10)); assert.equal(rooms.size, 0); srv.closeAllConnections(); srv.close();
});
