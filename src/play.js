// Simulates a ball in play: fielders, throws and baserunners. Runs in fixed
// steps with no graphics, so the same code is used for the real game and for
// the balance tests.
import { BASES, POSITIONS, clamp, gauss, wallDist, angleOf } from './config.js';
import { STEP, simulate, sampleAt, BALL_R } from './physics.js';

const hyp = Math.hypot;
export const TICK = 1 / 120;
const NUM = { P: 1, C: 2, '1B': 3, '2B': 4, '3B': 5, SS: 6, LF: 7, CF: 8, RF: 9 };
const OUTF = new Set(['LF', 'CF', 'RF']);
const WINDUP = 0.34;
const throwTime = (d, arm = 0.6) => Math.max(0.18, d / (102 + arm * 18 - Math.max(0, d - 120) * 0.1));
export const runnerSpeed = (p) => 22.4 + p.speed * 6;

export function runnerXZ(s) {
  const i = clamp(Math.floor(s), 0, 3), k = s - i, a = BASES[i], b = BASES[i + 1];
  return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
}

// ---- Stealing ----------------------------------------------------------------
// Runners who break for the next base as the pitcher starts to move. They are
// stepped in simulated time, so a slowed-down pitch gives them no extra ground.
export class Jump {
  constructor({ bases, from, rng, delay = 0 }) {
    this.list = from.map((b) => ({ player: bases[b - 1], start: b, s: b + 0.12, v: 0, speed: runnerSpeed(bases[b - 1]), wait: delay + clamp(0.3 + gauss(rng) * 0.1, 0.1, 0.65) }));
  }
  step(dt) {
    for (const r of this.list) {
      if ((r.wait -= dt) > 0) continue;
      r.v = Math.min(r.speed, r.v + 62 * dt); r.s = Math.min(r.start + 1, r.s + (r.v * dt) / 90);
    }
  }
}
// Who goes on a steal sign: runners on first and second with an open base in
// front of them. The runner on third goes only when alone.
export function stealers([a, b, c]) {
  if (c) return a && !b ? [1] : a || b ? [] : [3];
  return [...(b ? [2] : []), ...(a ? [1] : [])];
}

// Where the corner infielders are t seconds after the batter squares to bunt.
export function chargeIn(t) {
  const out = {}, d = clamp(t - 0.1, 0, 1.4) * 17;
  for (const pos of ['1B', '3B']) { const p = POSITIONS[pos], r = hyp(p.x, p.z), k = (r - d) / r; out[pos] = { x: p.x * k, z: p.z * k }; }
  return out;
}

