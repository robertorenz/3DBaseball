// How much open sky each point of a shape sees: 0 deep in a fold, 1 in the open.
const RAYS = Array.from({ length: 72 }, (_, i) => { const r = Math.sqrt((i + 0.5) / 72), a = i * 2.39996; return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)]; }); // cosine-weighted
export function sky(pos, nor, trees, far = 2.4) {
  const out = new Float32Array(pos.length / 3); for (let i = 0; i < out.length; i++) {
    const n = [nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]], t = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], u = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]], l = Math.hypot(...u); for (let k = 0; k < 3; k++) u[k] /= l; const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]], o = [0, 1, 2].map((k) => pos[i * 3 + k] + n[k] * 0.018); let open = 0;
    for (const [a, b, c] of RAYS) { const d = [0, 1, 2].map((k) => u[k] * a + v[k] * b + n[k] * c); let hit = 0; for (const T of trees) { const h = T.hits(...o, ...d, far); if (h && (!hit || h < hit)) hit = h; } open += hit ? Math.min(1, (hit / far) ** 1.2) : 1; } out[i] = open / RAYS.length;
  } return out;
}
