// Builds public/data/timetable.json: when a train leaves each terminus on the four kinds of day, for playing without the live feed.
// Source: the timetable Île-de-France Mobilités publishes, through the free Transitous service.
// usage: node tools/fetch-timetable.mjs <recorded feed.json> [2,6,11]     Only those lines are fetched again. The recording gives the running times between stations.
import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '..'), net = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/network.json'), 'utf8')), rec = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const API = 'https://api.transitous.org/api/v1/', UA = { 'user-agent': 'MetroSim/0.1 (local hobby project)' }, DAYS = { mo: '2027-01-12', fr: '2027-01-15', sa: '2027-01-16', su: '2027-01-17' };
const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, ' ').trim(), wait = ms => new Promise(r => setTimeout(r, ms));
let calls = 0; const get = async u => { for (let k = 0; ; k++) try { calls++; const r = await fetch(API + u, { headers: UA, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(r.status + ' ' + u); return await r.json(); } catch (e) { if (k > 2) throw e; await wait(1500 * (k + 1)); } };
const short = { '3B': '3bis', '7B': '7bis' };
// same station, though the two sources do not always write its name alike
const same = (a, b) => { a = norm(a); b = norm(b); return a === b || a.startsWith(b) || b.startsWith(a) || a.split(' ').filter(w => w.length > 3).some(w => b.split(' ').includes(w)); };

// 1. departures from the first station of each route
const out = {}; for (const d in DAYS) out[d] = {};
const starts = new Map(); for (const r of net.routes) { const k = r.line + '|' + r.stops[0].name; (starts.get(k) || starts.set(k, []).get(k)).push(r); }
const only = process.argv[3]?.split(','), file = path.join(ROOT, 'public/data/timetable.json'), jobs = [...starts.values()].filter(R => !only || only.includes(R[0].line)), log = [];
if (only) { const old = JSON.parse(fs.readFileSync(file, 'utf8')).starts; for (const d in DAYS) for (const r of net.routes) if (!only.includes(r.line) && old[d][r.id]) { let t = 0; out[d][r.id] = old[d][r.id].map(g => t += g); } }
async function one(R) {
  const r = R[0], i = Math.round(r.stops[0].s / net.meta.step), lat = net.meta.lat0 - r.z[i] / net.meta.mlat, lon = net.meta.lon0 + r.x[i] / net.meta.mlon, d = .004;
  const near = (await get(`map/stops?min=${(lat - d).toFixed(5)},${(lon + d * 1.5).toFixed(5)}&max=${(lat + d).toFixed(5)},${(lon - d * 1.5).toFixed(5)}`)).filter(s => s.modes?.includes('SUBWAY')).sort((a, b) => Math.hypot(a.lat - lat, (a.lon - lon) * .66) - Math.hypot(b.lat - lat, (b.lon - lon) * .66));
  const st = near.find(s => same(s.name, r.stops[0].name)) || near[0]; if (!st) { log.push(`${r.line} ${r.stops[0].name}: no stop`); return; }
  for (const [day, date] of Object.entries(DAYS)) {
    const noon = Date.parse(date + 'T11:00:00Z') / 1000, seen = new Set(); let cur = '', n = 0;
    for (let page = 0; page < 18; page++) {
      const q = await get(`stoptimes?stopId=${encodeURIComponent(st.parentId || st.stopId)}&time=${date}T03:00:00Z&n=350&mode=SUBWAY${cur ? '&pageCursor=' + encodeURIComponent(cur) : ''}`); let last = 0;
      for (const x of q.stopTimes) {
        const t = Date.parse(x.place.scheduledDeparture || x.place.departure) / 1000 - noon + 43200; last = t; if (t > 27 * 3600 || seen.has(x.tripId)) continue; const line = short[x.routeShortName] || x.routeShortName; if (line !== r.line || x.tripFrom && !same(x.tripFrom.name, r.stops[0].name)) continue; seen.add(x.tripId);
        const to = x.tripTo?.name || x.headsign, h = R.find(o => norm(o.stops.at(-1).name) === norm(to)) || R.find(o => same(o.stops.at(-1).name, to)) || R.find(o => o.stops.some(s => norm(s.name) === norm(to))); if (!h) continue; (out[day][h.id] ??= []).push(Math.round(t)); n++;
      }
      cur = q.nextPageCursor; if (!cur || last > 27 * 3600 || !q.stopTimes.length) break; await wait(80);
    }
    log.push(`${r.line.padEnd(5)}${r.stops[0].name.slice(0, 26).padEnd(28)}${day} ${n}`);
  }
}
await Promise.all([0, 1, 2].map(async () => { while (jobs.length) await one(jobs.shift()); }));

// 2. usual running and standing times, from the recorded feed
const runs = {}, med = a => a.sort((x, y) => x - y)[a.length >> 1];
for (const r of net.routes) { const D = r.stops.map(() => ({ run: [], stand: [] })); for (const f of rec) for (const t of f.trains) if (t.r === r.id) for (let k = 0; k < t.stops.length; k++) { const [i, a, d] = t.stops[k], p = t.stops[k - 1]; if (d - a > 11 && d - a < 90) D[i].stand.push(d - a); if (p && p[0] === i - 1 && a - p[2] > 20 && a - p[2] < 400) D[i].run.push(a - p[2]); }
  runs[r.id] = r.stops.map((s, i) => [i ? D[i].run.length > 2 ? med(D[i].run) : Math.round((s.s - r.stops[i - 1].s) / 9.5 + 8) : 0, D[i].stand.length > 2 ? med(D[i].stand) : 18]); }
for (const d in out) for (const k in out[d]) out[d][k] = [...new Set(out[d][k])].sort((a, b) => a - b).map((t, i, L) => i ? t - L[i - 1] : t); // first departure in seconds after midnight, then the gaps
fs.writeFileSync(file, '{"source":"Île-de-France Mobilités, via Transitous","days":' + JSON.stringify(DAYS) + ',\n"runs":' + JSON.stringify(runs).replace(/\]\],/g, ']],\n') + ',\n"starts":{' + Object.entries(out).map(([d, o]) => `"${d}":${JSON.stringify(o).replace(/\],/g, '],\n')}`).join(',\n') + '}}\n');
console.log(log.sort().join('\n')); console.log(calls, 'requests,', fs.statSync(file).size, 'bytes'); for (const r of net.routes) if (!out.mo[r.id]) console.log('no trains on route', r.id, r.line, r.stops[0].name, '->', r.stops.at(-1).name);