// steal: no batted ball; the catcher has the pitch and runners are going.
// jump: runners already in motion. shift: fielders who have left their spots.
export class Play {
  constructor({ traj, defense, runners, batter, outs, rng, humanField = false, fieldSkill = 1, steal = false, bunt = false, jump = null, shift = {}, lefty = false }) {
    this.steal = steal; this.bunt = bunt;
    if (steal) { traj = simulate({ x: 0, y: 2.5, z: 3 }, { x: 0, y: 0, z: 0 }); traj.foul = false; traj.over = null; }
    this.traj = traj; this.tr0 = traj; this.t = 0; this.tt = 0; // tt: time along current trajectory
    this.rng = rng; this.outs0 = outs; this.outs = 0; this.humanField = humanField;
    this.events = []; this.over = false; this.result = null;
    this.ball = { state: 'loose', ...traj.samples[0], holder: null };
    this.caught = false; this.bounced = false; this.errors = 0; this.errorOnBatter = false;
    this.touches = []; this.runs = []; this.quiet = 0; this.endAt = Infinity; this.wantBase = 0;
    this.move = null; this.forceOut = false; this.voidRuns = false; this.skill = fieldSkill;

    this.fielders = Object.entries(POSITIONS).map(([pos, p]) => {
      const pl = defense[pos];
      const at = shift[pos] || p;
      return { pos, player: pl, x: at.x, z: at.z, vx: 0, vz: 0, speed: (22.5 + pl.speed * 4.5) * fieldSkill,
        react: (OUTF.has(pos) ? 0.72 : 0.38) + rng() * 0.16, role: 'idle', goal: null, base: 0, missUntil: 0 };
    });
    this.by = Object.fromEntries(this.fielders.map((f) => [f.pos, f]));
    const mk = (p, start) => ({ player: p, start, s: start ? start + 0.11 : 0, target: start, speed: runnerSpeed(p), v: 0,
      state: 'on', tag: false, turned: false, hold: false, nerve: gauss(rng) * 0.16, wait: start ? 0.12 : 0.38 });
    this.runners = [];
    [3, 2, 1].forEach((b) => { if (runners[b - 1]) this.runners.push(mk(runners[b - 1], b)); });
    for (const j of jump?.list || []) {
      const r = this.runners.find((q) => q.player === j.player);
      if (r) Object.assign(r, { s: j.s, v: j.v, dir: 1, wait: Math.max(0, j.wait), target: j.start + 1, going: true, turned: steal });
    }
    if (steal) { this.batter = { s: 9, start: -1, state: 'none' }; return this.catcherUp(lefty); }
    this.batter = mk(batter, 0); this.batter.target = 1; this.runners.push(this.batter);
    if (bunt) { // out of the box quickly, and runners have a walking lead
      this.batter.wait = 0.24;
      this.by.P.react += 0.45; this.by.C.react += 0.2; // finishing the pitch, coming out of the crouch
      for (const r of this.runners) if (r.start && !r.going) { r.s = r.start + 0.19; r.wait = 0.06; }
    }
    this.assign();
  }
  // The catcher comes up throwing and the infield covers the bags.
  catcherUp(lefty) {
    const h = this.by.C;
    Object.assign(this.ball, { state: 'held', holder: h }); h.role = 'hold'; this.touches.push(NUM.C);
    this.decideAt = 0.4 + clamp(gauss(this.rng) * 0.07, -0.12, 0.2) - h.player.arm * 0.06;
    this.chaser = h; this.chase = { x: h.x, z: h.z, y: 3, at: 0, air: false }; this.bounced = true;
    for (const [b, pos] of [[1, '1B'], [2, lefty ? 'SS' : '2B'], [3, '3B']]) { const f = this.by[pos]; f.react = 0; this.setCover(f, b); }
  }

  emit(type, data = {}) { this.events.push({ type, t: this.t, ...data }); }
  baseDist(o, b) { return hyp(o.x - BASES[b].x, o.z - BASES[b].z); }
  live() { return this.runners.filter((r) => r.state === 'on'); }

  // When and where a fielder can first reach the ball on its current path.
  reachTime(f) {
    const S = this.traj.samples, i0 = Math.ceil(this.tt / STEP);
    const last = this.traj.over ? this.traj.overAt : S.length - 1;
    const wait = Math.max(0, f.react - this.t, f.missUntil - this.t);
    for (let i = i0; i <= last; i++) {
      const s = S[i]; if (s.y > 7.6) continue;
      const dt = i * STEP - this.tt - wait; if (dt < 0) continue;
      const d = Math.max(0, hyp(s.x - f.x, s.z - f.z) - 1.6);
      if (d <= f.speed * Math.max(0, dt - 0.22) || d < 0.6) return { t: i * STEP - this.tt, x: s.x, z: s.z, y: s.y, air: this.tr0 === this.traj && (this.traj.bounce < 0 || i < this.traj.bounce) };
    }
    if (this.traj.over) return null;
    const s = S[last];
    return { t: Math.max(last * STEP - this.tt, wait + 0.22 + hyp(s.x - f.x, s.z - f.z) / f.speed), x: s.x, z: s.z, y: s.y, air: false };
  }

