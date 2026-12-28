// Everything drawn with HTML: scoreboard, prompts, menus and modals.
import { TEAMS, LEVELS, PITCHES, PITCH_KEYS, BASES, feet, makeRoster } from './config.js';
import { runnerXZ } from './play.js';
import { fatigue } from './duel.js';

const $ = (s, r = document) => r.querySelector(s);
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const hud = $('#hud');
const ORD = ['', '1st', '2nd', '3rd']; export const ord = (n) => ORD[n] || n + 'th';

const size = (p) => `${esc(feet(p))}, ${p.wt} lb`;

export const ui = {
  show(on) { hud.hidden = !on; },
  mode(...m) { hud.classList.remove('batting', 'pitching', 'fielding', 'running', 'charge', 'two'); for (const c of m) if (c) hud.classList.add(c); },
  signs(can, steal, bunt) { const [s, b] = document.querySelectorAll('#signs button'); s.hidden = !can; s.classList.toggle('on', steal); b.classList.toggle('on', bunt); s.setAttribute('aria-pressed', steal); b.setAttribute('aria-pressed', bunt); },
  hint(t = '') { const h = $('#hint'); if (h.dataset.t !== t) { h.dataset.t = t; h.innerHTML = t; } },
  call(big, small = '', secs = 1.4) {
    const c = $('#call'); c.classList.remove('on'); void c.offsetWidth; $('b', c).textContent = big; $('span', c).textContent = small; c.classList.add('on');
    this.callT = secs;
  },
  read(list = []) { $('#read').innerHTML = list.map(([t, hot]) => `<span${hot ? ' class="hot"' : ''}>${esc(t)}</span>`).join(''); },
  tick(dt) { if (this.callT > 0 && (this.callT -= dt) <= 0) $('#call').classList.remove('on'); },

  score(g) {
    const box = $('#bug .teams');
    if (box.dataset.g !== g.teams[0].info.id + g.teams[1].info.id) {
      box.dataset.g = g.teams[0].info.id + g.teams[1].info.id;
      box.innerHTML = g.teams.map((t) => `<div class="team" style="--main:${t.info.main};--trim:${t.info.trim}"><i></i><span>${t.info.abbr}</span><b>0</b></div>`).join('');
      $('#bug .diamond').innerHTML = '<path class="path" d="M0 0L45 -45L0 -90L-45 -45Z"/>' + [1, 2, 3].map((b) => { const p = BASES[b], k = 45 / 63.64; return `<rect class="bag" x="-9" y="-9" width="18" height="18" transform="translate(${p.x * k} ${p.z * k}) rotate(45)"/>`; }).join('') + '<g class="runs"></g>';
    }
    box.querySelectorAll('b').forEach((b, i) => { if (b.textContent !== String(g.score[i])) { b.textContent = g.score[i]; b.classList.remove('flip'); void b.offsetWidth; b.classList.add('flip'); } });
    const n = $('#bug .inning'); n.classList.toggle('bot', g.half === 1); $('b', n).textContent = g.inning;
    const L = document.querySelectorAll('#bug .lamps span'); [g.balls, g.strikes, g.outs].forEach((v, i) => L[i].querySelectorAll('i').forEach((e, k) => e.classList.toggle('on', k < v)));
    this.bases(g.bases);
  },
  bases(b) { document.querySelectorAll('#bug .bag').forEach((e, i) => e.classList.toggle('on', !!b?.[i])); $('#bug .runs').innerHTML = ''; },
  runners(play) {
    const k = 45 / 63.64; document.querySelectorAll('#bug .bag').forEach((e) => e.classList.remove('on'));
    $('#bug .runs').innerHTML = play.live().map((r) => { const p = runnerXZ(r.s); return `<circle class="run" r="10" cx="${(p.x * k).toFixed(1)}" cy="${(p.z * k).toFixed(1)}"/>`; }).join('');
    document.querySelectorAll('#bug .lamps span:nth-child(3) i').forEach((e, i) => e.classList.toggle('on', i < play.outs0 + play.outs));
  },
  duel(g) {
    const b = g.batter, p = g.pitcher, s = b.st, left = Math.round((1 - fatigue(p)) * 100);
    const d = $('#duel'); d.style.setProperty('--trim', g.bat.info.trim);
    d.innerHTML = `<p><small>At bat</small><b>${esc(b.name)}<em>bats ${b.bats === 'L' ? 'left' : 'right'}${s.ab ? `, ${s.h} for ${s.ab}` : ''}</em></b><span class="size">${size(b)}</span></p>
      <p><small>Pitching</small><b>${esc(p.name)}<em>${p.pitches} pitches</em></b><span class="size">${size(p)}</span><span class="tank"><i style="width:${left}%"></i></span></p>`;
  },
  pitches(cur, pick) {
    const el = $('#pitches');
    if (!el.childElementCount) { el.innerHTML = PITCH_KEYS.map((k, i) => `<button type="button" data-k="${k}">${PITCHES[k].name}<small>${i + 1}</small></button>`).join(''); el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { pick(b.dataset.k); b.blur(); } }); }
    el.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.k === cur));
  },
  meter(v) { hud.classList.toggle('charge', v !== null); if (v !== null) $('#meter .bar').style.left = Math.min(100, (v / 1.18) * 100) + '%'; },
  net(t, warn) { const e = $('#net'); if (e.textContent !== t) e.textContent = t; e.classList.toggle('warn', !!warn); },
  want(b) { document.querySelectorAll('#throws button').forEach((e) => e.classList.toggle('on', +e.dataset.b === b)); },

  // ---- Modals --------------------------------------------------------------
  modal(title, html, buttons) { // buttons: [label, handler, primary]
    const m = $('#modal'), s = $('.sheet', m); this.back = document.activeElement;
    s.innerHTML = `<h2 id="modal-title">${esc(title)}</h2>${html}<div class="row">${buttons.map(([l, , p], i) => `<button type="button" data-i="${i}"${p ? ' class="primary"' : ''}>${esc(l)}</button>`).join('')}</div>`;
    s.onclick = (e) => { const b = e.target.closest('[data-i]'); if (b) buttons[+b.dataset.i][1](); };
    m.hidden = false; s.scrollTop = 0; ($('.primary', s) || $('button', s))?.focus({ preventScroll: true });
    m.onkeydown = (e) => { if (e.key !== 'Tab') return; const f = [...s.querySelectorAll('button:not(:disabled), input')], i = f.indexOf(document.activeElement); e.preventDefault(); f[(i + (e.shiftKey ? f.length - 1 : 1)) % f.length]?.focus(); };
  },
  close() { $('#modal').hidden = true; this.back?.blur?.(); },
  get open() { return !$('#modal').hidden; },

  help(done) {
    this.modal('How to play', `<p>Score more runs than the other side. Fielders and runners move on their own; you can step in whenever you want.</p>
      <div class="keys"><div><h3>Hitting</h3><dl><dt>Mouse</dt><dd>Move the bat target over the zone</dd><dt>Click</dt><dd>Swing, just before the ball arrives</dd><dt>Right click</dt><dd>Power swing: smaller target, harder hit</dd><dt>E / Q</dt><dd>Send or hold your runners</dd><dt>E before the pitch</dt><dd>Steal. Press again to call it off</dd><dt>B, or middle click</dt><dd>Square to bunt. Keep the target on the ball; no click needed</dd></dl>
      <p>Aim a little under the ball to lift it. Swing early to pull it, late to go the other way. A foul bunt with two strikes is an out.</p></div>
      <div><h3>Pitching</h3><dl><dt>1 to 5</dt><dd>Choose a pitch</dd><dt>Mouse</dt><dd>Aim where it should cross the plate</dd><dt>Hold, release</dt><dd>Let go in the green for full speed and control</dd><dt>B</dt><dd>Bullpen</dd></dl><p>If a runner breaks for the next base, let go sooner to give your catcher a chance.</p></div>
      <div><h3>Fielding</h3><dl><dt>1 2 3 4</dt><dd>Throw to first, second, third or home. You can press it before you have the ball</dd><dt>W A S D</dt><dd>Take over the fielder chasing the ball</dd></dl></div>
      <div><h3>Keyboard only</h3><dl><dt>Arrows</dt><dd>Move the target</dd><dt>Space</dt><dd>Swing, or hold and release to pitch</dd><dt>Shift + Space</dt><dd>Power swing</dd><dt>Esc</dt><dd>Pause</dd></dl></div>
      <div><h3>Online</h3><p>Everyone uses the normal controls and sees their own side of the field. Your opponent can’t see your pitch or where you aim.</p><p>There is no pause. If you open the menu, the next pitch waits for you.</p></div>
      <div><h3>Two players, one screen</h3><p>The hitter takes the mouse and the pitcher takes the keyboard. Swap seats each half inning.</p><dl><dt>1 to 5</dt><dd>Pick a pitch. Nothing shows on screen</dd><dt>W A S D</dt><dd>Hold while you release to aim high, low, left or right. Hold nothing for the middle</dd><dt>+ Shift</dt><dd>Aim just off the plate</dd><dt>Space</dt><dd>Hold and release to throw</dd></dl></div></div>`, [['Got it', done, true]]);
  },
  lineScore(g) {
    const n = Math.max(g.innings, g.line[0].length), cols = [...Array(n)].map((_, i) => i);
    return `<div class="scroll"><table class="line"><thead><tr><th></th>${cols.map((i) => `<th>${i + 1}</th>`).join('')}<th>R</th><th>H</th><th>E</th></tr></thead><tbody>${[0, 1].map((t) => `<tr><td>${esc(g.teams[t].info.name)}</td>${cols.map((i) => `<td>${g.line[t][i] ?? ''}</td>`).join('')}<td class="tot">${g.score[t]}</td><td>${g.hits[t]}</td><td>${g.errors[t]}</td></tr>`).join('')}</tbody></table></div>`;
  },
  boxScore(g, sides) { return this.lineScore(g) + sides.map((i) => this.teamBox(g.teams[i])).join(''); },
  teamBox(T) {
    const bat = T.lineup.map((p) => `<tr><td>${esc(p.name)}, ${p.pos}</td><td>${p.st.ab}</td><td>${p.st.r}</td><td>${p.st.h}</td><td>${p.st.hr}</td><td>${p.st.rbi}</td><td>${p.st.bb}</td><td>${p.st.k}</td><td>${p.st.sb}</td></tr>`).join('');
    const pit = T.pitchers.filter((p) => p.pitches).map((p) => `<tr><td>${esc(p.name)}</td><td>${Math.floor(p.st.outs / 3)}.${p.st.outs % 3}</td><td>${p.st.h}</td><td>${p.st.er}</td><td>${p.st.bb}</td><td>${p.st.k}</td><td>${p.pitches}</td></tr>`).join('');
    return `<h3>${esc(T.info.name)} hitting</h3><div class="scroll"><table><thead><tr><th></th><th>AB</th><th>R</th><th>H</th><th>HR</th><th>RBI</th><th>BB</th><th>K</th><th>SB</th></tr></thead><tbody>${bat}</tbody></table></div>
      <h3>${esc(T.info.name)} pitching</h3><div class="scroll"><table><thead><tr><th></th><th>IP</th><th>H</th><th>R</th><th>BB</th><th>K</th><th>Pitches</th></tr></thead><tbody>${pit}</tbody></table></div>`;
  },
  bullpen(team, pick, cancel) {
    this.modal('Bullpen', `<p>A tired pitcher loses speed and control. Once a pitcher leaves, they can't come back.</p><div class="pens">${team.pitchers.map((p, i) => `<button type="button" data-p="${i}"${p.used ? ' disabled' : ''}><span>${esc(p.name)}<br><small>${i === team.pi ? 'Pitching now' : p.used ? 'Already used' : p.role}, ${size(p)}</small></span><small>${Math.round(p.velo)} mph</small><small>Control ${Math.round(p.control * 100)}</small></button>`).join('')}</div>`, [['Keep current pitcher', cancel]]);
    $('.pens').onclick = (e) => { const b = e.target.closest('button'); if (b && !b.disabled) pick(+b.dataset.p); };
  },

  // ---- Title screen --------------------------------------------------------
  menu(prefs, start, changed, join) {
    const cards = TEAMS.map((t) => { const r = makeRoster(t), avg = (k) => Math.round((r.lineup.reduce((s, p) => s + p[k], 0) / 9) * 100); return { t, c: avg('contact'), p: avg('power'), s: avg('speed'), h: Math.round(r.pitchers.reduce((s, p) => s + p.control + p.stuff, 0) / 8 * 100) }; });
    const draw = (id, key, who) => { const { t, c, p, s, h } = cards[prefs[key]], el = $(id);
      el.innerHTML = `<button type="button" data-d="-1" aria-label="Previous team, ${who}">‹</button><div class="t" style="--main:${t.main};--trim:${t.trim}"><span class="who">${who}: ${t.city}</span><span class="n">${t.name}</span><span class="stat"><span>Contact ${c}</span><span>Power ${p}</span><span>Speed ${s}</span><span>Pitching ${h}</span></span></div><button type="button" data-d="1" aria-label="Next team, ${who}">›</button>`; };
    const all = () => { const two = prefs.mode === 'versus', net = prefs.mode === 'online'; draw('#pick-you', 'you', two ? 'Player 1' : 'You'); if (net) $('#pick-cpu').innerHTML = '<div class="t guest"><span class="who">Your opponent</span><span class="n">' + (globalThis.fullCountLan ? 'Someone nearby' : 'Anyone, anywhere') + '</span><span class="stat"><span>They pick a team when they join</span></span></div>'; else draw('#pick-cpu', 'cpu', two ? 'Player 2' : 'Computer');
      $('#go').textContent = net ? 'Create game' : 'Play ball'; $('#btn-join').hidden = !net; $('#side-label').textContent = two ? 'Player 1 starts by' : 'You start by'; $('#level-note').textContent = two ? `${LEVELS[prefs.level].note}. One screen: the hitter uses the mouse, the pitcher uses the keyboard.` : net ? `${LEVELS[prefs.level].note}. Create a game and send the link, or join with a code.` : LEVELS[prefs.level].note + '.'; };
    const cycle = (id, key, other) => $(id).addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const d = +b.dataset.d; do prefs[key] = (prefs[key] + d + 6) % 6; while (prefs[key] === prefs[other]); all(); changed(); $(`${id} [data-d="${d}"]`).focus(); });
    cycle('#pick-you', 'you', 'cpu'); cycle('#pick-cpu', 'cpu', 'you');
    const seg = (id, key, opts) => { $(id).innerHTML = opts.map(([v, l]) => `<input type="radio" name="${key}" id="${key}-${v}" value="${v}"${String(prefs[key]) === String(v) ? ' checked' : ''}><label for="${key}-${v}">${l}</label>`).join(''); $(id).addEventListener('change', (e) => { prefs[key] = typeof opts[0][0] === 'number' ? +e.target.value : e.target.value; all(); }); };
    seg('#opt-mode', 'mode', [['solo', '1 player'], ['versus', '2 players'], ['online', 'Online']]); seg('#opt-level', 'level', Object.entries(LEVELS).map(([k, v]) => [k, v.name])); seg('#opt-innings', 'innings', [[3, '3'], [6, '6'], [9, '9']]); seg('#opt-side', 'side', [['bat', 'Hitting'], ['pitch', 'Pitching']]);
    all();
    $('#setup').addEventListener('submit', (e) => { e.preventDefault(); start(); });
    $('#btn-join').addEventListener('click', join);
    $('#btn-how').addEventListener('click', () => this.help(() => this.close()));
    document.querySelectorAll('#throws button').forEach((b) => (b.dataset.l = b.textContent));
  },
};
