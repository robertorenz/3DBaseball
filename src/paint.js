// Small helpers for building colored geometry.
import * as THREE from 'three';
export function paint(geo, color) { // color: css string or (x, y, z) => css string
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, c = new Float32Array(p.count * 3), k = new THREE.Color();
  for (let i = 0; i < p.count; i += 3) {
    const y = (Math.min(p.getY(i), p.getY(i + 1), p.getY(i + 2)) + Math.max(p.getY(i), p.getY(i + 1), p.getY(i + 2))) / 2, // middle of the row: keeps stripes level
      z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3, x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3;
    k.set(typeof color === 'function' ? color(x, y, z) : color);
    for (let j = 0; j < 3; j++) { c[(i + j) * 3] = k.r; c[(i + j) * 3 + 1] = k.g; c[(i + j) * 3 + 2] = k.b; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
export function merge(list) {
  const out = new THREE.BufferGeometry();
  for (const n of ['position', 'normal', 'color']) {
    const a = new Float32Array(list.reduce((s, g) => s + g.attributes[n].array.length, 0)); let o = 0;
    for (const g of list) { a.set(g.attributes[n].array, o); o += g.attributes[n].array.length; }
    out.setAttribute(n, new THREE.BufferAttribute(a, 3));
  }
  return out;
}
// Lettering, drawn once to a canvas and laid onto shirts and caps.
export function lettering(w, h, lines) { // lines: [text, font, center y, size, widest, color, outline, center x]
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  for (const [text, font, y, size, max, color, outline, cx = w / 2] of lines) {
    x.font = font.replace('*', size); const wide = x.measureText(text).width; if (wide > max) x.font = font.replace('*', Math.floor((size * max) / wide)); if (outline) { x.lineWidth = size * 0.06; x.strokeStyle = outline; x.strokeText(text, cx, y, max); }
    x.fillStyle = color; x.fillText(text, cx, y, max);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
