// A small sculpting kit. A shape is a function that returns the distance from
// a point to its surface (negative inside). Shapes blend into each other like
// clay, then sculpt() turns the result into triangles. No graphics library.

export const smooth = (a, b, v) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
export const mix = (a, b, k) => a + (b - a) * k;

// Union and intersection with a soft seam of width k.
export const join = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const cut = (a, b, k) => -join(-a, -b, k);

export function egg(x, y, z, cx, cy, cz, rx, ry, rz) {
  const px = (x - cx) / rx, py = (y - cy) / ry, pz = (z - cz) / rz, a = Math.sqrt(px * px + py * py + pz * pz);
  if (a < 1e-4) return -Math.min(rx, ry, rz);
  const qx = px / rx, qy = py / ry, qz = pz / rz;
  return (a * (a - 1)) / Math.sqrt(qx * qx + qy * qy + qz * qz);
}
// A tapered rod from a to b.
export function rod(x, y, z, ax, ay, az, bx, by, bz, ra, rb) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, px = x - ax, py = y - ay, pz = z - az;
  const t = Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz)));
  return Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - (ra + (rb - ra) * t);
}
export function block(x, y, z, cx, cy, cz, hx, hy, hz, r) {
  const qx = Math.abs(x - cx) - hx + r, qy = Math.abs(y - cy) - hy + r, qz = Math.abs(z - cz) - hz + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
}

// Turns a shape into a mesh: one point per grid cell the surface passes
// through, pulled onto the surface ("surface nets").
// box: [x0, y0, z0, x1, y1, z1]. Returns flat pos, nor and ao arrays and idx.
export function sculpt(f, box, h, near = f) {
  const nx = Math.ceil((box[3] - box[0]) / h) + 1, ny = Math.ceil((box[4] - box[1]) / h) + 1, nz = Math.ceil((box[5] - box[2]) / h) + 1;
  // Center the grid so symmetric shapes give symmetric meshes.
  const x0 = (box[0] + box[3] - (nx - 1) * h) / 2, y0 = box[1], z0 = (box[2] + box[5] - (nz - 1) * h) / 2;
  const v = new Float32Array(nx * ny * nz), at = (i, j, k) => i + nx * (j + ny * k), B = 4, far = h * B * 1.9;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const m = f(x0 + (i + 1.5) * h, y0 + (j + 1.5) * h, z0 + (k + 1.5) * h), skip = Math.abs(m) > far; // nothing in this block
    for (let c = k; c < Math.min(nz, k + B); c++) for (let b = j; b < Math.min(ny, j + B); b++) for (let a = i; a < Math.min(nx, i + B); a++) v[at(a, b, c)] = skip ? m : f(x0 + a * h, y0 + b * h, z0 + c * h);
  }
  const pos = [], nor = [], ao = [], idx = [], id = new Int32Array(v.length).fill(-1), e = h * 0.08;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let n = 0, sx = 0, sy = 0, sz = 0;
    for (let c = 0; c < 8; c++) for (let b = 0; b < 3; b++) { // the 12 edges of the cell
      const o = 1 << b; if (c & o) continue;
      const ax = c & 1, ay = (c >> 1) & 1, az = c >> 2, p = v[at(i + ax, j + ay, k + az)], q = v[at(i + ax + (b === 0), j + ay + (b === 1), k + az + (b === 2))];
      if (p < 0 === q < 0) continue;
      const t = p / (p - q); sx += ax + (b === 0 ? t : 0); sy += ay + (b === 1 ? t : 0); sz += az + (b === 2 ? t : 0); n++;
    }
    if (!n) continue;
    let x = x0 + (i + sx / n) * h, y = y0 + (j + sy / n) * h, z = z0 + (k + sz / n) * h, gx = 0, gy = 1, gz = 0;
    for (let s = 0; s < 3; s++) {
      const d = f(x, y, z); gx = f(x + e, y, z) - f(x - e, y, z); gy = f(x, y + e, z) - f(x, y - e, z); gz = f(x, y, z + e) - f(x, y, z - e);
      const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
      if (s === 2) break; const m = Math.max(-h * 0.5, Math.min(h * 0.5, d)); x -= gx * m; y -= gy * m; z -= gz * m;
    }
    id[at(i, j, k)] = pos.length / 3; pos.push(x, y, z); nor.push(gx, gy, gz);
    let open = 0; for (const [r, w] of [[0.05, 0.3], [0.13, 0.4], [0.3, 0.3]]) open += w * Math.max(0, Math.min(1, near(x + gx * r, y + gy * r, z + gz * r) / r)); // how much sky this point sees
    ao.push(open);
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const p = v[at(i, j, k)] < 0;
    if (p !== v[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !p);
    if (p !== v[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !p);
    if (p !== v[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !p);
  }
  return { pos, nor, ao, idx };
}
