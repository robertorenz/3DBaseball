// Tiny static server for playing locally: npm start, then open the address.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { spawn } from 'node:child_process';
const root = path.dirname(fileURLToPath(import.meta.url)), port = +process.env.PORT || 5178;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
http.createServer((q, r) => {
  let f; try { f = path.join(root, path.normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname))); } catch { r.writeHead(400).end(); return; }
  if (f !== root && !f.startsWith(root + path.sep)) { r.writeHead(403).end(); return; }
  if (f === root || f.endsWith(path.sep)) f = path.join(f, 'index.html');
  fs.readFile(f, (e, d) => (e ? r.writeHead(404).end('Not found') : r.writeHead(200, { 'content-type': (types[path.extname(f)] || 'application/octet-stream') + '; charset=utf-8', 'cache-control': 'no-cache' }).end(d)));
}).listen(port, '127.0.0.1', () => {
  const u = `http://localhost:${port}/`; console.log('Full Count is running at ' + u + '  (Ctrl+C to stop)');
  if (process.platform === 'win32' && !process.env.NO_OPEN) spawn('cmd', ['/c', 'start', '', u], { detached: true, stdio: 'ignore' }).unref();
});
