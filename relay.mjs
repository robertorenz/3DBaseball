// Pairs up two players and passes their messages along. A small WebSocket
// server with no packages to install; used by server.mjs --lan.
import { createHash } from 'node:crypto';

const MAX = 64 * 1024, ROOMS = 200;
function frame(data, op = 1) {
  const b = Buffer.from(data), n = b.length, h = n < 126 ? Buffer.from([0x80 | op, n]) : n < 65536 ? Buffer.from([0x80 | op, 126, n >> 8, n & 255]) : null; if (!h) throw new Error('too long'); return Buffer.concat([h, b]);
}
class Socket { // one player's connection
  constructor(sock, head) {
    this.sock = sock; this.buf = head; this.parts = []; this.size = 0; this.seen = Date.now(); sock.setNoDelay(true); sock.setTimeout(0);
    sock.on('data', (d) => { this.seen = Date.now(); this.buf = Buffer.concat([this.buf, d]); try { this.parse(); } catch { this.end(); } }); sock.on('error', () => this.end()); sock.on('close', () => this.end());
    this.timer = setInterval(() => { if (Date.now() - this.seen > 30000) this.end(); else this.write('', 9); }, 10000); this.timer.unref();
  }
  begin() { if (this.buf.length) try { this.parse(); } catch { this.end(); } }
  parse() {
    while (this.buf.length >= 2) {
      const b = this.buf, fin = b[0] & 128, op = b[0] & 15; let n = b[1] & 127, at = 2; if (!(b[1] & 128)) throw new Error('browsers always mask');
      if (n === 126) { if (b.length < 4) return; n = b.readUInt16BE(2); at = 4; } else if (n === 127) throw new Error('too long');
      if (b.length < at + 4 + n) return; const mask = b.subarray(at, at + 4), d = Buffer.from(b.subarray(at + 4, at + 4 + n)); for (let i = 0; i < n; i++) d[i] ^= mask[i & 3]; this.buf = b.subarray(at + 4 + n);
      if (op === 8) return this.end(); if (op === 9) this.write(d, 10); if (op > 2) continue;
      this.parts.push(d); if ((this.size += n) > MAX) throw new Error('too long'); if (fin) { const text = Buffer.concat(this.parts).toString(); this.parts = []; this.size = 0; this.onmessage?.(text); }
    }
  }
  write(d, op) { if (!this.done && this.sock.writable) this.sock.write(frame(d, op)); }
  end() { if (this.done) return; this.write('', 8); this.done = true; clearInterval(this.timer); this.sock.end(); setTimeout(() => this.sock.destroy(), 500).unref(); this.onclose?.(); }
}

export function relay(server) {
  const rooms = new Map();
  server.on('upgrade', (q, sock, head) => {
    const no = (why) => sock.end(`HTTP/1.1 ${why}\r\nConnection: close\r\n\r\n`); sock.on('error', () => {}); let u; try { u = new URL(q.url, 'http://x'); } catch { return no('400 Bad Request'); }
    const code = u.searchParams.get('room') || '', role = u.searchParams.get('role'), who = u.searchParams.get('who') || '', key = q.headers['sec-websocket-key'];
    // Only pages that came from this server may connect.
    let from; try { from = new URL(q.headers.origin).host; } catch { /* none given */ } if (from !== q.headers.host) return no('403 Forbidden');
    if (u.pathname !== '/play' || !key || !/^[A-Z0-9]{6}$/.test(code) || !['host', 'guest'].includes(role) || !/^[0-9a-f]{16}$/.test(who)) return no('400 Bad Request');
    if (!rooms.has(code) && rooms.size >= ROOMS) return no('503 Service Unavailable');
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\n\r\n`);
    const me = new Socket(sock, head), other = role === 'host' ? 'guest' : 'host', room = rooms.get(code) || {}, old = room[role]; me.who = who;
    if (old && old.who !== who) { me.write(role === 'host' ? '!taken' : '!full', 1); return me.end(); }
    if (role === 'guest' && !room.host) me.write('!none', 1);
    rooms.set(code, room); room[role] = me; if (old) { old.onclose = null; old.end(); room[other]?.write('!gone', 1); }
    me.onmessage = (text) => { if (text[0] === '{') room[other]?.write(text, 1); };
    me.onclose = () => { if (room[role] !== me) return; delete room[role]; room[other]?.write('!gone', 1); if (!room.host && !room.guest) rooms.delete(code); };
    if (room[other]) { me.write('!peer', 1); room[other].write('!peer', 1); } me.begin();
  });
  return rooms;
}