  // Picks who goes after the ball and who covers each base.
  assign() {
    let best = null;
    for (const f of this.fielders) {
      f.role = 'idle'; f.goal = null; f.base = 0;
      if (f.pos === 'C' && this.t < 0.3 && this.traj.apex < 20 && this.traj.samples.at(-1).z < -30) continue;
      const r = this.reachTime(f);
      if (r && (!best || r.t < best.r.t)) best = { f, r };
    }
    if (!best) { // out of reach: the nearest outfielder gives chase to the wall
      const e = this.traj.samples[this.traj.overAt > 0 ? this.traj.overAt : this.traj.samples.length - 1];
      let f = this.fielders[0];
      for (const g of this.fielders) if (hyp(g.x - e.x, g.z - e.z) < hyp(f.x - e.x, f.z - e.z)) f = g;
      const r = hyp(e.x, e.z), k = Math.min(1, (wallDist(angleOf(e.x, e.z)) - 5) / r);
      best = { f, r: { t: this.traj.overAt * STEP - this.tt + 1, x: e.x * k, z: e.z * k, y: 20, air: false } };
    }
    this.chaser = best.f; this.chase = { ...best.r, at: this.t + best.r.t };
    best.f.role = 'chase'; best.f.goal = { x: best.r.x, z: best.r.z };
    const free = (list) => list.map((p) => this.by[p]).find((f) => f.role === 'idle');
    const right = this.chase.x > 0;
    for (const [b, list] of [[1, this.bunt ? ['1B', '2B', 'P'] : ['1B', 'P', '2B']], [2, right ? ['SS', '2B'] : ['2B', 'SS']], [3, ['3B', 'SS', 'P']], [4, ['C', 'P']]]) {
      const f = free(list); if (f) this.setCover(f, b);
    }
    // The nearest spare fielder backs up the play.
    let bk = null, bd = 1e9;
    for (const f of this.fielders) if (f.role === 'idle' && OUTF.has(f.pos)) { const d = hyp(f.x - this.chase.x, f.z - this.chase.z); if (d < bd) { bd = d; bk = f; } }
    if (bk) {
      const r = hyp(this.chase.x, this.chase.z) || 1, k = Math.min((r + 26) / r, (wallDist(angleOf(this.chase.x, this.chase.z)) - 6) / r);
      bk.role = 'back'; bk.goal = { x: this.chase.x * k + (bk.x > this.chase.x ? 9 : -9), z: this.chase.z * k };
    }
  }
  setCover(f, b) {
    f.role = 'cover'; f.base = b;
    // Stand just inside the bag so the runner's path stays clear.
    const B = BASES[b], c = b === 4 ? { x: -1.2, z: -1.4 } : { x: B.x * 0.985, z: B.z + (b === 2 ? 1.2 : 0) };
    f.goal = c;
  }

  walk(f, dt) {
    let gx = 0, gz = 0;
    if (f === this.chaser && this.humanField && this.move && this.ball.state === 'loose') { gx = this.move.x * f.speed; gz = this.move.z * f.speed; }
    else if (f.goal && this.t >= f.react && this.t >= f.missUntil - 0.4) {
      const dx = f.goal.x - f.x, dz = f.goal.z - f.z, d = hyp(dx, dz);
      if (d > 0.25) { const v = Math.min(f.speed, d * 7); gx = (dx / d) * v; gz = (dz / d) * v; }
    }
    const ax = gx - f.vx, az = gz - f.vz, a = hyp(ax, az), m = 75 * dt;
    const k = a > m ? m / a : 1;
    f.vx += ax * k; f.vz += az * k; f.x += f.vx * dt; f.z += f.vz * dt;
    const r = hyp(f.x, f.z), w = wallDist(angleOf(f.x, f.z)) - 2;
    if (r > w) { f.x *= w / r; f.z *= w / r; }
  }

