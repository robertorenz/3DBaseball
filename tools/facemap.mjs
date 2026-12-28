// Paints masks onto the head's skin map: where brows, lips, beard and scalp hair
// are, where skin is redder, and the dark line of the lashes. Every face shares
// the map, so the paint moves with each face's own shape.
// Places are measured on the plain head, in feet (see the numbers below).
export const MAP = { u: 0.635, v: 0.14, w: 0.365, h: 0.685, W: 512, H: 1024 }; // the part of the skin map that holds the head
const step = (a, b, v) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); }, hump = (d, s) => Math.exp(-(d * d) / (2 * s * s)), mix = (a, b, k) => a + (b - a) * k;
const curve = (pts) => (x) => { if (x <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [a, b] = pts[i - 1], [c, d] = pts[i], k = (x - a) / (c - a); return mix(b, d, k * k * (3 - 2 * k) * 0.5 + k * 0.5); } return pts.at(-1)[1]; };
let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// Brows, hair by hair, seen from the front.
const BX = 0.2, BY0 = 5.44, S = 0.0005, BW = Math.round(BX / S), BH = Math.round(0.11 / S), brow = new Float32Array(BW * BH);
const mid = curve([[0.022, 5.478], [0.06, 5.485], [0.105, 5.493], [0.14, 5.488], [0.18, 5.464]]), half = curve([[0.02, 0.006], [0.034, 0.0148], [0.07, 0.0162], [0.11, 0.0138], [0.15, 0.009], [0.182, 0.003]]);
for (let n = 0; n < 640; n++) {
  const s = rnd() ** 0.92, x0 = 0.022 + s * 0.156, t = (rnd() * 2 - 1) * 0.92, y0 = mid(x0) + t * half(x0) - 0.002, up = mix(1.25, -0.28, step(0, 0.8, s)) - t * 0.5, a = up + (rnd() - 0.5) * 0.35, len = mix(0.014, 0.02, rnd()), ink = 0.35 + rnd() * 0.65;
  for (let k = 0; k < 44; k++) { const q = k / 43, x = x0 + Math.cos(a - q * 0.35) * len * q, y = y0 + Math.sin(a - q * 0.35) * len * q, i = Math.round(x / S), j = Math.round((y - BY0) / S); if (i < 1 || j < 1 || i > BW - 2 || j > BH - 2) continue; const v = ink * (1 - q * 0.7); brow[j * BW + i] = Math.min(1, brow[j * BW + i] + v); brow[j * BW + i + 1] = Math.min(1, brow[j * BW + i + 1] + v * 0.5); }
}
const browAt = (x, y) => { x = Math.abs(x); let s = 0, n = 0; const i = Math.round(x / S), j = Math.round((y - BY0) / S); for (let b = -2; b < 3; b++) for (let a = -2; a < 3; a++) { const p = i + a, q = j + b; n++; if (p >= 0 && q >= 0 && p < BW && q < BH) s += brow[q * BW + p]; } const t = Math.abs(y - mid(x) + 0.002) / (half(x) * 1.05), bed = step(1, 0.25, t) * step(0.018, 0.04, x) * step(0.186, 0.13, x); return Math.min(1, (s / n) * 1.25 + bed * 0.34); };

const lipTop = curve([[0, 5.2385], [0.014, 5.2435], [0.03, 5.239], [0.055, 5.228], [0.077, 5.2155]]), lipLow = curve([[0, 5.171], [0.022, 5.1725], [0.045, 5.182], [0.064, 5.197], [0.077, 5.2125]]);
const cheek = curve([[0, 5.283], [0.2, 5.283], [0.32, 5.262], [0.5, 5.272], [0.75, 5.312], [0.95, 5.36], [1.05, 5.44], [1.2, 5.5]]), jaw = curve([[0, 5.058], [0.4, 5.06], [0.8, 5.09], [1.1, 5.14], [1.3, 5.22]]);
const hairline = curve([[0, 5.66], [0.25, 5.662], [0.5, 5.652], [0.72, 5.605], [0.9, 5.56], [1.0, 5.5], [1.06, 5.4], [1.2, 5.385], [1.3, 5.44], [1.55, 5.47], [1.8, 5.4], [2.1, 5.27], [2.5, 5.19], [3.15, 5.165]]);

