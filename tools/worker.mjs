// Runs one job for tools/build.mjs: cut a garment, drape it in one pose, bake how
// much sky each point of a dressed figure sees, or make a whole person for the stands.
import { parentPort, workerData } from 'node:worker_threads';
import { Human } from './human.mjs';
import { person, weigh, matrices, skin, BODY } from './person.mjs';
import { belt, jersey, pants, solidBody } from './garment.mjs';
import { bind, drape } from './drape.mjs';
import { curl, HOLD } from './hands.mjs';
import { normals } from './mesh.mjs';
import { Tree } from './tree.mjs';
import { recipe } from './builds.mjs';
import { sky } from './sky.mjs';
import * as G from './gear.mjs';
import { fan, FANS } from './crowd.mjs';
const { BONES } = await import('../src/rig.js'), POSE = (await import('../src/moves.js')).foldPoses();

const { data } = workerData, H = new Human(data), idx = H.groups.body.flatMap((f) => { const c = H.faces[f].map((q) => q[0]); return c.length === 4 ? [c[0], c[1], c[2], c[0], c[2], c[3]] : c; }), who = new Map();
function body(name) { if (!who.has(name)) { const p = person(H, recipe(name)); who.set(name, { p, W: weigh(H, p), pos: p.pos.slice(0, BODY * 3) }); } return who.get(name); }
const posed = (b, name) => { const s = POSE[name], h = HOLD[s.o?.bat ? 'bat' : 'loose']; return curl(H, b.p, { R: h, L: h }); };

// Moves draped points back to the rest pose, so the skeleton can carry them again.
function unskin(x, n, W, Mx) {
  const pos = new Float32Array(x.length), nor = new Float32Array(x.length), m = new Float64Array(12);
  for (let i = 0; i < x.length / 3; i++) {
    m.fill(0); for (let k = 0; k < 4; k++) { const w = W.weight[i * 4 + k], b = W.index[i * 4 + k] * 12; if (w) for (let c = 0; c < 12; c++) m[c] += w * Mx[b + c]; } const [a, b, c, , d, e, f, , g, h, j] = m, A = e * j - f * h, B = f * g - d * j, C = d * h - e * g, det = a * A + b * B + c * C, px = x[i * 3] - m[3], py = x[i * 3 + 1] - m[7], pz = x[i * 3 + 2] - m[11];
    const inv = [A, c * h - b * j, b * f - c * e, B, a * j - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((v) => v / det); for (let r = 0; r < 3; r++) pos[i * 3 + r] = inv[r * 3] * px + inv[r * 3 + 1] * py + inv[r * 3 + 2] * pz;
    const v = [n[i * 3], n[i * 3 + 1], n[i * 3 + 2]], q = [0, 1, 2].map((r) => m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2]), l = Math.hypot(...q) || 1; for (let r = 0; r < 3; r++) nor[i * 3 + r] = q[r] / l; // turned back; the game turns it forward the same way
  }
  return { pos, nor };
}
const JOB = {
  fan: ({ i }) => fan(H, idx, body('athletic').p.j, FANS[i]),
  cut({ build, kind }) { const b = body(build), S = solidBody(b.pos, idx), g = kind === 'shirt' ? jersey(S, b.p.j) : kind === 'belt' ? belt(S) : pants(S, b.p.j, kind === 'high'); return { ...g, W: bind(g.pos, g.idx, S, b.W, kind === 'belt' ? { rounds: 0 } : {}) }; },
  drape({ build, kind, pose, piece }) { const b = body(build), r = drape(b.p, posed(b, pose), idx, b.W, piece, piece.W, kind === 'shirt' ? 'shirt' : 'pants', POSE[pose], { high: kind === 'high' }), n = normals(r.x, piece.idx); return { x: r.x, n, ...unskin(r.x, n, piece.W, r.M) }; },
  armor({ build }) { const b = body(build), S = solidBody(b.pos, idx), g = G.crease(G.chest(S, b.p.j)), pos = Float64Array.from(g.pos); return { ...g, shade: sky(pos, g.nor, [new Tree(pos, g.idx), new Tree(b.pos, idx)], 0.8), W: bind(pos, g.idx, S, b.W, {}) }; },
  gear({ what }) { // hats, shoes, gloves and shin guards, once for everybody
    const b = body('athletic'), S = solidBody(b.pos, idx), r = what === 'hats' ? G.hats(S) : what === 'gloves' ? G.gloves(b.p.j) : { [what]: G[what](S, b.p.j) }, out = {}; for (const k in r) { const g = G.crease(r[k]), pos = Float64Array.from(g.pos), T = [new Tree(pos, g.idx)]; if (what !== 'gloves') T.push(new Tree(b.pos, idx)); out[k] = { ...g, shade: sky(pos, g.nor, T, 0.6) }; } return out;
  },
  light({ build, pose, shirt, pants, bare }) { // bare: the clothes before draping, to light the skin too
    const b = body(build), s = POSE[pose]; b.p.rig.solve(s.c, { flat: b.p.j.ankle[1] - 0.22, ...s.o }); const P = skin(posed(b, pose), b.W, matrices(b.p.rig)), arm = (v) => { let w = 0; for (let k = 0; k < 4; k++) if (/^(elbow|fore|turn|wrist|hand)/.test(BONES[b.W.index[v * 4 + k]])) w += b.W.weight[v * 4 + k]; return w > 0.5; }, still = idx.filter((_, i) => !arm(idx[i - (i % 3)])), S = new Tree(shirt.x, shirt.idx), T = new Tree(pants.x, pants.idx), trees = [S, T, new Tree(P, idx)];
    const out = { shirt: sky(shirt.x, shirt.n, trees), pants: sky(pants.x, pants.n, [S, T, new Tree(P, still)]) }; // a hand's shade must not stay on the pants when the hand moves away
    if (bare) { const Q = curl(H, b.p, { R: HOLD.loose, L: HOLD.loose }); out.skin = sky(Q, normals(Q, idx), [new Tree(bare[0].pos, bare[0].idx), new Tree(bare[1].pos, bare[1].idx), new Tree(Q, idx)]); } return out; }, // arms held away from the body
};
parentPort.on('message', ({ id, job, args }) => { try { parentPort.postMessage({ id, out: JOB[job](args) }); } catch (e) { parentPort.postMessage({ id, error: e.stack }); } });
