// A ball in play as seen by the fielding side of an online game. The batting
// side's computer runs the real Play and streams it; this shows it a moment
// behind, filling in the movement between updates.
import { Play } from './play.js';
import { sampleAt } from './physics.js';
import { clamp, lerp } from './config.js';

const BALL = ['loose', 'held', 'thrown'], RUN = ['on', 'out', 'scored'], BEHIND = 0.1;
const r2 = (v) => Math.round(v * 100) / 100, r4 = (v) => Math.round(v * 1e4) / 1e4, int = (v) => Math.trunc(+v) || 0;

export const packEvents = (list) => list.map((e) => [e.type, e.f?.pos || 0, e.base || 0, e.how || 0, e.wild ? 1 : 0]);
export function pack(p, events, lineup) {
  const b = p.ball;
  return {
    a: r4(p.t), tt: r4(p.tt), b: [BALL.indexOf(b.state), r2(b.x), r2(b.y), r2(b.z), b.holder?.pos || 0, p.traj === p.tr0 ? 1 : 0, p.bounced ? 1 : 0],
    f: p.fielders.map((f) => [r2(f.x), r2(f.z), r2(f.vx), r2(f.vz), f.role === 'idle' ? 1 : 0]), r: p.runners.map((r) => [r4(r.s), r2(r.v), r.dir || 0, RUN.indexOf(r.state), r.how || 0]),
    c: p.chaser?.pos || 0, to: p.th?.to.pos || 0, o: p.outs, w: p.wantBase, e: events, ...(p.over ? { z: packResult(p.result, lineup) } : {}),
  };
}
const packResult = (R, L) => ({ k: R.kind, b: R.bunt ? 1 : 0, o: R.outs, u: R.runs.map((p) => L.indexOf(p)), s: R.bases.map((p) => L.indexOf(p)), h: R.hit, x: R.errors, c: R.caught ? 1 : 0, t: R.touches, a: R.sac ? 1 : 0, g: R.steals?.map((s) => [L.indexOf(s.player), s.from, s.to, s.out ? 1 : 0]) });
function unpackResult(z, L) {
  const R = { kind: String(z.k), bunt: !!z.b, outs: int(z.o), runs: z.u.map((i) => L[i]).filter(Boolean), bases: [0, 1, 2].map((i) => L[z.s[i]] || null), hit: int(z.h), errors: int(z.x), caught: !!z.c, touches: z.t.map(int) };
  if (z.a) R.sac = true; if (z.g) R.steals = z.g.map(([i, from, to, out]) => ({ player: L[i], from: int(from), to: int(to), out: !!out })).filter((s) => s.player); return R;
}

export class Mirror extends Play {
  constructor(o, snaps, lineup) { super(o); this.snaps = snaps; this.lineup = lineup; this.at = -1; this.events.length = 0; this.wantTill = 0; }
  want(b) { this.wantBase = b; this.wantTill = this.t + 0.7; } // shown at once, then as the other side reports it
  step(dt) {
    const S = this.snaps; if (this.over || !S.length) return; const end = S[S.length - 1].a, lead = end - this.t;
    // Run a touch fast or slow to stay just behind the newest update.
    this.t = lead > 0.6 ? end - BEHIND : Math.min(end, this.t + dt * clamp(1 + (lead - BEHIND) * 2, 0.5, 1.6));
    while (this.at + 1 < S.length && S[this.at + 1].a <= this.t + 1e-6) { const s = S[++this.at]; this.apply(s); for (const [type, pos, base, how, wild] of s.e) this.events.push({ type, f: this.by[pos], base, how, wild: !!wild }); if (s.z) { this.result = unpackResult(s.z, this.lineup); this.over = true; return; } }
    const a = S[this.at], b = S[this.at + 1]; if (a && b) this.apply(a, b, clamp((this.t - a.a) / (b.a - a.a || 1), 0, 1));
  }
  apply(a, b = a, k = 0) {
    const mix = (x, y) => lerp(x, y, k), B = this.ball, [state, , , , holder, first, bounced] = a.b;
    a.f.forEach((f, i) => { const g = b.f[i], o = this.fielders[i]; o.x = mix(f[0], g[0]); o.z = mix(f[1], g[1]); o.vx = f[2]; o.vz = f[3]; o.role = f[4] ? 'idle' : 'busy'; });
    a.r.forEach((r, i) => { const g = b.r[i], o = this.runners[i]; if (!o) return; o.s = mix(r[0], g[0]); o.v = r[1]; o.dir = r[2]; o.state = RUN[r[3]]; o.how = r[4]; });
    this.tt = b.tt >= a.tt ? mix(a.tt, b.tt) : a.tt; B.state = BALL[state]; B.holder = this.by[holder] || null; this.bounced = !!bounced; this.outs = a.o;
    if (state === 0 && first && !this.steal) Object.assign(B, sampleAt(this.tr0, this.tt)); else { B.x = mix(a.b[1], b.b[1]); B.y = mix(a.b[2], b.b[2]); B.z = mix(a.b[3], b.b[3]); }
    this.chaser = this.by[a.c] || this.chaser; this.th = a.to ? { to: this.by[a.to] } : null; if (this.t > this.wantTill) this.wantBase = a.w;
  }
}
