// Builds assets/players.bin: bodies, faces and draped uniforms for the game.
//   node tools/build.mjs <folder of mpfb2>/src/mpfb/data [body types, comma separated]
// The body data is MakeHuman's (public domain); see the README for where to get it.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import v8 from 'node:v8';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { BUILDS, PANTS, RACE, AGE, SHIRT, recipe } from './builds.mjs';
import { CALM, FACES } from './faces.mjs';
import { Human } from './human.mjs';
import { person, weigh } from './person.mjs';
import { curl, HOLD } from './hands.mjs';
import { MAP, paintMap } from './facemap.mjs';
import { neighbors, thin } from './mesh.mjs';
import { CAPLINE } from './gear.mjs';
import { FANS } from './crowd.mjs';
import { Pack } from './pack.mjs';
const { earlier, guess } = await import('../src/assets.js'), { foldPoses } = await import('../src/moves.js');

const here = path.dirname(fileURLToPath(import.meta.url)), data = path.resolve(process.argv[2] || ''), out = path.join(here, '../assets/players.bin'), names = process.argv[3] ? process.argv[3].split(',') : Object.keys(BUILDS), t0 = Date.now();
if (!fs.existsSync(path.join(data, '3dobjs/base.obj'))) { console.error('Give the folder of the MakeHuman data, for example mpfb2/src/mpfb/data'); process.exit(1); }
const say = (s) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6), s);

// ---- Workers ---------------------------------------------------------------
const free = [], wait = [], open = new Map(); let next = 0; const team = Array.from({ length: Math.max(2, Math.floor(os.availableParallelism() * 0.6)) }, () => { const w = new Worker(path.join(here, 'worker.mjs'), { workerData: { data } }); free.push(w); w.on('message', ({ id, out: o, error }) => { const [ok, no] = open.get(id); open.delete(id); const q = wait.shift(); q ? q(w) : free.push(w); error ? no(new Error(error)) : ok(o); }); w.on('error', (e) => { console.error(e); process.exit(1); }); return w; });
async function work(job, args) { const w = free.pop() || await new Promise((ok) => wait.push(ok)), id = next++; return new Promise((ok, no) => { open.set(id, [ok, no]); w.postMessage({ id, job, args }); }); }
// Cutting, draping and shading are the slow part. With KEEP=<folder> each result is kept there, named after everything that went into it, so only what changed is done again.
const text = (l) => l.map((f) => fs.readFileSync(path.join(here, f), 'utf8')).join(), WHO = ['person.mjs', 'human.mjs', 'hands.mjs', 'builds.mjs', '../src/rig.js'], CODE = { cut: text(['garment.mjs', 'field.mjs', 'mesh.mjs', 'tree.mjs', 'drape.mjs', ...WHO]), drape: text(['drape.mjs', 'cloth.mjs', ...WHO]), light: text(['sky.mjs', 'tree.mjs', ...WHO]), gear: text(['gear.mjs', 'field.mjs', 'mesh.mjs', 'tree.mjs', 'sky.mjs', ...WHO]), fan: text(['crowd.mjs', 'gear.mjs', 'garment.mjs', 'field.mjs', 'mesh.mjs', 'tree.mjs', 'sky.mjs', 'drape.mjs', 'cloth.mjs', ...WHO]) }, POSE = foldPoses();
async function run(job, args) {
  const code = CODE[job === 'armor' ? 'gear' : job]; if (!process.env.KEEP) return work(job, args); const h = crypto.createHash('sha1').update(job + code).update(v8.serialize([args, POSE[args.pose]])).digest('hex').slice(0, 24), f = path.join(process.env.KEEP, h); if (fs.existsSync(f)) return v8.deserialize(fs.readFileSync(f));
  const r = await work(job, args); fs.mkdirSync(process.env.KEEP, { recursive: true }); fs.writeFileSync(f, v8.serialize(r)); return r;
}

// ---- Uniforms --------------------------------------------------------------
async function dress(build) {
  const [shirt, long, high, belt] = await Promise.all(['shirt', 'long', 'high', 'belt'].map((kind) => run('cut', { build, kind }))), pieces = { shirt, long, high }, poses = { shirt: SHIRT, long: PANTS, high: PANTS }, D = {};
  await Promise.all(Object.keys(pieces).flatMap((kind) => poses[kind].map(async (pose) => { (D[kind] ||= {})[pose] = await run('drape', { build, kind, pose, piece: pieces[kind] }); }))); say(`${build}: draped`);
  const slim = (kind, pose) => ({ x: D[kind][pose].x, n: D[kind][pose].n, idx: pieces[kind].idx }), L = {}; let skinLight;
  await Promise.all([...new Set([...SHIRT, ...PANTS])].flatMap((pose) => [['shirt', 'long'], ['shirt', 'high']].map(async ([s, p]) => { const sp = SHIRT.includes(pose) ? pose : 'stand', pp = PANTS.includes(pose) ? pose : null; if (!pp && p === 'high') return; if (!pp || !SHIRT.includes(pose)) { // one of the two was not draped in this pose: do it now
      const kind = pp ? s : p; (D[kind][pose] ||= await run('drape', { build, kind, pose, piece: pieces[kind] })); }
    const r = await run('light', { build, pose, shirt: slim(s, pose), pants: slim(p, pose), bare: pose === 'stand' && p === 'long' && [shirt, long].map(({ pos, idx }) => ({ pos, idx })) }); if (p === 'long') { (L.shirt ||= {})[pose] = r.shirt; if (r.skin) skinLight = r.skin; } (L[p] ||= {})[pose] = r.pants; }))); say(`${build}: shaded`);
  return { pieces, poses, D, L, belt, skinLight };
}