  // ---- Main step -----------------------------------------------------------
  step(dt = TICK) {
    if (this.over) return;
    this.t += dt;
    const b = this.ball;
    for (const f of this.fielders) this.walk(f, dt);

    if (b.state === 'loose') {
      this.tt += dt;
      Object.assign(b, sampleAt(this.traj, this.tt));
      const i = this.tt / STEP, tr = this.traj;
      if (!this.bounced && tr.bounce >= 0 && i >= tr.bounce) { this.bounced = true; this.emit('bounce'); }
      if (tr.wallAt > 0 && !tr.wallHit && i >= tr.wallAt) { tr.wallHit = true; this.emit('wall'); }
      if (tr === this.tr0) {
        if (tr.over && i >= tr.overAt) return this.leavesPark(tr.over);
        if (tr.foul && this.bounced && i >= tr.foulAt) return this.finish('foul');
      }
      this.tryField();
      // Missed the meeting point: read the ball again and take a new route.
      if (b.state === 'loose' && this.t > this.chase.at + 0.2) this.assign();
    } else if (b.state === 'held') {
      const h = b.holder;
      b.x = h.x; b.z = h.z; b.y = 3.6;
      if (h.throwAt && this.t >= h.throwAt) this.release(h);
      else if (!h.throwAt && this.t >= this.decideAt) this.decide(h);
      if (b.state === 'held' && !h.throwAt) this.checkOuts(h);
    } else if (b.state === 'thrown') {
      const th = this.th, k = clamp((this.t - th.t0) / th.T, 0, 1), to = th.to;
      b.x = th.from.x + (th.tx - th.from.x) * k; b.z = th.from.z + (th.tz - th.from.z) * k;
      b.y = th.from.y + (4 - th.from.y) * k + 16.1 * th.T * th.T * k * (1 - k);
      if (k >= 1) this.receive(to);
    }
    for (const r of this.runners) this.run(r, dt);
    this.checkDone(dt);
  }

  tryField() {
    const b = this.ball;
    if (b.y > 8.4) return;
    for (const f of this.fielders) {
      if (this.t < f.react || this.t < f.missUntil || (f.pos === 'C' && this.t < 0.5)) continue;
      const d = hyp(b.x - f.x, b.z - f.z);
      if (d > (f === this.chaser ? 3.1 : 2.3)) continue;
      const air = !this.bounced && this.traj === this.tr0;
      const S = this.traj.samples, i = Math.min(Math.floor(this.tt / STEP), S.length - 1), p = S[i], q = S[Math.min(i + 1, S.length - 1)];
      const sp = hyp(q.x - p.x, q.z - p.z) / STEP;
      const bad = 1.55 - f.player.glove;
      let miss = air ? 0.008 + (this.t < 1.1 ? 0.1 : 0) + (d > 2.4 ? 0.07 : 0)
        : 0.012 + clamp((sp - 75) / 60, 0, 1) * 0.16 + (d > 2.3 && sp > 40 ? 0.1 : 0);
      miss *= bad / this.skill;
      const hard = air ? this.t < 1.1 || d > 2.4 : sp > 95 || d > 2.3;
      if (this.rng() < miss) {
        f.missUntil = this.t + 0.75;
        const a = this.rng() * 6.28, v = 6 + this.rng() * 12;
        this.traj = simulate({ x: b.x, y: Math.max(BALL_R, b.y), z: b.z }, { x: ((q.x - p.x) / STEP) * 0.18 + Math.cos(a) * v, y: 4 + this.rng() * 6, z: ((q.z - p.z) / STEP) * 0.18 + Math.sin(a) * v });
        this.traj.foul = false; this.tt = 0; this.bounced = true;
        if (this.tr0.foul) return this.finish('foul');
        if (!hard) { this.errors++; if (this.batter.s < 1) this.errorOnBatter = true; }
        this.emit(hard ? 'deflect' : 'error', { f });
        return this.assign();
      }
      return this.secure(f, air);
    }
  }

