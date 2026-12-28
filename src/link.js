// The connection between two players. Over the internet the two browsers talk
// directly (WebRTC) and public message brokers only introduce them. On a home
// network the game's own server passes messages along (see server.mjs).

// Used only to swap connection details, encrypted with the game code. All of
// them are tried at once, so one being down doesn't matter.
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
// Add a TURN server here to reach players whose networks block direct connections.
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
const LETTERS = 'ABCDEFGHJKMNPQRTUVWXYZ2346789'; // nothing that looks like something else
const QUIET = 12000; // ms without a word before the connection counts as lost

const random = (n) => crypto.getRandomValues(new Uint8Array(n));
export const hex = (a) => [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
export const newCode = () => [...random(6)].map((b) => LETTERS[b % LETTERS.length]).join('');
export const cleanCode = (s) => { const c = String(s).toUpperCase().replace(/[^A-Z0-9]/g, ''); return c.length === 6 ? c : null; };

export class Link {
  // Set by the caller: onopen, onmessage(m), onlost, onfail(reason).
  constructor({ role, code, who, relay }) {
    this.role = role; this.code = code; this.who = who || hex(random(8)); this.wire = null; this.closed = false; this.met = false; this.pings = [];
    this.via = relay ? new Relay(this, relay) : new Direct(this);
    this.timer = setInterval(() => this.beat(), 1000); this.via.start();
  }
  get open() { return !!this.wire; }
  send(m) { try { this.wire?.send(JSON.stringify(m)); } catch { /* the close handler deals with it */ } }
  attach(wire) {
    if (this.closed) return wire.close(); if (wire === this.wire) return; const old = this.wire; this.wire = wire; old?.close(); this.met = true; this.heard = performance.now(); this.pings = []; this.beat(); this.onopen?.();
  }
  drop(wire) { // this way through is gone
    if (this.closed || !wire || wire !== this.wire) return; this.wire = null; wire.close(); this.onlost?.(); this.via.retry();
  }
  read(wire, text) {
    if (wire !== this.wire || this.closed) return; this.heard = performance.now(); let m; try { m = JSON.parse(text); } catch { return; } if (!m || typeof m !== 'object') return;
    if (m.t === 'ping') this.send({ t: 'pong', s: m.s });
    else if (m.t === 'pong') { this.pings.push(performance.now() - m.s); if (this.pings.length > 9) this.pings.shift(); }
    else this.onmessage?.(m);
  }
  beat() { if (!this.wire) return; if (performance.now() - this.heard > QUIET) return this.drop(this.wire); this.send({ t: 'ping', s: performance.now() }); }
  // Round trip in ms: the usual one, and how much worse it sometimes gets.
  get rtt() { const s = this.pings.slice().sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 80; }
  get jitter() { return this.pings.length > 2 ? Math.min(250, Math.max(...this.pings) - this.rtt) : 30; }
  fail(reason) { if (this.closed) return; this.close(); this.onfail?.(reason); }
  close() { if (this.closed) return; this.closed = true; clearInterval(this.timer); const w = this.wire; this.wire = null; this.via.stop(); setTimeout(() => w?.close(), 150); } // let a goodbye out first
}

// ---- Through the game's own server -------------------------------------------
class Relay {
  constructor(link, url) { this.link = link; this.url = url; }
  start() {
    const L = this.link, ws = this.ws = new WebSocket(`${this.url}?room=${L.code}&role=${L.role}&who=${L.who}`), wire = { send: (s) => ws.send(s), close: () => ws.close() };
    ws.onopen = () => { if (!L.closed) L.onready?.(); };
    ws.onmessage = ({ data }) => {
      if (typeof data !== 'string') return; if (data[0] !== '!') return L.read(wire, data);
      if (data === '!peer') L.attach(wire); else if (data === '!gone') { if (L.wire === wire) { L.wire = null; L.onlost?.(); } } // stay connected and wait for them
      else if (data === '!none') { if (!L.met) L.fail('none'); } else if (data === '!full') L.fail('full'); else if (data === '!taken') L.fail('taken');
    };
    ws.onclose = () => { if (L.closed || this.ws !== ws) return; if (L.wire === wire) { L.wire = null; L.onlost?.(); } if (!L.met && L.role === 'guest') L.fail('server'); else this.retry(); };
  }
  retry() { clearTimeout(this.again); this.again = setTimeout(() => { if (!this.link.closed) { const old = this.ws; this.ws = null; old?.close(); this.start(); } }, 1500); }
  stop() { clearTimeout(this.again); const ws = this.ws; setTimeout(() => ws?.close(), 150); }
}

// ---- Straight from browser to browser ----------------------------------------
class Direct {
  constructor(link) { this.link = link; this.pcs = new Map(); }
  async start() {
    const L = this.link; if (!globalThis.RTCPeerConnection || !globalThis.crypto?.subtle) return L.fail('unsupported');
    this.meet = new Meeting(L.code, L.role === 'host' ? 'host' : L.who, (from, m) => (L.role === 'host' ? this.answer(from, m) : this.accept(m)));
    try { await this.meet.ready; } catch { return L.fail('offline'); } if (L.closed) return; L.onready?.();
    if (L.role === 'guest') this.call();
  }
  peer(done) { // one attempt at a connection; done(wire) once it opens
    const L = this.link, pc = new RTCPeerConnection({ iceServers: ICE }), o = { pc }; let bad;
    const lost = () => L.drop(o.wire);
    o.use = (ch) => { const wire = o.wire = { send: (s) => ch.send(s), close: () => { ch.close(); pc.close(); } }; ch.onopen = () => done(wire); ch.onmessage = (e) => L.read(wire, e.data); ch.onclose = lost; if (ch.readyState === 'open') done(wire); };
    pc.onconnectionstatechange = () => { clearTimeout(bad); const s = pc.connectionState; if (s === 'failed' || s === 'closed') { o.failed = s === 'failed'; lost(); } else if (s === 'disconnected') bad = setTimeout(lost, 5000); };
    return o;
  }
  // Connection details with the network addresses filled in.
  async describe(pc, d) {
    await pc.setLocalDescription(d); if (pc.iceGatheringState !== 'complete') await new Promise((r) => { const t = setTimeout(r, 1500); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); r(); } }); });
    return { type: pc.localDescription.type, sdp: pc.localDescription.sdp };
  }
  // Guest: offers a connection until the host answers and it opens.
  async call() {
    const L = this.link; if (L.closed || L.wire) return; this.now?.pc.close(); const o = this.now = this.peer((w) => { clearTimeout(this.again); L.attach(w); }), id = hex(random(4)); o.id = id; o.use(o.pc.createDataChannel('game'));
    let offer; try { offer = await this.describe(o.pc, await o.pc.createOffer()); } catch { return this.retry(); }
    const T = performance.now(), knock = () => {
      if (L.closed || L.wire || this.now !== o) return; const t = performance.now() - T;
      if (!o.heard && t > 9000 && !L.met) return L.fail('none'); if (o.failed || t > 20000) return L.met ? this.call() : L.fail(o.heard ? 'blocked' : 'none');
      if (!o.heard) this.meet.send('host', { id, offer }); this.again = setTimeout(knock, 2500);
    };
    knock();
  }
  accept(m) { const o = this.now; if (!o || m.id !== o.id || o.heard) return; o.heard = true; if (m.full) return this.link.fail('full'); o.pc.setRemoteDescription(m.answer).catch(() => (o.failed = true)); }
  // Host: answers whoever has the code, then only that same player.
  async answer(from, m) {
    const L = this.link; if (L.closed || !m.offer || !m.id) return; if (this.guest && this.guest !== from) return this.meet.send(from, { id: m.id, full: true });
    const old = this.pcs.get(m.id); if (old) { if (old.reply) this.meet.send(from, old.reply); return; }
    const o = this.peer((w) => { if (this.guest && this.guest !== from) return w.close(); this.guest = from; for (const [k, v] of this.pcs) if (v !== o) { v.pc.close(); this.pcs.delete(k); } L.attach(w); }); this.pcs.set(m.id, o); o.pc.ondatachannel = (e) => o.use(e.channel);
    try { await o.pc.setRemoteDescription(m.offer); o.reply = { id: m.id, answer: await this.describe(o.pc, await o.pc.createAnswer()) }; this.meet.send(from, o.reply); } catch { o.pc.close(); this.pcs.delete(m.id); }
  }
  free() { this.guest = null; } // let somebody else in
  retry() { if (this.link.role === 'guest') { clearTimeout(this.again); this.again = setTimeout(() => this.call(), 1000); } }
  stop() { clearTimeout(this.again); this.meet?.close(); setTimeout(() => { this.now?.pc.close(); for (const o of this.pcs.values()) o.pc.close(); }, 300); }
}