// ---- What is packed --------------------------------------------------------
const H = new Human(data), P = new Pack(), ref = person(H, { race: RACE, age: AGE, ...BUILDS.athletic }), W = weigh(H, ref), arm = Math.hypot(...ref.j.elbow.map((v, i) => v - ref.j.shoulder[i])), A = ref.j.shoulder, dir = ref.j.elbow.map((v, i) => (v - A[i]) / arm);
const along = (v) => { const p = ref.pos, x = Math.abs(p[v * 3]) - A[0], y = p[v * 3 + 1] - A[1], z = p[v * 3 + 2] - A[2]; return x * dir[0] + y * dir[1] + z * dir[2]; }, Y = (v) => ref.pos[v * 3 + 1], X = (v) => Math.abs(ref.pos[v * 3]), Zv = (v) => ref.pos[v * 3 + 2];
const PART = { // which of the body is ever seen
  skin: (v) => (Y(v) > 2.5 && X(v) > 0.62 && along(v) > arm * 0.36) || (X(v) < 0.46 && Y(v) > ref.j.neck[1] - 0.1 - (Zv(v) - ref.j.neck[2] + 0.2) * 0.75), calf: (v) => Y(v) < ref.j.knee[1] + 0.02 && Y(v) > ref.j.ankle[1] - 0.12 && X(v) < 1,
};
const inside = (u, v) => (u < 0.16 && v > 0.54 && v < 0.64) || (u > 0.75 && v < 0.14); // the mouth and the backs of the eye sockets
function part(test, groups = ['body']) { // corners split where the skin map has a seam
  const key = new Map(), body = [], uv = [], idx = []; for (const g of groups) for (const f of H.groups[g]) { const F = H.faces[f]; if (!F.every(([v]) => test(v)) || (g === 'body' && F.some(([v, t]) => inside(H.uv[t * 2], H.uv[t * 2 + 1]) && !(H.uv[t * 2] > 0.7 && Zv(v) > 0.44)))) continue; const c = F.map(([v, t]) => { const k = v + '/' + t; if (!key.has(k)) { key.set(k, body.length); body.push(v); uv.push(H.uv[t * 2], H.uv[t * 2 + 1]); } return key.get(k); }); idx.push(c[0], c[1], c[2]); if (c.length === 4) idx.push(c[0], c[2], c[3]); } return { body, uv, idx };
}
const whole = (w, list) => { const o = new Uint8Array(list.length * 4); list.forEach((v, i) => { let left = 255, top = 0; for (let k = 0; k < 4; k++) { const q = Math.round(w.weight[v * 4 + k] * 255); o[i * 4 + k] = q; left -= q; if (q > o[i * 4 + top]) top = k; } o[i * 4 + top] += left; }); return o; }; // each point's weights add up to exactly one
const pick = (pos, list) => Float32Array.from({ length: list.length * 3 }, (_, i) => pos[list[(i / 3) | 0] * 3 + (i % 3)]), weights = (w, list) => ({ i: P.add(Uint8Array.from({ length: list.length * 4 }, (_, i) => w.index[list[i >> 2] * 4 + (i & 3)])), w: P.add(whole(w, list)) }), all = (n) => Array.from({ length: n }, (_, i) => i), bytes = (a) => P.add(Uint8Array.from(a, (v) => Math.max(0, Math.min(255, Math.round(v * 255)))));
const nums = ([, o, n]) => { const b = Buffer.concat(P.parts); return new Float32Array(b.buffer.slice(b.byteOffset + o, b.byteOffset + o + n * 4)); };
const s8 = (v, s) => Math.max(-127, Math.min(127, Math.round((v / s) * 127)));

