// Live train feed. Sources, in order:
//  1. official PRIM SIRI-Lite API, if the user put PRIM_API_KEY in .env (optional)
//  2. keyless GTFS-RT conversion of the same IDFM real-time data
//  3. Transitous (published timetable, keyless) for lines the live feed does not cover
import fs from 'node:fs';
import path from 'node:path';
import { decodeFeed } from './gtfsrt.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const UA = 'MetroSim/0.1 (local hobby project)';
const RT = 'https://gtfsidfm.clarifygdps.com/gtfs-rt-trips-idfm', AL = 'https://gtfsidfm.clarifygdps.com/gtfs-rt-alerts-idfm';
const PRIM = 'https://prim.iledefrance-mobilites.fr/marketplace/estimated-timetable?LineRef=STIF:Line::';
const net = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/network.json'), 'utf8'));
const idToLine = Object.fromEntries(Object.entries(net.lines).map(([k, v]) => [v.id, k]));
const routesOf = {}; for (const r of net.routes) (routesOf[r.line] ??= []).push(r);
const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
for (const r of net.routes) { r.idx = new Map(r.stops.map((s, i) => [s.name, i])); r.nidx = new Map(r.stops.map((s, i) => [norm(s.name), i])); }

const state = { trains: [], alerts: [], updated: 0, feedTime: 0, source: 'starting', perLine: {}, error: null };
export const getState = () => state;

