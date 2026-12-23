// Turns raw OpenStreetMap / IGN / IDFM data into public/data/network.json
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '..');
const raw = n => JSON.parse(fs.readFileSync(path.join(ROOT, 'raw', n), 'utf8'));
const LAT0 = 48.8566, LON0 = 2.3522, MLAT = 111208.6, MLON = 73346.0;
export const toXZ = (lat, lon) => [(lon - LON0) * MLON, -(lat - LAT0) * MLAT];
const STEP = 5;

const LINES = {
  '1': { color: '#FFCE00', text: '#000', id: 'C01371', stock: 'MP05', cars: 6, auto: true, doors: 'half' },
  '2': { color: '#0064B0', text: '#fff', id: 'C01372', stock: 'MF01', cars: 5 },
  '3': { color: '#9F9825', text: '#fff', id: 'C01373', stock: 'MF67', cars: 5 },
  '3bis': { color: '#98D4E2', text: '#000', id: 'C01386', stock: 'MF67', cars: 3 },
  '4': { color: '#C04191', text: '#fff', id: 'C01374', stock: 'MP14A', cars: 6, auto: true, doors: 'half' },
  '5': { color: '#F28E42', text: '#000', id: 'C01375', stock: 'MF01', cars: 5 },
  '6': { color: '#83C491', text: '#000', id: 'C01376', stock: 'MP89', cars: 5 },
  '7': { color: '#F3A4BA', text: '#000', id: 'C01377', stock: 'MF77', cars: 5 },
  '7bis': { color: '#83C491', text: '#000', id: 'C01387', stock: 'MF19', cars: 3 },
  '8': { color: '#CEADD2', text: '#000', id: 'C01378', stock: 'MF77', cars: 5 },
  '9': { color: '#D5C900', text: '#000', id: 'C01379', stock: 'MF01', cars: 5 },
  '10': { color: '#E3B32A', text: '#000', id: 'C01380', stock: 'MF19', cars: 5 },
  '11': { color: '#8D5E2A', text: '#fff', id: 'C01381', stock: 'MP14', cars: 5 },
  '12': { color: '#00814F', text: '#fff', id: 'C01382', stock: 'MF67', cars: 5 },
  '13': { color: '#98D4E2', text: '#000', id: 'C01383', stock: 'MF77', cars: 5 },
  '14': { color: '#662483', text: '#fff', id: 'C01384', stock: 'MP14A', cars: 8, auto: true, doors: 'full' },
};
// Approximate rail depth below street (m) for notably deep or shallow stations. Everything else: default per line.
const DEPTH = { 'Abbesses|12': 34, 'Lamarck - Caulaincourt|12': 24, 'Jules Joffrin|12': 16, 'Pigalle|12': 14, 'Place des FÃªtes|11': 21, 'Place des FÃªtes|7bis': 23,
  'TÃ©lÃ©graphe|11': 19, 'Jourdain|11': 18, 'PyrÃ©nÃ©es|11': 13, 'Buttes Chaumont|7bis': 28, 'Botzaris|7bis': 20, 'Bolivar|7bis': 12, 'Danube|7bis': 12, 'PrÃ© Saint-Gervais|7bis': 14,
  'CitÃ©|4': 19, 'Saint-Michel|4': 15, 'Porte des Lilas|11': 14, 'RÃ©publique|11': 11, 'BÃ©rault|1': 6, 'Champs-Ã‰lysÃ©es - Clemenceau|13': 14, 'Invalides|13': 10,
  'Villejuif - Gustave Roussy|14': 48, 'Maison Blanche|14': 24, "HÃ´pital BicÃªtre|14": 28, 'Chevilly-Larue|14': 24, 'Thiais - Orly|14': 22, "AÃ©roport d'Orly|14": 17, 'L\'HaÃ¿-les-Roses|14': 25 };
const DEFAULT_DEPTH = { '14': 20, '4': 8.5, '11': 9.5, '12': 9, '13': 8.5, '7bis': 13 };

const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/Å“/g, 'oe').replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/\bst\b/g, 'saint').trim();
const hyp = Math.hypot;

const osm = [...raw('osm_routes.json').elements, ...raw('osm_nodes.json').elements];
const ways = new Map(osm.filter(e => e.type === 'way').map(w => [w.id, w]));
const nodes = new Map(osm.filter(e => e.type === 'node').map(n => [n.id, n]));
const rels = osm.filter(e => e.type === 'relation' && LINES[e.tags.ref]);

