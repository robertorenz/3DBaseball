// Runs the match: turns input into pitches and swings, steps the play
// simulation, and keeps the 3D scene in line with it.
import * as THREE from 'three';
import { BASES, LEVELS, PITCHES, PITCH_KEYS, PLATE_Z, POSITIONS, POS_NAMES, TEAMS, ZONE, clamp, inZone, lerp } from './config.js';
import { Game } from './rules.js';
import { Jump, Play, TICK, chargeIn, runnerXZ, stealers } from './play.js';
import { makePitch, sampleAt } from './physics.js';
import { bunt, buntSize, choosePitch, contact, cpuBunt, cpuBuntPlan, cpuSteal, cpuSwing, cursorSize, fatigue, throwAt } from './duel.js';
import { CLIPS, Figure, PITCH_HOLD, PITCH_RELEASE, PITCH_TRAVEL, SWING_CONTACT, holdBunt, swingClip } from './figure.js';
import { load } from './assets.js';
import { Mirror } from './mirror.js';
import { frame as frameShot, hitStop, landing, shotKind, spring, zoomAt, zoomSize } from './feel.js';
import { Arc } from './arc.js';
import { Online } from './online.js';
import { cleanCode } from './link.js';
import { Stadium } from './stadium.js';
import { hud, ord, ui } from './ui.js';
import * as audio from './audio.js';

const { sfx } = audio, rng = Math.random, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), view = new THREE.Frustum(), VP = new THREE.Matrix4();
const LAT = 0.11;            // seconds between the click and the bat meeting the ball
const SWEET = [0.92, 1.05];  // best release range on the pitch meter
const BOX_X = 3, BOX_Z = -0.05, MOUND_Y = 0.83; // where the batter stands
const UMP = { num: 0, skin: '#d9a273', ht: 72, wt: 225, soft: 0.7, look: { hair: 'short', hairColor: '#6b6660', stubble: 0.3, faces: [[2, 0.7], [0, 0.3]] } };
const canvas = document.getElementById('view'), dip = document.getElementById('dip'), calm = matchMedia('(prefers-reduced-motion: reduce)');

const prefs = Object.assign({ you: 0, cpu: 1, mode: 'solo', level: 'rookie', innings: 3, side: 'bat', muted: false }, (() => { try { return JSON.parse(localStorage.getItem('full-count')) || {}; } catch { return {}; } })());
const save = () => { try { localStorage.setItem('full-count', JSON.stringify(prefs)); } catch { /* storage unavailable */ } };

class Match {
  constructor() {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.92;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(35, 1, 1, 6000);
    this.stadium = new Stadium(this.scene); this.figs = new Map(); this.timers = []; this.phase = 'menu'; this.paused = false;
    this.aim = { x: 0, y: 2.5 }; this.keys = new Set(); this.dpr = Math.min(devicePixelRatio || 1, 2); this.pick = 'fastball'; this.seen = { bat: 0, pitch: 0 };
    this.look = V(); this.pos = V(); this.moving = { p: V(), l: V(), f: 0 }; this.fov = 35; this.meet = V(); this.camMode = 'menu'; this.cut = true; this.auto = false; this.two = false; this.net = null;
    this.props(); this.resize(); this.demo();
  }

