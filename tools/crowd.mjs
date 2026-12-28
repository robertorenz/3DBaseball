// The people in the stands. Eight of them, each in two poses made of the same
// triangles: sitting, and up on their feet cheering. The game draws them
// thousands of times in different clothes (src/crowd.js).
import { bind, drape } from './drape.mjs';
import { BELT, cut, limbs, pants, solidBody } from './garment.mjs';
import { egg, hats, mold, PART as GEAR, rod, shoe, smin } from './gear.mjs';
import { curl, HOLD } from './hands.mjs';
import { normals, thin } from './mesh.mjs';
import { BODY, matrices, person, skin, weigh } from './person.mjs';
import { sky } from './sky.mjs';
import { Tree } from './tree.mjs';
const { B, BONES, pose } = await import('../src/rig.js');
const { abs, atan2, hypot, max, min } = Math, step = (a, b, v) => { const k = max(0, min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); }, mix = (a, b, k) => a + (b - a) * k;

export const LOOK = { skin: 0, man: 1, woman: 2, eye: 3, hair: 4, crown: 5, bill: 6, shirt: 7, legs: 8, shoe: 9, sole: 10, cup: 12 }; // what a point belongs to (also in src/crowd.js)
export const SEAT = 1.42; // height of the seat, feet

// ---- Who they are ----------------------------------------------------------
// man: 1 for MakeHuman's male shape, less for closer to its plain base body.
const HER = { 'torso/measure-shoulder-dist-decr': 0.55, 'torso/measure-hips-circ-incr': 0.4, 'torso/measure-waist-circ-decr': 0.35, 'torso/measure-bust-circ-incr': 0.22, 'neck/neck-scale-horiz-decr': 0.5, 'chin/chin-width-decr': 0.45, 'nose/nose-scale-horiz-decr': 0.35, 'mouth/mouth-upperlip-volume-incr': 0.4, 'mouth/mouth-lowerlip-volume-incr': 0.35, 'eyes/{s}-eye-scale-incr': 0.4, 'head/head-oval': 0.5 };
const R = (caucasian, asian, african) => ({ caucasian, asian, african }), arms = (r, l, er = [-0.75, -0.6, -0.25], el = [0.75, -0.6, -0.25]) => ({ hr: r, hl: l, er, el });
const sit = (o) => pose({ hip: [0, 1.8, -0.45], tilt: 0, head: [0, 0.08], fr: [-0.36, 0.24, 0.95], fl: [0.36, 0.24, 0.95], feet: [-0.22, 0.22], knees: [-0.12, 0.12], pitch: [0, 0], roll: [0.9, 0.9], ...o }), up = (o) => pose({ hip: [0, 3.03, 0.62], lean: -0.03, tilt: 0, head: [0, -0.06], fr: [-0.42, 0.22, 0.6], fl: [0.42, 0.22, 0.68], ...o });
const SIT = {
  lean: sit({ lean: 0.6, tilt: 0.3, ...arms([-0.1, 1.98, 1.14], [0.1, 2.05, 1.08], [-0.7, -0.7, -0.1], [0.7, -0.7, -0.1]), fr: [-0.42, 0.24, 0.8], fl: [0.46, 0.24, 0.92] }),
  back: sit({ hip: [0.02, 1.78, -0.3], lean: -0.16, tilt: -0.24, ...arms([-0.42, 2.18, 0.72], [0.4, 2.18, 0.66], [-0.85, -0.45, -0.3], [0.85, -0.45, -0.3]), fr: [-0.5, 0.24, 1.12], fl: [0.44, 0.24, 1.2], knees: [-0.3, 0.26] }),
  lap: sit({ lean: 0.04, tilt: -0.04, ...arms([-0.08, 2.16, 0.5], [0.12, 2.23, 0.46], [-0.85, -0.45, -0.2], [0.85, -0.45, -0.2]), fr: [-0.22, 0.24, 0.98], fl: [0.22, 0.24, 0.94], knees: [-0.02, 0.02], feet: [-0.08, 0.1] }),
  rest: sit({ hip: [0, 1.79, -0.36], lean: -0.08, tilt: -0.14, ...arms([-0.95, 2.24, 0.1], [0.95, 2.24, 0.1], [-0.75, -0.4, -0.5], [0.75, -0.4, -0.5]), fr: [-0.4, 0.24, 1.0], fl: [0.5, 0.24, 1.16], knees: [-0.2, 0.28] }),
  cup: sit({ lean: 0.02, tilt: -0.06, ...arms([-0.36, 2.72, 0.62], [0.42, 2.2, 0.62], [-0.8, -0.6, -0.1], [0.85, -0.45, -0.3]), fr: [-0.24, 0.24, 0.96], fl: [0.32, 0.24, 1.06], knees: [-0.05, 0.12] }),
  clap: sit({ lean: 0.14, tilt: 0.05, ...arms([-0.06, 3.3, 0.86], [0.08, 3.34, 0.86], [-0.7, -0.7, 0], [0.7, -0.7, 0]), fr: [-0.34, 0.24, 0.9], fl: [0.4, 0.24, 1.02] }),
};
const UP = {
  both: up(arms([-0.95, 6.1, 0.8], [0.95, 6.1, 0.8], [-0.8, 0, -0.5], [0.8, 0, -0.5])), wide: up({ ...arms([-1.35, 5.75, 0.85], [1.25, 5.95, 0.9], [-0.7, -0.3, -0.5], [0.7, -0.3, -0.5]), side: 0.05 }),
  fist: up({ ...arms([-0.62, 6.28, 0.9], [0.72, 3.5, 1.3], [-0.8, 0, -0.5], [0.8, -0.6, -0.2]), side: 0.06, yaw: 0.12 }), clap: up({ ...arms([-0.06, 4.7, 1.66], [0.08, 4.74, 1.66], [-0.75, -0.6, 0], [0.75, -0.6, 0]), lean: 0.03 }), toast: up({ ...arms([-0.7, 5.2, 1.35], [0.95, 6.0, 0.8], [-0.8, -0.5, -0.2], [0.8, 0, -0.5]), side: -0.04 }),
};
export const FANS = [
  { man: 1, sit: 'lean', up: 'both', hair: 'short', size: 1.02, body: { race: R(0.8, 0.1, 0.1), age: 0.56, muscle: 0.55, weight: 0.58, height: 0.5, ideal: 0.5, details: { 'head/head-square': 0.3 } } },
  { man: 0.15, sit: 'lap', up: 'wide', hair: 'long', size: 0.94, body: { race: R(0.7, 0.2, 0.1), age: 0.5, muscle: 0.4, weight: 0.42, height: 0.5, ideal: 0.6, details: HER } },
  { man: 1, sit: 'back', up: 'fist', hair: 'short', shorts: true, size: 1.0, body: { race: R(0.6, 0.1, 0.3), age: 0.62, muscle: 0.5, weight: 0.88, height: 0.5, ideal: 0.4, details: { 'head/head-round': 0.4 } } },
  { man: 0.2, sit: 'cup', up: 'toast', hair: 'bob', cup: true, size: 0.95, body: { race: R(0.4, 0.5, 0.1), age: 0.55, muscle: 0.4, weight: 0.55, height: 0.5, ideal: 0.5, details: { ...HER, 'head/head-round': 0.3 } } },
  { man: 1, sit: 'rest', up: 'both', hair: 'short', shorts: true, size: 1.05, body: { race: R(0.3, 0.1, 0.6), age: 0.5, muscle: 0.65, weight: 0.42, height: 0.6, ideal: 0.7, details: { 'head/head-oval': 0.4 } } },
  { man: 0.15, sit: 'lean', up: 'fist', hair: 'tail', shorts: true, size: 0.95, body: { race: R(0.5, 0.1, 0.4), age: 0.5, muscle: 0.5, weight: 0.45, height: 0.5, ideal: 0.6, details: HER } },
  { man: 1, sit: 'clap', up: 'clap', hair: 'short', size: 0.98, body: { race: R(0.8, 0.2, 0), age: 0.85, muscle: 0.4, weight: 0.6, height: 0.45, ideal: 0.4, details: { 'head/head-rectangular': 0.4 } } },
  { man: 0.25, sit: 'back', up: 'wide', hair: 'bob', size: 0.96, body: { race: R(0.4, 0.1, 0.5), age: 0.62, muscle: 0.4, weight: 0.76, height: 0.5, ideal: 0.4, details: HER } },
];
function shaped(H, man) { const o = Object.create(H); o.shape = (r) => { const all = H.shape(r), plain = H.shape({ ...r, details: {} }); return all.map((v, i) => H.base[i] + (plain[i] - H.base[i]) * man + v - plain[i]); }; return o; }

