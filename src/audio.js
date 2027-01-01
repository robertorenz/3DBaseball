// All sound is synthesized, so there are no audio files to load.
let ctx, master, crowd, crowdGain, level = 0.05, muted = false, noiseBuf;

export function unlock() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return; }
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); let b = 0;
  for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = b * 0.94 + w * 0.06; d[i] = b * 3 + w * 0.12; }
  crowd = ctx.createBufferSource(); crowd.buffer = noiseBuf; crowd.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 620; f.Q.value = 0.5;
  crowdGain = ctx.createGain(); crowdGain.gain.value = level; crowd.connect(f).connect(crowdGain).connect(master); crowd.start();
}
export function mute(on) { muted = on; if (master) master.gain.setTargetAtTime(on ? 0 : 0.8, ctx.currentTime, 0.05); }
export function hush(on) { if (ctx) on ? ctx.suspend() : ctx.resume(); }

function burst({ f = 1500, q = 1, t = 0.08, g = 0.6, type = 'bandpass', delay = 0 }) {
  if (!ctx) return; const n = ctx.currentTime + delay, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), a = ctx.createGain();
  s.buffer = noiseBuf; b.type = type; b.frequency.value = f; b.Q.value = q;
  a.gain.setValueAtTime(g, n); a.gain.exponentialRampToValueAtTime(0.001, n + t);
  s.connect(b).connect(a).connect(master); s.start(n, Math.random() * 2, t + 0.02);
}
function tone(freq, t, g, { type = 'sine', delay = 0, slide = 1 } = {}) {
  if (!ctx) return; const n = ctx.currentTime + delay, o = ctx.createOscillator(), a = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, n); if (slide !== 1) o.frequency.exponentialRampToValueAtTime(freq * slide, n + t);
  a.gain.setValueAtTime(0.0001, n); a.gain.exponentialRampToValueAtTime(g, n + 0.006); a.gain.exponentialRampToValueAtTime(0.001, n + t);
  o.connect(a).connect(master); o.start(n); o.stop(n + t + 0.02);
}
export const sfx = {
  // The crack of the bat. q: how cleanly it was hit (0..1); ev: mph off the bat.
  // Harder hits add weight underneath and come back off the far stands.
  bat(q = 0.6, ev = 85) {
    const h = Math.min(1, Math.max(0, (ev - 65) / 45));
    burst({ f: 5200, q: 0.7, t: 0.018, g: 0.9 + h * 0.9 }); // the click of first touch
    burst({ f: 1900 + q * 900, q: 1.6, t: 0.07 + q * 0.05, g: 1.1 + q }); tone(880 + q * 260, 0.09, 0.4 + q * 0.3, { type: 'triangle', slide: 0.6 });
    tone(190 - h * 75, 0.08 + h * 0.09, 0.35 + h * 0.65, { slide: 0.55 });
    if (h > 0.5) for (const [delay, g] of [[0.13, 0.3], [0.24, 0.14]]) burst({ f: 1300, q: 1.1, t: 0.09, g: g * h, delay });
  },
  firework() { burst({ f: 120, q: 0.7, t: 0.55, g: 1.5, type: 'lowpass' }); burst({ f: 2600, q: 0.6, t: 0.5, g: 0.09, delay: 0.12 }); },
  tick() { burst({ f: 3200, q: 3, t: 0.04, g: 0.8 }); },
  glove() { burst({ f: 420, q: 0.9, t: 0.11, g: 2.2, type: 'lowpass' }); burst({ f: 1500, q: 1, t: 0.035, g: 0.7 }); },
  swish() { burst({ f: 900, q: 0.8, t: 0.16, g: 0.35 }); },
  bounce() { burst({ f: 260, q: 0.8, t: 0.07, g: 0.7, type: 'lowpass' }); },
  wall() { burst({ f: 180, q: 0.8, t: 0.22, g: 2, type: 'lowpass' }); },
  click() { tone(620, 0.05, 0.12, { type: 'triangle' }); },
  // Crowd swells to size (0..1) and settles back.
  cheer(size = 0.5, hold = 1) {
    if (!ctx) return; const n = ctx.currentTime, g = crowdGain.gain; g.cancelScheduledValues(n); g.setTargetAtTime(level + size * 0.55, n, 0.12); g.setTargetAtTime(level, n + hold, 0.9 + size);
    for (let i = 0; i < size * 7; i++) tone(1300 + Math.random() * 900, 0.35, 0.015 + size * 0.02, { delay: 0.1 + Math.random() * hold, slide: 1.35 });
  },
  groan() { if (!ctx) return; const n = ctx.currentTime, g = crowdGain.gain; g.cancelScheduledValues(n); g.setTargetAtTime(level + 0.14, n, 0.15); g.setTargetAtTime(level, n + 0.6, 0.7); },
  // A short ballpark organ call.
  organ(kind = 0) {
    const N = { c: 523.25, e: 659.25, g: 783.99, C: 1046.5, a: 880, f: 698.46 };
    const s = [[['g', 0], ['C', .16], ['g', .32], ['C', .48], ['e', .64], ['g', .8], ['C', 1.05]], [['c', 0], ['e', .14], ['g', .28], ['C', .42], ['g', .7], ['C', .84]]][kind % 2];
    for (const [k, d] of s) for (const m of [1, 0.5, 2]) tone(N[k] * m, 0.26, m === 1 ? 0.09 : 0.045, { type: 'triangle', delay: d });
  },
};