  props() {
    const S = this.scene, basic = (o) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, ...o });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 12), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5, emissive: '#fff6e6', emissiveIntensity: 0.35 })); this.ball.castShadow = true;
    this.shade = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20).rotateX(-Math.PI / 2), basic({ color: '#0a140c', opacity: 0.45 }));
    this.trail = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 8, 6), basic({ color: '#fffbe8', opacity: 0.2 }), 22); this.trail.frustumCulled = false; this.trailPts = [];
    this.zone = new THREE.Group(); const zm = basic({ color: '#f4f1e6', opacity: 0.75 }), zi = basic({ color: '#f4f1e6', opacity: 0.2 });
    const W = ZONE.right - ZONE.left, H = ZONE.top - ZONE.bottom, bar = (w, h, x, y, m) => { const b = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); b.position.set(x, y, 0); this.zone.add(b); };
    for (const s of [-1, 1]) { bar(0.03, H, s * W / 2, 0, zm); bar(W, 0.03, 0, s * H / 2, zm); bar(0.014, H, s * W / 6, 0, zi); bar(W, 0.014, 0, s * H / 6, zi); }
    zm.side = zi.side = THREE.DoubleSide; this.zone.position.set(0, (ZONE.top + ZONE.bottom) / 2, PLATE_Z);
    const ring = (a, b, c, o = 0.95) => new THREE.Mesh(new THREE.RingGeometry(a, b, 40), basic({ color: c, opacity: o, side: THREE.DoubleSide, depthTest: false }));
    this.cursor = new THREE.Group(); this.cursor.add(ring(0.93, 1, '#ffc53d'), new THREE.Mesh(new THREE.CircleGeometry(0.93, 40), basic({ color: '#ffc53d', opacity: 0.13, side: THREE.DoubleSide, depthTest: false })), ring(0, 0.07, '#ffc53d'));
    this.target = new THREE.Group(); this.target.add(ring(0.2, 0.245, '#ffc53d'), ring(0, 0.05, '#ffc53d'));
    this.spot = ring(0.12, 0.17, '#ff5b47'); // where the pitch will cross
    this.mark = ring(0.09, 0.13, '#f4f1e6'); // where the last pitch crossed
    this.drop = new THREE.Mesh(new THREE.RingGeometry(2.4, 3, 40).rotateX(-Math.PI / 2), basic({ color: '#ffc53d', opacity: 0.9 })); this.drop.position.y = 0.12;
    this.who = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.85, 32).rotateX(-Math.PI / 2), basic({ color: '#f4f1e6', opacity: 0.8 })); this.who.position.y = 0.1;
    for (const o of [this.cursor, this.target, this.spot, this.mark]) o.position.z = PLATE_Z;
    for (const o of [this.cursor, this.target, this.spot, this.mark]) { o.renderOrder = 5; o.traverse?.((c) => (c.renderOrder = 5)); }
    S.add(this.ball, this.shade, this.trail, this.zone, this.cursor, this.target, this.spot, this.mark, this.drop, this.who);
    this.ump = new Figure({ team: TEAMS[0], home: true, player: UMP, kind: 'umpire' }); this.ump.setBase('umpire', true); S.add(this.ump.root);
    this.arc = new Arc(S); this.hideProps();
  }
  hideProps() { this.settle(); for (const o of [this.ball, this.shade, this.zone, this.cursor, this.target, this.spot, this.mark, this.drop, this.who]) o.visible = false; this.trailPts.length = 0; }

  settle() { this.stop = 0; this.sinceHit = 9; this.zoomBy = 0; this.land = null; this.shot = 'wide'; this.arc.hide(); } // nothing left over from the last hit

  fig(p, t) { // one figure per player, made when first needed
    if (!this.figs.has(p)) { const f = new Figure({ team: this.g.teams[t].info, home: t === 1, player: p, kind: p.pos === 'C' ? 'catcher' : 'player' }); this.figs.set(p, f); this.scene.add(f.root); }
    return this.figs.get(p);
  }
  clearFigs() { for (const f of this.figs.values()) { this.scene.remove(f.root); f.dispose(); } this.figs.clear(); }

  // ---- Setup ---------------------------------------------------------------
  demo() { // players in position behind the title screen
    this.g = new Game({ away: TEAMS[prefs.you], home: TEAMS[prefs.cpu], innings: 3 }); this.stadium.dress(TEAMS[prefs.cpu]); this.clearFigs(); this.setField(); this.setBatter(); this.cast();
    this.stadium.drawBoard(null); this.stadium.focus(-41, 0, 46); this.camMode = 'menu'; this.cut = true;
  }
  cast() { // three of your players up front: the smallest, the heaviest and the tallest
    const T = this.g.teams[0], left = [...T.lineup, ...T.pitchers].filter((p) => p.pos !== 'C'), take = (f) => left.splice(left.indexOf(left.reduce((a, b) => (f(b) > f(a) ? b : a))), 1)[0];
    const heavy = take((p) => p.wt), small = take((p) => -p.ht), tall = take((p) => p.ht);
    [[small, -3.3, 0.32, 'hip', {}], [heavy, 0.1, 0.05, 'bat', { bat: true, glove: false }], [tall, 3.5, -0.3, 'hip', {}]].forEach(([p, x, yaw, base, gear]) => { const f = this.fig(p, 0); f.root.visible = true; f.setMirror(false); f.gear(gear); f.reach = null; f.run = 0; f.place(-41.6 + x, 12.6, yaw); f.setBase(base, true); });
  }
  start(o) { // o: the agreed settings of an online game
    save(); audio.unlock();
    if (!o) { const you = TEAMS[prefs.you], cpu = TEAMS[prefs.cpu], h = prefs.side === 'bat' ? 0 : 1; o = { teams: h ? [cpu, you] : [you, cpu], you: h, two: prefs.mode === 'versus', level: prefs.level, innings: prefs.innings }; }
    this.you = o.you; this.two = !!o.two; this.net = o.net || null; this.level = LEVELS[o.level]; this.g = new Game({ away: o.teams[0], home: o.teams[1], innings: o.innings }); this.stadium.dress(o.teams[1]); ui.net('');
    this.clearFigs(); this.timers = []; this.jogs = this.jump = this.buntAt = this.plan = null; this.paused = false; this.last = null; document.getElementById('btn-pause').textContent = this.net ? 'Menu' : 'Pause'; this.expected = 91; this.seen = { bat: 0, pitch: 0 };
    document.getElementById('menu').hidden = true; ui.show(true); audio.sfx.organ(0); const go = () => { ui.call('Play ball', '', 1.6); this.next(true); };
    if (this.two) { this.phase = 'dead'; this.jogs = this.jump = null; ui.score(this.g); this.seats('Two players, one screen', go); } else go();
  }
  quit() { this.net?.leave(); this.net = null; ui.net(''); this.timers = []; this.phase = 'menu'; this.play = null; this.paused = false; this.hideProps(); ui.close(); ui.show(false); document.getElementById('menu').hidden = false; canvas.classList.remove('aim'); this.demo(); audio.hush(false); }
  // Online: stop while the connection is down, and start again from a saved pitch.
  freeze() { if (this.phase === 'charge') this.dfig.P.holdAt = Infinity; this.paused = true; this.keys.clear(); ui.meter(null); }
  resync(s) {
    this.g.load(s.g); this.timers = []; this.jogs = this.jump = this.charge = this.play = this.plan = null; this.paused = false; this.phase = 'dead'; this.hideProps(); ui.close(); ui.mode('');
    if (this.net) { this.net.n = s.k - 1; this.net.readyAt = -1; this.net.queue = []; } document.getElementById('btn-pause').textContent = this.net ? 'Menu' : 'Pause'; ui.call('Play ball', '', 1.4); this.next();
  }
  refresh() { this.setField(); this.setBatter(); ui.score(this.g); ui.duel(this.g); }
  after(t, fn) { this.timers.push({ t, fn }); }
  get humanBats() { return !this.auto && (this.two || this.g.half === this.you); }
  get humanField() { return !this.auto && (this.two || this.g.half !== this.you); }
  get moundView() { return this.humanField && !this.two; } // two players share the hitter's view
  get follows() { return !!this.net && this.humanField; } // online, the batter's computer runs the play
  who2(half) { return `Player ${half === this.you ? 1 : 2}`; }
  // Two players: says who takes the mouse and who takes the keyboard.
  seats(title, go) {
    const T = this.g.teams, h = this.g.half;
    ui.modal(title, `<div class="seats"><div style="--main:${T[h].info.main};--trim:${T[h].info.trim}"><h3>${this.who2(h)} hits</h3><p>${T[h].info.name}</p><p>Take the mouse. Click to swing, right click for power. Bunt and Steal are on screen.</p></div>
      <div style="--main:${T[1 - h].info.main};--trim:${T[1 - h].info.trim}"><h3>${this.who2(1 - h)} pitches</h3><p>${T[1 - h].info.name}</p><p>Take the keyboard. <kbd>1</kbd>to<kbd class="r">5</kbd> pick a pitch in secret. Hold <kbd>W A S D</kbd>to aim, add <kbd>Shift</kbd>to miss the zone. Hold and release <kbd>Space</kbd>to throw.</p></div></div>`,
      [['Ready', () => { ui.close(); go(); }, true]]);
  }

  setField() {
    for (const f of this.figs.values()) f.root.visible = false;
    const d = this.def = this.g.defense(), t = 1 - this.g.half; this.dfig = {};
    for (const pos in d) {
      const p = POSITIONS[pos], f = this.dfig[pos] = this.fig(d[pos], t); f.root.visible = true; f.setMirror(d[pos].throws === 'L'); f.gear({}); f.reach = null; f.run = 0; f.throwing = 0; f.onEnd = null;
      if (pos === 'P') { f.place(0, -60.3, 0, MOUND_Y); f.setBase('set', true); }
      else { f.place(p.x, p.z, pos === 'C' ? Math.PI : Math.atan2(-p.x, -p.z)); f.setBase(pos === 'C' ? 'crouch' : 'ready', true); }
    }
    this.ump.place(0.9, 8.6, Math.PI); this.ump.setBase('umpire', true);
    this.rfig = this.g.bases.map((p, i) => {
      if (!p) return null; const f = this.fig(p, this.g.half), q = runnerXZ(i + 1.11); f.root.visible = true; f.setMirror(false); f.gear({ helmet: true, glove: false }); f.reach = null; f.run = 0;
      f.place(q.x, q.z, 0); f.setBase('ready', true); f.face(0, -56, 1, 1e3); return f;
    });
  }
  setBatter() {
    const b = this.g.batter, f = this.bfig = this.fig(b, this.g.half), L = b.bats === 'L';
    f.root.visible = true; f.reach = null; f.run = 0; f.setMirror(L); f.gear({ helmet: true, bat: true, glove: false }); f.place(L ? BOX_X : -BOX_X, BOX_Z, L ? -Math.PI / 2 : Math.PI / 2); f.setBase('stance', true);
  }

  // ---- Between pitches -----------------------------------------------------
  next(first) {
    const g = this.g; this.settle(); this.stadium.fireworks.stop(); this.play = null; this.pitch = null; this.swing = null; this.trailPts.length = 0; this.drop.visible = this.who.visible = false; this.jump = null; this.wantSteal = null; this.bunting = this.crossed = false; this.squareT = 0; this.runT = 0; this.net?.step();
    if (g.over) return this.finish();
    if (g.sideOver) return this.sideChange();
    if (!this.humanField && !this.net && fatigue(g.pitcher) > 0.5) { const i = g.field.pitchers.findIndex((p) => !p.used); if (i > 0) { g.changePitcher(1 - g.half, i); ui.call('Pitching change', `${g.pitcher.name} comes in`); } }
    this.setField(); this.setBatter(); this.stadium.focus(0, -26, 46);
    this.phase = 'set'; this.spec = null; this.charge = null; this.phaseT = 0; ui.score(g); ui.duel(g); ui.read(); this.stadium.drawBoard(g, `${g.batter.name} at bat`);
    if (!g.balls && !g.strikes) this.plan = this.humanBats || this.net ? null : cpuBuntPlan({ g, rng });
    this.camMode = this.moundView ? 'pitch' : 'bat'; this.cut = true; this.ump.root.visible = this.camMode === 'pitch';
    this.zone.visible = true; this.spot.visible = this.mark.visible = false; this.cursor.visible = this.humanBats; this.target.visible = this.moundView; canvas.classList.toggle('aim', !this.auto);
    this.ball.visible = true; ui.mode(this.humanBats && 'batting', this.humanField && 'pitching', this.two && 'two'); ui.pitches(this.two ? '' : this.pick, (k) => this.choose(k)); this.signs();
    document.getElementById('touch-act').textContent = this.humanBats ? 'Swing' : 'Pitch';
    if (this.two) ui.hint(this.seen.pitch++ < 4 ? 'Pitcher: <kbd>1</kbd>to<kbd class="r">5</kbd>picks the pitch. Hold <kbd>W A S D</kbd>to aim, then hold and release <kbd>Space</kbd>' : '');
    else if (this.humanField) {
      const tired = fatigue(g.pitcher) > 0.45 && g.field.pitchers.some((p) => !p.used);
      this.tip = tired ? 'Your pitcher is tiring. Press <kbd>B</kbd> for the bullpen.' : this.seen.pitch++ < 5 ? 'Choose a pitch and aim. Hold the mouse button, then let go in the green.' : ''; ui.hint(this.tip);
    } else {
      ui.hint(this.humanBats && this.seen.bat++ < 5 ? 'Move the target onto the ball and click just before it arrives. Right click swings harder.' : this.humanBats && stealers(g.bases).length && !this.seen.steal && (this.seen.nudge = (this.seen.nudge || 0) + 1) < 4 ? 'You have a runner on. Press <kbd>E</kbd>to steal the next base.' : '');
      if (!this.net) this.after(first ? 2 : 0.9 + rng() * 0.7, () => this.windup(choosePitch({ pitcher: g.pitcher, balls: g.balls, strikes: g.strikes, batter: g.batter, last: this.last, level: this.level, rng })));
    }
    this.net?.set();
  }
  sideChange() {
    const g = this.g; this.phase = 'dead'; this.hideProps(); ui.mode(''); ui.hint(''); ui.read(); canvas.classList.remove('aim'); this.camMode = 'crane'; this.cut = true; this.craneT = 0; this.stadium.focus(0, -120, 240);
    const T = g.teams; ui.call(`${g.half ? 'End' : 'Middle'} of the ${ord(g.inning)}`, `${T[0].info.name} ${g.score[0]}, ${T[1].info.name} ${g.score[1]}`, 3); sfx.organ(g.inning + g.half);
    this.after(3.2, () => { g.advanceHalf(); this.last = null; if (this.two) return this.seats('Switch seats', () => this.next()); ui.call(this.humanBats ? 'You’re up' : this.humanField ? 'Take the field' : 'Next up', '', 1.3); this.next(); });
  }
  finish() {
    const g = this.g; this.phase = 'over'; this.hideProps(); ui.mode(''); ui.hint(''); ui.read(); canvas.classList.remove('aim'); this.camMode = 'crane'; this.cut = true; this.craneT = 0;
    this.stadium.drawBoard(g, 'Final'); this.stadium.focus(0, -120, 240); const won = this.two || g.winner === this.you; if (won) { this.stadium.cheer.value = 1; sfx.cheer(1, 3); sfx.organ(0); } else sfx.groan();
    this.net?.over();
    ui.modal(this.two ? `${this.who2(g.winner)} wins` : won ? 'You win' : 'You lose', `<p>${g.teams[g.winner].info.name} beat the ${g.teams[1 - g.winner].info.name}, ${Math.max(...g.score)} to ${Math.min(...g.score)}${g.inning > g.innings ? ` in ${g.inning} innings` : ''}.</p>${this.net ? '<p id="net-note" role="status"></p>' : ''}${ui.boxScore(g, this.two ? [this.you, 1 - this.you] : [this.you])}`,
      [['Play again', () => { if (this.net) return this.net.askAgain(); ui.close(); this.start(); }, true], [this.net ? 'Leave game' : 'Change teams', () => this.quit()]]);
  }

  // ---- Pitching ------------------------------------------------------------
  choose(k) { if (this.phase === 'set' || this.phase === 'menu') { this.pick = k; ui.pitches(this.two ? '' : k); sfx.click(); } }
  beginCharge() { if (this.phase !== 'set' || !this.humanField || this.phaseT < 0.25 || (this.net && !this.net.clear)) return; this.net?.send('wind'); this.phase = 'charge'; this.charge = 0; this.dfig.P.play(CLIPS.pitch, { holdAt: PITCH_HOLD }); ui.hint(''); if (!this.net) this.offense(0.37); }
  endCharge() {
    if (this.phase !== 'charge' || this.charge === null || this.paused) return; const m = this.charge, g = this.g; this.charge = null; ui.meter(null); if (this.two) this.secretAim();
    const low = Math.max(0, SWEET[0] - m), high = Math.max(0, m - SWEET[1]), clean = !low && !high;
    this.spec = throwAt({ pitcher: g.pitcher, type: this.pick, x: (this.two ? this.aim2 : this.aim).x, y: (this.two ? this.aim2 : this.aim).y, miss: clean ? 0.1 : 0.14 + low * 0.45 + high * 5, effort: clamp(m / SWEET[0], 0.3, 1), rng });
    this.net?.send('pitch', { s: this.spec });
    this.release = clean ? 'Clean release' : low ? 'Released early' : 'Overthrown'; this.dfig.P.holdAt = Infinity; this.phase = 'windup';
  }
  // Online: what the other player did, as it arrives.
  theirWindup() { if (this.phase !== 'set') return; this.phase = 'charge'; this.charge = null; this.dfig.P.play(CLIPS.pitch, { holdAt: PITCH_HOLD }); ui.hint(''); this.offense(0.37); }
  theirPitch(spec) { this.theirWindup(); if (this.phase !== 'charge') return; this.spec = spec; this.dfig.P.holdAt = Infinity; this.phase = 'windup'; }
  theirBunt(on) { if (!['set', 'charge', 'windup', 'flight'].includes(this.phase)) return; this.bunting = on; this.bfig.setBase(on ? 'bunt' : this.phase === 'flight' ? 'load' : 'stance'); }
  theirSteal(list) {
    const from = list.map((r) => r[0]).filter((b) => this.g.bases[b - 1]); if (!from.length || this.jump) return; this.runT = 0; this.breakFor(from);
    for (const r of this.jump.list) r.wait = clamp(+list.find((q) => q[0] === r.start)[1] || 0, 0, 3);
  }
  theirSwing(s) {
    const p = this.pitch, left = (p.T - this.pt) / this.flow, meet = V(s.c.hit ? p.tx : s.bat.x, s.c.hit ? p.ty : s.bat.y, PLATE_Z + 0.1); this.bunting = false; this.swing = { ...s, at: 0, done: true };
    this.bfig.play(swingClip(this.bfig.toLocal(meet, V())), { speed: s.c.hit ? SWING_CONTACT / clamp(left, 0.05, 0.6) : 1 }); sfx.swish(); if (s.c.hit) this.hit = s.c;
  }
  windup(spec) { this.spec = spec; this.phase = 'windup'; this.dfig.P.play(CLIPS.pitch); this.offense(0); }
  // Two players: the pitcher aims with held keys, so nothing shows on screen.
  secretAim() {
    const v = this.moveVec(true), off = this.keys.has('shift') ? 1.65 : 1;
    this.aim2 = { x: v.x * 0.62 * off, y: (ZONE.top + ZONE.bottom) / 2 - v.z * 0.7 * off };
  }

  // ---- Stealing and bunting ------------------------------------------------
  // The pitcher has started to move: runners with the sign will break. delay
  // allows for a player holding the pitch, so letting go sooner helps the catcher.
  offense(delay) {
    this.runT = delay; const from = this.humanBats ? this.wantSteal : cpuSteal({ g: this.g, rng }); if (from?.length) this.breakFor(from);
  }
  breakFor(from) {
    this.jump = new Jump({ bases: this.g.bases, from, rng, delay: this.runT });
    if (this.net && this.humanBats) this.net.send('jump', { l: this.jump.list.map((r) => [r.start, r.wait]) });
    for (const r of this.jump.list) r.fig = this.rfig[r.start - 1]; if (!this.humanBats) ui.hint('Runner going! Let go sooner to help your catcher.');
  }
  stealSign() {
    if (!this.humanBats || !['set', 'charge', 'windup'].includes(this.phase) || this.jump) return; const from = stealers(this.g.bases);
    if (!from.length) { ui.hint(this.g.bases.some(Boolean) ? 'There is no open base to steal.' : 'There is nobody on base to steal.'); return; }
    sfx.click(); this.seen.steal = 1; this.wantSteal = this.wantSteal ? null : from;
    if (this.phase === 'set') ui.hint(''); else if (this.wantSteal) { this.runT = 0; this.breakFor(from); } // a late sign means a late start
    this.signs();
  }
  buntSign() {
    if (!this.humanBats || !['set', 'charge', 'windup', 'flight'].includes(this.phase) || this.swing || this.crossed) return;
    this.bunting = !this.bunting; sfx.click(); this.bfig.setBase(this.bunting ? 'bunt' : this.phase === 'flight' ? 'load' : 'stance'); this.signs(); this.net?.send('bunt', { on: this.bunting });
    if (this.bunting && !this.two && (this.seen.bunt = (this.seen.bunt || 0) + 1) < 4) ui.hint('Keep the target on the ball. No click needed. Hold it left or right of the ball to steer the bunt.');
  }
  signs() { ui.signs(this.humanBats && stealers(this.g.bases).length > 0, !!(this.wantSteal || this.jump), this.bunting); }
  // Runners and corner infielders on the move while the pitch is on its way.
  stepSigns(dt) {
    if (this.jump) {
      this.jump.step(dt);
      for (const r of this.jump.list) { const q = runnerXZ(r.s), n = runnerXZ(Math.min(4, r.s + 0.1)); if (r.wait > 0) continue; r.fig.root.position.set(q.x, 0, q.z); r.fig.run = r.v; r.fig.setBase('stand'); r.fig.face(n.x, n.z, dt / this.rate, 14); }
      const still = this.g.bases.map((p, i) => p && !this.jump.list.some((r) => r.start === i + 1) && { s: i + 1.11 }).filter(Boolean); ui.runners({ live: () => [...still, ...this.jump.list], outs0: this.g.outs, outs: 0 });
    }
    if (this.bunting && this.phase !== 'set') {
      this.squareT += dt; this.shift = chargeIn(this.squareT);
      for (const pos in this.shift) { const f = this.dfig[pos], q = this.shift[pos]; f.root.position.set(q.x, 0, q.z); f.run = this.squareT > 0.1 && this.squareT < 1.5 ? 12 : 0; }
    }
  }

  throwPitch() {
    const g = this.g, s = this.spec, p = this.pitch = makePitch(s); this.stuff = s.stuff; this.phase = 'flight'; this.pt = 0; this.crossed = false; this.hit = null; this.swing = null; this.last = p.type; this.trailPts.length = 0;
    this.flow = this.humanBats ? this.level.flow : this.net ? p.T / (p.T / this.level.flow + this.net.lag) : 0.74; this.flight = p.T / this.flow; this.target.visible = false;
    this.ball.getWorldPosition(this.hand || (this.hand = V())); const o = p.at(0); this.hand.sub(V(o.x, o.y, o.z)); // from the pitcher's hand onto its path
    const P = this.dfig.P; P.onEnd = () => { P.rebase(PITCH_TRAVEL); P.root.position.y = 0; P.setBase('ready'); };
    if (this.plan && g.strikes < 2) { this.buntAt = cpuBunt({ pitch: p, batter: g.batter, level: this.level, rng }); this.bunting = true; }
    this.bfig.setBase(this.bunting ? 'bunt' : 'load');
    if (!this.humanBats && !this.bunting && !this.net) {
      const sw = cpuSwing({ pitch: { ...p, stuff: s.stuff }, batter: g.batter, balls: g.balls, strikes: g.strikes, level: this.level, expected: this.expected, rng });
      if (sw) this.swing = { at: this.flight - SWING_CONTACT, bat: { x: p.tx + sw.ex, y: p.ty + sw.ey }, te: sw.te, power: sw.power };
    }
    this.expected = this.expected * 0.6 + p.mph * 0.4;
  }
  doSwing(power) { // the player's click
    if (this.phase !== 'flight' || !this.humanBats || this.swing || this.crossed) return;
    const left = this.flight - this.pt / this.flow; if (this.bunting) { this.bunting = false; this.signs(); }
    this.swing = { at: 0, bat: { ...this.aim }, te: (LAT - left) / this.level.window, power, left, mine: true };
    this.startSwing();
  }
  startSwing() {
    const s = this.swing, p = this.pitch, b = this.g.batter; s.done = true;
    const c = s.c = contact({ ball: { x: p.tx, y: p.ty }, bat: s.bat, te: s.te, size: cursorSize(b, this.level, s.power), batter: b, power: s.power, mph: p.mph, rng });
    const meet = V(c.hit ? p.tx : s.bat.x, c.hit ? p.ty : s.bat.y, PLATE_Z + 0.1), local = this.bfig.toLocal(meet, V());
    const left = s.mine ? s.left : SWING_CONTACT; this.bfig.play(swingClip(local), { speed: c.hit ? SWING_CONTACT / clamp(left, 0.05, 0.3) : 1 }); sfx.swish();
    if (c.hit) this.hit = c; this.net?.swing(s);
    if (s.mine) {
      const t = s.te < -0.3 ? 'Early' : s.te > 0.3 ? 'Late' : 'Good timing', d = p.ty - s.bat.y, w = Math.abs(d) < 0.14 ? '' : d > 0 ? 'Under the ball' : 'On top of the ball';
      ui.read([[t], ...(w ? [[w]] : []), ...(c.hit ? [[`${Math.round(c.ev)} mph off the bat`, c.ev > 98]] : [])]);
    }
  }
  cross() {
    this.crossed = true; const p = this.pitch;
    if (this.follows) this.theirBuntBall(); else if (this.bunting) this.layDown(); if (this.net && this.humanBats) this.net.cross(this.swing);
    this.mark.position.set(p.tx, p.ty, PLATE_Z); this.mark.visible = true; this.spot.visible = false;
    if (!this.swing?.mine) ui.read([[`${Math.round(p.mph)} mph ${PITCHES[p.type].name.toLowerCase()}`], ...(this.humanField ? [[this.release]] : [])]);
    if (this.hit) return this.goLive(this.hit);
    const side = this.g.batter.bats === 'R' ? -1 : 1; this.hbp = !this.swing && p.tx * side > 1.55 && p.tx * side < 3.3 && p.ty > 0.6 && p.ty < 5.6;
    if (this.hbp) this.judge();
  }
  theirBuntBall() { const q = this.net.rem.cross.bunt; if (this.bunting && !q) this.bfig.setBase('stand'); this.bunting = !!q; if (q) { this.swing = { done: true, bunt: true, bat: q.bat, c: q.c, power: false }; this.hit = q.c.hit ? q.c : null; } }
  layDown() { // the pitch reaches a bunting batter
    const p = this.pitch, b = this.g.batter, mine = this.humanBats, at = mine ? { ...this.aim } : this.buntAt && { x: p.tx + this.buntAt.ex, y: p.ty + this.buntAt.ey };
    if (!at) { this.bunting = false; this.bfig.setBase('stand'); return; }
    const c = bunt({ ball: { x: p.tx, y: p.ty }, bat: at, size: buntSize(b, this.level), batter: b, mph: p.mph, rng }); this.swing = { done: true, bunt: true, bat: at, c, power: false, mine };
    if (c.hit) this.hit = c; else if (mine) ui.read([['Missed the bunt']]);
  }
  judge() {
    const g = this.g, p = this.pitch, side = g.half; this.phase = 'after'; this.phaseT = 0; if (this.hbp) sfx.bounce(); else sfx.glove();
    const kind = this.hbp ? 'hbp' : this.swing ? 'swinging' : inZone(p.tx, p.ty) ? 'called' : 'ball', bases = [...g.bases], r = g.pitch(kind); let t = 1.05;
    if (r.type === 'ball') ui.call('Ball', `${g.balls} and ${g.strikes}`, 0.9);
    else if (r.type === 'strike') { ui.call(kind === 'called' ? 'Strike' : this.swing.bunt ? 'Missed bunt' : 'Swing and a miss', `${g.balls} and ${g.strikes}`, 0.9); }
    else if (r.type === 'strikeout') { ui.call('Strikeout', `${r.batter.name} ${kind === 'called' ? 'caught looking' : 'goes down swinging'}`, 1.7); t = 1.9; this.mood(this.humanField, 0.6); this.bfig.setBase('stand'); }
    else { ui.call(r.type === 'walk' ? 'Walk' : 'Hit by pitch', r.runs ? 'A run scores' : `${r.batter.name} takes first`, 1.7); t = 2.1; this.jog(bases); if (r.runs) this.mood(side === this.you, 0.7); }
    ui.score(g); this.stadium.drawBoard(g, r.type === 'strikeout' ? 'Strikeout' : `${g.batter.name} at bat`);
    // Any stealing runner who wasn't simply given the base now has to beat the throw.
    if (this.jump && !this.hbp && !g.over && !g.sideOver) {
      const stay = g.bases.map((q, i) => (q && q === bases[i] ? q : null));
      if (this.jump.list.some((j) => stay[j.start - 1] === j.player)) return this.goSteal(stay, g.bases.map((q, i) => (stay[i] ? null : q)));
    }
    this.after(t, () => this.next());
  }
  goSteal(stay, given) {
    const g = this.g; this.given = given; this.phase = 'live'; this.phaseT = 0; this.acc = 0; this.hideLive(); ui.hint(this.moundView ? 'Throw with <kbd>1</kbd><kbd>2</kbd><kbd>3</kbd><kbd>4</kbd>or let your catcher decide.' : '');
    this.play = this.makePlay({ steal: true, jump: this.jump, runners: stay, lefty: this.bfig.player.bats === 'L' });
    for (const r of this.play.runners) r.fig = this.rfig[r.start - 1]; this.jump = null;
    this.liveView();
  }
  makePlay(o) {
    o = { defense: this.def, outs: this.g.outs, rng, humanField: this.humanField || !!this.net, fieldSkill: this.humanBats && !this.two && !this.net ? this.level.cpuField : 1, ...o };
    return this.follows ? new Mirror(o, this.net.rem.snaps, this.g.bat.lineup) : new Play(o);
  }
  hideLive() { this.zone.visible = this.cursor.visible = this.target.visible = this.mark.visible = this.spot.visible = false; canvas.classList.remove('aim'); }
  liveView() {
    this.camMode = 'live'; this.camT = 0; this.cut = this.moundView; this.opening = true; ui.want(0);
    ui.mode(this.humanField && 'fielding', this.humanBats && 'running', this.two && 'two');
  }
  endSteal() {
    const g = this.g, p = this.play, R = p.result, side = g.half, base = ['', 'first', 'second', 'third', 'home']; R.bases = R.bases.map((q, i) => q || this.given[i]); g.steal(R);
    this.phase = 'dead'; this.phaseT = 0; ui.mode(''); ui.hint(''); const got = R.steals.filter((s) => !s.out && s.to > s.from), out = R.steals.find((s) => s.out), runs = R.runs.length;
    if (out) ui.call('Caught stealing', `${out.player.name}, ${R.touches.join('-')}`, 1.9);
    else if (got.length) { ui.call(got.length > 1 ? 'Double steal' : got[0].from === 3 ? 'Steals home' : 'Stolen base', got.length > 1 ? 'Everybody is safe' : `${got[0].player.name} takes ${base[got[0].to]}${R.errors ? ' on a bad throw' : ''}`, 1.9); this.mood(this.humanBats, runs ? 0.9 : 0.5); }
    ui.score(g); this.stadium.drawBoard(g, out ? 'Caught stealing' : 'Stolen base'); this.after(1.9 + (g.over ? 0.8 : 0), () => this.next());
  }
  mood(good, size) { if (good || this.auto || this.two) { sfx.cheer(size, 0.6 + size * 1.6); this.stadium.cheer.value = Math.max(this.stadium.cheer.value, size); } else sfx.groan(); }
  jog(bases) { // batter and any pushed runners stroll up a base
    this.jogs = []; const f = this.bfig, add = (fig, s) => this.jogs.push({ fig, s, to: Math.floor(s) + 1 });
    this.after(0.5, () => { f.gear({ helmet: true, glove: false }); const at = (b) => this.jump?.list.find((r) => r.start === b)?.s ?? b + 0.11; add(f, 0); if (bases[0]) { add(this.rfig[0], at(1)); if (bases[1]) { add(this.rfig[1], at(2)); if (bases[2]) add(this.rfig[2], at(3)); } } });
  }

  // ---- Ball in play --------------------------------------------------------
  // The exact frame the ball meets the bat. The sound, the freeze and the zoom
  // all start here, with the bat drawn on the ball.
  impact(c) {
    if (c.bunt) sfx.tick(); else sfx.bat(c.q, c.ev); if (c.tip) sfx.tick();
    this.stop = hitStop(c); this.sinceHit = 0; this.zoomBy = calm.matches ? 0 : zoomSize(c); if (!this.stop) return;
    const p = this.pitch; this.meet.set(p.tx, p.ty, PLATE_Z + 0.1); this.ball.position.copy(this.meet); if (this.bfig.clip) this.bfig.ct = SWING_CONTACT;
  }
  goLive(c) {
    const g = this.g; this.impact(c); this.shot = shotKind(c); this.land = landing(c.traj); if (this.level.arc) this.arc.draw(c.traj);
    this.phase = 'live'; this.phaseT = 0; this.acc = 0; this.hitInfo = c; this.hideLive();
    this.play = this.makePlay({ traj: c.traj, runners: g.bases, batter: g.batter, bunt: !!c.bunt, jump: this.jump, shift: this.bunting ? chargeIn(this.squareT) : {} }); this.jump = null;
    for (const r of this.play.runners) r.fig = r === this.play.batter ? this.bfig : this.rfig[r.start - 1];
    this.liveView();
    if (c.traj.foul) ui.mode(''); else { if (c.ev > 92 && c.la > 8) this.mood(this.humanBats, 0.45); }
    ui.hint(c.traj.foul || this.two ? '' : this.humanField ? 'Throw with <kbd>1</kbd><kbd>2</kbd><kbd>3</kbd><kbd>4</kbd> or let your fielders decide.' : '');
    this.batGone = false;
  }
  order(b) { if (this.phase === 'live' && this.humanField) { if (this.follows) { this.net.send('order', { b }); this.play.want(b); } else this.play.wantBase = b; ui.want(b); sfx.click(); } }

  stepLive(dt) {
    const p = this.play;
    if (this.follows) { this.net.move(this.moveVec()); p.step(dt); }
    else { p.move = this.humanField ? this.moveVec() : this.net ? this.net.rem.move : null; this.acc += dt; while (this.acc >= TICK && !p.over) { p.step(TICK); this.acc -= TICK; } this.net?.stream(p); }
    for (const e of p.events.splice(0)) this.onEvent(e);
    this.syncPlay(dt); ui.runners(p); if (this.stop > 0) this.ball.position.copy(this.meet);
    if (!p.wantBase) ui.want(0);
    if (p.over && this.phase === 'live') this.endPlay();
  }
  onEvent(e) {
    const mine = this.humanField;
    switch (e.type) {
      case 'bounce': sfx.bounce(); break;
      case 'wall': sfx.wall(); break;
      case 'catch': sfx.glove(); this.mood(mine, 0.4); break;
      case 'field': case 'receive': sfx.glove(); break;
      case 'throw': { const f = this.dfig[e.f.pos]; f.throwing = 0.6; f.throwAt = e.base; f.play(CLIPS.throw); break; }
      case 'out': if (e.how !== 'fly') { ui.call('Out', `at ${['', 'first', 'second', 'third', 'home'][e.base]}`, 1.1); this.mood(mine, 0.45); } break;
      case 'error': ui.call('Error', e.wild ? 'The throw gets away' : `${e.f.player.name} can’t handle it`, 1.1); break;
      case 'deflect': sfx.tick(); break;
      case 'score': this.mood(!mine, 0.7); break;
      case 'homer': this.mood(!mine, 1); if (this.humanBats || this.auto) this.stadium.celebrate(this.g.teams[this.g.half].info, sfx.firework); break;
    }
  }
  syncPlay(dt) {
    const p = this.play, b = p.ball, bp = V(b.x, b.y, b.z);
    if (this.phase !== 'homer') this.ball.position.copy(bp);
    for (const f of p.fielders) {
      const g = this.dfig[f.pos], v = Math.hypot(f.vx, f.vz); g.root.position.set(f.x, f.pos === 'P' ? this.moundY(f.x, f.z) : 0, f.z); g.run = p.over && this.phase !== 'homer' ? 0 : v; g.throwing = Math.max(0, (g.throwing || 0) - dt);
      const near = Math.hypot(b.x - f.x, b.z - f.z);
      if (g.throwing > 0) { const B = BASES[g.throwAt]; g.face(B.x, B.z, dt, 22); }
      else if (v > 2.5) g.face(f.x + f.vx, f.z + f.vz, dt, 12); else g.face(b.x, b.z, dt, 9);
      const want = (b.state === 'loose' && f === p.chaser && near < 11 && b.y < 10) || (b.state === 'thrown' && p.th.to === f && near < 16);
      g.reach = want ? this.clampReach(g.toLocal(bp, V())) : null; g.reachK = clamp((want ? 1 : 0) * (1.25 - near / 14), 0, 1);
      if (!g.clip) g.setBase(f.role === 'idle' && v < 1 && !p.over ? 'ready' : 'stand');
      if (b.holder === f) { g.handWorld(this.ball.position, !(g.throwing > 0 && g.ct > 0.1)); }
    }
    for (const r of p.runners) {
      const g = r.fig; if (!g) continue;
      if (r === p.batter) { if (p.t < 0.36) continue; if (!this.batGone) { this.batGone = true; g.clip = null; g.gear({ helmet: true, glove: false }); } }
      if (r.state === 'out') { r.gone = (r.gone || 0) + dt; g.run = r.gone > 0.7 && r.how !== 'fly' ? 9 : 0; g.setBase('stand'); if (g.run) { const h = g.root.position; g.face(h.x > 0 ? 70 : -70, -20, dt, 5); g.root.translateZ(9 * dt); } continue; }
      if (r.state === 'scored') { r.gone = (r.gone || 0) + dt; if (r.gone < 1.6) { g.run = 13; g.face(12, 26, dt, 6); g.root.translateZ(13 * dt); } else { g.run = 0; g.setBase('stand'); } continue; }
      const q = runnerXZ(r.s), k = r === p.batter ? clamp((r.s * 90) / 14, 0, 1) : 1, x = lerp(g.root.position.x, q.x, k === 1 ? 1 : k * 0.3), z = lerp(g.root.position.z, q.z, k === 1 ? 1 : k * 0.3);
      g.root.position.set(x, 0, z); g.run = r.v; g.setBase('stand');
      if (r.v > 2) { const n = runnerXZ(clamp(r.s + (r.dir || 1) * 0.12, 0, 4)); g.face(n.x, n.z, dt, 11); } else g.face(b.x, b.z, dt, 6);
    }
    const c = this.dfig.C; if (p.t < 0.4) c.setBase('crouch');
    const loose = b.state === 'loose' && !p.over, fly = loose && !p.bounced && p.traj.land && p.traj.apex > 12 && !p.traj.over;
    this.drop.visible = !!fly && !p.traj.foul; if (fly) { this.drop.position.x = p.traj.land.x; this.drop.position.z = p.traj.land.z; this.drop.scale.setScalar((1 + Math.sin(p.t * 9) * 0.12) * (0.8 + Math.hypot(p.traj.land.x, p.traj.land.z) / 220)); }
    const act = this.humanField && !p.over ? (b.holder || (loose ? p.chaser : p.th?.to)) : null; this.who.visible = !!act; if (act) this.who.position.set(act.x, 0.1, act.z);
  }
  clampReach(v) { v.y = clamp(v.y, 0.4, 7.4); v.z = Math.max(0.2, v.z); return v; }
  moundY(x, z) { const d = Math.hypot(x, z + 60.5); return MOUND_Y * clamp((9 - d) / 6.4, 0, 1); }

  endPlay() {
    if (this.play.steal) return this.endSteal();
    const g = this.g, p = this.play, R = p.result, side = g.half; const before = [...g.score], hitter = g.batter, fan = g.play(R); const runs = g.score[side] - before[side];
    this.phase = 'dead'; this.phaseT = 0; ui.mode(''); ui.hint(''); let t = 1.9;
    const chain = R.touches.map((n) => n).join('-'), name = (n) => POS_NAMES[['', 'P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'][n]], rs = runs ? `${runs} run${runs > 1 ? 's' : ''} score${runs > 1 ? '' : 's'}` : '';
    const words = { single: 'Single', double: 'Double', triple: 'Triple', homer: 'Home run', groundout: 'Ground out', flyout: 'Fly out', lineout: 'Line out', popout: 'Pop out', foulout: 'Foul out', doubleplay: 'Double play', fielderschoice: 'Fielder’s choice', error: 'Safe on an error', foul: 'Foul ball', sacbunt: 'Sacrifice bunt' };
    if (R.bunt && R.kind === 'single') words.single = 'Bunt single';
    let small = R.hit ? hitter.name : R.kind === 'doubleplay' || R.kind === 'groundout' || R.kind === 'sacbunt' ? chain : R.caught ? `to ${name(R.touches[0])}` : '';
    if (R.kind === 'homer') { const e = p.tr0.samples[p.tr0.overAt] || p.tr0.samples.at(-1), far = Math.round(Math.hypot(e.x, e.z) + Math.max(0, e.y - 5) * 1.15 + 8); small = `${hitter.name}, ${far} feet`; if (runs === 4) words.homer = 'Grand slam'; }
    if (rs && R.kind !== 'homer' || runs > 1) small += (small ? '. ' : '') + rs;
    ui.call(words[R.kind], small, R.kind === 'foul' ? 0.9 : 2);
    if (fan) { ui.call('Strikeout', `${hitter.name} bunts foul with two strikes`, 1.9); ui.score(g); this.mood(this.humanField, 0.5); }
    else if (R.kind === 'foul') { t = 1.0; }
    else { ui.score(g); if (g.half === side && !g.sideOver) ui.bases(g.bases); this.stadium.drawBoard(g, words[R.kind]); if (R.hit && R.hit < 4) this.mood(this.humanBats, 0.35 + R.hit * 0.12); }
    if (R.kind === 'homer') { this.phase = 'homer'; this.camT = 0; t = 6.5; for (const r of p.runners) { r.state = 'on'; r.target = 4; } sfx.organ(1); }
    if (g.over) t += 0.8; this.after(t, () => this.next());
  }
  stepHomer(dt) {
    const p = this.play; p.tt += dt; const q = sampleAt(p.tr0, p.tt); if (p.tt * 60 < p.tr0.samples.length) this.ball.position.set(q.x, q.y, q.z); else this.ball.visible = false;
    for (const f of p.fielders) { const h = POSITIONS[f.pos], x = h.x - f.x, z = h.z - f.z, d = Math.hypot(x, z), v = d > 1 && this.camT > 0.9 ? 7 / d : 0; f.vx = x * v; f.vz = z * v; f.x += f.vx * dt; f.z += f.vz * dt; } // the fielders walk back to their places, off the bags
    for (const r of p.runners) if (r.state === 'on') { r.v = 19; r.dir = 1; r.s += (19 * dt) / 90; if (r.s >= 4) { r.s = 4; r.state = 'scored'; } }
    this.syncPlay(dt); if (!this.ball.visible) for (const f of p.fielders) this.dfig[f.pos].setBase('stand');
  }

  // ---- Every frame ---------------------------------------------------------
  frame(dt) {
    if (this.paused) return this.draw();
    ui.tick(dt); this.net?.tick(dt); this.sinceHit += dt;
    // Hit-stop: the game's own clock waits, to the millisecond at any frame rate. Everything after this line runs late, never differently.
    const real = dt; if (this.stop > 0) { const held = Math.min(dt, this.stop); this.stop = this.stop - held < 1e-6 ? 0 : this.stop - held; dt -= held; }
    this.phaseT = (this.phaseT || 0) + dt; const before = this.phase;
    for (const t of [...this.timers]) if ((t.t -= dt) <= 0) { this.timers.splice(this.timers.indexOf(t), 1); t.fn(); }
    this.keyAim(dt);
    this.rate = this.phase === 'flight' ? this.flow : 1; if (['set', 'charge', 'windup', 'flight'].includes(this.phase)) { this.stepSigns(dt * this.rate); if (this.bunting) this.holdBat(); }
    if (this.phase === 'charge' && this.charge !== null) { this.charge += dt / 0.95; ui.meter(this.charge); if (this.charge >= 1.18) this.endCharge(); }
    else if (this.phase === 'windup' && this.dfig.P.ct >= PITCH_RELEASE) this.throwPitch();
    else if (this.phase === 'flight') this.stepFlight(dt);
    else if (this.phase === 'live') this.stepLive(dt);
    else if (this.phase === 'homer') this.stepHomer(dt);
    else if (this.phase === 'dead' && this.play) { for (const f of this.play.fielders) f.vx = f.vz = 0; this.syncPlay(dt); if (this.play.result.kind === 'foul') { const p = this.play; p.tt += dt; if (p.tt * 60 < p.tr0.samples.length) { const q = sampleAt(p.tr0, p.tt); this.ball.position.set(q.x, q.y, q.z); } } }
    if (this.stop > 0 && before === 'flight') dt = 0; // contact was this frame: draw the swing exactly where it met the ball
    if (this.arc.on && this.play) { const p = this.play; this.arc.update(p.tt, dt, p.bounced || p.ball.state !== 'loose' || p.traj !== p.tr0 || p.tt > this.arc.time); }
    if (this.jogs) for (const j of this.jogs) { j.s = Math.min(j.to, j.s + (15 * dt) / 90); const q = runnerXZ(j.s), h = j.fig.root.position; j.fig.run = j.s < j.to ? 11 : 0; j.fig.setBase('stand'); j.fig.face(BASES[j.to].x, BASES[j.to].z, dt, 9); h.x += (q.x - h.x) * Math.min(1, dt * 6); h.z += (q.z - h.z) * Math.min(1, dt * 6); }
    if (this.phase === 'set') this.jogs = null;
    if (['set', 'charge', 'windup'].includes(this.phase)) { const P = this.dfig.P; P.handWorld(this.ball.position); }
    for (const f of [...this.figs.values(), this.ump]) if (f.root.visible) f.update(dt);
    if (this.humanBats !== undefined && this.phase !== 'menu') { const c = this.bunting ? buntSize(this.g.batter, this.level) : cursorSize(this.g.batter, this.level, !this.two && this.keys.has('shift')); this.cursor.position.set(this.aim.x, this.aim.y, PLATE_Z); this.cursor.scale.set(c.rx, c.ry, 1); this.target.position.set(this.aim.x, this.aim.y, PLATE_Z); }
    this.stadium.update(real, (innerHeight * this.dpr) / (2 * Math.tan((this.cam.fov * Math.PI) / 360))); this.camera(dt); this.ballLook(); this.draw();
  }
  holdBat() { // the bat follows the hitter's target, or the computer's guess at the ball
    const p = this.pitch, a = this.humanBats ? this.aim : p && this.buntAt ? { x: p.tx + this.buntAt.ex, y: p.ty + this.buntAt.ey } : { x: 0, y: 2.6 };
    holdBunt(this.bfig.toLocal(V(a.x, a.y, PLATE_Z), V()));
  }
  stepFlight(dt) {
    const p = this.pitch; this.pt += dt * this.flow;
    if (this.swing && !this.swing.done && this.pt / this.flow >= this.swing.at) this.startSwing();
    const rem = this.follows && this.net.rem; if (rem?.swing && !this.swing) this.theirSwing(rem.swing);
    if (rem && !rem.cross && !this.crossed) this.pt = Math.min(this.pt, p.T - 0.002); // the batter's answer is still on its way
    if (!this.crossed && this.pt >= p.T) { this.cross(); if (this.phase !== 'flight') return; }
    const b = p.at(this.pt), h = clamp(1 - this.pt / 0.17, 0, 1) ** 2; this.ball.position.set(b.x + this.hand.x * h, b.y + this.hand.y * h, b.z + this.hand.z * h);
    if (this.humanBats && !this.crossed && this.pt / p.T > this.level.marker) { this.spot.visible = true; this.spot.position.set(p.tx, p.ty, PLATE_Z); }
    const c = this.dfig.C, end = p.at(p.T * 1.06); c.reach = this.clampReach(c.toLocal(V(end.x, end.y, 3.3), V())); c.reachK = clamp(this.pt / p.T * 1.6 - 0.3, 0, 1);
    if (this.crossed && b.z >= 2.9) { this.ball.position.set(b.x, b.y, 2.9); this.judge(); }
  }
  ballLook() {
    const b = this.ball, on = b.visible, d = b.position.distanceTo(this.cam.position), px = (0.25 / (2 * d * Math.tan((this.cam.fov * Math.PI) / 360))) * innerHeight;
    b.scale.setScalar(clamp((this.phase === 'live' || this.phase === 'homer' ? 7 : 6.5) / px, 1, 9));
    const air = on && ['flight', 'live', 'homer'].includes(this.phase) && !this.play?.ball.holder;
    this.shade.visible = air && b.position.y > 0.4; this.shade.position.set(b.position.x, 0.09, b.position.z); this.shade.scale.setScalar(0.5 + b.scale.x * 0.25 + Math.min(2, b.position.y * 0.02));
    if (air) this.trailPts.unshift(b.position.clone()); else if (this.trailPts.length) this.trailPts.pop(); if (this.trailPts.length > 22) this.trailPts.length = 22;
    const m = new THREE.Matrix4(); for (let i = 0; i < 22; i++) { const q = this.trailPts[i], s = q ? b.scale.x * (1 - i / 22) : 0; m.makeScale(s, s, s); if (q) m.setPosition(q); this.trail.setMatrixAt(i, m); } this.trail.instanceMatrix.needsUpdate = true;
  }

  camera(dt) {
    if (this.stop > 0 || (!dt && this.camMode === 'live')) return this.lens(); // hold the view during the freeze; only the zoom moves
    const a = this.aspect, w = this.want || (this.want = { p: V(), l: V(), f: 35, k: 6 }); this.camT = (this.camT || 0) + dt; w.k = 6;
    if (this.opening) { this.opening = false; this.stadium.focus(0, -140, 235); }
    if (this.camMode === 'menu' || this.camMode === 'crane') {
      this.craneT = (this.craneT || 0) + dt; const s = Math.sin(this.craneT * 0.07);
      if (this.camMode === 'menu') { w.p.set(-41 + s * 2.2, 5.3, 34); w.l.set(-41.6 + s * 0.6, 4.35, 12.6); w.f = 35; } else { w.p.set(52 - this.craneT * 3, 26 + this.craneT * 1.5, 14); w.l.set(-20, 6, -170); w.f = 40; } w.k = 50;
    } else if (this.camMode === 'bat') { w.p.set(0, 7.5, 12.2); w.l.set(0, 2.9, -8); w.f = clamp(37 * Math.max(1, 1.05 / a), 20, 62); w.k = 8; }
    else if (this.camMode === 'pitch') { w.p.set(-38, 25, -330); w.l.set(0.7, 2.75, 0); w.f = 2 * Math.atan(Math.max(7.6, 9.8 / a) / 332) * 57.3; }
    else {
      const p = this.play, homer = this.phase === 'homer', show = homer && this.stadium.fireworks.mesh.visible;
      if (homer && this.camT > (show ? 3.4 : 2.6)) { const r = p.batter.fig.root.position; if (!this.trot) { this.trot = true; this.cut = true; } w.p.set(r.x * 0.55 + 6, 7, r.z * 0.55 + 14); w.l.set(r.x, 3.6, r.z); w.f = clamp(2 * Math.atan(7.5 / w.p.distanceTo(w.l)) * 57.3, 9, 40) * Math.max(1, 0.9 / a); w.k = 7; }
      else if (show && this.camT > 0.4) { w.p.set(this.land.x * 0.12, 32, 62); w.l.set(this.land.x * 0.45, 92, -430); w.f = 36 * Math.max(1, 1.2 / a); w.k = 2.6; } // up to the fireworks
      else { const air = homer || (p && !p.bounced && p.traj === p.tr0 && p.ball.state === 'loose'); frameShot(this.shot, this.ball.position, air ? this.land : null, a, w); if (this.camT < 0.6 && !this.humanField) w.k = Math.min(w.k, 3.6); }
    }
    if (this.camMode !== 'live') this.trot = false;
    const m = this.moving;
    if (this.cut) { // a short fade from dark softens the jump, except when the ball has just been hit
      if (!calm.matches && this.camMode !== 'menu' && this.pos.distanceTo(w.p) > 4 && (this.camMode !== 'live' || this.trot)) dip.animate([{ opacity: 0.85 }, { opacity: 0 }], { duration: 260, easing: 'ease-out' });
      this.pos.copy(w.p); this.look.copy(w.l); this.fov = w.f; m.p.set(0, 0, 0); m.l.set(0, 0, 0); m.f = 0; this.cut = false;
    }
    const q = this.one || (this.one = { x: 0, v: 0 }), go = (x, v, goal) => { q.x = x; q.v = v; spring(q, goal, w.k, dt); };
    for (const n of ['x', 'y', 'z']) { go(this.pos[n], m.p[n], w.p[n]); this.pos[n] = q.x; m.p[n] = q.v; go(this.look[n], m.l[n], w.l[n]); this.look[n] = q.x; m.l[n] = q.v; }
    go(this.fov, m.f, w.f); this.fov = q.x; m.f = q.v;
    if (this.camMode === 'live' && !this.ump.root.visible && this.pos.z > 20) this.ump.root.visible = true; // once the camera is behind him
    this.lens();
  }
  lens() {
    const c = this.cam; c.fov = this.fov * (1 - this.zoomBy * zoomAt(this.sinceHit)); c.position.copy(this.pos); c.lookAt(this.look);
    const off = this.camMode === 'menu' && innerWidth > 900 ? -Math.min(560, innerWidth) / 2 : 0;
    if (off) c.setViewOffset(innerWidth, innerHeight, off, 0, innerWidth, innerHeight); else c.clearViewOffset(); // also updates the projection
  }
  draw() {
    const c = this.cam, px = innerHeight * this.dpr; c.updateMatrixWorld(); view.setFromProjectionMatrix(VP.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
    for (const f of [...this.figs.values(), this.ump]) if (f.root.visible) f.detail(c, px, view); this.stadium.crowd.detail(c, px, view); this.renderer.render(this.scene, c);
  }
  resize() { this.aspect = innerWidth / innerHeight; this.cam.aspect = this.aspect; this.renderer.setPixelRatio(this.dpr); this.renderer.setSize(innerWidth, innerHeight, false); this.cam.updateProjectionMatrix(); }

  // ---- Input ---------------------------------------------------------------
  point(e, lift = 0) {
    const n = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - ((e.clientY - lift) / innerHeight) * 2); this.cam.updateMatrixWorld();
    const r = this.ray || (this.ray = new THREE.Raycaster()); r.setFromCamera(n, this.cam); const o = r.ray.origin, d = r.ray.direction, t = (PLATE_Z - o.z) / d.z;
    if (t > 0) { this.aim.x = clamp(o.x + d.x * t, -2.6, 2.6); this.aim.y = clamp(o.y + d.y * t, 0.2, 5.2); }
  }
  keyAim(dt) {
    if (this.phase === 'live' || this.phase === 'menu' || this.two) return; const K = this.keys, s = 2.6 * dt, m = this.camMode === 'pitch' ? -1 : 1;
    if (K.has('arrowleft')) this.aim.x -= s * m; if (K.has('arrowright')) this.aim.x += s * m; if (K.has('arrowup')) this.aim.y += s; if (K.has('arrowdown')) this.aim.y -= s;
    this.aim.x = clamp(this.aim.x, -2.6, 2.6); this.aim.y = clamp(this.aim.y, 0.2, 5.2);
  }
  moveVec(rest) {
    const K = this.keys, x = (K.has('d') || K.has('arrowright') ? 1 : 0) - (K.has('a') || K.has('arrowleft') ? 1 : 0), z = (K.has('s') || K.has('arrowdown') ? 1 : 0) - (K.has('w') || K.has('arrowup') ? 1 : 0), l = Math.hypot(x, z);
    return rest ? { x, z } : l ? { x: x / l, z: z / l } : null;
  }
  press(power, key) { // with two players the mouse only hits and the keyboard only pitches
    if (this.paused || ui.open) return; const bat = !this.two || !key, arm = !this.two || key;
    if (this.humanBats && this.phase === 'flight') { if (bat) this.doSwing(power); } else if (this.phase === 'set') { if (arm) this.beginCharge(); } else if (['after', 'dead', 'homer'].includes(this.phase) && this.phaseT > 0.55 && this.timers.length === 1) this.timers[0].t = Math.min(this.timers[0].t, 0.02); }

  pause() {
    if (this.phase === 'menu' || this.phase === 'over' || ui.open) return; if (this.net) return this.netMenu(); if (this.phase === 'charge') this.endCharge(); this.paused = true; this.keys.clear(); audio.hush(true);
    const back = () => { ui.close(); this.paused = false; audio.hush(false); }, g = this.g, pen = this.humanField && this.phase === 'set';
    ui.modal('Paused', ui.lineScore(g), [['Resume', back, true], ...(pen ? [['Bullpen', () => this.bullpen()]] : []), ['How to play', () => ui.help(() => { ui.close(); this.pause(); })],
      [prefs.muted ? 'Turn sound on' : 'Turn sound off', () => { prefs.muted = !prefs.muted; audio.mute(prefs.muted); save(); ui.close(); this.pause(); }],
      ['Quit game', () => ui.modal('Quit this game?', '<p>The score will be lost.</p>', [['Keep playing', back, true], ['Quit game', () => this.quit()]])]]);
  }
  netMenu() { // an online game can't be paused, but the next pitch waits
    const N = this.net, back = () => N.closeMenu();
    N.menu([['Back to the game', back, true], ...(this.humanField && this.phase === 'set' ? [['Bullpen', () => { back(); this.bullpen(); }]] : []), ['How to play', () => ui.help(() => this.netMenu())],
      [prefs.muted ? 'Turn sound on' : 'Turn sound off', () => { prefs.muted = !prefs.muted; audio.mute(prefs.muted); save(); this.netMenu(); }],
      ['Leave game', () => ui.modal('Leave this game?', '<p>Your opponent can finish it against the computer.</p>', [['Keep playing', back, true], ['Leave game', () => this.quit()]])]]);
  }
  bullpen() {
    if (!this.humanField || this.phase !== 'set' || (this.net && !this.net.clear)) return; if (!this.net) { this.paused = true; audio.hush(true); } const back = () => { ui.close(); this.paused = false; audio.hush(false); };
    ui.bullpen(this.g.field, (i) => { if (this.g.changePitcher(1 - this.g.half, i)) { this.net?.send('pen', { i }); back(); ui.call('Pitching change', `${this.g.pitcher.name} comes in`); this.next(); } }, back);
  }
}