const head = P.head = { skin: {}, builds: {}, faces: [], hands: {} };
for (const n in PART) { const g = head.skin[n] = part(PART[n]); g.at = g.body; const p = pick(ref.pos, g.body), t = g.idx.length / 3; g.lod = [g.idx, thin(p, g.idx, Math.round(t * 0.3)), thin(p, g.idx, Math.round(t * 0.07))].map((i) => P.index(i)); g.w = weights(W, g.body); g.uv = P.add(Float32Array.from(g.uv)); g.count = g.body.length; }
const [mapA, mapB] = paintMap(pick(ref.pos, head.skin.skin.body), nums(head.skin.skin.uv), head.skin.skin.idx); head.map = { ...MAP, a: P.add(mapA), b: P.add(mapB) };
const eyes = head.skin.eyes = part(() => true, ['helper-l-eye', 'helper-r-eye']); eyes.at = eyes.body;  eyes.lod = [P.index(eyes.idx)]; eyes.count = eyes.body.length; eyes.uv = P.add(Float32Array.from(eyes.uv));
const where = (x, y) => { let best = 1e9, at = 0; head.skin.skin.body.forEach((v, i) => { const d = (ref.pos[v * 3] - x) ** 2 + (Y(v) - y) ** 2 + (Zv(v) < 0.3 ? 9 : 0); if (d < best) { best = d; at = i; } }); return [...nums(head.skin.skin.uv).slice(at * 2, at * 2 + 2)].map((v) => +v.toFixed(4)); }; head.black = [where(0.105, 5.385), where(-0.105, 5.385)]; // where eye black goes
const S = head.skin, delta = (now, was, list) => { const d = Float32Array.from({ length: list.length * 3 }, (_, i) => now[list[(i / 3) | 0] * 3 + (i % 3)] - was[list[(i / 3) | 0] * 3 + (i % 3)]), s = Math.max(1e-4, d.reduce((m, v) => Math.max(m, Math.abs(v)), 0)); return { s: +s.toPrecision(5), a: P.add(Int8Array.from(d, (v) => s8(v, s))) }; };
for (const h of ['bat', 'ball', 'open']) { const base = curl(H, ref, { R: HOLD.loose, L: HOLD.loose }), now = curl(H, ref, { R: HOLD[h], L: HOLD[h] }); head.hands[h] = delta(now, base, S.skin.at); } // finger poses, from a relaxed hand
const skull = (v) => { const k = Math.max(0, Math.min(1, (Y(v) - CAPLINE(Zv(v)) + 0.055) / 0.055)); return X(v) < 0.5 ? k * k * (3 - 2 * k) : 0; }; // under the hat everybody has the same head, so one size fits all
const headTop = ref.j.head[1], fade = (y) => { const k = Math.max(0, Math.min(1, (y - (ref.j.neck[1] - 0.05)) / 0.3)); return k * k * (3 - 2 * k); };
for (const f of FACES) { // how each face differs from the plain one, measured from the head joint
  const q = person(H, { race: f.race, age: f.age, ...BUILDS.athletic, details: { ...CALM, ...f.details } }), move = (list) => { const now = new Float32Array(ref.pos.length), o = {}; for (const v of new Set(list)) { const k = fade(ref.pos[v * 3 + 1]) * (1 - skull(v)); for (let c = 0; c < 3; c++) now[v * 3 + c] = ref.pos[v * 3 + c] + ((q.pos[v * 3 + c] - (c ? q.j.head[c] : 0)) - (ref.pos[v * 3 + c] - (c ? ref.j.head[c] : 0))) * k; } return delta(now, ref.pos, list); };
  head.faces.push({ skin: move(S.skin.at), eyes: move(S.eyes.at) });
}
const closed = person(H, { race: RACE, age: AGE, ...BUILDS.athletic, details: { 'expression/units/caucasian/eye-left-closure': 1, 'expression/units/caucasian/eye-right-closure': 1 } }); head.blink = { skin: delta(closed.pos, ref.pos, S.skin.at) };