export function paintFace(x, y, z) { // -> eight masks 0..1
  const m = Math.abs(x), a = Math.atan2(m, z - 0.16), front = step(0.28, 0.36, z), ear = m > 0.226 && y > 5.275 && y < 5.478 && z < 0.262 && z > 0.07;
  const inLips = Math.min(lipTop(m) - y, y - lipLow(m)), lips = m < 0.08 && front ? step(-0.0035, 0.003, inLips) * step(0.081, 0.074, m) : 0;
  const under = step(-0.03, 0.02, y - jaw(a)), below = step(0.028, -0.036, y - cheek(a)), back = step(1.24, 1.14, a), beard = ear ? 0 : under * below * back * (1 - lips);
  const stache = front * step(0.11, 0.07, m) * step(5.292, 5.272, y + m * 0.12) * step(5.2, 5.225, y) * (1 - lips), chin = front * Math.max(step(0.1, 0.066, m) * step(5.205, 5.165, y), step(0.114, 0.09, m) * step(0.066, 0.084, m) * step(5.29, 5.25, y) * 0.9) * step(5.045, 5.075, y) * (1 - lips), goat = Math.max(stache, chin);
  const hair = ear ? 0 : step(-0.012, 0.03, y - hairline(a)) * (a > 1.03 && a < 1.24 ? 1 : 1), bare = beard * (m < 0.066 && y > 5.155 && y < 5.178 && m > 0.02 ? 0.7 : 1); // thinner beside the soul patch
  const ex = m - 0.102, ey = y - 5.4365, lid = ey > 0 ? 0.0135 : 0.0125, r = Math.hypot(ex / 0.047, ey / lid), rim = (r - 1) * lid, lash = front * (z > 0.4 ? 1 : 0) * (ey > -0.002 ? step(0.0062, 0.0015, Math.abs(rim - 0.001)) : 0.4 * step(0.005, 0.001, Math.abs(rim - 0.001))), socket = front * hump(ex, 0.045) * hump(ey - 0.004, 0.022) * (1 - step(0, 0.002, -rim));
  const red = Math.min(1, 0.95 * hump(m - 0, 0.034) * hump(y - 5.316, 0.03) * step(0.44, 0.5, z) + 0.75 * hump(m - 0.128, 0.042) * hump(y - 5.345, 0.042) * front + (ear ? 0.75 : 0) + 0.4 * hump(m, 0.05) * hump(y - 5.115, 0.03) * front + 0.35 * socket);
  return [front * browAt(x, y), lips, bare, hair, red, Math.max(lash, 0.0), stache, goat];
}
// corners: [reference position, uv] for each triangle of the skin
export function paintMap(pos, uv, idx) {
  const { W, H } = MAP, A = new Uint8Array(W * H * 4), B = new Uint8Array(W * H * 4), done = new Uint8Array(W * H);
  for (let t = 0; t < idx.length; t += 3) {
    const c = [idx[t], idx[t + 1], idx[t + 2]], X = c.map((i) => ((uv[i * 2] - MAP.u) / MAP.w) * W - 0.5), Y = c.map((i) => ((uv[i * 2 + 1] - MAP.v) / MAP.h) * H - 0.5), det = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]); if (Math.abs(det) < 1e-9 || Math.max(...X) < 0 || Math.min(...X) > W || Math.max(...Y) < 0 || Math.min(...Y) > H) continue;
    for (let y = Math.max(0, Math.floor(Math.min(...Y)) - 1); y <= Math.min(H - 1, Math.ceil(Math.max(...Y)) + 1); y++) for (let x = Math.max(0, Math.floor(Math.min(...X)) - 1); x <= Math.min(W - 1, Math.ceil(Math.max(...X)) + 1); x++) {
      let v = ((x - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (y - Y[0])) / det, w = ((X[1] - X[0]) * (y - Y[0]) - (x - X[0]) * (Y[1] - Y[0])) / det, u = 1 - v - w; const inside = Math.min(u, v, w); if (inside < -0.6) continue; const k = y * W + x; if (done[k] === 2 || (done[k] === 1 && inside < 0)) continue; done[k] = inside >= 0 ? 2 : 1;
      const p = [0, 1, 2].map((n) => pos[c[0] * 3 + n] * u + pos[c[1] * 3 + n] * v + pos[c[2] * 3 + n] * w), q = paintFace(...p); for (let n = 0; n < 4; n++) { A[k * 4 + n] = Math.round(Math.min(1, q[n]) * 255); B[k * 4 + n] = Math.round(Math.min(1, q[n + 4]) * 255); }
    }
  }
  return [A, B];
}