  secure(f, air) {
    const b = this.ball;
    b.state = 'held'; b.holder = f; this.touches.push(NUM[f.pos]);
    f.goal = null; f.role = 'hold';
    if (!this.first && !OUTF.has(f.pos) && this.batter.s < 1) this.hitCap = 1; // an infield hit is a single; more is on the throws
    this.first = this.first || { f, air, t: this.t };
    this.decideAt = this.t + (OUTF.has(f.pos) ? 0.72 : this.bunt ? 0.44 : 0.26); // a bunt is picked up on the move
    if (air) {
      this.caught = true; this.emit('catch', { f });
      this.retire(this.batter, 'fly');
      for (const r of this.live()) {
        if (Math.abs(r.s - r.start) > 1e-6) { r.tag = true; r.target = r.start; r.hold = false; }
      }
    } else this.emit('field', { f });
    if (this.tr0.foul && !air) this.finish('foul');
  }

  // ---- Throws --------------------------------------------------------------
  coverOf(b) { return this.fielders.find((f) => f.role === 'cover' && f.base === b); }
  options(h, b) {
    const self = Math.max(0, this.baseDist(h, b) - 1.6) / h.speed + 0.08;
    const c = this.coverOf(b);
    if (!c) return { self, total: self, c: null };
    const T = Math.max(throwTime(this.baseDist(h, b), h.player.arm), this.baseDist(c, b) / c.speed - WINDUP);
    return { self, total: Math.min(self, WINDUP + T), c, T };
  }
  goTo(h, b) {
    const o = this.options(h, b);
    if (!o.c || o.self <= WINDUP + o.T) {
      const old = this.coverOf(b); if (old && old !== h) old.role = 'idle';
      this.setCover(h, b); h.goal = { x: BASES[b].x, z: BASES[b].z };
      this.decideAt = this.t + o.self + 0.02;
    } else {
      h.throwAt = this.t + WINDUP; h.throwTo = o.c; h.throwBase = b;
      this.emit('throw', { f: h, base: b });
    }
  }
  release(h) {
    const b = this.ball, c = h.throwTo, B = BASES[h.throwBase];
    const d = this.baseDist(h, h.throwBase);
    h.throwAt = 0; h.role = 'idle'; h.goal = null;
    const at = this.baseDist(c, h.throwBase) < 4 ? { x: c.x, z: c.z } : B;
    this.th = { t0: this.t, T: Math.max(throwTime(d, h.player.arm), this.baseDist(c, h.throwBase) / c.speed - 0.1), from: { x: h.x, y: 6, z: h.z }, tx: at.x, tz: at.z, to: c, base: h.throwBase };
    this.wild = this.rng() < (0.008 + d * 0.00006) * (1.6 - h.player.arm);
    b.state = 'thrown'; b.holder = null;
    this.emit('release', { f: h });
    if (this.steal && h.pos === 'C') this.setCover(h, 4); // stay home for a double steal
  }
  receive(c) {
    const b = this.ball, th = this.th;
    if (this.wild) {
      const dx = th.tx - th.from.x, dz = th.tz - th.from.z, d = hyp(dx, dz) || 1, v = 34;
      this.traj = simulate({ x: b.x, y: 3, z: b.z }, { x: (dx / d) * v + (this.rng() - 0.5) * 14, y: 2, z: (dz / d) * v + (this.rng() - 0.5) * 14 });
      this.traj.over = null; this.tt = 0; this.bounced = true; b.state = 'loose'; c.missUntil = this.t + 0.5;
      this.errors++; if (this.batter.s < 1) this.errorOnBatter = true;
      this.hitCap = this.hitCap || Math.max(1, Math.ceil(this.batter.s - 0.3)); // later bases are on the error
      this.emit('error', { f: c, wild: true });
      return this.assign();
    }
    b.state = 'held'; b.holder = c; this.touches.push(NUM[c.pos]);
    c.x += clamp(th.tx - c.x, -2.5, 2.5); c.z += clamp(th.tz - c.z, -2.5, 2.5);
    c.goal = { x: BASES[th.base].x * 0.99, z: BASES[th.base].z };
    this.decideAt = this.t + 0.07;
    this.emit('receive', { f: c });
  }