// ---- Introductions -------------------------------------------------------------
// The code gives both players the same private topic and key, so the brokers
// see neither the code nor anyone's address.
export async function secrets(code) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode('full-count-1'), iterations: 250000 }, base, 384));
  return { topic: 'full-count/' + hex(bits.slice(0, 16)), key: await crypto.subtle.importKey('raw', bits.slice(16), 'AES-GCM', false, ['encrypt', 'decrypt']) };
}
class Meeting {
  constructor(code, me, got) {
    this.me = me; this.got = got; this.seen = new Set(); this.lines = [];
    this.ready = secrets(code).then((s) => { if (this.closed) return; Object.assign(this, s); this.lines = BROKERS.map((u) => new Broker(u, `${s.topic}/${me}`, (d) => this.open(d))); return Promise.any(this.lines.map((l) => l.up)); });
  }
  async send(to, m) {
    const iv = random(12), body = new TextEncoder().encode(JSON.stringify({ k: hex(random(6)), from: this.me, m })), sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, body)), out = new Uint8Array(12 + sealed.length);
    out.set(iv); out.set(sealed, 12); for (const l of this.lines) l.publish(`${this.topic}/${to}`, out);
  }
  async open(d) { // the same note arrives once per broker
    try { const { k, from, m } = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.slice(0, 12) }, this.key, d.slice(12)))); if (this.closed || this.seen.has(k)) return; this.seen.add(k); this.got(String(from), m); } catch { /* not for us */ }
  }
  close() { this.closed = true; for (const l of this.lines) l.close(); }
}

