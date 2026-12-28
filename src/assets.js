// Loads assets/players.bin: bodies, faces and uniforms made by tools/build.mjs.
const KIND = { f4: Float32Array, u4: Uint32Array, u2: Uint16Array, i2: Int16Array, u1: Uint8Array, i1: Int8Array };
export let kit = null; // everything in the file, once it has loaded
let raw = null;
const steps = new Map(); // number lists stored as steps from an earlier number
export function nums([t, o, n]) {
  if (t[0] !== 'd') return new KIND[t](raw.buffer, raw.byteOffset + o, n); let a = steps.get(o); if (a) return a; const b = raw.subarray(o, o + n * 2), s = +t[1]; a = new Uint16Array(n); for (let i = 0; i < n; i++) { const z = b[i] | (b[n + i] << 8); a[i] = (i >= s ? a[i - s] : 0) + ((z >> 1) ^ -(z & 1)); } steps.set(o, a); return a;
}
export function points(p) { const a = nums(p.a), out = new Float32Array(a.length); for (let i = 0; i < a.length; i++) out[i] = p.lo[i % 3] + a[i] * p.step[i % 3]; return out; }
export const deltas = (d) => { const a = nums(d.a), k = d.s / 127, out = new Float32Array(a.length); for (let i = 0; i < a.length; i++) out[i] = a[i] * k; return out; };

// Folds are stored as the difference from what the neighbors suggest.
export function earlier(n, idx) { const out = Array.from({ length: n }, () => []); for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) { const a = idx[t + k], b = idx[t + (k + 1) % 3]; if (b < a) { if (!out[a].includes(b)) out[a].push(b); } else if (!out[b].includes(a)) out[b].push(a); } return out; }
export function guess(v, near) { let s = 0; for (const i of near) s += v[i]; return near.length ? Math.round(s / near.length) : 128; }
export function unfold(d) { // -> seven bytes for each point and pose: move x y z, sky, facing x y z
  const n = d.n, src = nums(d.folds), near = earlier(n, nums(d.lod[0])), out = new Uint8Array(src.length); for (let o = 0; o < src.length; o += n) { const v = out.subarray(o, o + n); for (let i = 0; i < n; i++) v[i] = src[o + i] + guess(v, near[i]); } return out;
}

export async function load(progress = () => {}) {
  if (kit) return kit;
  const r = await fetch(new URL('../assets/players.bin', import.meta.url)); if (!r.ok) throw new Error('assets/players.bin: ' + r.status);
  const total = +r.headers.get('content-length') || 6.1e6, rd = r.body.getReader(), parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; progress(Math.min(1, got / total) * 0.9); }
  const z = new Blob(parts), first = new Uint8Array(await z.slice(0, 2).arrayBuffer()), packed = first[0] === 0x1f && first[1] === 0x8b; // some servers unpack it on the way
  const all = new Uint8Array(await (packed ? new Response(z.stream().pipeThrough(new DecompressionStream('gzip'))) : z).arrayBuffer()), n = new DataView(all.buffer).getUint32(0, true);
  raw = all.subarray(4 + n); kit = JSON.parse(new TextDecoder().decode(all.subarray(4, 4 + n))); progress(0.95); return kit;
}