  // Chooses the best play for whoever has the ball.
  decide(h) {
    this.decideAt = this.t + 0.12;
    if (this.outs0 + this.outs >= 3) return;
    if (this.humanField && this.wantBase) { const w = this.wantBase; this.wantBase = 0; this.settled = false; if (this.baseDist(h, w) > 2.6) return this.goTo(h, w); }
    const c = [];
    for (const r of this.live()) {
      const forced = this.isForced(r), B = r.tag ? r.start : forced ? r.start + 1 : r.target;
      if (Math.abs(r.s - B) < 1e-6 || B < 1) continue;
      if (h.role === 'cover' && h.base === B && this.baseDist(h, B) < 3) { if (!forced && !r.tag) c.push({ B, m: 1, stay: true }); continue; }
      const eta = (Math.abs(B - r.s) * 90) / r.speed;
      c.push({ B, r, force: forced || r.tag, m: eta - this.options(h, B).total - (forced || r.tag ? 0 : 0.14) });
    }
    let pick = null;
    if (this.steal && !this.threwIn) { // try for a stealing runner even when it will be close
      this.threwIn = true;
      pick = c.filter((k) => k.r?.going && k.m > -0.6).sort((a, b) => b.m - a.m)[0];
      if (pick) return this.goTo(h, pick.B);
    }
    if (this.outs0 + this.outs === 2) pick = c.filter((k) => k.m > 0.02).sort((a, b) => b.m + (b.force ? 0.25 : 0) - a.m - (a.force ? 0.25 : 0))[0];
    else pick = c.filter((k) => k.m > (this.bunt && k.B !== 1 && this.batter.s < 1 ? 0.3 : k.B === 4 ? -0.1 : 0.1)).sort((a, b) => b.B - a.B)[0];
    if (pick) { if (pick.stay) return; return this.goTo(h, pick.B); }
    if (OUTF.has(h.pos) && !this.threwIn) {
      this.threwIn = true;
      const lead = this.live().reduce((m, r) => Math.max(m, r.target), 1);
      return this.goTo(h, clamp(lead + (lead < 3 ? 1 : 0), 2, 4));
    }
    this.settled = true;
  }

  // ---- Outs ----------------------------------------------------------------
  isForced(r) {
    if (this.caught || r.tag || r.state !== 'on' || r.s >= r.start + 1) return false;
    for (let b = r.start - 1; b >= 0; b--) if (!this.runners.some((q) => q.start === b && q.state !== 'out')) return false;
    return true;
  }
  checkOuts(h) {
    for (const r of this.live()) {
      const onBase = Math.abs(r.s - Math.round(r.s)) < 1e-6 && r.s > 0;
      if (r.tag && this.baseDist(h, r.start) < 2.7 && !onBase) { this.retire(r, 'double off'); continue; }
      if (this.isForced(r) && this.baseDist(h, r.start + 1) < 2.7) { this.forceOut = this.forceOut || r !== this.batter; this.retire(r, 'force'); continue; }
      if (onBase) continue;
      const p = runnerXZ(r.s);
      if (hyp(p.x - h.x, p.z - h.z) < 3.3) this.retire(r, 'tag');
    }
  }
  retire(r, how) {
    if (r.state !== 'on' || this.outs0 + this.outs >= 3) return; // the third out ends it
    r.state = 'out'; r.how = how; this.outs++; this.settled = false;
    this.emit('out', { r, how, base: how === 'fly' ? 0 : Math.max(1, Math.ceil(r.s - 1e-6)) });
    if (this.outs0 + this.outs >= 3) {
      if (how === 'force' || how === 'fly' || (r === this.batter && r.s < 1)) this.voidRuns = true;
      this.endAt = Math.min(this.endAt, this.t + 0.7);
    }
  }

