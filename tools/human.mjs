// Makes people from MakeHuman's public-domain (CC0) body data: a sculpted base
// mesh, hundreds of small shape files that bend it, and a skeleton that follows.
// Source units are decimeters, +y up, +z forward, +x the person's left.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const read = (f) => fs.readFileSync(f);
const json = (f) => JSON.parse(read(f).toString('utf8'));

export class Human {
  constructor(dir) {
    this.dir = dir; this.targets = new Map(); this.groups = {};
    const V = [], T = [], F = []; let g = '';
    for (const line of read(path.join(dir, '3dobjs/base.obj')).toString('utf8').split(/\r?\n/)) {
      const p = line.split(' ');
      if (p[0] === 'v') V.push(+p[1], +p[2], +p[3]);
      else if (p[0] === 'vt') T.push(+p[1], +p[2]);
      else if (p[0] === 'g') g = p[1];
      else if (p[0] === 'f') { // corners as vertex, uv
        const c = p.slice(1).filter(Boolean).map((q) => q.split('/').map((n) => +n - 1)); F.push(c); (this.groups[g] ??= []).push(F.length - 1);
      }
    }
    this.base = Float64Array.from(V); this.uv = Float32Array.from(T); this.faces = F; this.count = V.length / 3;
    this.rig = json(path.join(dir, 'rigs/standard/rig.game_engine.json')); this.rig = this.rig.bones || this.rig;
    this.weights = json(path.join(dir, 'rigs/standard/weights.game_engine.json')).weights;
    this.cubes = {}; for (const n in this.groups) if (n.startsWith('joint-')) this.cubes[n] = [...new Set(this.groups[n].flatMap((f) => F[f].map((c) => c[0])))];
  }
  target(name) { // [index, dx, dy, dz, ...]
    if (!this.targets.has(name)) {
      const t = zlib.gunzipSync(read(path.join(this.dir, 'targets', name + '.target.gz'))).toString('latin1'), idx = [], d = [];
      for (const line of t.split(/\r?\n/)) { if (!line || line[0] === '#') continue; const p = line.trim().split(/\s+/); if (p.length < 4) continue; idx.push(+p[0]); d.push(+p[1], +p[2], +p[3]); }
      this.targets.set(name, { idx: Int32Array.from(idx), d: Float64Array.from(d) });
    }
    return this.targets.get(name);
  }
  // o: { race: { caucasian, asian, african }, age, muscle, weight, height, ideal, details: { 'nose/nose-hump-incr': 0.4 } }, sliders 0..1 with 0.5 the average
  shape(o) {
    const P = this.base.slice(), add = (name, k) => { if (Math.abs(k) < 1e-4) return; const t = this.target(name); for (let i = 0; i < t.idx.length; i++) for (let j = 0; j < 3; j++) P[t.idx[i] * 3 + j] += t.d[i * 3 + j] * k; };
    const tri = (v, lo, mid, hi) => ({ [lo]: Math.max(0, 1 - 2 * v), [mid]: 1 - Math.abs(2 * v - 1), [hi]: Math.max(0, 2 * v - 1) });
    const old = Math.max(0, (o.age ?? 0.5) * 2 - 1), ages = { young: 1 - old, old }, M = tri(o.muscle ?? 0.5, 'minmuscle', 'averagemuscle', 'maxmuscle'), W = tri(o.weight ?? 0.5, 'minweight', 'averageweight', 'maxweight');
    const H = tri(o.height ?? 0.5, 'minheight', '', 'maxheight'), I = tri(o.ideal ?? 0.5, 'uncommonproportions', '', 'idealproportions'), race = o.race || { caucasian: 1 }, sum = Object.values(race).reduce((a, b) => a + b, 0);
    for (const a in ages) if (ages[a]) {
      for (const r in race) add(`macrodetails/${r}-male-${a}`, (race[r] / sum) * ages[a]);
      for (const m in M) for (const w in W) {
        const k = ages[a] * M[m] * W[w]; if (!k) continue; add(`macrodetails/universal-male-${a}-${m}-${w}`, k);
        for (const h in H) if (h && H[h]) add(`macrodetails/height/male-${a}-${m}-${w}-${h}`, k * H[h]);
        for (const i in I) if (i && I[i]) add(`macrodetails/proportions/male-${a}-${m}-${w}-${i}`, k * I[i]);
      }
    }
    for (const n in o.details || {}) for (const f of n.includes('{s}') ? [n.replace('{s}', 'l'), n.replace('{s}', 'r')] : n.includes('{side}') ? [n.replace('{side}', 'left'), n.replace('{side}', 'right')] : [n]) add(f, o.details[n]);
    return P;
  }
  joints(P) { // where each bone starts and ends on this shape
    const mean = (list) => { const c = [0, 0, 0]; for (const i of list) for (let j = 0; j < 3; j++) c[j] += P[i * 3 + j] / list.length; return c; };
    const at = (e) => (e.strategy === 'CUBE' ? mean(this.cubes[e.cube_name]) : e.strategy === 'VERTEX' ? mean([e.vertex_index]) : mean(e.vertex_indices));
    const out = {}; for (const b in this.rig) out[b] = { head: at(this.rig[b].head), tail: at(this.rig[b].tail), parent: this.rig[b].parent };
    return out;
  }
  verts(...groups) { return [...new Set(groups.flatMap((g) => this.groups[g].flatMap((f) => this.faces[f].map((c) => c[0]))))].sort((a, b) => a - b); }
}
