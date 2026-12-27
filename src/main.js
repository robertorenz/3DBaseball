// Runs the match: turns input into pitches and swings, steps the play
// simulation, and keeps the 3D scene in line with it.
import * as THREE from 'three';
import { BASES, LEVELS, PITCHES, PITCH_KEYS, PLATE_Z, POSITIONS, POS_NAMES, TEAMS, ZONE, clamp, inZone, lerp } from './config.js';
import { Game } from './rules.js';
import { Play, TICK, runnerXZ } from './play.js';
import { makePitch, sampleAt } from './physics.js';
import { choosePitch, contact, cpuSwing, cursorSize, fatigue, throwAt } from './duel.js';
import { CLIPS, Figure, PITCH_HOLD, PITCH_RELEASE, SWING_CONTACT, swingClip } from './figure.js';
import { Stadium } from './stadium.js';
import { hud, ord, ui } from './ui.js';
import * as audio from './audio.js';

const { sfx } = audio, rng = Math.random, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const LAT = 0.11;            // seconds between the click and the bat meeting the ball
const SWEET = [0.92, 1.05];  // best release range on the pitch meter
const BOX_X = 2.85, MOUND_Y = 0.83;
const canvas = document.getElementById('view');

const prefs = Object.assign({ you: 0, cpu: 1, level: 'rookie', innings: 3, side: 'bat', muted: false }, (() => { try { return JSON.parse(localStorage.getItem('full-count')) || {}; } catch { return {}; } })());
const save = () => { try { localStorage.setItem('full-count', JSON.stringify(prefs)); } catch { /* storage unavailable */ } };

class Match {
  constructor() {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.92;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(35, 1, 1, 6000);
    this.stadium = new Stadium(this.scene); this.figs = new Map(); this.timers = []; this.phase = 'menu'; this.paused = false;
    this.aim = { x: 0, y: 2.5 }; this.keys = new Set(); this.dpr = Math.min(devicePixelRatio || 1, 2); this.pick = 'fastball'; this.seen = { bat: 0, pitch: 0 };
    this.look = V(); this.pos = V(); this.camMode = 'menu'; this.cut = true; this.auto = false;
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
    this.ump = new Figure({ team: TEAMS[0], home: true, player: { num: 0, skin: '#d9a273' }, kind: 'umpire' }); this.ump.setBase('umpire', true); S.add(this.ump.root);
    this.hideProps();
  }
  hideProps() { for (const o of [this.ball, this.shade, this.zone, this.cursor, this.target, this.spot, this.mark, this.drop, this.who]) o.visible = false; this.trailPts.length = 0; }

  fig(p, t) { // one figure per player, made when first needed
    if (!this.figs.has(p)) { const f = new Figure({ team: this.g.teams[t].info, home: t === 1, player: p, kind: p.pos === 'C' ? 'catcher' : 'player' }); this.figs.set(p, f); this.scene.add(f.root); }
    return this.figs.get(p);
  }
  clearFigs() { for (const f of this.figs.values()) { this.scene.remove(f.root); f.root.traverse((o) => { if (o.material?.map) { o.material.map.dispose(); o.material.dispose(); } }); } this.figs.clear(); }

