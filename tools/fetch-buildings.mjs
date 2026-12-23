// Building footprints within 75 m of open-air track -> public/data/buildings.json
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '..'), net = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/network.json')));
const EP = 'https://overpass.openstreetmap.fr/api/interpreter', UA = 'MetroSim/0.1 (local hobby project)';
const ll = (x, z) => (48.8566 - z / 111208.6).toFixed(5) + ',' + (2.3522 + x / 73346.0).toFixed(5);
const seen = new Set(), runs = [];
for (const r of net.routes) { let cur = null; for (let k = 0; k < r.cls.length; k++) { const [i, c] = r.cls[k], e = r.cls[k + 1]?.[0] ?? r.n; if (c === 0) { continue; } const pts = []; for (let j = i; j < e; j += 8) { const key = Math.round(r.x[j] / 60) + ',' + Math.round(r.z[j] / 60); if (seen.has(key)) continue; seen.add(key); pts.push(ll(r.x[j], r.z[j])); } if (pts.length) runs.push(...pts); } }
const chunks = []; for (let i = 0; i < runs.length; i += 60) chunks.push(runs.slice(i, i + 60));
console.log('points', runs.length, 'chunks', chunks.length);
const all = new Map();
await Promise.all([0, 1, 2].map(async w => { for (let c = w; c < chunks.length; c += 3) { const cf = path.join(ROOT, 'raw', `b_${c}.json`); let j = null;
  if (fs.existsSync(cf)) j = JSON.parse(fs.readFileSync(cf)); else for (let t = 0; t < 3 && !j; t++) try { const q = `[out:json][timeout:60];(${chunks[c].map(p => `way(around:75,${p})["building"];`).join('')});out tags geom;`; const res = await fetch(EP, { method: 'POST', headers: { 'user-agent': UA, 'content-type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q), signal: AbortSignal.timeout(60000) }); if (!res.ok) throw new Error(res.status); j = await res.json(); fs.writeFileSync(cf, JSON.stringify(j)); } catch (e) { console.log('retry', c, e.message); await new Promise(r => setTimeout(r, 1500)); }
  for (const e of j?.elements || []) all.set(e.id, e); } }));
const out = []; for (const e of all.values()) { const g = e.geometry; if (!g || g.length < 4) continue; const t = e.tags || {}; let h = parseFloat(t.height) || (parseFloat(t['building:levels']) ? parseFloat(t['building:levels']) * 3.1 + 2.5 : 0); if (t.building === 'roof' || t.layer < 0 || t.railway || t.building === 'train_station') continue;
  const p = g.slice(0, -1).flatMap(q => [Math.round((q.lon - 2.3522) * 733460) / 10, Math.round(-(q.lat - 48.8566) * 1112086) / 10]); let a = 0; for (let i = 0; i < p.length; i += 2) { const k = (i + 2) % p.length; a += p[i] * p[k + 1] - p[k] * p[i + 1]; } a = Math.abs(a / 2); if (a < 25) continue; if (!h) h = a < 60 ? 4 : 15 + (e.id % 7); out.push([Math.round(h * 10) / 10, ...p]); }
fs.writeFileSync(path.join(ROOT, 'public/data/buildings.json'), JSON.stringify(out)); console.log('buildings', out.length, fs.statSync(path.join(ROOT, 'public/data/buildings.json')).size);