  // ---- Baserunning ---------------------------------------------------------
  // Estimated seconds until the defense could have the ball at base b.
  ballTime(b) {
    const s = this.ball.state, arm = 0.6;
    if (s === 'loose') return Math.max(0, this.chase.at - this.t) + (OUTF.has(this.chaser.pos) ? 0.76 : 0.3) + WINDUP + throwTime(hyp(this.chase.x - BASES[b].x, this.chase.z - BASES[b].z), arm);
    if (s === 'thrown') { const left = this.th.t0 + this.th.T - this.t; return this.th.base === b ? left : left + 0.08 + WINDUP + throwTime(hyp(BASES[this.th.base].x - BASES[b].x, BASES[this.th.base].z - BASES[b].z), arm); }
    const h = this.ball.holder;
    if (h.throwAt) { const T = h.throwAt - this.t + throwTime(this.baseDist(h, h.throwBase), arm); return h.throwBase === b ? T : T + 0.08 + WINDUP + throwTime(hyp(BASES[h.throwBase].x - BASES[b].x, BASES[h.throwBase].z - BASES[b].z), arm); }
    return Math.max(0, this.decideAt - this.t) + Math.min(this.baseDist(h, b) / h.speed, WINDUP + throwTime(this.baseDist(h, b), arm));
  }
  canTake(r, b) { // nobody ahead may be headed for the same base
    if (b > 4) return false;
    return !this.live().some((q) => q !== r && q.start > r.start && q.target <= b && !(b === 4 && q.target === 4));
  }
  think(r) {
    const fly = this.ball.state === 'loose' && !this.bounced && this.chase.air && this.chase.y > 0.2;
    if (fly && this.outs0 + this.outs < 2) { if (r !== this.batter && !r.sent) r.target = r.start; return; }
    if (r.tag) { r.target = r.start; return; }
    if (this.isForced(r) && r.target < r.start + 1) r.target = r.start + 1;
    if (r.hold) return;
    const eta = (b) => ((b - r.s) * 90) / r.speed + (r.v < 5 ? 0.3 : 0);
    if (r.s > r.target - 0.22 && this.canTake(r, r.target + 1)) {
      const b = r.target + 1, risk = (this.outs0 + this.outs === 2 ? 0.12 : 0.3) + (b === 3 ? 0.12 : b === 4 ? -0.15 : 0) + r.nerve;
      if (eta(b) < this.ballTime(b) - risk) { r.target = b; return; }
    }
    // Turn back if clearly beaten and there is still a base to return to.
    const back = Math.floor(r.s);
    if (!r.turned && !this.isForced(r) && r.target > r.s && r.s - back < 0.42 && back >= 1 && this.ball.state !== 'loose'
      && eta(r.target) > this.ballTime(r.target) + 0.3 && !this.live().some((q) => q.start < r.start && q.target >= back)) { r.target = back; r.turned = true; }
  }
  run(r, dt) {
    if (r.state !== 'on') return;
    r.wait -= dt; if (r.wait > 0) return;
    this.think(r);
    const d = r.target - r.s;
    if (Math.abs(d) < 1e-9) { r.v = 0; return; }
    const dir = Math.sign(d);
    if (r.dir && r.dir !== dir) r.v = 0;
    r.dir = dir;
    r.v = Math.min(r.speed, r.v + 62 * dt);
    const ds = (r.v * dt) / 90;
    if (Math.abs(d) <= ds) {
      r.s = r.target; r.tag = false;
      if (r.s >= 4) {
        r.state = 'scored';
        if (this.outs0 + this.outs < 3) { this.runs.push(r); this.emit('score', { r }); } // too late after the third out
      }
      else this.emit('safe', { r, base: r.s });
    } else r.s += dir * ds;
  }
  // Player commands. Sending pushes every runner who has room to go.
  send() {
    for (const r of this.live()) { // lead runner first
      if (r.tag || r.target >= 4 || r.target > r.s + 1) continue;
      if (this.canTake(r, r.target + 1)) { r.target++; r.hold = true; r.sent = true; }
    }
    this.settled = false;
  }
  back() {
    for (const r of this.live().reverse()) {
      if (r.tag || this.isForced(r)) continue;
      const b = Math.floor(r.s + 1e-6); r.hold = true; r.sent = false;
      if (b >= 1 && r.s > b && !this.live().some((q) => q.start < r.start && q.target >= b)) r.target = b;
    }
  }

