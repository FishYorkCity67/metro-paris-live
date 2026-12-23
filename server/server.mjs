// Local server: static files + live feed. Listens on 127.0.0.1 only.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { start, getState } from './feed.mjs';
const ROOT = path.resolve(import.meta.dirname, '..'), PUB = path.join(ROOT, 'public'), THREE = path.join(ROOT, 'node_modules', 'three');
const PORT = +process.env.PORT || 5173;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const OPEN = process.argv.includes('--open'), URL0 = `http://localhost:${PORT}`, show = () => { if (OPEN) spawn('cmd', ['/c', 'start', '', URL0], { detached: true, stdio: 'ignore', windowsHide: true }).unref(); };
let idle = 0; // minutes without a page asking for trains; counted, so that a sleeping computer does not count
const gz = new Map();
const srv = http.createServer((req, res) => {
  let u; try { u = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); return res.end(); }
  if (u === '/api/live') { idle = 0; const b = zlib.gzipSync(JSON.stringify({ now: Date.now() / 1000, ...getState() }), { level: 4 }); res.writeHead(200, { 'content-type': TYPES['.json'], 'content-encoding': 'gzip', 'cache-control': 'no-store' }); return res.end(b); }
  const base = u.startsWith('/three/') ? THREE : PUB, rel = u.startsWith('/three/') ? u.slice(7) : u === '/' ? 'index.html' : u.slice(1), f = path.resolve(base, rel);
  if (!f.startsWith(base + path.sep)) { res.writeHead(403); return res.end(); }
  fs.stat(f, (e, st) => { if (e || !st.isFile()) { res.writeHead(404); return res.end('not found'); }
    const type = TYPES[path.extname(f)] || 'application/octet-stream', tag = `"${st.size}-${st.mtimeMs | 0}"`, h = { 'content-type': type, etag: tag, 'cache-control': 'no-cache' };
    if (req.headers['if-none-match'] === tag) { res.writeHead(304, h); return res.end(); }
    if (/text|json|svg/.test(type)) { let b = gz.get(f); if (b?.tag !== tag) gz.set(f, b = { tag, d: zlib.gzipSync(fs.readFileSync(f)) }); res.writeHead(200, { ...h, 'content-encoding': 'gzip' }); return res.end(b.d); }
    res.writeHead(200, h); fs.createReadStream(f).pipe(res); });
});
srv.on('error', async e => { if (e.code === 'EADDRINUSE' && OPEN) try { if ((await (await fetch(URL0 + '/api/live', { signal: AbortSignal.timeout(4000) })).json()).trains) { console.log('The simulator is already running.'); show(); setTimeout(() => process.exit(0), 500); return; } } catch { /* another program has the port */ }
  console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. The simulator may already be running: http://localhost:${PORT}` : e.message); process.exit(1); });
srv.listen(PORT, '127.0.0.1', () => { console.log(`Metro Paris Live  ->  ${URL0}`); if (!OPEN) return; console.log('Leave this window open while you play. It closes by itself ten minutes after the last page is closed.'); show(); setInterval(() => { if (++idle > 10) process.exit(0); }, 60000); });
start();
