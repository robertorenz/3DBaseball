// Score, count, outs and innings. Pure game state with no timing or graphics.
import { makeRoster } from './config.js';

export class Game {
  constructor({ away, home, innings = 3 }) {
    this.innings = innings;
    this.teams = [away, home].map((info) => ({ info, ...makeRoster(info), pi: 0, spot: 0 }));
    this.inning = 1; this.half = 0; // half 0: visitors bat
    this.line = [[], []]; this.score = [0, 0]; this.hits = [0, 0]; this.errors = [0, 0];
    this.over = false; this.winner = -1;
    this.newHalf();
  }
  get bat() { return this.teams[this.half]; }
  get field() { return this.teams[1 - this.half]; }
  get batter() { return this.bat.lineup[this.bat.spot]; }
  get pitcher() { return this.field.pitchers[this.field.pi]; }
  get onDeck() { return this.bat.lineup[(this.bat.spot + 1) % 9]; }

  newHalf() {
    this.outs = this.balls = this.strikes = 0;
    this.bases = [null, null, null];
    this.line[this.half][this.inning - 1] = 0;
  }
  // The nine players on defense, keyed by position.
  defense() {
    const d = { P: this.pitcher };
    for (const p of this.field.lineup) if (p.pos !== 'DH') d[p.pos] = p;
    return d;
  }
  score1(p, rbi) {
    this.score[this.half]++; this.line[this.half][this.inning - 1]++;
    p.st.r++; if (rbi) this.batter.st.rbi++;
    this.pitcher.st.er++;
  }
  nextBatter() { this.balls = this.strikes = 0; this.bat.spot = (this.bat.spot + 1) % 9; }

  // kind: 'ball' | 'called' | 'swinging' | 'foul' | 'hbp'
  // Returns what happened: 'ball','strike','foul','walk','hbp','strikeout'.
  pitch(kind) {
    this.pitcher.pitches++;
    const b = this.batter;
    if (kind === 'ball') {
      if (++this.balls < 4) return { type: 'ball' };
      b.st.bb++; this.pitcher.st.bb++;
      return { type: 'walk', ...this.free() };
    }
    if (kind === 'hbp') return { type: 'hbp', ...this.free() };
    if (kind === 'foul') { if (this.strikes < 2) this.strikes++; return { type: 'foul' }; }
    if (++this.strikes < 3) return { type: 'strike', kind };
    return this.fan(kind);
  }
  fan(kind) {
    const b = this.batter;
    b.st.ab++; b.st.k++; this.pitcher.st.k++; this.pitcher.st.outs++;
    this.outs++; this.nextBatter(); this.checkEnd();
    return { type: 'strikeout', kind, batter: b };
  }
  // Batter is awarded first; runners move only if pushed.
  free() {
    const b = this.batter, B = this.bases; let scored = null;
    if (B[0]) { if (B[1]) { if (B[2]) scored = B[2]; B[2] = B[1]; } B[1] = B[0]; }
    B[0] = b;
    if (scored) this.score1(scored, true);
    this.nextBatter(); this.checkEnd();
    return { batter: b, runs: scored ? 1 : 0 };
  }
  // Applies the result of a finished live play (see Play.finish).
  play(res) {
    this.pitcher.pitches++;
    if (res.kind === 'foul') { // a foul bunt counts even with two strikes
      if (this.strikes === 2 && res.bunt) return this.fan('bunt');
      if (this.strikes < 2) this.strikes++;
      return null;
    }
    const b = this.batter;
    const rbi = res.kind !== 'error' && res.kind !== 'doubleplay';
    // A walk-off ends when the winning run scores, except on a home run.
    for (const r of res.runs) {
      if (this.walkOff() && res.kind !== 'homer') break;
      this.score1(r, rbi);
    }
    const sac = res.sac || (res.caught && res.runs.length > 0);
    if (!sac) b.st.ab++;
    if (res.hit) { b.st.h++; this.hits[this.half]++; this.pitcher.st.h++; if (res.hit === 4) b.st.hr++; }
    if (res.errors) this.errors[1 - this.half] += res.errors;
    this.outs += res.outs; this.pitcher.st.outs += res.outs;
    this.bases = res.bases;
    this.nextBatter(); this.checkEnd();
  }
  // A steal attempt: runners move but the batter stays up.
  steal(res) {
    for (const s of res.steals) s.out ? s.player.st.cs++ : s.to > s.from && s.player.st.sb++;
    for (const r of res.runs) { if (this.walkOff()) break; this.score1(r, false); }
    this.errors[1 - this.half] += res.errors;
    this.outs += res.outs; this.pitcher.st.outs += res.outs; this.bases = res.bases;
    this.checkEnd();
  }
  walkOff() { return this.half === 1 && this.inning >= this.innings && this.score[1] > this.score[0]; }
  checkEnd() {
    if (this.walkOff()) this.end();
    else if (this.outs >= 3) {
      this.outs = 3;
      if (this.inning >= this.innings && ((this.half === 0 && this.score[1] > this.score[0]) || (this.half === 1 && this.score[1] !== this.score[0]))) this.end();
    }
  }
  end() { this.over = true; this.winner = this.score[0] > this.score[1] ? 0 : 1; }
  get sideOver() { return this.outs >= 3 && !this.over; }
  advanceHalf() {
    if (this.half === 0) this.half = 1; else { this.half = 0; this.inning++; }
    this.newHalf();
  }
  changePitcher(team, i) {
    const t = this.teams[team];
    if (t.pitchers[i].used) return false;
    t.pi = i; t.pitchers[i].used = true; return true;
  }

  // The whole game as plain numbers, for sending to the other player.
  save() {
    const at = (p) => (p ? this.bat.lineup.indexOf(p) : -1);
    return {
      i: this.inning, h: this.half, c: [this.balls, this.strikes, this.outs], b: this.bases.map(at), l: this.line.map((a) => [...a]), s: [...this.score], n: [...this.hits], e: [...this.errors], w: this.over ? this.winner : -1,
      t: this.teams.map((t) => ({ p: t.pi, s: t.spot, l: t.lineup.map((p) => Object.values(p.st)), a: t.pitchers.map((p) => [p.pitches, p.used ? 1 : 0, ...Object.values(p.st)]) })),
    };
  }
  // Everything is forced to a small whole number: it may come from another computer.
  load(d) {
    const n = (v, top = 999) => Math.min(top, Math.max(0, Math.trunc(+v) || 0)), pair = (a) => [n(a[0]), n(a[1])], fill = (st, v) => Object.keys(st).forEach((k, i) => (st[k] = n(v[i])));
    this.inning = Math.max(1, n(d.i)); this.half = n(d.h, 1); this.balls = n(d.c[0], 3); this.strikes = n(d.c[1], 2); this.outs = n(d.c[2], 3); this.score = pair(d.s); this.hits = pair(d.n); this.errors = pair(d.e);
    this.line = [0, 1].map((t) => Array.from(d.l[t].slice(0, 99), (v) => n(v))); this.over = d.w === 0 || d.w === 1; this.winner = this.over ? d.w : -1;
    this.teams.forEach((t, i) => { const q = d.t[i]; t.pi = n(q.p, 3); t.spot = n(q.s, 8); t.lineup.forEach((p, k) => fill(p.st, q.l[k])); t.pitchers.forEach((p, k) => { const [c, u, ...st] = q.a[k]; p.pitches = n(c); p.used = !!u; fill(p.st, st); }); });
    this.bases = [0, 1, 2].map((i) => this.bat.lineup[d.b[i]] || null);
  }
}