// ---- What they wear --------------------------------------------------------
function tee(solid, j) { // a T-shirt, worn loose over the pants
  const box = [-1.42, 2.6, -0.88, 1.42, 5.2, 0.8], near = solid.field(box, 0.03).blur(0.05), L = limbs(j), hem = hypot(...j.elbow.map((v, i) => v - j.shoulder[i])) * 0.62, neck = (y, z) => y - (j.neck[1] + 0.085 - (z - j.neck[2] + 0.2) * 0.5);
  const hull = (x, y, z) => { const [t, r] = L.arm(x, y, z), sleeve = step(-0.02, 0.3, t) * step(0.62, 0.34, r) * step(0.5, 0.72, abs(x)), body = mix(mix(0.1, 0.05, step(3.75, 4.5, y)), 0.022, y > 4.3 && abs(x) < 0.6 ? step(-0.26, -0.02, neck(y, z)) : 0); return near.at(x, y, z) - mix(body, mix(0.055, 0.125, step(0.1, 0.62, t)), sleeve); };
  return cut(hull, (x, y, z) => { const [t, r] = L.arm(x, y, z); return max(y > 4.2 && abs(x) < 0.5 ? neck(y, z) : -1, y > 3.5 && abs(x) > 0.62 && r < 0.55 ? t - hem : -1, BELT(z) - 0.34 - y); }, box, 0.062);
}
const LINE = [[0, 5.672], [0.5, 5.69], [0.8, 5.6], [1, 5.5], [1.15, 5.38], [1.38, 5.36], [1.5, 5.5], [1.62, 5.57], [1.9, 5.57], [2.1, 5.45], [2.3, 5.28], [2.6, 5.2], [3.3, 5.18]]; // where short hair ends, going around from the forehead
const line = (x, z) => { const a = abs(atan2(x, z - 0.12)); let i = 0; while (i < LINE.length - 2 && a > LINE[i + 1][0]) i++; return mix(LINE[i][1], LINE[i + 1][1], step(LINE[i][0], LINE[i + 1][0], a)); };
function hair(solid, kind) { // solid: the head where the hats are made for it
  const box = [-0.7, 4.3, -0.72, 0.7, 6.15, 0.85], near = solid.field(box, 0.026).blur(0.02), scalp = (x, y, z, d) => near.at(x, y, z) - d - 0.028 * step(5.5, 5.8, y), open = (x, y, z) => step(0.02, 0.14, z) * 0.25 * (1 - (y > 5.36 ? hypot(x / 0.222, (y - 5.36) / 0.318) : abs(x) / 0.222)) - 0.04 * step(0.14, 0.02, z);
  if (kind === 'short') return mold((x, y, z) => scalp(x, y, z, 0.03), box, 0.055, { h: 0.026, edge: (x, y, z) => line(x, z) - y, lip: 0.03 });
  if (kind === 'tail') return mold((x, y, z) => smin(max(scalp(x, y, z, 0.022), 5.12 - y), smin(rod([x, y, z], [0, 5.62, -0.2], [0, 5.42, -0.4], 0.05, 0.075), rod([x, y, z], [0, 5.42, -0.4], [0.02, 4.86, -0.42], 0.08, 0.03), 0.03), 0.05), box, 0.05, { h: 0.026, edge: (x, y, z) => mix(line(x, z) - y, -0.05, step(-0.22, -0.3, z)), lip: 0.03 });
  const long = kind === 'long', low = long ? 4.52 : 5.0, side = (y) => (long ? mix(0.3, 0.335, step(4.6, 5.3, y)) : 0.345), deep = (y) => (long ? mix(0.12, 0.345, step(4.7, 5.35, y)) : 0.35), mid = (y) => (long ? mix(-0.2, 0.05, step(4.6, 5.35, y)) : 0.05);
  const veil = (x, y, z) => max((hypot(x / side(y), (z - mid(y)) / deep(y)) - 1) * 0.2, y - 5.62), egged = (x, y, z) => egg([x, y, z], [0, 5.5, 0.06], [0.33, 0.36, 0.36]);
  return mold((x, y, z) => smin(smin(max(scalp(x, y, z, 0.036), 5.2 - y), egged(x, y, z), 0.05), veil(x, y, z), 0.09), box, 0.06, { h: 0.028, edge: (x, y, z) => max(open(x, y, z), low + 0.03 * Math.sin(x * 21) - y), lip: 0.03 });
}
const block = (x0, y0, z0, x1, y1, z1) => { const pos = [], idx = []; for (let i = 0; i < 8; i++) pos.push(i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0); for (const [a, b, c, d] of [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]) idx.push(a, b, c, a, c, d); return new Tree(Float64Array.from(pos), idx); };