function env() { const f = path.join(ROOT, '.env'); if (!fs.existsSync(f)) return {}; return Object.fromEntries(fs.readFileSync(f, 'utf8').split(/\r?\n/).map(l => l.match(/^\s*([A-Z_]+)\s*=\s*"?([^"#]*)"?/)).filter(Boolean).map(m => [m[1], m[2].trim()])); }
async function get(url, headers = {}, ms = 25000) { const r = await fetch(url, { headers: { 'user-agent': UA, ...headers }, signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error(`${new URL(url).host} ${r.status}`); return r; }

// Stations that an active alert reports as closed on a line. The times feed often still lists them.
// Closures limited to one direction or to certain hours are left alone: the wording is too varied to apply safely.
const closed = new Set();
export function closures(alerts) {
  const out = new Set();
  for (const a of alerts) for (const text of [a.title, a.text]) { const m = text.match(/pas desservie?s? (?:à|aux stations?|à la station|sur) (.+)/i); if (!m || /direction|\bvers\b|\d ?h\b|\bh\d\d/i.test(m[1])) continue;
    const said = ' ' + norm(m[1].replace(/ en raison .*| suite à .*| jusqu.*/i, '')) + ' ';
    for (const line of a.lines) for (const r of routesOf[line] || []) for (const s of r.stops) { const n = norm(s.name); if (said.trim() === n || said.split(' et ').some(x => x.trim() === n)) out.add(line + '|' + s.name); } }
  return out;
}
// calls: [{name, arr, dep}] -> best matching route + ordered stop indices
function match(line, calls) {
  let best = null;
  for (const r of routesOf[line] || []) {
    const seq = []; let last = -1, ok = 0, bad = 0;
    for (const c of calls) { const i = r.idx.get(c.name) ?? r.nidx.get(norm(c.name)); if (i === undefined) { bad++; continue; } if (i > last) { seq.push([i, c.arr, c.dep]); last = i; ok++; } else bad++; }
    const score = ok - bad * 1.5 - (r.stops.length - 1 - last) * 0.01; if (ok && (!best || score > best.score)) best = { r, seq, score, bad };
  }
  return best;
}
const seen = new Map(); // trip id -> remembered past calls (live feeds drop stops already served)
function addTrain(out, line, id, calls, rt, now, delay) {
  calls = calls.filter(c => c.arr || c.dep).sort((a, b) => (a.arr || a.dep) - (b.arr || b.dep)); if (!calls.length) return;
  const m = match(line, calls); if (!m || m.seq.length < 1) return;
  const key = line + '|' + id, old = seen.get(key); let seq = m.seq;
  if (old && old.r === m.r.id) { const first = seq[0][0]; seq = old.seq.filter(s => s[0] < first).concat(seq); }
  if (closed.size) seq = seq.filter(([i]) => !closed.has(line + '|' + m.r.stops[i].name)); if (!seq.length) return;
  seen.set(key, { r: m.r.id, seq, t: now });
  // make times monotonic with a minimum dwell and physically possible running times
  const S = m.r.stops, o = [];
  for (const [i, a, d] of seq) { let arr = a || d, dep = Math.max(d || a, arr); if (o.length) { const p = o.at(-1), dist = S[i].s - S[p[0]].s, min = Math.max(25, dist / 17 + 14); if (arr - p[2] < min) { if (p[2] - p[1] > 14 && arr - min > p[1] + 14) p[2] = arr - min; else { p[2] = Math.min(p[2], p[1] + 14); arr = Math.max(arr, p[2] + min); } } dep = Math.max(dep, arr + (i === S.length - 1 ? 0 : 14)); if (dep - arr < 12 && i < S.length - 1) dep = arr + 14; } o.push([i, Math.round(arr), Math.round(dep)]); }
  if (o.at(-1)[2] < now - 40 || o[0][1] > now + 5400) return;
  out.push({ id: key, line, r: m.r.id, rt, stops: o, ...(delay ? { delay } : {}) });
}

// Line 8 (and occasionally others) is published as loose stop predictions without a train identity. Rebuild trains by walking station to station.
function stitch(line, frags, now, out) {
  const byRoute = new Map();
  for (const f of frags) { const m = match(line, f.calls); if (!m) continue; const L = byRoute.get(m.r.id) || byRoute.set(m.r.id, new Map()).get(m.r.id); for (const [i, a, d] of m.seq) (L.get(i) || L.set(i, []).get(i)).push({ a: a || d, d: d || a, used: false }); }
  for (const [rid, L] of byRoute) {
    const r = net.routes[rid], N = r.stops.length;
    for (const v of L.values()) { v.sort((a, b) => a.a - b.a); for (let i = v.length - 1; i > 0; i--) if (v[i].a - v[i - 1].a < 25) v.splice(i, 1); }
    let n = 0;
    for (let i0 = 0; i0 < N; i0++) for (const c of L.get(i0) || []) { if (c.used) continue; c.used = true; const calls = [{ name: r.stops[i0].name, arr: c.a, dep: c.d }]; let p = c, pi = i0;
      for (let j = i0 + 1; j < N && j - pi < 4; j++) { const e = (r.stops[j].s - r.stops[pi].s) / 9.5 + 22 * (j - pi - 1) + 8, q = (L.get(j) || []).filter(x => !x.used && x.a > p.d + 20 && Math.abs(x.a - p.d - e) < 75).sort((x, y) => Math.abs(x.a - p.d - e) - Math.abs(y.a - p.d - e))[0]; if (q) { q.used = true; calls.push({ name: r.stops[j].name, arr: q.a, dep: q.d }); p = q; pi = j; } }
      if (calls.length < 3 && !(i0 >= N - 3)) continue; const last = calls.at(-1); addTrain(out, line, `r${rid}-${Math.round((last.arr - r.stops[pi].s / 8.2) / 90)}`, calls, true, now); n++; }
  }
}

async function fromRT(now) {
  const f = decodeFeed(Buffer.from(await (await get(RT)).arrayBuffer())), out = [], frags = {}, cnt = {};
  for (const t of f.trips) { const line = idToLine[(t.trip?.route || '').replace('IDFM:', '')]; if (!line || t.trip.rel === 3) continue; cnt[line] = (cnt[line] || 0) + 1;
    const calls = t.stops.filter(s => s.rel !== 1).map(s => ({ name: net.stopMap[s.stop]?.[line], arr: s.arr?.time, dep: s.dep?.time })).filter(c => c.name); (frags[line] ??= []).push({ id: t.id, calls }); }
  for (const [line, L] of Object.entries(frags)) { const avg = L.reduce((s, x) => s + x.calls.length, 0) / L.length; if (avg < 4 && L.length > 60) stitch(line, L, now, out); else for (const x of L) addTrain(out, line, x.id, x.calls, true, now); }
  return { out, ts: f.ts };
}
async function fromPrim(key, now) {
  const out = []; let ts = 0;
  await Promise.all(Object.entries(net.lines).map(async ([line, l]) => { const j = await (await get(PRIM + l.id + ':', { apikey: key })).json(); const sd = j.Siri.ServiceDelivery; ts = Math.max(ts, Date.parse(sd.ResponseTimestamp) / 1000 || 0); const frags = [];
    for (const d of sd.EstimatedTimetableDelivery || []) for (const fr of d.EstimatedJourneyVersionFrame || []) for (const v of fr.EstimatedVehicleJourney || []) { const calls = (v.EstimatedCalls?.EstimatedCall || []).map(c => { const m = (c.StopPointRef?.value || '').match(/:(\d+):$/), T = x => x ? Date.parse(x) / 1000 : 0; return { name: net.stopMap['IDFM:' + m?.[1]]?.[line], arr: T(c.ExpectedArrivalTime || c.AimedArrivalTime), dep: T(c.ExpectedDepartureTime || c.AimedDepartureTime) }; }).filter(c => c.name); if (calls.length) frags.push({ id: v.DatedVehicleJourneyRef?.value || String(frags.length), calls }); }
    const avg = frags.reduce((s, x) => s + x.calls.length, 0) / (frags.length || 1); if (avg < 4 && frags.length > 60) stitch(line, frags, now, out); else for (const x of frags) addTrain(out, line, x.id, x.calls, true, now); }));
  return { out, ts: ts || now };
}
let sched = { t: 0, legs: new Map() };
async function schedule(now, lines) { // published timetable from Transitous
  const want = lines.join(); if (now - sched.t < 200 && sched.want === want) return sched;
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const l of lines) for (const r of routesOf[l]) for (let i = 0; i < r.n; i += 20) { x0 = Math.min(x0, r.x[i]); x1 = Math.max(x1, r.x[i]); z0 = Math.min(z0, r.z[i]); z1 = Math.max(z1, r.z[i]); }
  const lat = z => (48.8566 - z / 111208.6).toFixed(4), lon = x => (2.3522 + x / 73346).toFixed(4);
  const iso = t => new Date(t * 1000).toISOString().slice(0, 19) + 'Z', legs = new Map(sched.legs);
  const url = `https://api.transitous.org/api/v1/map/trips?min=${lat(z0)},${lon(x0)}&max=${lat(z1)},${lon(x1)}&startTime=${iso(now - 60)}&endTime=${iso(now + 240)}&zoom=14`;
  const L = await (await get(url)).json(); for (const x of L) { if (x.mode !== 'SUBWAY') continue; const t = x.trips[0], line = { '3B': '3bis', '7B': '7bis' }[t.routeShortName] || t.routeShortName; if (!net.lines[line]) continue; const g = legs.get(t.tripId) || legs.set(t.tripId, { line, calls: new Map() }).get(t.tripId);
    const T = s => Date.parse(s) / 1000, a = g.calls.get(x.from.name) || {}, b = g.calls.get(x.to.name) || {}; a.dep = T(x.departure); b.arr = T(x.arrival); g.calls.set(x.from.name, a); g.calls.set(x.to.name, b); }
  for (const [k, g] of legs) if (Math.max(...[...g.calls.values()].map(c => c.arr || c.dep || 0)) < now - 300) legs.delete(k);
  return sched = { t: now, legs, want };
}
let good = null; const hold = {}; // the last answer that was all right, and the last trains of each line
async function tick() {
  const now = Date.now() / 1000; let res = null, src = '', err = null; const key = env().PRIM_API_KEY;
  if (key) try { res = await fromPrim(key, now); src = 'PRIM'; } catch (e) { err = 'PRIM: ' + e.message; }
  if (!res) try { res = await fromRT(now); src = 'GTFS-RT'; } catch (e) { err = 'GTFS-RT: ' + e.message; }
  if (res) good = { t: now, src, ts: res.ts, out: [...res.out] }; else if (good && now - good.t < 300) { res = good; src = good.src; }
  const left = L => L.filter(t => t.stops.at(-1)[2] > now - 40), trains = left(res?.out || []); const n = {}; const active = t => t.stops[0][1] < now + 60; for (const t of trains) if (active(t)) n[t.line] = (n[t.line] || 0) + 1;
  const missing = Object.keys(net.lines).filter(l => { if (n[l] >= 1) { hold[l] = { t: now, out: trains.filter(t => t.line === l) }; return false; } const h = hold[l]; if (!h || now - h.t > 150) return true; const have = new Set(trains.map(t => t.id)); trains.push(...left(h.out).filter(t => !have.has(t.id))); return false; });
  if (missing.length) try { const s = await schedule(now, missing); for (const [id, g] of s.legs) if (missing.includes(g.line)) addTrain(trains, g.line, id, [...g.calls].map(([name, c]) => ({ name, arr: c.arr || c.dep, dep: c.dep || c.arr })), false, now); } catch (e) { err = (err ? err + '; ' : '') + 'timetable: ' + e.message; }
  if (res || trains.length) { state.trains = trains; state.feedTime = res?.ts || now; state.source = res ? src : 'timetable'; state.updated = now; }
  state.error = err; state.perLine = {}; for (const t of state.trains) { const p = state.perLine[t.line] ??= { rt: 0, sched: 0 }; if (active(t)) p[t.rt ? 'rt' : 'sched']++; }
  for (const [k, v] of seen) if (now - v.t > 900) seen.delete(k);
}
async function alerts() { try { const now = Date.now() / 1000, f = decodeFeed(Buffer.from(await (await get(AL)).arrayBuffer())); const strip = s => (s || '').replace(/<\/?(p|br|li)[^>]*>/g, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&#39;|&rsquo;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  state.alerts = f.alerts.map(a => ({ id: a.id, lines: [...new Set(a.routes.map(r => idToLine[r.replace('IDFM:', '')]).filter(Boolean))], title: strip(a.title?.fr || Object.values(a.title || {})[0]), text: strip(a.text?.fr || Object.values(a.text || {})[0]).slice(0, 600), active: !a.periods.length || a.periods.some(p => (p.start || 0) <= now && (!p.end || p.end > now)) })).filter(a => a.lines.length && a.active); closed.clear(); for (const c of closures(state.alerts)) closed.add(c); } catch { /* alerts are optional */ } }
let busy = false;
export function start() { const run = async () => { if (busy) return; busy = true; try { await tick(); } catch (e) { state.error = e.message; } finally { busy = false; } }; Promise.race([alerts(), new Promise(r => setTimeout(r, 4000))]).then(run); setInterval(run, 30000); setInterval(alerts, 180000); }
