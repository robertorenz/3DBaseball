// Reads motion capture (BVH) and gives each joint's place and turn in every frame.
import fs from 'node:fs';
const D = Math.PI / 180;
export const mul = (a, b) => { const o = Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]; return o; };
const rot = (ax, d) => { const c = Math.cos(d * D), s = Math.sin(d * D); return ax === 'X' ? [1, 0, 0, 0, c, -s, 0, s, c] : ax === 'Y' ? [c, 0, s, 0, 1, 0, -s, 0, c] : [c, -s, 0, s, c, 0, 0, 0, 1]; };
export function loadBVH(file) {
  const tok = fs.readFileSync(file, 'latin1').split(/\s+/); let i = 0, ch = 0; const joints = [], stack = [];
  while (tok[i] !== 'MOTION') {
    const t = tok[i++];
    if (t === 'ROOT' || t === 'JOINT') { joints.push({ name: tok[i++], parent: stack.at(-1) ?? -1, chan: [] }); }
    else if (t === 'End') { i++; joints.push({ name: joints.at(-1).name + 'End', parent: stack.at(-1), chan: [] }); }
    else if (t === '{') stack.push(joints.length - 1); else if (t === '}') stack.pop();
    else if (t === 'OFFSET') { joints.at(-1).off = [+tok[i], +tok[i + 1], +tok[i + 2]]; i += 3; }
    else if (t === 'CHANNELS') { const n = +tok[i++]; for (let k = 0; k < n; k++) joints.at(-1).chan.push([tok[i++], ch++]); }
  }
  i += 2; const frames = +tok[i++]; i += 2; const dt = +tok[i++], data = tok.slice(i, i + frames * ch).map(Number);
  const at = (f) => { // joint name -> { p, r }
    const P = [], R = [], o = {};
    joints.forEach((j, n) => {
      let off = j.off, r = [1, 0, 0, 0, 1, 0, 0, 0, 1]; const t = [0, 0, 0]; let moved = false;
      for (const [c, k] of j.chan) { const v = data[f * ch + k]; if (c.endsWith('position')) { t['XYZ'.indexOf(c[0])] = v; moved = true; } else r = mul(r, rot(c[0], v)); }
      if (moved) off = j.parent < 0 ? t : off.map((v, a) => v + 0 * t[a]);
      if (j.parent < 0) { P[n] = off; R[n] = r; } else { const Q = R[j.parent], q = P[j.parent]; P[n] = [0, 1, 2].map((a) => q[a] + Q[a * 3] * off[0] + Q[a * 3 + 1] * off[1] + Q[a * 3 + 2] * off[2]); R[n] = mul(Q, r); }
      o[j.name] = { p: P[n], r: R[n] };
    });
    return o;
  };
  return { joints, frames, dt, at };
}
