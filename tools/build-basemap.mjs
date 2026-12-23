// Compact vector base map (Seine, parks, streets, city limit) -> public/data/basemap.json
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '..');
const raw = n => JSON.parse(fs.readFileSync(path.join(ROOT, 'raw', n), 'utf8')).elements;
const xy = g => [(g.lon - 2.3522) * 73346.0, -(g.lat - 48.8566) * 111208.6];
function dp(p, tol) { if (p.length < 3) return p; const keep = new Uint8Array(p.length); keep[0] = keep[p.length - 1] = 1; const st = [[0, p.length - 1]];
  while (st.length) { const [a, b] = st.pop(); let m = 0, k = -1; const dx = p[b][0] - p[a][0], dy = p[b][1] - p[a][1], l = Math.hypot(dx, dy); for (let i = a + 1; i < b; i++) { const d = l < 0.01 ? Math.hypot(p[i][0] - p[a][0], p[i][1] - p[a][1]) : Math.abs((p[i][0] - p[a][0]) * dy - (p[i][1] - p[a][1]) * dx) / l; if (d > m) { m = d; k = i; } } if (m > tol) { keep[k] = 1; st.push([a, k], [k, b]); } }
  return p.filter((_, i) => keep[i]); }
const flat = p => p.flatMap(q => [Math.round(q[0]), Math.round(q[1])]);
function rings(e) { // relation -> outer + inner rings
  if (e.type === 'way') return [e.geometry.map(xy)];
  const parts = e.members.filter(m => m.type === 'way' && m.geometry).map(m => m.geometry.filter(Boolean).map(xy)), out = [], eq = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.5;
  while (parts.length) { let r = parts.pop(), go = true; while (go && !eq(r[0], r.at(-1))) { go = false; for (let i = 0; i < parts.length; i++) { const p = parts[i]; if (eq(r.at(-1), p[0])) r = r.concat(p.slice(1)); else if (eq(r.at(-1), p.at(-1))) r = r.concat([...p].reverse().slice(1)); else continue; parts.splice(i, 1); go = true; break; } } if (r.length > 3) out.push(r); }
  return out; }
const area = r => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a / 2); };
const poly = (es, minA, tol) => es.map(e => rings(e).filter(r => area(r) > minA).map(r => flat(dp(r, tol)))).filter(r => r.length);
const W = raw('water.json');
const out = {
  water: poly(W.filter(e => e.tags?.natural === 'water'), 1500, 3), canal: W.filter(e => e.tags?.waterway === 'canal' && e.geometry).map(e => flat(dp(e.geometry.map(xy), 4))),
  parks: poly(raw('parks.json'), 6000, 5), city: rings(raw('admin.json')[0]).map(r => flat(dp(r, 8))), roads: { a: [], b: [], c: [] },
};
// merge roads by joining end-to-start ways of the same class to cut the point count
for (const [k, re, tol] of [['a', /motorway|trunk/, 5], ['b', /primary/, 4], ['c', /secondary/, 5]]) {
  const ws = raw('roads.json').filter(e => re.test(e.tags.highway) && e.geometry), start = new Map(); for (const w of ws) { const i = w.nodes[0]; (start.get(i) || start.set(i, []).get(i)).push(w); } const used = new Set();
  for (const w of ws) { if (used.has(w.id)) continue; used.add(w.id); let p = w.geometry.map(xy), end = w.nodes.at(-1); for (;;) { const n = (start.get(end) || []).find(q => !used.has(q.id)); if (!n) break; used.add(n.id); p = p.concat(n.geometry.slice(1).map(xy)); end = n.nodes.at(-1); } p = dp(p, tol); let l = 0; for (let i = 1; i < p.length; i++) l += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); if (l > 60) out.roads[k].push(flat(p)); }
}
const f = path.join(ROOT, 'public/data/basemap.json'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(out));
console.log('basemap', fs.statSync(f).size, 'water', out.water.length, 'parks', out.parks.length, 'roads', out.roads.a.length, out.roads.b.length, out.roads.c.length);