const walk = (n, idx) => { const near = neighbors(n, idx), seen = new Uint8Array(n), out = []; for (let s = 0; s < n; s++) { if (seen[s]) continue; seen[s] = 1; out.push(s); for (let i = out.length - 1; i < out.length; i++) for (const v of near[out[i]]) if (!seen[v]) { seen[v] = 1; out.push(v); } } return out; };
const shape = (g, extra) => { const t = g.idx.length / 3; return { n: g.part.length, ...P.points(Float32Array.from(g.pos)), nor: P.add(Int8Array.from({ length: g.part.length * 4 }, (_, i) => (i % 4 < 3 ? s8(g.nor[(i >> 2) * 3 + (i % 4)], 1) : 0))), shade: bytes(g.shade), part: P.add(Uint8Array.from(g.part)), at: P.points(Float32Array.from(g.at)), lod: [g.idx, thin(g.pos, g.idx, Math.round(t * 0.4)), thin(g.pos, g.idx, Math.round(t * 0.12))].map((i) => P.index(i)), ...extra }; };
const gear = Object.assign({}, ...await Promise.all(['hats', 'gloves', 'shoe', 'shin'].map((what) => run('gear', { what })))); head.gear = Object.fromEntries(Object.entries(gear).map(([k, g]) => [k, shape(g)])); head.ref = { j: ref.j }; const armor = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await run('armor', { build: n })]))); say('gear made');
const people = Promise.all(FANS.map((_, i) => run('fan', { i }))), done = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await dress(n)]))); head.fans = (await people).map(({ size, eye, parts }) => { // the crowd: all parts of a person as one mesh
  const n = parts.reduce((a, g) => a + g.n, 0), lod = [[], [], []], look = [], shade = [], at = [], pos = [[], []], nor = [[], []]; let o = 0; for (const g of parts) { g.lod.forEach((l, k) => lod[k].push(...l.map((v) => v + o))); look.push(...g.look); shade.push(...g.shade); at.push(...g.at); for (const k of [0, 1]) { pos[k].push(...g.pos[k]); nor[k].push(...g.nor[k]); } o += g.n; }
  return { n, size, eye, look: P.add(Uint8Array.from(look)), shade: bytes(shade), at: P.points(Float32Array.from(at), 1023), pos: pos.map((v) => P.points(Float32Array.from(v), 2047)), nor: nor.map((v) => P.add(Int8Array.from(v, (q) => s8(q, 1)))), lod: lod.map((l) => P.index(l)) };
}); say('crowd made');
for (const n of names) {
  const p = person(H, recipe(n)), { pieces, poses, D, L, belt, skinLight } = done[n], loose = curl(H, p, { R: HOLD.loose, L: HOLD.loose }), full = Float32Array.from(p.pos); full.set(loose); for (const v of S.skin.at) { const k = skull(v); if (k) for (let c = 0; c < 3; c++) full[v * 3 + c] += (ref.pos[v * 3 + c] - ref.j.head[c] + p.j.head[c] - full[v * 3 + c]) * k; } const B = head.builds[n] = { j: p.j, skin: {}, wear: {} };
  for (const k in S) B.skin[k] = P.points(pick(full, S[k].at), 16383); B.light = bytes(S.skin.at.map((v) => skinLight[v])); B.belt = { ...P.points(belt.pos), n: belt.pos.length / 3, idx: P.index(belt.idx), w: weights(belt.W, all(belt.pos.length / 3)) };
  B.chest = shape(armor[n], { w: weights(armor[n].W, all(armor[n].part.length)) });
  for (const kind in pieces) {
    const g = pieces[kind], N = g.pos.length / 3, order = walk(N, g.idx), at = new Int32Array(N); order.forEach((v, i) => { at[v] = i; }); // points in walking order, so each one has neighbors before it
    const idx = g.idx.map((v) => at[v]), sort = (a, k = 3) => Float32Array.from({ length: N * k }, (_, i) => a[order[(i / k) | 0] * k + (i % k)]), d0 = D[kind][poses[kind][0]], base = sort(d0.pos), t = idx.length / 3, w = B.wear[kind] = { n: N, ...P.points(base), rest: P.points(sort(g.pos)), w: weights(g.W, order), lod: [idx, thin(base, idx, Math.round(t * 0.32)), thin(base, idx, Math.round(t * 0.08))].map((i) => P.index(i)), poses: poses[kind], scale: [] }, before = earlier(N, idx);
    const F = new Uint8Array(N * 7 * poses[kind].length); poses[kind].forEach((pose, k) => { // for each pose: how far each point moves, the sky it sees, and which way it faces
      const d = D[kind][pose], m = sort(d.pos).map((v, i) => v - base[i]), nor = sort(d.nor), sorted = Float32Array.from(m, Math.abs).sort(), s = Math.max(0.02, sorted[Math.floor(sorted.length * 0.9995)]); w.scale.push(+s.toFixed(4)); const ao = sort(L[kind][pose], 1);
      for (let c = 0; c < 7; c++) { const v = Uint8Array.from({ length: N }, (_, i) => (c < 3 ? 128 + s8(m[i * 3 + c], s) : c === 3 ? Math.round(ao[i] * 255) : 128 + Math.round(nor[i * 3 + c - 4] * 63))), o = (k * 7 + c) * N; for (let i = 0; i < N; i++) F[o + i] = v[i] - guess(v, before[i]); } }); // only what the neighbors don't already say: packs to half the size
    w.folds = P.add(F);
  }
}
for (const n in S) { delete S[n].body; delete S[n].at; delete S[n].idx; }
fs.mkdirSync(path.dirname(out), { recursive: true }); const size = P.write(out); say(`${out}: ${(size.gz / 1e6).toFixed(2)} MB (${(size.raw / 1e6).toFixed(2)} unpacked), skin ${S.skin.count} points`); team.forEach((w) => w.terminate());