function chain(rel) {
  const ms = rel.members.filter(m => m.type === 'way' && !m.role.startsWith('platform')).map(m => ways.get(m.ref)).filter(w => w?.geometry);
  const segs = ms.map(w => ({ w, p: w.geometry.map(g => toXZ(g.lat, g.lon)) }));
  const d = (a, b) => hyp(a[0] - b[0], a[1] - b[1]);
  const pts = [], tags = [];
  let gaps = 0;
  segs.forEach((s, i) => {
    let p = s.p;
    if (i === 0) {
      if (segs[1]) { const q = segs[1].p, f = Math.min(d(p.at(-1), q[0]), d(p.at(-1), q.at(-1))), r = Math.min(d(p[0], q[0]), d(p[0], q.at(-1))); if (r < f) p = [...p].reverse(); }
    } else { const e = pts.at(-1); if (d(e, p.at(-1)) < d(e, p[0])) p = [...p].reverse(); const g = d(e, p[0]); if (g > 1) { gaps++; if (g > 200) console.log('  gap', rel.tags.ref, rel.id, g | 0); } }
    p.forEach((q, j) => { if (pts.length && d(pts.at(-1), q) < 0.05) return; pts.push(q); tags.push(s.w.tags || {}); });
  });
  return { pts, tags, gaps };
}
function resample(pts, tags) {
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + hyp(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = cum.at(-1), n = Math.floor(L / STEP) + 1, X = new Float64Array(n), Z = new Float64Array(n), T = []; let j = 1;
  for (let i = 0; i < n; i++) { const s = i * STEP; while (j < pts.length - 1 && cum[j] < s) j++; const t = Math.min(1, Math.max(0, (s - cum[j - 1]) / (cum[j] - cum[j - 1] || 1)));
    X[i] = pts[j - 1][0] + (pts[j][0] - pts[j - 1][0]) * t; Z[i] = pts[j - 1][1] + (pts[j][1] - pts[j - 1][1]) * t; T.push(tags[j]); }
  return { X, Z, T, n };
}
function gauss(A, sig) { const r = Math.ceil(sig * 3), n = A.length, o = new Float64Array(n); for (let i = 0; i < n; i++) { const m = Math.min(r, i, n - 1 - i); let s = 0, w = 0; for (let k = -m; k <= m; k++) { const g = Math.exp(-k * k / (2 * sig * sig)); s += A[i + k] * g; w += g; } o[i] = s / w; } return o; }
function smooth(A, sig) { const a = gauss(A, sig), res = A.map((v, i) => v - a[i]), b = gauss(res, sig); return a.map((v, i) => v + b[i]); }

const routes = [];
for (const rel of rels) {
  const c = chain(rel), r = resample(c.pts, c.tags);
  r.X = smooth(r.X, 2.6); r.Z = smooth(r.Z, 2.6);
  // re-parametrise to exact arc length after smoothing
  const pts = Array.from(r.X, (x, i) => [x, r.Z[i]]), q = resample(pts, r.T);
  const cls = q.T.map(t => t.bridge && t.bridge !== 'no' ? 2 : (t.tunnel && t.tunnel !== 'no') || t.covered === 'yes' ? 0 : t.cutting && t.cutting !== 'no' ? 3 : +(t.layer || 0) < 0 ? 0 : t.embankment ? 2 : 1); // 0 tunnel 1 surface 2 viaduct 3 cutting
  const route = { rel: rel.id, ref: rel.tags.ref, name: rel.tags.name, X: q.X, Z: q.Z, n: q.n, cls, gaps: c.gaps, vmax: q.T.map(t => parseInt(t.maxspeed) || 0) };
  // project stops in order
  const st = rel.members.filter(m => m.type === 'node' && m.role.startsWith('stop')).map(m => nodes.get(m.ref)).filter(Boolean);
  let from = 0; route.stops = [];
  st.forEach((nd, k) => {
    const [x, z] = toXZ(nd.lat, nd.lon); let best = -1, bd = 1e9;
    for (let i = from; i < q.n; i++) { const d = hyp(q.X[i] - x, q.Z[i] - z); if (d < bd) { bd = d; best = i; } if (bd < 15 && d > 700) break; }
    if (bd > 120) { console.log('  stop off track', rel.tags.ref, rel.id, nd.tags?.name, bd | 0); return; }
    route.stops.push({ name: nd.tags?.name || '?', i: best, node: nd.id, off: +bd.toFixed(1), k }); from = best + 20;
  });
  routes.push(route);
}

// ---- altitude (IGN RGE ALTI), cached
const cacheFile = path.join(ROOT, 'raw', 'alti.json'); const cache = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile)) : {};
const key = (x, z) => Math.round(x / 40) + ',' + Math.round(z / 40), need = new Set();
for (const r of routes) for (let i = 0; i < r.n; i += 8) { const k = key(r.X[i], r.Z[i]); if (!(k in cache)) need.add(k); }
const list = [...need], batches = []; for (let i = 0; i < list.length; i += 120) batches.push(list.slice(i, i + 120));
console.log('altitude points to fetch', list.length);
await Promise.all([0, 1].map(async w => { for (let b = w; b < batches.length; b += 2) {
  const ll = batches[b].map(k => k.split(',').map(v => v * 40)), lon = ll.map(p => (p[0] / MLON + LON0).toFixed(6)).join('|'), lat = ll.map(p => (-p[1] / MLAT + LAT0).toFixed(6)).join('|');
  for (let t = 0; t < 4; t++) try { const res = await fetch('https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lon, lat, resource: 'ign_rge_alti_wld', delimiter: '|', zonly: 'true' }) }); if (!res.ok) throw new Error(res.status); const j = await res.json(); batches[b].forEach((k, i) => cache[k] = j.elevations[i]); break; } catch (e) { if (t === 3) console.log('alti fail', e.message); await new Promise(r => setTimeout(r, 800 * (t + 1))); } } }));
fs.writeFileSync(cacheFile, JSON.stringify(cache));

function ground(r) { const m = Math.ceil(r.n / 8) + 1, k = []; for (let i = 0; i < m; i++) { const j = Math.min(r.n - 1, i * 8), v = cache[key(r.X[j], r.Z[j])]; k.push(v > -50 ? v : NaN); }
  for (let i = 0; i < m; i++) if (isNaN(k[i])) k[i] = k[i - 1] ?? k.find(v => !isNaN(v)) ?? 35;
  const g = new Float64Array(r.n); for (let i = 0; i < r.n; i++) { const f = i / 8, a = Math.floor(f); g[i] = k[a] + (k[Math.min(m - 1, a + 1)] - k[a]) * (f - a); } return gauss(g, 10); }

// ---- pairing of directions
function pair(a) { const [f, t] = [norm(a.stops[0]?.name), norm(a.stops.at(-1)?.name)];
  return routes.find(b => b !== a && b.ref === a.ref && norm(b.stops[0]?.name) === t && norm(b.stops.at(-1)?.name) === f) || routes.find(b => b !== a && b.ref === a.ref); }
function grid(r) { const g = new Map(); for (let i = 0; i < r.n; i++) { const k = Math.floor(r.X[i] / 30) + ',' + Math.floor(r.Z[i] / 30); (g.get(k) || g.set(k, []).get(k)).push(i); } return g; }
function lateral(a, b, g) { const lat = new Float64Array(a.n).fill(NaN), idx = new Int32Array(a.n).fill(-1);
  for (let i = 0; i < a.n; i++) { const p = Math.max(0, i - 1), q = Math.min(a.n - 1, i + 1), tx = a.X[q] - a.X[p], tz = a.Z[q] - a.Z[p], tl = hyp(tx, tz); const ux = tx / tl, uz = tz / tl, cx = Math.floor(a.X[i] / 30), cz = Math.floor(a.Z[i] / 30); let bd = 1e9, bl = NaN, bi = -1;
    for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gz = cz - 1; gz <= cz + 1; gz++) for (const j of g.get(gx + ',' + gz) || []) {
      const j2 = Math.min(b.n - 1, j + 1); if (j2 === j) continue; const ex = b.X[j2] - b.X[j], ez = b.Z[j2] - b.Z[j], dx = b.X[j] - a.X[i], dz = b.Z[j] - a.Z[i];
      if ((ex * ux + ez * uz) > 0) continue; // only opposite running direction
      const den = ex * ux + ez * uz; if (Math.abs(den) < 1) continue; const t = -(dx * ux + dz * uz) / den; if (t < -0.6 || t > 1.6) continue;
      const l = (dx + ex * t) * uz - (dz + ez * t) * ux; // left positive (y up, forward = u): left = (uz, -ux)
      if (Math.abs(l) < bd) { bd = Math.abs(l); bl = l; bi = j; } }
    if (bd < 28) { lat[i] = bl; idx[i] = bi; } }
  return { lat, idx }; }

for (const r of routes) r.opp = pair(r);
for (const r of routes) { r.g = grid(r); }
// Lines mapped as one shared centreline: separate the two running tracks to the usual 2.95 m spacing
for (const r of routes) if (r.opp) { const l = lateral(r, r.opp, r.opp.g).lat, sh = new Float64Array(r.n); for (let i = 0; i < r.n; i++) if (Math.abs(l[i]) < 2.6) sh[i] = (2.95 - Math.max(0, l[i])) / 2; r.shift = gauss(sh, 5); }
for (const r of routes) if (r.shift) { const x = Float64Array.from(r.X), z = Float64Array.from(r.Z); for (let i = 0; i < r.n; i++) { const p = Math.max(0, i - 1), q = Math.min(r.n - 1, i + 1), tx = x[q] - x[p], tz = z[q] - z[p], l = hyp(tx, tz) || 1; r.X[i] = x[i] - tz / l * r.shift[i]; r.Z[i] = z[i] + tx / l * r.shift[i]; } }
for (const r of routes) r.g = grid(r);
for (const r of routes) { const { lat, idx } = r.opp ? lateral(r, r.opp, r.opp.g) : { lat: new Float64Array(r.n).fill(NaN), idx: new Int32Array(r.n).fill(-1) }; r.lat = lat; r.oi = idx; r.gr = ground(r); }

// ---- vertical profile
const done = new Set();
function profile(r) {
  const o = r.opp && done.has(r.opp) ? r.opp : null, pin = new Uint8Array(r.n), y = new Float64Array(r.n), st = r.stops.map(s => ({ i: s.i, d: DEPTH[s.name.replace('â€™', "'") + '|' + r.ref] ?? DEFAULT_DEPTH[r.ref] ?? 7.5 }));
  const near = i => { let a = st[0], b = st.at(-1); for (const s of st) { if (s.i <= i) a = s; if (s.i >= i) { b = s; break; } } if (!a || !b || a === b) return (a || b).d; const t = Math.min(1, Math.max(0, (i - a.i) / (b.i - a.i))); return a.d + (b.d - a.d) * t; };
  // sampled earlier branches of the same line keep identical heights where tracks coincide
  const others = routes.filter(q => q.ref === r.ref && done.has(q));
  for (let i = 0; i < r.n; i++) {
    const c = r.cls[i]; y[i] = r.gr[i] + (c === 2 ? 6.6 : c === 1 ? 0.2 : c === 3 ? -5.5 : -near(i));
    for (const q of others) { const cx = Math.floor(r.X[i] / 30), cz = Math.floor(r.Z[i] / 30); let bd = 13, bj = -1; for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gz = cz - 1; gz <= cz + 1; gz++) for (const j of q.g.get(gx + ',' + gz) || []) { const d = hyp(q.X[j] - r.X[i], q.Z[j] - r.Z[i]); if (d < bd) { bd = d; bj = j; } } if (bj >= 0) { // interpolate
        const j1 = Math.max(0, bj - 1), j2 = Math.min(q.n - 1, bj + 1), ex = q.X[j2] - q.X[j1], ez = q.Z[j2] - q.Z[j1], t = Math.min(1, Math.max(0, ((r.X[i] - q.X[j1]) * ex + (r.Z[i] - q.Z[j1]) * ez) / (ex * ex + ez * ez || 1))); y[i] = q.Y[j1] + (q.Y[j2] - q.Y[j1]) * t; pin[i] = 1; break; } }
  }
  // tunnels run between station levels, not along the street surface
  for (let k = 0; k < st.length - 1; k++) { const a = st[k].i, b = st[k + 1].i; if (r.cls[a] !== 0 || r.cls[b] !== 0) continue; const ya = y[a], yb = y[b]; for (let i = a + 1; i < b; i++) if (r.cls[i] === 0 && !pin[i]) y[i] = Math.min(ya + (yb - ya) * (i - a) / (b - a), r.gr[i] - 6); }
  const hold = Float64Array.from(y);
  let w = gauss(y, 7);
  // flat-ish platforms: average height over 90 m
  const flat = () => { for (const s of r.stops) { const a = Math.max(0, s.i - 10), b = Math.min(r.n - 1, s.i + 10); let m = 0; for (let k = a; k <= b; k++) m += w[k]; m /= b - a + 1; for (let k = Math.max(0, a - 4); k <= Math.min(r.n - 1, b + 4); k++) { const e = k < a ? (a - k) / 5 : k > b ? (k - b) / 5 : 0; if (!pin[k]) w[k] = w[k] * e + m * (1 - e); } } };
  const G = 0.045 * STEP;
  for (let it = 0; it < 400; it++) { flat(); for (let i = 1; i < r.n; i++) { const d = w[i] - w[i - 1]; if (Math.abs(d) > G) { const e = (Math.abs(d) - G) * Math.sign(d) / 2; if (!pin[i] || pin[i - 1]) w[i] -= pin[i - 1] && !pin[i] ? 2 * e : pin[i] ? 0 : e; if (!pin[i - 1]) w[i - 1] += pin[i] ? 2 * e : e; } }
    for (let i = r.n - 1; i > 0; i--) { const d = w[i] - w[i - 1]; if (Math.abs(d) > G) { const e = (Math.abs(d) - G) * Math.sign(d) / 2; if (!pin[i]) w[i] -= pin[i - 1] ? 2 * e : e; if (!pin[i - 1]) w[i - 1] += pin[i] ? 2 * e : e; } } }
  const s2 = gauss(w, 5); for (let i = 0; i < r.n; i++) w[i] = pin[i] ? hold[i] : s2[i];
  // ramp free sections into pinned (shared) ones without steps
  for (let a = 0; a < r.n; a++) { if (pin[a]) continue; let b = a; while (b + 1 < r.n && !pin[b + 1]) b++; const len = b - a + 1, da = a > 0 ? w[a - 1] - w[a] : 0, db = b < r.n - 1 ? w[b + 1] - w[b] : 0;
    if (len < 24 && a > 0 && b < r.n - 1) { const p = w[a - 1], q = w[b + 1]; for (let i = a; i <= b; i++) w[i] = p + (q - p) * (i - a + 1) / (len + 1); }
    else { const La = Math.min(len, Math.max(16, Math.abs(da) / 0.12)), Lb = Math.min(len, Math.max(16, Math.abs(db) / 0.12)), h = t => t >= 1 ? 0 : 1 - t * t * (3 - 2 * t); for (let i = a; i <= b; i++) w[i] += da * h((i - a) / La) + db * h((b - i) / Lb); }
    a = b; }
  for (let it = 0; it < 3; it++) { const s3 = gauss(w, 4); for (let i = 0; i < r.n; i++) w[i] = s3[i]; }
  r.Y = w; done.add(r);
}
for (const r of routes) profile(r);

// ---- platforms: which side(s) of the track
const plats = raw('platforms.json').elements.filter(e => e.geometry && !e.tags.service && e.tags.railway !== 'subway').map(e => ({ p: e.geometry.map(g => toXZ(g.lat, g.lon)), tags: e.tags }));
for (const p of plats) { p.cx = p.p.reduce((s, q) => s + q[0], 0) / p.p.length; p.cz = p.p.reduce((s, q) => s + q[1], 0) / p.p.length; }
let withPlat = 0, total = 0;
for (const r of routes) for (const s of r.stops) {
  total++; const i = s.i, p = Math.max(0, i - 1), q = Math.min(r.n - 1, i + 1); let ux = r.X[q] - r.X[p], uz = r.Z[q] - r.Z[p]; const l = hyp(ux, uz); ux /= l; uz /= l; let L = 0, R = 0;
  for (const pl of plats) { if (hyp(pl.cx - r.X[i], pl.cz - r.Z[i]) > 90) continue; let mn = 1e9, side = 0; const P = pl.p; for (let k = 0; k < P.length - 1; k++) for (let t = 0; t <= 1; t += 0.1) { const x = P[k][0] + (P[k + 1][0] - P[k][0]) * t - r.X[i], z = P[k][1] + (P[k + 1][1] - P[k][1]) * t - r.Z[i], al = x * ux + z * uz; if (Math.abs(al) > 25) continue; const la = x * uz - z * ux; if (Math.abs(la) < mn) { mn = Math.abs(la); side = Math.sign(la); } }
    if (mn < 3.2) { if (side > 0) L = 1; else R = 1; } }
  if (L || R) withPlat++;
  const d = r.lat[i]; if (!L && !R) { if (d > 6.5) { /* wide spacing: island platform */ if (['14'].includes(r.ref)) R = 1; else L = 1; } else R = 1; }
  if (L && !R && !isNaN(d) && Math.abs(d) < 5.2 && d > 0) { L = 0; R = 1; } // cannot fit between tracks
  s.L = L; s.R = R;
}
console.log('stops with mapped platforms', withPlat, '/', total);

// ---- IDFM stop ids -> station
const arr = raw('arrets.json'), stopMap = {}; let miss = 0;
for (const a of arr) { const ref = Object.keys(LINES).find(k => 'IDFM:' + LINES[k].id === a.id); if (!ref) continue; const [x, z] = toXZ(+a.stop_lat, +a.stop_lon); let best = null, bd = 1e9;
  for (const r of routes) if (r.ref === ref) for (const s of r.stops) { let d = hyp(r.X[s.i] - x, r.Z[s.i] - z); if (norm(s.name) === norm(a.stop_name)) d -= 400; if (d < bd) { bd = d; best = s; } }
  if (bd > 250) { miss++; console.log('  unmatched', ref, a.stop_name, bd | 0); } else (stopMap[a.stop_id] ??= {})[ref] = best.name; }

// ---- interchange info
const at = {}; for (const r of routes) for (const s of r.stops) ((at[norm(s.name)] ??= new Set())).add(r.ref);
const order = Object.keys(LINES).sort((a, b) => parseInt(a) - parseInt(b) || a.length - b.length);
const out = { meta: { lat0: LAT0, lon0: LON0, mlat: MLAT, mlon: MLON, step: STEP, built: new Date().toISOString() }, lines: {}, routes: [], stopMap };
for (const k of order) out.lines[k] = LINES[k];
const rd = (A, m) => Array.from(A, v => isNaN(v) ? null : Math.round(v * m) / m);
routes.sort((a, b) => order.indexOf(a.ref) - order.indexOf(b.ref));
routes.forEach((r, i) => r.id = i);
for (const r of routes) { const rle = []; r.cls.forEach((c, i) => { if (!rle.length || rle.at(-1)[1] !== c) rle.push([i, c]); });
  out.routes.push({ id: r.id, line: r.ref, opp: r.opp?.id ?? -1, n: r.n, x: rd(r.X, 100), y: rd(r.Y, 100), z: rd(r.Z, 100), g: rd(r.gr.filter((_, i) => i % 8 === 0), 10), lat: rd(r.lat, 100), cls: rle,
    stops: r.stops.map(s => ({ name: s.name, s: s.i * STEP, L: s.L, R: s.R, conn: order.filter(o => o !== r.ref && at[norm(s.name)].has(o)) })) }); }
fs.mkdirSync(path.join(ROOT, 'public/data'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'public/data/network.json'), JSON.stringify(out));
for (const r of routes) { let mg = 0, mgi = 0, seg = [0, 0, 0, 0]; for (let i = 1; i < r.n; i++) { const g = Math.abs(r.Y[i] - r.Y[i - 1]) / STEP; if (g > mg) { mg = g; mgi = i; } } r.cls.forEach(c => seg[c] += STEP);
  let minR = 1e9; for (let i = 4; i < r.n - 4; i++) { const a = Math.atan2(r.Z[i] - r.Z[i - 4], r.X[i] - r.X[i - 4]), b = Math.atan2(r.Z[i + 4] - r.Z[i], r.X[i + 4] - r.X[i]); let d = Math.abs(b - a); if (d > Math.PI) d = 2 * Math.PI - d; if (d > 0) minR = Math.min(minR, 4 * STEP / d); }
  const la = r.stops.map(s => r.lat[s.i]).filter(v => !isNaN(v)); const paired = Array.from(r.lat).filter(v => !isNaN(v)).length / r.n;
  console.log(r.ref.padEnd(5), 'id', r.id, 'opp', r.opp?.id, (r.n * STEP / 1000).toFixed(1) + 'km', 'stops', r.stops.length, 'gaps', r.gaps, 'grade', (mg * 100).toFixed(1) + '%@' + mgi * STEP, 'minR', minR | 0, 'tun/surf/via/cut', seg.join('/'), 'paired', (paired * 100 | 0) + '%', 'lat@st', Math.min(...la).toFixed(1), Math.max(...la).toFixed(1), 'offmax', Math.max(...r.stops.map(s => s.off))); }
console.log('unmatched idfm stops', miss, 'size', fs.statSync(path.join(ROOT, 'public/data/network.json')).size);