  // ---- Setup ---------------------------------------------------------------
  demo() { // players in position behind the title screen
    this.g = new Game({ away: TEAMS[prefs.you], home: TEAMS[prefs.cpu], innings: 3 }); this.clearFigs(); this.setField(); this.setBatter();
    this.stadium.drawBoard(null); this.stadium.focus(0, -120, 240); this.camMode = 'menu'; this.cut = true;
  }
  start() {
    save(); audio.unlock();
    const you = TEAMS[prefs.you], cpu = TEAMS[prefs.cpu]; this.you = prefs.side === 'bat' ? 0 : 1; this.level = LEVELS[prefs.level];
    this.g = new Game({ away: this.you ? cpu : you, home: this.you ? you : cpu, innings: prefs.innings });
    this.clearFigs(); this.timers = []; this.last = null; this.expected = 91; this.seen = { bat: 0, pitch: 0 };
    document.getElementById('menu').hidden = true; ui.show(true); audio.sfx.organ(0); ui.call('Play ball', '', 1.6); this.next(true);
  }
  quit() { this.timers = []; this.phase = 'menu'; this.play = null; this.paused = false; this.hideProps(); ui.close(); ui.show(false); document.getElementById('menu').hidden = false; canvas.classList.remove('aim'); this.demo(); audio.hush(false); }
  after(t, fn) { this.timers.push({ t, fn }); }
  get humanBats() { return !this.auto && this.g.half === this.you; }
  get humanField() { return !this.auto && this.g.half !== this.you; }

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
    f.root.visible = true; f.reach = null; f.run = 0; f.setMirror(L); f.gear({ helmet: true, bat: true, glove: false }); f.place(L ? BOX_X : -BOX_X, -0.75, L ? -Math.PI / 2 : Math.PI / 2); f.setBase('stance', true);
  }

  // ---- Between pitches -----------------------------------------------------
  next(first) {
    const g = this.g; this.play = null; this.pitch = null; this.swing = null; this.trailPts.length = 0; this.drop.visible = this.who.visible = false;
    if (g.over) return this.finish();
    if (g.sideOver) return this.sideChange();
    if (!this.humanField && fatigue(g.pitcher) > 0.5) { const i = g.field.pitchers.findIndex((p) => !p.used); if (i > 0) { g.changePitcher(1 - g.half, i); ui.call('Pitching change', `${g.pitcher.name} comes in`); } }
    this.setField(); this.setBatter(); this.stadium.focus(0, -26, 46);
    this.phase = 'set'; this.spec = null; this.charge = null; this.phaseT = 0; ui.score(g); ui.duel(g); ui.read(); this.stadium.drawBoard(g, `${g.batter.name} at bat`);
    this.camMode = this.humanField ? 'pitch' : 'bat'; this.cut = true; this.ump.root.visible = this.camMode === 'pitch';
    this.zone.visible = true; this.spot.visible = this.mark.visible = false; this.cursor.visible = this.humanBats; this.target.visible = this.humanField; canvas.classList.toggle('aim', !this.auto);
    this.ball.visible = true; ui.mode(this.humanBats ? 'batting' : this.humanField ? 'pitching' : ''); ui.pitches(this.pick, (k) => this.choose(k));
    document.getElementById('touch-act').textContent = this.humanBats ? 'Swing' : 'Pitch';
    if (this.humanField) {
      const tired = fatigue(g.pitcher) > 0.45 && g.field.pitchers.some((p) => !p.used);
      ui.hint(tired ? 'Your pitcher is tiring. Press <kbd>B</kbd> for the bullpen.' : this.seen.pitch++ < 5 ? 'Choose a pitch and aim. Hold the mouse button, then let go in the green.' : '');
    } else {
      ui.hint(this.humanBats && this.seen.bat++ < 5 ? 'Move the target onto the ball and click just before it arrives. Right click swings harder.' : '');
      this.after(first ? 2 : 0.9 + rng() * 0.7, () => this.windup(choosePitch({ pitcher: g.pitcher, balls: g.balls, strikes: g.strikes, batter: g.batter, last: this.last, level: this.level, rng })));
    }
  }
  sideChange() {
    const g = this.g; this.phase = 'dead'; this.hideProps(); ui.mode(''); ui.hint(''); ui.read(); canvas.classList.remove('aim'); this.camMode = 'crane'; this.cut = true; this.craneT = 0; this.stadium.focus(0, -120, 240);
    const T = g.teams; ui.call(`${g.half ? 'End' : 'Middle'} of the ${ord(g.inning)}`, `${T[0].info.name} ${g.score[0]}, ${T[1].info.name} ${g.score[1]}`, 3); sfx.organ(g.inning + g.half);
    this.after(3.2, () => { g.advanceHalf(); this.last = null; ui.call(this.humanBats ? 'You’re up' : this.humanField ? 'Take the field' : 'Next up', '', 1.3); this.next(); });
  }
  finish() {
    const g = this.g; this.phase = 'over'; this.hideProps(); ui.mode(''); ui.hint(''); ui.read(); canvas.classList.remove('aim'); this.camMode = 'crane'; this.cut = true; this.craneT = 0;
    this.stadium.drawBoard(g, 'Final'); this.stadium.focus(0, -120, 240); const won = g.winner === this.you; if (won) { this.stadium.cheer.value = 1; sfx.cheer(1, 3); sfx.organ(0); } else sfx.groan();
    ui.modal(won ? 'You win' : 'You lose', `<p>${g.teams[g.winner].info.name} beat the ${g.teams[1 - g.winner].info.name}, ${Math.max(...g.score)} to ${Math.min(...g.score)}${g.inning > g.innings ? ` in ${g.inning} innings` : ''}.</p>${ui.boxScore(g, this.you)}`,
      [['Play again', () => { ui.close(); this.start(); }, true], ['Change teams', () => this.quit()]]);
  }

  // ---- Pitching ------------------------------------------------------------
  choose(k) { if (this.phase === 'set' || this.phase === 'menu') { this.pick = k; ui.pitches(k); sfx.click(); } }
  beginCharge() { if (this.phase !== 'set' || !this.humanField || this.phaseT < 0.25) return; this.phase = 'charge'; this.charge = 0; this.dfig.P.play(CLIPS.pitch, { holdAt: PITCH_HOLD }); ui.hint(''); }
  endCharge() {
    if (this.phase !== 'charge') return; const m = this.charge, g = this.g; this.charge = null; ui.meter(null);
    const low = Math.max(0, SWEET[0] - m), high = Math.max(0, m - SWEET[1]), clean = !low && !high;
    this.spec = throwAt({ pitcher: g.pitcher, type: this.pick, x: this.aim.x, y: this.aim.y, miss: clean ? 0.1 : 0.14 + low * 0.45 + high * 5, effort: clamp(m / SWEET[0], 0.3, 1), rng });
    this.release = clean ? 'Clean release' : low ? 'Released early' : 'Overthrown'; this.dfig.P.holdAt = Infinity; this.phase = 'windup';
  }
  windup(spec) { this.spec = spec; this.phase = 'windup'; this.dfig.P.play(CLIPS.pitch); }

  throwPitch() {
    const g = this.g, s = this.spec, p = this.pitch = makePitch(s); this.stuff = s.stuff; this.phase = 'flight'; this.pt = 0; this.crossed = false; this.hit = null; this.swing = null; this.last = p.type; this.trailPts.length = 0;
    this.flow = this.humanBats ? this.level.flow : 0.74; this.flight = p.T / this.flow; this.target.visible = false;
    const P = this.dfig.P; P.onEnd = () => { P.rebase(4.3); P.root.position.y = 0; P.setBase('ready'); };
    this.bfig.setBase('load');
    if (!this.humanBats) {
      const sw = cpuSwing({ pitch: { ...p, stuff: s.stuff }, batter: g.batter, balls: g.balls, strikes: g.strikes, level: this.level, expected: this.expected, rng });
      if (sw) this.swing = { at: this.flight - SWING_CONTACT, bat: { x: p.tx + sw.ex, y: p.ty + sw.ey }, te: sw.te, power: sw.power };
    }
    this.expected = this.expected * 0.6 + p.mph * 0.4;
  }
  doSwing(power) { // the player's click
    if (this.phase !== 'flight' || !this.humanBats || this.swing || this.crossed) return;
    const left = this.flight - this.pt / this.flow;
    this.swing = { at: 0, bat: { ...this.aim }, te: (LAT - left) / this.level.window, power, left, mine: true };
    this.startSwing();
  }
  startSwing() {
    const s = this.swing, p = this.pitch, b = this.g.batter; s.done = true;
    const c = s.c = contact({ ball: { x: p.tx, y: p.ty }, bat: s.bat, te: s.te, size: cursorSize(b, this.level, s.power), batter: b, power: s.power, mph: p.mph, rng });
    const meet = V(c.hit ? p.tx : s.bat.x, c.hit ? p.ty : s.bat.y, PLATE_Z + 0.1), local = this.bfig.toLocal(meet, V());
    const left = s.mine ? s.left : SWING_CONTACT; this.bfig.play(swingClip(local), { speed: c.hit ? SWING_CONTACT / clamp(left, 0.05, 0.3) : 1 }); sfx.swish();
    if (c.hit) this.hit = c;
    if (s.mine) {
      const t = s.te < -0.3 ? 'Early' : s.te > 0.3 ? 'Late' : 'Good timing', d = p.ty - s.bat.y, w = Math.abs(d) < 0.14 ? '' : d > 0 ? 'Under the ball' : 'On top of the ball';
      ui.read([[t], ...(w ? [[w]] : []), ...(c.hit ? [[`${Math.round(c.ev)} mph off the bat`, c.ev > 98]] : [])]);
    }
  }
  cross() {
    this.crossed = true; const p = this.pitch;
    this.mark.position.set(p.tx, p.ty, PLATE_Z); this.mark.visible = true; this.spot.visible = false;
    if (!this.swing?.mine) ui.read([[`${Math.round(p.mph)} mph ${PITCHES[p.type].name.toLowerCase()}`], ...(this.humanField ? [[this.release]] : [])]);
    if (this.hit) return this.goLive(this.hit);
    const side = this.g.batter.bats === 'R' ? -1 : 1; this.hbp = !this.swing && p.tx * side > 1.55 && p.tx * side < 3.3 && p.ty > 0.6 && p.ty < 5.6;
    if (this.hbp) this.judge();
  }
  judge() {
    const g = this.g, p = this.pitch, side = g.half; this.phase = 'after'; this.phaseT = 0; if (this.hbp) sfx.bounce(); else sfx.glove();
    const kind = this.hbp ? 'hbp' : this.swing ? 'swinging' : inZone(p.tx, p.ty) ? 'called' : 'ball', bases = [...g.bases], r = g.pitch(kind); let t = 1.05;
    if (r.type === 'ball') ui.call('Ball', `${g.balls} and ${g.strikes}`, 0.9);
    else if (r.type === 'strike') { ui.call(kind === 'called' ? 'Strike' : 'Swing and a miss', `${g.balls} and ${g.strikes}`, 0.9); }
    else if (r.type === 'strikeout') { ui.call('Strikeout', `${r.batter.name} ${kind === 'called' ? 'caught looking' : 'goes down swinging'}`, 1.7); t = 1.9; this.mood(this.humanField, 0.6); this.bfig.setBase('stand'); }
    else { ui.call(r.type === 'walk' ? 'Walk' : 'Hit by pitch', r.runs ? 'A run scores' : `${r.batter.name} takes first`, 1.7); t = 2.1; this.jog(bases); if (r.runs) this.mood(side === this.you, 0.7); }
    ui.score(g); this.stadium.drawBoard(g, r.type === 'strikeout' ? 'Strikeout' : `${g.batter.name} at bat`); this.after(t, () => this.next());
  }
  mood(good, size) { if (good || this.auto) { sfx.cheer(size, 0.6 + size * 1.6); this.stadium.cheer.value = Math.max(this.stadium.cheer.value, size); } else sfx.groan(); }
  jog(bases) { // batter and any pushed runners stroll up a base
    this.jogs = []; const f = this.bfig, add = (fig, s) => this.jogs.push({ fig, s, to: Math.floor(s) + 1 });
    this.after(0.5, () => { f.gear({ helmet: true, glove: false }); add(f, 0); if (bases[0]) { add(this.rfig[0], 1.11); if (bases[1]) { add(this.rfig[1], 2.11); if (bases[2]) add(this.rfig[2], 3.11); } } });
  }

  // ---- Ball in play --------------------------------------------------------
  goLive(c) {
    const g = this.g; sfx.bat(c.q); if (c.tip) sfx.tick();
    this.phase = 'live'; this.phaseT = 0; this.acc = 0; this.hitInfo = c; this.zone.visible = this.cursor.visible = this.target.visible = this.mark.visible = false; canvas.classList.remove('aim');
    this.play = new Play({ traj: c.traj, defense: this.def, runners: g.bases, batter: g.batter, outs: g.outs, rng, humanField: this.humanField, fieldSkill: this.humanBats ? this.level.cpuField : 1 });
    for (const r of this.play.runners) r.fig = r === this.play.batter ? this.bfig : this.rfig[r.start - 1];
    this.camMode = 'live'; this.camT = 0; this.cut = this.humanField; this.stadium.focus(0, -140, 235); this.ump.root.visible = true; ui.want(0);
    if (c.traj.foul) ui.mode(''); else { ui.mode(this.humanField ? 'fielding' : this.humanBats ? 'running' : ''); if (c.ev > 92 && c.la > 8) this.mood(this.humanBats, 0.45); }
    ui.hint(c.traj.foul ? '' : this.humanField ? 'Throw with <kbd>1</kbd><kbd>2</kbd><kbd>3</kbd><kbd>4</kbd> or let your fielders decide.' : '');
    this.batGone = false;
  }
  order(b) { if (this.phase === 'live' && this.humanField) { this.play.wantBase = b; ui.want(b); sfx.click(); } }

  stepLive(dt) {
    const p = this.play; p.move = this.humanField ? this.moveVec() : null;
    this.acc += dt; while (this.acc >= TICK && !p.over) { p.step(TICK); this.acc -= TICK; }
    for (const e of p.events.splice(0)) this.onEvent(e);
    this.syncPlay(dt); ui.runners(p);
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
      case 'homer': this.mood(!mine, 1); break;
    }
  }
  syncPlay(dt) {
    const p = this.play, b = p.ball, bp = V(b.x, b.y, b.z);
    if (this.phase !== 'homer') this.ball.position.copy(bp);
    for (const f of p.fielders) {
      const g = this.dfig[f.pos], v = Math.hypot(f.vx, f.vz); g.root.position.set(f.x, f.pos === 'P' ? this.moundY(f.x, f.z) : 0, f.z); g.run = p.over ? 0 : v; g.throwing = Math.max(0, (g.throwing || 0) - dt);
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
    const g = this.g, p = this.play, R = p.result, side = g.half; const before = [...g.score], hitter = g.batter; g.play(R); const runs = g.score[side] - before[side];
    this.phase = 'dead'; this.phaseT = 0; ui.mode(''); ui.hint(''); let t = 1.9;
    const chain = R.touches.map((n) => n).join('-'), name = (n) => POS_NAMES[['', 'P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'][n]], rs = runs ? `${runs} run${runs > 1 ? 's' : ''} score${runs > 1 ? '' : 's'}` : '';
    const words = { single: 'Single', double: 'Double', triple: 'Triple', homer: 'Home run', groundout: 'Ground out', flyout: 'Fly out', lineout: 'Line out', popout: 'Pop out', foulout: 'Foul out', doubleplay: 'Double play', fielderschoice: 'Fielder’s choice', error: 'Safe on an error', foul: 'Foul ball' };
    let small = R.hit ? hitter.name : R.kind === 'doubleplay' || R.kind === 'groundout' ? chain : R.caught ? `to ${name(R.touches[0])}` : '';
    if (R.kind === 'homer') { const e = p.tr0.samples[p.tr0.overAt], far = Math.round(Math.hypot(e.x, e.z) + Math.max(0, e.y - 5) * 1.15 + 8); small = `${hitter.name}, ${far} feet`; if (runs === 4) words.homer = 'Grand slam'; }
    if (rs && R.kind !== 'homer' || runs > 1) small += (small ? '. ' : '') + rs;
    ui.call(words[R.kind], small, R.kind === 'foul' ? 0.9 : 2);
    if (R.kind === 'foul') { t = 1.0; }
    else { ui.score(g); if (g.half === side && !g.sideOver) ui.bases(g.bases); this.stadium.drawBoard(g, words[R.kind]); if (R.hit && R.hit < 4) this.mood(this.humanBats, 0.35 + R.hit * 0.12); }
    if (R.kind === 'homer') { this.phase = 'homer'; this.camT = 0; t = 6.5; for (const r of p.runners) { r.state = 'on'; r.target = 4; } sfx.organ(1); }
    if (g.over) t += 0.8; this.after(t, () => this.next());
  }
  stepHomer(dt) {
    const p = this.play; p.tt += dt; const q = sampleAt(p.tr0, p.tt); if (p.tt * 60 < p.tr0.samples.length) this.ball.position.set(q.x, q.y, q.z); else this.ball.visible = false;
    for (const r of p.runners) if (r.state === 'on') { r.v = 19; r.dir = 1; r.s += (19 * dt) / 90; if (r.s >= 4) { r.s = 4; r.state = 'scored'; } }
    this.syncPlay(dt); if (!this.ball.visible) for (const f of p.fielders) this.dfig[f.pos].setBase('stand');
  }

  // ---- Every frame ---------------------------------------------------------
  frame(dt) {
    if (this.paused) return this.draw();
    this.phaseT = (this.phaseT || 0) + dt; ui.tick(dt);
    for (const t of [...this.timers]) if ((t.t -= dt) <= 0) { this.timers.splice(this.timers.indexOf(t), 1); t.fn(); }
    this.keyAim(dt);
    if (this.phase === 'charge') { this.charge += dt / 0.95; ui.meter(this.charge); if (this.charge >= 1.18) this.endCharge(); }
    else if (this.phase === 'windup' && this.dfig.P.ct >= PITCH_RELEASE) this.throwPitch();
    else if (this.phase === 'flight') this.stepFlight(dt);
    else if (this.phase === 'live') this.stepLive(dt);
    else if (this.phase === 'homer') this.stepHomer(dt);
    else if (this.phase === 'dead' && this.play) { for (const f of this.play.fielders) f.vx = f.vz = 0; this.syncPlay(dt); if (this.play.result.kind === 'foul') { const p = this.play; p.tt += dt; if (p.tt * 60 < p.tr0.samples.length) { const q = sampleAt(p.tr0, p.tt); this.ball.position.set(q.x, q.y, q.z); } } }
    if (this.jogs) for (const j of this.jogs) { j.s = Math.min(j.to, j.s + (15 * dt) / 90); const q = runnerXZ(j.s), h = j.fig.root.position; j.fig.run = j.s < j.to ? 11 : 0; j.fig.setBase('stand'); j.fig.face(BASES[j.to].x, BASES[j.to].z, dt, 9); h.x += (q.x - h.x) * Math.min(1, dt * 6); h.z += (q.z - h.z) * Math.min(1, dt * 6); }
    if (this.phase === 'set') this.jogs = null;
    if (['set', 'charge', 'windup'].includes(this.phase)) { const P = this.dfig.P; P.handWorld(this.ball.position); }
    for (const f of this.figs.values()) if (f.root.visible) f.update(dt);
    if (this.ump.root.visible) this.ump.update(dt);
    if (this.humanBats !== undefined && this.phase !== 'menu') { const c = cursorSize(this.g.batter, this.level, this.power || this.keys.has('shift')); this.cursor.position.set(this.aim.x, this.aim.y, PLATE_Z); this.cursor.scale.set(c.rx, c.ry, 1); this.target.position.set(this.aim.x, this.aim.y, PLATE_Z); }
    this.stadium.update(dt); this.camera(dt); this.ballLook(); this.draw();
  }
  stepFlight(dt) {
    const p = this.pitch; this.pt += dt * this.flow;
    if (this.swing && !this.swing.done && this.pt / this.flow >= this.swing.at) this.startSwing();
    if (!this.crossed && this.pt >= p.T) { this.cross(); if (this.phase !== 'flight') return; }
    const b = p.at(this.pt); this.ball.position.set(b.x, b.y, b.z);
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
    const c = this.cam, a = this.aspect, w = this.want || (this.want = { p: V(), l: V(), f: 35 }); let k = 6; this.camT = (this.camT || 0) + dt;
    if (this.camMode === 'menu' || this.camMode === 'crane') {
      this.craneT = (this.craneT || 0) + dt; const s = Math.sin(this.craneT * 0.07);
      if (this.camMode === 'menu') { w.p.set(-40 + s * 14, 15 + s * 3, 33); w.l.set(-46 + s * 10, 17, -150); w.f = 46; } else { w.p.set(52 - this.craneT * 3, 26 + this.craneT * 1.5, 14); w.l.set(-20, 6, -170); w.f = 40; } k = 50;
    } else if (this.camMode === 'bat') { w.p.set(0, 7.5, 12.2); w.l.set(0, 2.9, -8); w.f = clamp(37 * Math.max(1, 1.05 / a), 20, 62); k = 8; }
    else if (this.camMode === 'pitch') { w.p.set(-38, 25, -330); w.l.set(0.7, 2.75, 0); w.f = 2 * Math.atan(Math.max(7.6, 9.8 / a) / 332) * 57.3; }
    else {
      const b = this.ball.position, homer = this.phase === 'homer';
      if (homer && this.camT > 2.6) { const r = this.play.batter.fig.root.position; if (!this.trot) { this.trot = true; this.cut = true; } w.p.set(r.x * 0.55 + 6, 7, r.z * 0.55 + 14); w.l.set(r.x, 4, r.z); w.f = 40; k = 5; }
      else {
        const d = Math.hypot(b.x, b.z - 60); w.p.set(b.x * 0.16, 34 + Math.min(20, d * 0.05), 62 - Math.max(0, d - 150) * 0.1); w.l.set(b.x * 0.92, Math.max(2, b.y * 0.62), Math.min(-22, b.z * 0.93)); w.f = clamp(50 - d * 0.088, 17, 48) * Math.max(1, 1.2 / a); k = this.camT < 0.6 && !this.humanField ? 3.2 : 4.5;
      }
    }
    if (this.camMode !== 'live') this.trot = false;
    if (this.cut) { this.pos.copy(w.p); this.look.copy(w.l); c.fov = w.f; this.cut = false; }
    const e = 1 - Math.exp(-k * dt); this.pos.lerp(w.p, e); this.look.lerp(w.l, e); c.fov += (w.f - c.fov) * e; c.position.copy(this.pos); c.lookAt(this.look);
    const off = this.camMode === 'menu' && innerWidth > 900 ? -Math.min(560, innerWidth) / 2 : 0;
    if (off) c.setViewOffset(innerWidth, innerHeight, off, 0, innerWidth, innerHeight); else c.clearViewOffset(); // also updates the projection
  }
  draw() { this.renderer.render(this.scene, this.cam); }
  resize() { this.aspect = innerWidth / innerHeight; this.cam.aspect = this.aspect; this.renderer.setPixelRatio(this.dpr); this.renderer.setSize(innerWidth, innerHeight, false); this.cam.updateProjectionMatrix(); }

  // ---- Input ---------------------------------------------------------------
  point(e, lift = 0) {
    const n = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - ((e.clientY - lift) / innerHeight) * 2); this.cam.updateMatrixWorld();
    const r = this.ray || (this.ray = new THREE.Raycaster()); r.setFromCamera(n, this.cam); const o = r.ray.origin, d = r.ray.direction, t = (PLATE_Z - o.z) / d.z;
    if (t > 0) { this.aim.x = clamp(o.x + d.x * t, -2.6, 2.6); this.aim.y = clamp(o.y + d.y * t, 0.2, 5.2); }
  }
  keyAim(dt) {
    if (this.phase === 'live' || this.phase === 'menu') return; const K = this.keys, s = 2.6 * dt, m = this.camMode === 'pitch' ? -1 : 1;
    if (K.has('arrowleft')) this.aim.x -= s * m; if (K.has('arrowright')) this.aim.x += s * m; if (K.has('arrowup')) this.aim.y += s; if (K.has('arrowdown')) this.aim.y -= s;
    this.aim.x = clamp(this.aim.x, -2.6, 2.6); this.aim.y = clamp(this.aim.y, 0.2, 5.2);
  }
  moveVec() {
    const K = this.keys, x = (K.has('d') || K.has('arrowright') ? 1 : 0) - (K.has('a') || K.has('arrowleft') ? 1 : 0), z = (K.has('s') || K.has('arrowdown') ? 1 : 0) - (K.has('w') || K.has('arrowup') ? 1 : 0), l = Math.hypot(x, z);
    return l ? { x: x / l, z: z / l } : null;
  }
  press(power) { if (this.paused || ui.open) return; if (this.humanBats && this.phase === 'flight') this.doSwing(power); else if (this.phase === 'set') this.beginCharge(); else if (['after', 'dead', 'homer'].includes(this.phase) && this.phaseT > 0.55 && this.timers.length === 1) this.timers[0].t = Math.min(this.timers[0].t, 0.02); }

  pause() {
    if (this.phase === 'menu' || this.phase === 'over' || ui.open) return; if (this.phase === 'charge') this.endCharge(); this.paused = true; this.keys.clear(); audio.hush(true);
    const back = () => { ui.close(); this.paused = false; audio.hush(false); }, g = this.g, pen = this.humanField && this.phase === 'set';
    ui.modal('Paused', ui.lineScore(g), [['Resume', back, true], ...(pen ? [['Bullpen', () => this.bullpen()]] : []), ['How to play', () => ui.help(() => { ui.close(); this.pause(); })],
      [prefs.muted ? 'Turn sound on' : 'Turn sound off', () => { prefs.muted = !prefs.muted; audio.mute(prefs.muted); save(); ui.close(); this.pause(); }],
      ['Quit game', () => ui.modal('Quit this game?', '<p>The score will be lost.</p>', [['Keep playing', back, true], ['Quit game', () => this.quit()]])]]);
  }
  bullpen() {
    if (!this.humanField || this.phase !== 'set') return; this.paused = true; audio.hush(true); const back = () => { ui.close(); this.paused = false; audio.hush(false); };
    ui.bullpen(this.g.field, (i) => { if (this.g.changePitcher(1 - this.g.half, i)) { back(); ui.call('Pitching change', `${this.g.pitcher.name} comes in`); this.next(); } }, back);
  }
}

