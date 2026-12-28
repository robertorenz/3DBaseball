// Online games: inviting and joining, then keeping both computers in step.
// Each side decides what its own player does. The pitcher's computer sends the
// pitch; the batter's judges the swing and runs the ball in play, so a slow
// connection never spoils anyone's timing. Both keep the same score.
import { LEVELS, PITCHES, TEAMS, clamp } from './config.js';
import { launch } from './physics.js';
import { Link, cleanCode, hex, newCode } from './link.js';
import { pack, packEvents } from './mirror.js';
import { esc, ui } from './ui.js';

const VERSION = 1, SEAT = 'full-count-seat', lan = globalThis.fullCountLan;
const WHY = {
  none: ['No game found', 'Check the code with your opponent. Their game has to stay open while they wait for you.'],
  full: ['That game is full', 'Two players are already in it. Ask for a new link, or create a game yourself.'],
  gone: ['Your opponent left', 'They closed the game before it started. Ask them for a new link, or create a game yourself.'],
  blocked: ['Can’t connect', 'We found your opponent, but one of your networks blocks direct connections. Try a different network, such as a phone hotspot, or play on the same Wi-Fi.'],
  offline: ['Can’t go online', 'Check your internet connection and try again. Some work and school networks block online games.'],
  unsupported: ['Can’t play online here', 'This browser or page doesn’t allow direct connections between players.'],
  server: ['The game server isn’t answering', 'Check that Full Count is still running on the computer you opened it from.'],
  version: ['Different versions', 'You and your opponent have different versions of the game. Reload the page on both, then try again.'],
};
const home = () => { // the address an opponent can open
  if (lan) return /^(localhost|127\.)/.test(location.hostname) && lan[0] ? lan[0] : location.origin + '/';
  return self !== top || !/^https?:$/.test(location.protocol) || /^(localhost|127\.|\[)/.test(location.hostname) ? document.querySelector('meta[property="og:url"]').content : location.origin + location.pathname;
};
const seat = (code) => { // the same player after a reload
  let s; try { s = JSON.parse(sessionStorage.getItem(SEAT)); } catch { /* unavailable */ } if (s?.code !== code || !/^[0-9a-f]{16}$/.test(s.who)) s = { code, who: hex(crypto.getRandomValues(new Uint8Array(8))) };
  try { sessionStorage.setItem(SEAT, JSON.stringify(s)); } catch { /* unavailable */ } return s.who;
};
const num = (v, a, b) => clamp(Number.isFinite(+v) ? +v : 0, a, b), spot = (p) => ({ x: num(p?.x, -9, 9), y: num(p?.y, -9, 9) });
const strip = ({ traj, ...c }) => c;
function redo(c) { // a hit from the other computer, flown again on this one
  if (!c?.hit) return { hit: false }; const a = c.arc; return { ...c, ev: num(c.ev, 0, 130), la: num(c.la, -90, 90), q: num(c.q, 0, 1), bunt: !!c.bunt, tip: !!c.tip, traj: launch({ from: { x: num(a.from.x, -20, 20), y: num(a.from.y, 0.1, 20), z: num(a.from.z, -10, 10) }, ev: num(a.ev, 0, 130), la: num(a.la, -90, 90), spray: num(a.spray, -720, 720), curve: num(a.curve, -30, 30) }) };
}

export class Online {
  constructor(M, prefs) { this.M = M; this.prefs = prefs; this.stage = 'lobby'; this.n = 0; this.queue = []; this.fixes = 0; this.reset(); }
  reset() { this.rem = { snaps: [], move: null }; this.sent = -1; this.events = []; this.moved = ''; }

  // ---- Inviting and joining ------------------------------------------------
  connect(code) {
    this.code = code; const L = this.link = new Link({ role: this.role, code, who: this.role === 'guest' ? seat(code) : undefined, relay: lan && `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/play` });
    L.onready = () => this.status(this.role === 'host' ? 'Waiting for your opponent.' : 'Looking for the game.');
    L.onopen = () => { if (this.role === 'guest') this.stage === 'game' ? L.send({ t: 'sync', s: this.state }) : L.send({ t: 'hello', v: VERSION }); else if (this.stage === 'lobby') this.status('Your opponent is here.'); };
    L.onmessage = (m) => { try { this.take(m); } catch (e) { console.error('Online message', m?.t, e); } };
    L.onlost = () => this.lost(); L.onfail = (why) => { if (why === 'taken') return this.create(); this.leave(true); this.sorry(why); };
  }
  status(t) { const e = document.getElementById('net-status'); if (e) e.textContent = t; }
  sorry(why) {
    const [title, text] = WHY[why] || WHY.offline, here = why === 'unsupported' || why === 'offline', again = this.role === 'guest' && why !== 'unsupported';
    ui.modal(title, `<p>${text}</p>${here && self !== top ? `<p>Open the game at <b class="pick-text">${esc(home())}</b> to play online.</p>` : ''}`, [...(again ? [['Try again', () => this.again1(), true]] : []), ['Close', () => ui.close(), !again]]);
  }
  again1() { const o = new Online(this.M, this.prefs); o.ask(this.code); }

  create() {
    this.role = 'host'; this.connect(newCode()); const url = `${home()}#join=${this.code}`, note = lan ? 'They need to be on the same network as you.' : 'It works from any computer or phone.';
    const copy = async () => { let ok = true; try { await navigator.clipboard.writeText(url); } catch { const f = document.getElementById('net-link'); f.select(); ok = document.execCommand('copy'); } this.status(ok ? 'Link copied. Send it to your opponent and keep this page open.' : 'Select the link and copy it.'); };
    const share = navigator.share && matchMedia('(pointer: coarse)').matches ? [['Share link', () => navigator.share({ title: 'Full Count', text: 'Play me at baseball', url }).catch(() => {}), true]] : [];
    ui.modal('Invite your opponent', `<p>Send them this link. ${note}</p><input id="net-link" class="field" readonly value="${esc(url)}" aria-label="Game link"><p>Or they can choose Online, then Join game, and type this code:</p><p class="code">${this.code.slice(0, 3)} ${this.code.slice(3)}</p><p id="net-status" role="status">Getting your game ready.</p>`,
      [...share, ['Copy link', copy, !share.length], ['Cancel', () => { this.leave(); ui.close(); }]]);
    document.getElementById('net-link').onfocus = (e) => e.target.select();
  }
  ask(code = '') {
    this.role = 'guest'; const go = () => { const c = cleanCode(document.getElementById('net-code').value); if (!c) return this.status('A code has six letters and numbers.'); this.join(c); };
    ui.modal('Join a game', `<label for="net-code">Type the code your opponent sees</label><input id="net-code" class="field big" maxlength="9" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(code)}"><p id="net-status" role="status"></p>`, [['Join', go, true], ['Cancel', () => ui.close()]]);
    const f = document.getElementById('net-code'); f.focus(); f.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } };
  }
  join(code) {
    this.role = 'guest'; this.joining('Connecting.'); this.connect(code);
  }
  joining(t) { ui.modal('Joining', `<p id="net-status" role="status">${t}</p>`, [['Cancel', () => { this.leave(); ui.close(); }]]); }
  get terms() { const p = this.prefs; return { team: p.you, level: p.level, innings: p.innings, bats: p.side === 'bat' }; }
  pickTeam(m) { // guest: the host's settings, and a team to choose
    const team = Math.trunc(num(m.team, 0, 5)), level = Object.hasOwn(LEVELS, m.level) ? m.level : 'rookie', innings = [3, 6, 9].includes(m.innings) ? m.innings : 3;
    ui.modal('Pick your team', `<p>Your opponent has the ${TEAMS[team].name}. ${innings} innings, ${LEVELS[level].name} difficulty. You start by ${m.bats ? 'pitching' : 'hitting'}.</p><div class="clubs">${TEAMS.map((t, i) => (i === team ? '' : `<button type="button" data-team="${i}" style="--main:${t.main};--trim:${t.trim}"><small>${t.city}</small><b>${t.name}</b></button>`)).join('')}</div><p id="net-status" role="status"></p>`, [['Leave', () => { this.leave(); ui.close(); }]]);
    document.querySelector('.clubs').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; this.link.send({ t: 'join', team: +b.dataset.team }); document.querySelectorAll('.clubs button').forEach((x) => (x.disabled = true)); this.status('Starting the game.'); };
  }
  begin(c, resume) { // c: both teams, visitors first, and which side the host is on
    const you = this.role === 'host' ? c.host : 1 - c.host, teams = c.teams.map((i) => TEAMS[Math.trunc(num(i, 0, 5))]);
    this.terms0 = c; this.stage = 'game'; this.n = 0; this.queue = []; this.readyAt = -1; this.mine = this.theirs = this.gone = false; this.menuOpen = false; this.away = false; this.said = false; this.reset(); ui.close();
    this.M.start({ teams, you, level: Object.hasOwn(LEVELS, c.level) ? c.level : 'rookie', innings: [3, 6, 9].includes(c.innings) ? c.innings : 3, net: this }); if (resume) this.M.resync(resume); this.presence();
  }

  // ---- Messages ------------------------------------------------------------
  // Anything about a pitch carries its number, and waits here until this
  // computer gets to that pitch.
  send(t, o) { this.link.send({ t, n: this.n, ...o }); }
  take(m) {
    if (typeof m.n === 'number') { if (this.stage !== 'game' || m.n < this.n) return; if (m.n > this.n) { if (this.queue.length < 3000) this.queue.push(m); return; } }
    this.on(m);
  }
  flush() { const q = this.queue; this.queue = []; for (const m of q) this.take(m); }
  on(m) {
    const M = this.M, host = this.role === 'host', game = this.stage === 'game';
    switch (m.t) {
      // Meeting
      case 'hello': if (!host) break; if (m.v !== VERSION) { this.link.send({ t: 'version' }); this.leave(true); this.sorry('version'); break; }
        if (game) { const s = this.state; this.link.send({ t: 'go', c: this.terms0, s }); M.resync(s); this.back(); } else { this.link.send({ t: 'lobby', v: VERSION, ...this.terms }); this.status('Your opponent is picking a team.'); } break;
      case 'version': this.leave(true); this.sorry('version'); break;
      case 'lobby': if (!host && !game) { if (m.v !== VERSION) { this.leave(true); this.sorry('version'); } else this.pickTeam(m); } break;
      case 'join': if (host && !game) { const t = this.terms, them = Math.trunc(num(m.team, 0, 5)); if (them === t.team) break; const c = { teams: t.bats ? [t.team, them] : [them, t.team], host: t.bats ? 0 : 1, level: t.level, innings: t.innings }; this.link.send({ t: 'go', c }); this.begin(c); } break;
      case 'go': if (!host) this.begin(m.c, m.s); break;
      case 'sync': if (!game) break; if (host) { const s = m.s && m.s.k > this.state.k ? m.s : this.state; this.link.send({ t: 'sync', s }); M.resync(s); } else M.resync(m.s); this.back(); break;
      case 'bye': this.left(); break;
      case 'again': this.theirs = true; this.rematch(); break;
      case 'away': this.away = !!m.on; this.badge(); this.waiting(); break;
      // Playing
      case 'ready': this.readyAt = m.n; if (JSON.stringify(m.g) !== JSON.stringify(M.g.save())) { this.fixes++; console.warn('Scores differed; using the batting side’s'); M.g.load(m.g); this.state.g = M.g.save(); M.refresh(); } this.waiting(); break;
      case 'wind': if (this.leads) M.theirWindup(); break;
      case 'pitch': if (this.leads && Object.hasOwn(PITCHES, m.s?.type)) M.theirPitch({ type: m.s.type, mph: num(m.s.mph, 40, 115), tx: num(m.s.tx, -15, 15), ty: num(m.s.ty, 0.15, 20), stuff: num(m.s.stuff, 0, 1), hand: M.g.pitcher.throws }); break;
      case 'pen': if (this.leads && M.phase === 'set' && M.g.changePitcher(1 - M.g.half, Math.trunc(num(m.i, 0, 3)))) { ui.call('Pitching change', `${M.g.pitcher.name} comes in`); M.next(); } break;
      case 'order': if (this.leads && M.phase === 'live') M.play.wantBase = Math.trunc(num(m.b, 1, 4)); break;
      case 'move': this.rem.move = m.x || m.z ? { x: num(m.x, -1, 1), z: num(m.z, -1, 1) } : null; break;
      case 'bunt': if (!this.leads) M.theirBunt(!!m.on); break;
      case 'jump': if (!this.leads) M.theirSteal(m.l); break;
      case 'swing': this.rem.swing = { bat: spot(m.bat), te: num(m.te, -9, 9), power: !!m.power, c: redo(m.c) }; break;
      case 'cross': this.rem.cross = { bunt: m.bunt ? { bat: spot(m.bunt.bat), c: redo(m.bunt.c) } : null }; break;
      case 'snap': this.rem.snaps.push(m.p); break;
    }
  }
  get leads() { return this.M.humanBats; } // the batting side runs the play
  get clear() { return this.readyAt === this.n && !this.away; } // may the pitcher start?
  get lag() { return clamp(this.link.rtt + this.link.jitter + 70, 70, 900) / 1000; } // extra flight time for the pitcher's view, so the swing arrives in time

  // ---- Called by the match ---------------------------------------------------
  step() { this.n++; this.reset(); this.state = { k: this.n, g: this.M.g.save() }; }
  set() { if (this.leads) this.send('ready', { g: this.state.g }); else this.waiting(); this.flush(); this.badge(); }
  waiting() { const M = this.M; if (!this.leads && M.phase === 'set') ui.hint(this.away ? 'Your opponent has stepped away. You can pitch when they’re back.' : this.readyAt === this.n ? M.tip || '' : 'Waiting for the batter to step in.'); }
  swing(s) { this.send('swing', { bat: s.bat, te: s.te, power: s.power, c: strip(s.c) }); }
  cross(s) { this.send('cross', { bunt: s?.bunt ? { bat: s.bat, c: strip(s.c) } : null }); }
  stream(p) { this.events.push(...packEvents(p.events)); if (!p.over && p.t - this.sent < 1 / 30) return; this.send('snap', { p: pack(p, this.events, this.M.g.bat.lineup) }); this.sent = p.t; this.events = []; }
  move(v) { const k = v ? `${v.x},${v.z}` : ''; if (k !== this.moved) { this.moved = k; this.send('move', v || {}); } }
  tick(dt) { if ((this.clock = (this.clock || 0) + dt) > 1) { this.clock = 0; this.badge(); } }
  badge() { const ms = Math.round(this.link.rtt), slow = ms > 260; ui.net(this.stage !== 'game' || !this.link.open ? '' : this.away ? 'Opponent is away' : `${slow ? 'Slow connection' : 'Online'}, ${ms} ms`, this.away || slow); }

  // ---- Menu, leaving and coming back -----------------------------------------
  presence() { const on = document.hidden || this.menuOpen; if (on !== this.said) { this.said = on; this.link.send({ t: 'away', on }); } }
  menu(items) { this.menuOpen = true; this.presence(); ui.modal('Menu', `<p>Your opponent waits for the next pitch while this is open.</p>${ui.lineScore(this.M.g)}`, items); }
  closeMenu() { this.menuOpen = false; ui.close(); this.presence(); }
  over() { this.menuOpen = false; this.presence(); }
  note(t) { const e = document.getElementById('net-note'); if (e) { e.textContent = t; return true; } return false; }
  askAgain() { if (this.gone) return; this.mine = true; const b = document.querySelector('#modal .primary'); if (b) b.disabled = true; this.link.send({ t: 'again' }); this.note('Waiting for your opponent.'); this.rematch(); }
  rematch() { if (this.mine && this.theirs) { if (this.role === 'host') { this.link.send({ t: 'go', c: this.terms0 }); this.begin(this.terms0); } } else if (this.theirs) this.note('Your opponent wants to play again.'); }
  lost() {
    this.away = false; if (this.stage === 'lobby') { if (this.role === 'host') { this.link.via.free?.(); this.status('Your opponent left. Waiting for them to come back.'); } else this.joining('Connection lost. Trying again.'); return; }
    if (this.gone) return; this.badge(); if (this.M.phase === 'over') { this.note('Connection lost. Trying to reach your opponent again.'); return; } this.menuOpen = false; this.said = false; this.M.freeze();
    ui.modal('Connection lost', '<p>Trying to reach your opponent again. The game picks up at the start of the last pitch.</p>', this.exits());
  }
  left() { // they closed the page or chose to leave
    if (this.stage === 'lobby') { if (this.role === 'guest') { this.leave(true); this.sorry('gone'); } return; } this.gone = true;
    if (this.M.phase === 'over') { this.note('Your opponent left.'); const b = document.querySelector('#modal .primary'); if (b) b.disabled = true; return; }
    this.menuOpen = false; this.M.freeze(); ui.modal('Your opponent left', `<p>${this.role === 'host' ? 'If they open your link again, the game picks up where it was. Or you can finish it' : 'You can finish the game'} against the computer.</p>`, this.exits());
  }
  back() { this.gone = this.mine = this.theirs = false; this.said = false; this.presence(); this.badge(); }
  exits() { return [['Finish against the computer', () => { const s = this.state, M = this.M; this.leave(); M.net = null; ui.net(''); M.resync(s); }, true], ['Leave game', () => this.M.quit()]]; }
  leave(quiet) { if (!quiet) this.link?.send({ t: 'bye' }); this.link?.close(); if (location.hash) history.replaceState(null, '', location.pathname + location.search); }
}
