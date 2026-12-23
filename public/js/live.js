// Polls the live feed and turns arrival/departure predictions into continuous train positions.
// A train never jumps: when the feed corrects its times, it runs a little faster or slower until it agrees again.
import { Book } from './book.js';
const ACC = 0.95, DEC = 0.95, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const TAIL = 140; // the world goes on this far behind the last station, see Plan in world.js
// distance covered after time t on a run of length D that must take T seconds (trapezoid speed profile)
export function runProfile(D, T, t) {
  t = Math.max(0, Math.min(T, t)); const k = 0.5 / ACC + 0.5 / DEC, disc = T * T - 4 * k * D; let v;
  if (disc <= 0) { const u = t / T; return { d: D * u * u * (3 - 2 * u), v: D / T * 6 * u * (1 - u) }; }
  v = (T - Math.sqrt(disc)) / (2 * k); const ta = v / ACC, td = v / DEC;
  if (t < ta) return { d: 0.5 * ACC * t * t, v: ACC * t }; if (t > T - td) { const r = T - t; return { d: D - 0.5 * DEC * r * r, v: DEC * r }; } return { d: 0.5 * ACC * ta * ta + v * (t - ta), v };
}
const runTime = D => Math.max(D / 9.5 + 8, 2 * Math.sqrt(D / .95) * 1.05); // usual time between two stations D apart
// The stops of a train with everything the feed leaves out: the way in from behind the first station, stations it has already left,
// stations it has not been announced for yet, and the way out behind the last one. i = -1 and i = stops.length are those two ways.
export function timetable(route, stops, len) {
  const R = route.stops, n = R.length - 1, P = stops.map(([i, arr, dep]) => ({ i, s: R[i].s, arr, dep: Math.max(arr, dep) })), a = P[0], z = P.at(-1);
  if (a.i === 0) { a.arr = Math.min(a.arr, a.dep - 40); const s = Math.max(a.s - 400, 0) - TAIL - len / 2, T = runTime(a.s - s); P.unshift({ i: -1, s, arr: a.arr - T, dep: a.arr - T }); }
  else { const dep = a.arr - runTime(a.s - R[a.i - 1].s); P.unshift({ i: a.i - 1, s: R[a.i - 1].s, arr: dep - 16, dep }); }
  for (let i = z.i + 1, p = z; i <= n; i++) { if (p.i < n) p.dep = Math.max(p.dep, p.arr + 16); const arr = p.dep + runTime(R[i].s - p.s); P.push(p = { i, s: R[i].s, arr, dep: arr + 16 }); }
  const e = P.at(-1); e.dep = Math.max(e.dep, e.arr + 35); const s = Math.min(e.s + 400, route.L) + TAIL + len / 2, arr = e.dep + runTime(s - e.s); P.push({ i: n + 1, s, arr, dep: arr }); return P;
}
export class Live {
  constructor(net) { this.net = net; this.trains = new Map(); this.alias = new Map(); this.alerts = []; this.status = { source: 'connecting', perLine: {} }; this.offset = 0; this.listeners = []; this.len = () => 76; this.playing = false; }
  now() { return Date.now() / 1000 + this.offset; }
  async start() { await this.poll(); setInterval(() => this.poll(), 15000); }
  // no feed to ask: trains by the published timetable. While the Métro is closed for the night, the clock goes to the morning rush instead
  async plan() {
    const B = this.book ??= new Book(this.net, await (await fetch('data/timetable.json')).json()); let t = this.now(); if (!this.playing && B.running(t) < 8) { this.offset += B.morning(t) - t; this.closed = true; t = this.now(); }
    this.status = { source: 'timetable', perLine: {}, feedTime: t, updated: t, ok: true }; this.take(B.trains(t)); for (const f of this.listeners) f();
  }
  async poll() {
    try {
      if (this.book || globalThis.document?.documentElement.dataset.feed === 'timetable') return await this.plan();
      const t0 = Date.now(), j = await (await fetch('/api/live')).json(), lag = Date.now() - t0;
      // the server runs on this computer: only a real difference between the clocks counts, never an answer that had to wait for a busy page
      if (lag < 400) { const o = j.now - Date.now() / 1000; if (Math.abs(o - this.offset) > 1.5) this.offset = Math.abs(o) < 1.5 ? 0 : o; }
      if (!this.playing && (j.updated || j.error) && !j.trains.some(t => t.stops[0][1] < this.now() + 300)) return await this.plan(); // closed for the night, or no connection
      this.alerts = j.alerts; this.status = { source: j.source, perLine: j.perLine, feedTime: j.feedTime, updated: j.updated, error: j.error, ok: true }; this.take(j.trains); for (const f of this.listeners) f();
    } catch (e) { this.status = { ...this.status, ok: false, error: this.book || globalThis.document?.documentElement.dataset.feed === 'timetable' ? 'The timetable did not load' : 'The local server is not answering' }; }
    if (!this.trains.size && !this.retry) this.retry = setTimeout(() => { this.retry = 0; this.poll(); }, 2500);
  }
  // new times for the trains. One that is missing goes on by the times known last; one that comes back under another name stays the same train
  take(list) {
    const now = this.now(), seen = new Set(), fresh = []; for (const [a, b] of this.alias) if (!this.trains.has(b)) this.alias.delete(a);
    for (const t of list) { const id = this.trains.has(t.id) ? t.id : this.alias.get(t.id); if (!id) { fresh.push(t); continue; } if (seen.has(id)) continue; seen.add(id); this.renew(this.trains.get(id), t); }
    for (const [k, t] of this.trains) if (!seen.has(k)) t.lost ??= now;
    for (const t of fresh) {
      const route = this.net.routes[t.r], path = timetable(route, t.stops, this.len(t.line)); let best = null, bd = /\|r\d+-/.test(t.id) ? 150 : 90; // trains put together from loose predictions change their name often
      for (const o of this.trains.values()) if (o.lost && o.line === t.line && o.route === route && o.on) { const e = Math.abs(now - this.timeAt(path, o.s, now)); if (e < bd) { bd = e; best = o; } }
      if (best) { this.alias.set(t.id, best.id); this.renew(best, t); } else this.trains.set(t.id, { ...t, route, path, off: 0, fac: 1, s: 0, v: 0, on: false, fresh: true, hide: this.playing });
    }
    for (const [k, t] of this.trains) if (t.lost && !t.owned && (!t.on || !t.near && now - t.lost > 240)) this.trains.delete(k);
  }
  renew(o, t) {
    o.lost = undefined; o.rt = t.rt; const route = this.net.routes[t.r], turned = route !== o.route; if (o.owned && turned) return; // whoever is on board stays on this track
    let s = o.s, ok = o.on && !o.fresh;
    if (turned) { const p = o.route.pos(s), n = route.nearest(p.x, p.z), q = route.pos(n.s); s = n.s + (p.x - q.x) * q.dx + (p.z - q.z) * q.dz; const fits = n.d < 30 && p.dx * q.dx + p.dz * q.dz > 0; if (ok && !fits && o.near) return; ok &&= fits; }
    const open = ok && !o.owned && this.doors(o) > .3; o.route = route; o.r = t.r; o.stops = t.stops; o.path = timetable(route, t.stops, this.len(o.line)); if (o.owned) return;
    if (!ok) { o.off = 0; o.fresh = true; return; } if (o.v0 < .05) { const c = o.path.find(c => Math.abs(c.s - s) < 5.5); if (c) c.s = s; } this.reach(o, s); o.s = s; const last = this.tick ?? this.now(); let e = this.timeAt(o.path, s, last - o.off);
    if (open) { const c = o.path.find(c => Math.abs(c.s - s) < .5); if (c) e = clamp(e, Math.min(c.arr + 2.6, c.dep - 4.7), c.dep - 4.7); } o.off = last - e; // nobody leaves with the doors open
  }
  // a train may be further back than the first stop the feed still knows of
  reach(o, s) { const P = o.path, a = P[0]; if (s > a.s - .5) return; const t = a.arr - runTime(a.s - s), S = o.route.stops; let i = -1; while (i + 1 < S.length && S[i + 1].s < s + .5) i++; P.unshift({ i, s, arr: t, dep: t }); }
  // the moment at which the timetable has a train at s; at a station the one closest to t
  timeAt(P, s, t) {
    if (s <= P[0].s) return P[0].dep; for (let k = 0; k < P.length; k++) { const a = P[k], b = P[k + 1]; if (Math.abs(s - a.s) < .05) return clamp(t, a.arr, a.dep); if (!b) return a.arr; if (s > a.s && s < b.s - .05) { let lo = 0, hi = b.arr - a.dep; for (let i = 0; i < 26; i++) { const m = (lo + hi) / 2; runProfile(b.s - a.s, b.arr - a.dep, m).d < s - a.s ? lo = m : hi = m; } return a.dep + hi; } }
    return P.at(-1).arr;
  }
  // where the train is at time t; null when it is not in service then
  at(tr, t, out = {}) {
    const P = tr.path, n = tr.route.stops.length - 1, off = tr.off || 0; t -= off; if (t < P[0].arr || t >= P.at(-1).dep) return null; let k = 0; while (k < P.length - 1 && P[k + 1].arr <= t) k++;
    const a = P[k], b = P[k + 1]; out.k = k; out.stop = a.i; if (t <= a.dep || !b) { out.s = a.s; out.v = 0; out.dwell = a.i >= 0 && a.i <= n && Math.abs(a.s - tr.route.stops[a.i].s) < 5.5; out.next = clamp(a.i, 0, n); out.leaves = a.dep + off; return out; }
    const p = runProfile(b.s - a.s, b.arr - a.dep, t - a.dep); out.s = a.s + p.d; out.v = p.v; out.dwell = false; out.next = clamp(b.i, 0, n); out.eta = b.arr + off; return out;
  }
  // share of the opening of the doors at a stop
  doors(tr) { const c = tr.path[tr.p?.k ?? 0], t = this.now() - tr.off; return tr.dwell && c ? clamp(Math.min((t - c.arr - .8) / 1.7, (c.dep - 2.6 - t) / 1.9), 0, 1) : 0; }
  // on the way out behind the last station nobody is on board any more
  empty(tr) { return !tr.owned && tr.path && tr.s > tr.route.stops.at(-1).s + 5; }
  // the driver or passenger has got off: the train goes on from where it stands
  free(tr, s, open) {
    const now = this.now(); this.reach(tr, s); let t = this.timeAt(tr.path, s, now); const c = tr.path.find(c => Math.abs(c.s - s) < 5); if (c && tr.v < .1) { if (c.dep - c.arr < 14) c.dep = c.arr + 14; t = clamp(now, c.arr + 3, c.dep - (open ? 6 : 1)); if (Math.abs(c.s - s) > .05) c.s = s; }
    tr.owned = false; tr.s = s; tr.off = now - t; tr.fac = tr.v > 2 ? 1 : 0; tr.rate = 0; tr.on = true; tr.fresh = false; tr.k = 1; tr.v0 = tr.v; tr.dwell0 = tr.dwell; this.at(tr, now, tr.p ??= {}); this.tick = now;
  }
  update(dt) {
    const now = this.now(), el = now - (this.tick ?? now), by = new Map(), woke = el > 5 || el < -1; this.tick = now; this.active = 0;
    for (const tr of this.trains.values()) {
      if (tr.owned) { tr.on = true; this.active++; } else { if (woke) { tr.off = 0; tr.fresh = true; } const p = this.at(tr, now, tr.p ??= {}); tr.on = !!p; if (!p) continue; this.active++; if (tr.fresh) tr.s = p.s; } (by.get(tr.route) || by.set(tr.route, []).get(tr.route)).push(tr);
    }
    for (const [route, L] of by) {
      const Q = L.map(tr => ({ tr, s: tr.s, mine: true })); for (const k of this.shared(route)) for (const tr of by.get(k.route) || []) if (tr.on && tr.s >= k.a && tr.s <= k.b) Q.push({ tr, s: tr.s + k.d, mine: false }); Q.sort((a, b) => b.s - a.s);
      let lead = null; for (let i = 0; i < Q.length; i++) { const q = Q[i], tr = q.tr; if (q.mine && !tr.owned) { this.step(tr, dt, el, now, lead, Q[i + 1]?.tr.owned ? Q[i + 1] : null, this.len(tr.line) + 40); q.s = tr.s; } if (tr.on) lead = q; }
    }
  }
  // where other branches of the line run on the track of this route: from a to b of theirs, d further on ours
  shared(route) {
    const C = this.kin ??= new Map(); let K = C.get(route); if (K) return K; C.set(route, K = []);
    for (const o of this.net.byLine[route.line]) { if (o === route || o === route.opp) continue; let k = null; for (let s = 0; s <= o.L; s += 25) { const p = o.pos(s), n = route.nearest(p.x, p.z), q = route.pos(n.s), on = n.d < 4 && p.dx * q.dx + p.dz * q.dz > .7, d = n.s + (p.x - q.x) * q.dx + (p.z - q.z) * q.dz - s; if (on && k && Math.abs(d - k.d) < 15) k.b = s; else if (on) K.push(k = { route: o, a: s, b: s, d }); else k = null; } } return K;
  }
  // one step of one train: lead = the train ahead of it, own = the one behind when the player is on it
  step(tr, dt, el, now, lead, own, gap) {
    if (tr.fresh) { tr.fresh = false; tr.k = 1; if (lead && lead.s - tr.s < gap) { const s = lead.s - gap; if (s < tr.path[0].s) { tr.on = false; tr.fresh = true; return; } tr.off = now - this.timeAt(tr.path, s, now); } }
    else {
      let want = tr.near ? clamp(tr.off / 25, -.3, .3) : clamp(tr.off / 25, -.6, 2.5); if (own && tr.s - own.s < gap + 160) want = 1.5; tr.rate = (tr.rate || 0) + (want - (tr.rate || 0)) * Math.min(1, dt * .6); let k = 1 + tr.rate; tr.fac = Math.min(1, (tr.fac ?? 1) + dt * .22);
      if (tr.v0 > .01) { k = Math.min(k, Math.max(1, 23 / tr.v0)) * Math.max(.05, tr.fac); if (lead) { const room = lead.s - tr.s - gap, may = Math.sqrt(Math.max(0, 1.6 * room)); if (may < tr.v0 * k) { k = may / tr.v0; tr.fac = Math.min(tr.fac, Math.max(0, k)); } } } else if (lead && !tr.dwell0 && lead.s - tr.s < gap + 5) k = 0;
      tr.off += el - k * dt; tr.k = k; // the clock of this train goes on by k * dt, however long the picture took
    }
    if (own && tr.s - own.s < gap) tr.off = Math.min(tr.off, now - this.timeAt(tr.path, own.s + gap, now));
    const p = this.at(tr, now, tr.p); if (!p) { tr.on = false; return; } tr.s = p.s; tr.v0 = p.v; tr.v = p.v * (tr.k ?? 1); tr.dwell = tr.dwell0 = p.dwell; tr.next = p.next;
  }
  // upcoming trains at a station, by route
  board(name, line, limit = 8) { const t = this.now(), o = []; for (const tr of this.trains.values()) { if (line && tr.line !== line) continue; const d = tr.owned ? 0 : tr.off || 0; for (const c of tr.stops) if (tr.route.stops[c[0]].name === name) { if (c[2] + d > t && c[0] < tr.route.stops.length - 1) o.push({ tr, t: c[1] + d, dep: c[2] + d, here: c[1] + d <= t }); break; } } return o.sort((a, b) => a.t - b.t).slice(0, limit); }
}