  // ---- Endings -------------------------------------------------------------
  leavesPark(how) {
    if (how === 'foul') return this.finish('foul');
    const n = how === 'homer' ? 4 : 2;
    this.emit(how === 'homer' ? 'homer' : 'grounddouble');
    for (const r of this.live()) {
      r.award = Math.min(4, r.start + n); r.target = r.award;
      if (r.award === 4) this.runs.push(r);
    }
    this.finish(how);
  }
  checkDone(dt) {
    if (this.t > this.endAt) return this.finish();
    if (this.t > 22) return this.finish();
    const still = this.live().every((r) => Math.abs(r.s - r.target) < 1e-6);
    this.quiet = this.ball.state === 'held' && !this.ball.holder.throwAt && this.settled && still ? this.quiet + dt : 0;
    if (this.quiet > 0.55) this.finish();
  }
  finish(how) {
    if (this.over) return;
    this.over = true;
    const R = { kind: how, bunt: this.bunt, outs: this.outs, runs: [], bases: [null, null, null], hit: 0, errors: this.errors, caught: this.caught, touches: this.touches, first: this.first };
    this.result = R;
    if (how === 'foul') return;
    if (how === 'homer') { R.hit = 4; R.runs = this.runs.map((r) => r.player); return; }
    R.runs = this.voidRuns ? [] : this.runs.map((r) => r.player);
    // Lead runner first. Anyone caught between bases when play is stopped is
    // placed on the nearest base that keeps the runners in order.
    const on = this.live().filter((r) => r.award !== 4); let ahead = 4;
    on.forEach((r, i) => {
      const least = on.length - i;
      const b = clamp(r.award || Math.round(r.s), least, ahead - 1);
      R.bases[b - 1] = r.player; ahead = b;
    });
    if (this.steal) {
      R.steals = this.runners.filter((r) => r.going).map((r) => ({ player: r.player, from: r.start, out: r.state === 'out', to: r.state === 'scored' ? 4 : R.bases.indexOf(r.player) + 1 }));
      R.kind = this.outs ? 'caught' : 'stolen'; return;
    }
    const b = this.batter;
    if (how === 'double') { R.hit = 2; R.kind = 'double'; return; }
    if (this.caught) R.kind = this.outs > 1 ? 'doubleplay' : this.tr0.foul ? 'foulout' : this.tr0.apex < 14 ? 'lineout' : this.first && !OUTF.has(this.first.f.pos) ? 'popout' : 'flyout';
    else if (b.state === 'out' && b.s < 1) R.kind = this.outs > 1 ? 'doubleplay' : 'groundout';
    else if (this.forceOut) R.kind = this.outs > 1 ? 'doubleplay' : 'fielderschoice';
    else if (this.errorOnBatter) R.kind = 'error';
    else {
      R.hit = clamp(b.state === 'out' ? Math.floor(b.s) : Math.round(b.s), 1, 3);
      if (b.state === 'scored') R.hit = 3;
      if (this.hitCap) R.hit = Math.min(R.hit, this.hitCap);
      R.kind = ['', 'single', 'double', 'triple'][R.hit];
    }
    // A bunt that gives up the batter to move a runner along.
    if (this.bunt && R.kind === 'groundout' && this.outs0 + this.outs < 3 && this.runners.some((r) => r !== b && (r.state === 'scored' || R.bases.indexOf(r.player) + 1 > r.start))) { R.kind = 'sacbunt'; R.sac = true; }
  }
}
