// Tiny server for playing on your own computer: npm start, then open the
// address. With --lan, other computers and phones on your network can open the
// game too, and this server passes messages between the two players.
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { spawn } from 'node:child_process'; import { relay } from './relay.mjs';
const root = path.dirname(fileURLToPath(import.meta.url)), port = +process.env.PORT || 5178, lan = process.argv.includes('--lan');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg' };
const open = /^\/(index\.html|(css|src|vendor|docs|assets)\/[\w./-]+)?$/; // only the game itself is served
// Addresses others can use, most likely first. Virtual network cards go last.
const nets = Object.entries(os.networkInterfaces()).flatMap(([name, list]) => list.filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')).map((a) => ({ a: a.address, rank: (/virtual|vethernet|vmware|wsl|docker|hyper|tailscale|zerotier|vpn/i.test(name) ? 10 : 0) + (a.address.startsWith('192.168.') ? 0 : a.address.startsWith('10.') ? 1 : 2) }))).sort((x, y) => x.rank - y.rank).map((x) => `http://${x.a}:${port}/`);

const server = http.createServer((q, r) => {
  let f; try { f = decodeURIComponent(new URL(q.url, 'http://x').pathname); } catch { r.writeHead(400).end(); return; }
  if (!open.test(f) || f.includes('..')) { r.writeHead(404).end('Not found'); return; } if (f === '/') f = '/index.html';
  fs.readFile(path.join(root, f), (e, d) => {
    if (e) return r.writeHead(404).end('Not found'); if (lan && f === '/index.html') d = String(d).replace('<script type="module"', `<script>window.fullCountLan = ${JSON.stringify(nets)};</script>\n<script type="module"`);
    r.writeHead(200, { 'content-type': (types[path.extname(f)] || 'application/octet-stream') + '; charset=utf-8', 'content-length': Buffer.byteLength(d), 'cache-control': 'no-cache' }).end(d);
  });
});
if (lan) relay(server);
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is already in use. Full Count may already be running in another window; close it and try again.` : e.message); process.exit(1); });
server.listen(port, process.env.HOST || (lan ? '0.0.0.0' : '127.0.0.1'), () => {
  const u = `http://localhost:${port}/`; console.log('Full Count is running at ' + u + '  (Ctrl+C to stop)');
  if (lan) console.log(nets.length ? `\nOn another computer or phone on the same network, open:\n  ${nets.join('\n  ')}\n\nThen choose Online on both. If Windows asks, allow access on private networks.` : '\nNo network connection was found.');
  if (process.platform === 'win32' && !process.env.NO_OPEN) spawn('cmd', ['/c', 'start', '', u], { detached: true, stdio: 'ignore' }).unref();
});