function sturdy(g, use) { // the triangles of the parts asked for, without tiny loose pieces such as buttons
  const up = Int32Array.from({ length: g.part.length }, (_, i) => i), top = (v) => { while (up[v] !== v) v = up[v] = up[up[v]]; return v; }, n = new Map(), T = []; for (let t = 0; t < g.idx.length; t += 3) if (use(g.part[g.idx[t]])) { T.push([g.idx[t], g.idx[t + 1], g.idx[t + 2]]); up[top(g.idx[t + 1])] = top(g.idx[t]); up[top(g.idx[t + 2])] = top(g.idx[t]); } for (const t of T) n.set(top(t[0]), (n.get(top(t[0])) || 0) + 1); return T.filter((t) => n.get(top(t[0])) > 40).flat();
}

// ---- One person ------------------------------------------------------------
const COUNT = { head: [430, 120, 30], eyes: [28, 0, 0], arms: [230, 72, 12], calves: [110, 36, 6], hair: [160, 56, 16], cap: [130, 44, 14], shirt: [400, 116, 22], legs: [330, 100, 18], shoes: [120, 36, 0], cup: [40, 20, 0] }; // triangles near, farther and far away
export function fan(H, idx, plain, o) { // plain: the body hats are made for
  const p = person(shaped(H, o.man), o.body), W = weigh(H, p), S = solidBody(p.pos.slice(0, BODY * 3), idx), j = p.j, flat = j.ankle[1] - 0.22, shift = j.head.map((v, i) => v - plain.head[i]), P = [SIT[o.sit], UP[o.up]], own = P.map((_, k) => curl(H, p, { R: HOLD[k ? 'open' : 'loose'], L: HOLD[k ? 'open' : 'loose'] }));
  const palms = [], M = P.map((c) => { p.rig.solve(c, { flat }); palms.push(p.rig.hand[0].toArray()); return matrices(p.rig); }), body = M.map((m, k) => skin(own[k], W, m)), near = body.map((x) => normals(x, idx)), out = [];
  const add = (name, rest, tri, look, at, pos, nor, afar = tri) => { // afar: what the farther levels are made from. Keeps only the points that are used
    const n = rest.length / 3, [a, b, c] = COUNT[name], l0 = thin(pos[0], tri, a), l1 = b ? thin(pos[0], afar === tri ? l0 : afar, b) : [], l2 = c ? thin(pos[0], l1, c) : [], id = new Int32Array(n).fill(-1), used = []; for (const v of [...l0, ...l1]) if (id[v] < 0) { id[v] = used.length; used.push(v); }
    const take = (s) => Float32Array.from({ length: used.length * 3 }, (_, i) => s[used[(i / 3) | 0] * 3 + (i % 3)]); out.push({ name, n: used.length, pos: pos.map(take), nor: nor.map(take), at: take(at), look: used.map((v) => (typeof look === 'number' ? look : look[v])), lod: [l0, l1, l2].map((l) => l.map((v) => id[v])) });
  };
  // Skin: head and neck, arms below the sleeves, legs below shorts.
  const Q = p.pos, X = (v) => abs(Q[v * 3]), Y = (v) => Q[v * 3 + 1], Z = (v) => Q[v * 3 + 2], A = j.shoulder, al = hypot(...j.elbow.map((v, i) => v - A[i])), dir = j.elbow.map((v, i) => (v - A[i]) / al), along = (v) => (X(v) - A[0]) * dir[0] + (Y(v) - A[1]) * dir[1] + (Z(v) - A[2]) * dir[2], hole = (u, v) => (u < 0.16 && v > 0.54 && v < 0.64) || (u > 0.75 && v < 0.14);
  const tris = (test, whole) => H.groups.body.flatMap((f) => { const F = H.faces[f]; if (!F.every(([v]) => test(v)) || (!whole && F.some(([v, t]) => hole(H.uv[t * 2], H.uv[t * 2 + 1]) && !(H.uv[t * 2] > 0.7 && Z(v) > 0.44)))) return []; const c = F.map((q) => q[0]); return c.length === 4 ? [c[0], c[1], c[2], c[0], c[2], c[3]] : c; });
  const headed = (q) => Float32Array.from(q, (v, i) => v - shift[i % 3]), bare = p.pos.slice(0, BODY * 3), HX = headed(bare);
  // Skin just inside the clothes is drawn in a little, so it can't show through them.
  const collar = (v) => Y(v) - (j.neck[1] + 0.085 - (Z(v) - j.neck[2] + 0.2) * 0.5), tuck = (f) => body.map((x, k) => { const y = x.slice(); for (let v = 0; v < BODY; v++) { const d = 0.07 * f(v); if (d) for (let c = 0; c < 3; c++) y[v * 3 + c] -= near[k][v * 3 + c] * d; } return y; });
  const hairy = (v) => { const y = HX[v * 3 + 1], l = line(HX[v * 3], HX[v * 3 + 2]); return X(v) < 0.5 && y > 5.1 ? step(l + 0.01, l + 0.09, y) : 0; }; // under the hair, too
  add('head', bare, tris((v) => X(v) < 0.4 && Y(v) > 4 && collar(v) > -0.17), o.man > 0.5 ? LOOK.man : LOOK.woman, HX, tuck((v) => max(step(-0.01, -0.1, collar(v)), 0.75 * hairy(v))), near, tris((v) => X(v) < 0.4 && Y(v) > 4 && collar(v) > -0.08, true));
  const armed = (v) => { let w = 0; for (let k = 0; k < 4; k++) if (/^(delt|arm|upper|elbow|fore|turn|wrist|hand)/.test(BONES[W.index[v * 4 + k]])) w += W.weight[v * 4 + k]; return w > 0.5; };
  add('arms', bare, tris((v) => armed(v) && along(v) > al * 0.42), LOOK.skin, bare, tuck((v) => step(0.6, 0.5, along(v) / al)), near); if (o.shorts) add('calves', bare, tris((v) => Y(v) < j.knee[1] - 0.3 && Y(v) > j.ankle[1] - 0.1 && X(v) < 1), LOOK.skin, bare, tuck((v) => step(j.knee[1] - 0.48, j.knee[1] - 0.36, Y(v))), near);
  const rigid = (name, g, look, at, bones) => { const n = g.pos.length / 3, w = { index: new Uint8Array(n * 4), weight: new Float32Array(n * 4) }; for (let i = 0; i < n; i++) bones(i).forEach(([b, s], k) => { w.index[i * 4 + k] = b; w.weight[i * 4 + k] = s; }); const rest = Float32Array.from(g.pos), nor = g.nor ? Float32Array.from(g.nor) : normals(rest, g.idx); add(name, rest, [...g.idx], look, at, M.map((m) => skin(rest, w, m)), M.map((m) => skin(nor, w, m, undefined, true)), g.afar); };
  const eyes = { pos: [], idx: [] }, spots = []; for (const g of ['helper-l-eye', 'helper-r-eye']) { const id = new Map(), c = [0, 0, 0]; for (const f of H.groups[g]) { const q = H.faces[f].map(([v]) => { if (!id.has(v)) { id.set(v, eyes.pos.length / 3); eyes.pos.push(p.pos[v * 3], p.pos[v * 3 + 1], p.pos[v * 3 + 2]); } return id.get(v); }); eyes.idx.push(q[0], q[1], q[2]); if (q.length === 4) eyes.idx.push(q[0], q[2], q[3]); } for (const v of id.keys()) for (let k = 0; k < 3; k++) c[k] += (p.pos[v * 3 + k] - shift[k]) / id.size; spots.push(c); }
  const onHead = () => [[B.head, 1]]; rigid('eyes', eyes, LOOK.eye, headed(eyes.pos), onHead);
  const head = solidBody(HX, idx), lift = (g) => ({ ...g, pos: g.pos.map((v, i) => v + shift[i % 3]) }), h = hair(head, o.hair), whole = hats(head).cap, cap = { ...whole, idx: sturdy(whole, (q) => q !== GEAR.pad) }; rigid('hair', lift(h), LOOK.hair, Float32Array.from(h.pos), onHead);
  rigid('cap', lift(cap), cap.part.map((q) => (q === GEAR.crown ? LOOK.crown : LOOK.bill)), Float32Array.from(cap.pos), onHead);
  const s = shoe(S, j), n = s.part.length, keep = sturdy(s, (q) => q !== GEAR.steel && q !== GEAR.pad), uppers = keep.filter((_, i) => s.part[keep[i - (i % 3)]] === GEAR.upper), pair = (l) => [...l, ...l.map((_, i) => l[i - (i % 3) + [0, 2, 1][i % 3]] + n)], both = { pos: [...s.pos, ...s.pos.map((v, i) => (i % 3 ? v : -v))], idx: pair(keep), afar: pair(uppers) }; // no soles from afar
  rigid('shoes', both, [...s.part, ...s.part].map((q) => (q === GEAR.upper ? LOOK.shoe : LOOK.sole)), Float32Array.from(both.pos), (i) => { const e = i < n ? 'L' : 'R', k = step(j.ball[2] - 0.07, j.ball[2] + 0.09, both.pos[i * 3 + 2]); return [[B['foot' + e], 1 - k], [B['toe' + e], k]]; });
  if (o.cup) { const N = 10, ring = [[0, 0.1], [-0.2, 0.1], [0.2, 0.135], [0.2, 0.12], [0.2, 0]], q = [], t = []; ring[0] = [-0.2, 0]; for (const [y, r] of ring) for (let i = 0; i < N; i++) q.push(Math.sin((i / N) * 6.2832) * r, y, Math.cos((i / N) * 6.2832) * r); for (let k = 0; k < ring.length - 1; k++) for (let i = 0; i < N; i++) { const a = k * N + i, b = k * N + ((i + 1) % N); t.push(a, b, b + N, a, b + N, a + N); } const g = Float32Array.from(q), at = palms.map((c) => g.map((v, i) => v + c[i % 3] + [0.03, 0.06, 0.1][i % 3])), n = normals(g, t); add('cup', g, t, LOOK.cup, g, at, [n, n]); }
  // Clothes, draped in both poses.
  const trees = [new Tree(body[0], idx), block(-0.86, SEAT - 0.14, -0.95, 0.86, SEAT - 0.02, 0.3), block(-0.86, SEAT, -1.12, 0.86, SEAT + 1.45, -1.0)];
  for (const [name, kind, g, look] of [['legs', 'pants', pants(S, j, o.shorts), LOOK.legs], ['shirt', 'shirt', tee(S, j), LOOK.shirt]]) { const w = bind(g.pos, g.idx, S, W), x = P.map((c, k) => drape(p, own[k], idx, W, g, w, kind, { c, o: {} }, { high: o.shorts, loose: kind === 'shirt', run: { time: 1.9 } }).x); trees.push(new Tree(x[0], g.idx)); add(name, Float32Array.from(g.pos), g.idx, look, Float32Array.from(g.pos), x, x.map((q) => normals(q, g.idx))); }
  for (const g of out) g.shade = sky(g.pos[0], g.nor[0], trees, 1.6).map((v) => (/head|eyes/.test(g.name) ? 0.5 + 0.5 * v : v)); // no dark pits around the eyes
  return { size: o.size, eye: spots[0].map((v) => +v.toFixed(4)), parts: out };
}