// Just enough MQTT 3.1.1 to listen on one topic and post to others.
const str = (s) => { const b = new TextEncoder().encode(s); return [b.length >> 8, b.length & 255, ...b]; };
export function packet(type, body) { const n = []; let l = body.length; do { const d = l % 128; l = Math.floor(l / 128); n.push(l ? d | 128 : d); } while (l); return new Uint8Array([type, ...n, ...body]); }
export function unpack(buf) { // [packets, what is left over]
  const out = []; let at = 0;
  while (at + 2 <= buf.length) {
    let n = 0, k = 1, i = at + 1, b; do { if (i >= buf.length) return [out, buf.slice(at)]; b = buf[i++]; n += (b & 127) * k; k *= 128; } while (b & 128 && k < 3e8);
    if (i + n > buf.length) break; out.push({ type: buf[at] >> 4, body: buf.slice(i, i + n) }); at = i + n;
  }
  return [out, buf.slice(at)];
}
class Broker {
  constructor(url, topic, got) { this.url = url; this.topic = topic; this.got = got; this.tries = 0; this.up = new Promise((r, x) => { this.yes = r; this.no = x; }); this.up.catch(() => {}); this.dial(); }
  dial() {
    let left = new Uint8Array(0), ws; try { ws = this.ws = new WebSocket(this.url, 'mqtt'); } catch (e) { return this.no(e); } ws.binaryType = 'arraybuffer'; const late = setTimeout(() => ws.close(), 10000);
    ws.onopen = () => ws.send(packet(0x10, [...str('MQTT'), 4, 2, 0, 50, ...str('fc' + hex(random(8)))]));
    ws.onmessage = (e) => {
      const d = new Uint8Array(e.data), all = new Uint8Array(left.length + d.length); all.set(left); all.set(d, left.length); let list; [list, left] = unpack(all); if (left.length > 1e5) return ws.close();
      for (const { type, body } of list) {
        if (type === 2) { if (body[1]) ws.close(); else ws.send(packet(0x82, [0, 1, ...str(this.topic), 0])); } // hello accepted: listen
        else if (type === 9) { clearTimeout(late); this.live = true; this.tries = 0; clearInterval(this.alive); this.alive = setInterval(() => ws.readyState === 1 && ws.send(packet(0xc0, [])), 25000); this.yes(); }
        else if (type === 3) this.got(body.slice(2 + (body[0] << 8) + body[1]));
      }
    };
    ws.onclose = () => { clearTimeout(late); clearInterval(this.alive); this.live = false; if (this.closed) return; if (++this.tries >= 2) this.no(new Error('unreachable')); this.again = setTimeout(() => this.dial(), Math.min(20000, 1000 * 2 ** this.tries)); };
  }
  publish(topic, d) { if (this.live && this.ws.readyState === 1) this.ws.send(packet(0x30, [...str(topic), ...d])); }
  close() { this.closed = true; clearTimeout(this.again); clearInterval(this.alive); this.ws?.close(); }
}