// ---- Boot --------------------------------------------------------------------
try { await Promise.race([Promise.all(['400 60px Yellowtail', '700 60px "Barlow Condensed"', '800 60px "Barlow Condensed"', '600 60px "Barlow Condensed"'].map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 2500))]); } catch { /* use fallback fonts */ }
const reload = [['Try again', () => location.reload(), true]], wait = document.getElementById('loading');
try { await load((k) => { wait.querySelector('progress').value = k; }); } catch (e) {
  console.error(e); wait.remove(); document.getElementById('setup').hidden = true; ui.modal('The players did not load', '<p>The file with the players could not be downloaded. Check your connection, then try again.</p>', reload); throw e;
}
let M;
try { M = new Match(); } catch (e) {
  console.error(e); wait.remove(); document.getElementById('menu').hidden = true;
  ui.modal('3D graphics are off', '<p>Full Count needs WebGL. Turn on hardware acceleration in your browser settings, then reload the page.</p>', reload); throw e;
}
// Prepare the graphics programs while the loading bar is still up; a slow one is not worth waiting for.
await Promise.race([M.renderer.compileAsync(M.scene, M.cam).catch(() => {}), new Promise((r) => setTimeout(r, 6000))]);
window.fullCount = M; audio.mute(prefs.muted); wait.remove();
ui.menu(prefs, () => (prefs.mode === 'online' ? (save(), audio.unlock(), new Online(M, prefs).create()) : M.start()), () => M.demo(), () => { audio.unlock(); new Online(M, prefs).ask(); });
// A game link opens straight into that game.
const invited = () => { const c = cleanCode((location.hash.match(/^#join=(.+)$/) || [])[1] || ''); if (c && M.phase === 'menu' && !ui.open) new Online(M, prefs).join(c); }; addEventListener('hashchange', invited); invited();
addEventListener('pagehide', () => M.net?.link.send({ t: 'bye' }));

addEventListener('resize', () => M.resize());
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointermove', (e) => { if (M.phase !== 'menu') M.point(e, e.pointerType === 'touch' ? 70 : 0); });
canvas.addEventListener('pointerdown', (e) => {
  audio.unlock(); if (M.phase === 'menu') return; const touch = e.pointerType === 'touch'; hud.classList.toggle('touch', touch); M.point(e, touch ? 70 : 0);
  if (touch) { if (!['set', 'flight', 'windup', 'charge'].includes(M.phase)) M.press(false); return; }
  if (e.button === 0) M.press(e.shiftKey && !M.two); else if (e.button === 1) { e.preventDefault(); M.buntSign(); } else if (e.button === 2 && M.humanBats) M.press(true);
});
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (!M.two) M.endCharge(); });
canvas.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); }); // no autoscroll on a middle click
document.getElementById('touch-act').addEventListener('pointerdown', (e) => { e.preventDefault(); M.press(false); });
document.getElementById('throws').addEventListener('pointerdown', (e) => { const b = e.target.closest('button'); if (b) M.order(+b.dataset.b); });
document.getElementById('running').addEventListener('pointerdown', (e) => { const b = e.target.closest('button'); if (b && M.phase === 'live') { M.play[b.dataset.r](); sfx.click(); } });
document.getElementById('signs').addEventListener('pointerdown', (e) => { const b = e.target.closest('button'); if (b) { e.preventDefault(); b.dataset.s === 'steal' ? M.stealSign() : M.buntSign(); } });
document.getElementById('btn-pause').addEventListener('click', (e) => { e.currentTarget.blur(); M.pause(); });
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase(); if (ui.open) { if (k === 'escape' && M.net) { if (M.net.menuOpen) M.net.closeMenu(); } else if (k === 'escape' && M.paused) { ui.close(); M.paused = false; audio.hush(false); } return; }
  if (M.phase === 'menu' || e.ctrlKey || e.metaKey || e.altKey) return;
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault(); if (e.repeat) return; M.keys.add(k); audio.unlock();
  if (k === ' ') M.press(e.shiftKey, true); else if (k === 'escape' || k === 'p') M.pause(); else if (k === 'b') M.humanField ? M.bullpen() : M.buntSign();
  else if (k >= '1' && k <= '5') { if (M.phase === 'live') { if (k < '5') M.order(+k); } else if (M.humanField) M.choose(PITCH_KEYS[k - 1]); }
  else if (k === 'e' && M.phase !== 'live') M.stealSign(); else if (M.phase === 'live' && M.humanBats && k === 'e') { M.play.send(); sfx.click(); } else if (M.phase === 'live' && M.humanBats && k === 'q') { M.play.back(); sfx.click(); }
});
addEventListener('keyup', (e) => { const k = e.key.toLowerCase(); M.keys.delete(k); if (k === ' ') M.endCharge(); });
addEventListener('blur', () => { M.keys.clear(); M.endCharge(); });
document.addEventListener('visibilitychange', () => { if (M.net) M.net.presence(); else if (document.hidden) M.pause(); });

let prev = performance.now(), slow = 0, n = 0;
function loop(now) {
  requestAnimationFrame(loop); if (M.manual) return; const raw = (now - prev) / 1000; prev = now; M.frame(Math.min(raw, 0.05));
  // Lower the resolution a step if the computer can't keep up. One long pause is not enough to count.
  slow += Math.min(raw, 0.1); if (++n === 90) { if (slow / n > 0.024 && slow / n < 0.5 && M.dpr > 0.8) { M.dpr = Math.max(0.75, M.dpr * 0.82); M.resize(); } slow = n = 0; }
}
requestAnimationFrame(loop);