// ---- Boot --------------------------------------------------------------------
try { await Promise.race([Promise.all(['400 60px Yellowtail', '700 60px "Barlow Condensed"', '800 60px "Barlow Condensed"', '600 60px "Barlow Condensed"'].map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 2500))]); } catch { /* use fallback fonts */ }
let M;
try { M = new Match(); } catch (e) {
  console.error(e); document.getElementById('loading').remove(); document.getElementById('menu').hidden = true;
  ui.modal('3D graphics are off', '<p>Full Count needs WebGL. Turn on hardware acceleration in your browser settings, then reload the page.</p>', [['Reload', () => location.reload(), true]]); throw e;
}
window.fullCount = M; audio.mute(prefs.muted); document.getElementById('loading').remove();
ui.menu(prefs, () => M.start());
document.getElementById('setup').addEventListener('click', (e) => { if (e.target.closest('.pick button')) M.demo(); });

addEventListener('resize', () => M.resize());
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointermove', (e) => { if (M.phase !== 'menu') M.point(e, e.pointerType === 'touch' ? 70 : 0); });
canvas.addEventListener('pointerdown', (e) => {
  audio.unlock(); if (M.phase === 'menu') return; const touch = e.pointerType === 'touch'; hud.classList.toggle('touch', touch); M.point(e, touch ? 70 : 0);
  if (touch) { if (!['set', 'flight', 'windup', 'charge'].includes(M.phase)) M.press(false); return; }
  if (e.button === 0) M.press(e.shiftKey); else if (e.button === 2 && M.humanBats) M.press(true);
});
addEventListener('pointerup', () => M.endCharge()); addEventListener('pointercancel', () => M.endCharge());
document.getElementById('touch-act').addEventListener('pointerdown', (e) => { e.preventDefault(); M.press(false); });
document.getElementById('throws').addEventListener('pointerdown', (e) => { const b = e.target.closest('button'); if (b) M.order(+b.dataset.b); });
document.getElementById('running').addEventListener('pointerdown', (e) => { const b = e.target.closest('button'); if (b && M.phase === 'live') { M.play[b.dataset.r](); sfx.click(); } });
document.getElementById('btn-pause').addEventListener('click', (e) => { e.currentTarget.blur(); M.pause(); });
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase(); if (ui.open) { if (k === 'escape' && M.paused) { ui.close(); M.paused = false; audio.hush(false); } return; }
  if (M.phase === 'menu' || e.ctrlKey || e.metaKey || e.altKey) return;
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault(); if (e.repeat) return; M.keys.add(k); audio.unlock();
  if (k === ' ') M.press(e.shiftKey); else if (k === 'escape' || k === 'p') M.pause(); else if (k === 'b') M.bullpen();
  else if (k >= '1' && k <= '5') { if (M.phase === 'live') { if (k < '5') M.order(+k); } else if (M.humanField) M.choose(PITCH_KEYS[k - 1]); }
  else if (M.phase === 'live' && M.humanBats && k === 'e') { M.play.send(); sfx.click(); } else if (M.phase === 'live' && M.humanBats && k === 'q') { M.play.back(); sfx.click(); }
});
addEventListener('keyup', (e) => { const k = e.key.toLowerCase(); M.keys.delete(k); if (k === ' ') M.endCharge(); });
addEventListener('blur', () => { M.keys.clear(); M.endCharge(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) M.pause(); });

let prev = performance.now(), slow = 0, n = 0;
function loop(now) {
  requestAnimationFrame(loop); if (M.manual) return; const raw = (now - prev) / 1000; prev = now; M.frame(Math.min(raw, 0.05));
  // Lower the resolution a step if the computer can't keep up.
  slow += raw; if (++n === 90) { if (slow / n > 0.024 && slow / n < 0.5 && M.dpr > 0.8) { M.dpr = Math.max(0.75, M.dpr * 0.82); M.resize(); } slow = n = 0; }
}
requestAnimationFrame(loop);
