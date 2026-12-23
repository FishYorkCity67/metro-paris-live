// Minimal GTFS-Realtime protobuf reader (only the fields the simulator needs).

class Reader {
  constructor(buf, start = 0, end = buf.length) { this.b = buf; this.p = start; this.e = end; }
  varint() {
    let lo = 0, shift = 0, mul = 1, v = 0;
    for (;;) {
      const c = this.b[this.p++];
      if (shift < 28) { lo |= (c & 0x7f) << shift; shift += 7; v = lo >>> 0; mul = 2 ** shift; }
      else { v += (c & 0x7f) * mul; mul *= 128; }
      if (c < 128) return v;
      if (this.p > this.e) throw new Error('protobuf: truncated varint');
    }
  }
  signed() { // int32/int64 stored as two's complement varint
    let r = 0n, s = 0n;
    for (;;) { const c = this.b[this.p++]; r |= BigInt(c & 0x7f) << s; s += 7n; if (c < 128) break; }
    return Number(BigInt.asIntN(64, r));
  }
  sub() { const n = this.varint(); const r = new Reader(this.b, this.p, this.p + n); this.p += n; return r; }
  str() { const n = this.varint(); const s = this.b.toString('utf8', this.p, this.p + n); this.p += n; return s; }
  skip(w) {
    if (w === 0) this.varint(); else if (w === 1) this.p += 8; else if (w === 2) { const n = this.varint(); this.p += n; }
    else if (w === 5) this.p += 4; else throw new Error('protobuf: wire type ' + w);
  }
  each(fn) { while (this.p < this.e) { const t = this.varint(), f = Math.floor(t / 8), w = t & 7; if (fn(f, w) !== true) this.skip(w); } }
}

const trip = r => { const o = {}; r.each(f => {
  if (f === 1) { o.id = r.str(); return true; } if (f === 2) { o.time = r.str(); return true; }
  if (f === 3) { o.date = r.str(); return true; } if (f === 4) { o.rel = r.varint(); return true; }
  if (f === 5) { o.route = r.str(); return true; } if (f === 6) { o.dir = r.varint(); return true; } }); return o; };
const ev = r => { const o = {}; r.each(f => {
  if (f === 1) { o.delay = r.signed(); return true; } if (f === 2) { o.time = r.signed(); return true; } }); return o; };
const stu = r => { const o = {}; r.each(f => {
  if (f === 1) { o.seq = r.varint(); return true; } if (f === 4) { o.stop = r.str(); return true; }
  if (f === 2) { o.arr = ev(r.sub()); return true; } if (f === 3) { o.dep = ev(r.sub()); return true; }
  if (f === 5) { o.rel = r.varint(); return true; } }); return o; };
const text = r => { const out = {}; r.each(f => { if (f === 1) { const t = r.sub(); let s = '', l = ''; t.each(g => {
  if (g === 1) { s = t.str(); return true; } if (g === 2) { l = t.str(); return true; } }); out[l || 'fr'] = s; return true; } }); return out; };

export function decodeFeed(buf) {
  const root = new Reader(buf), feed = { ts: 0, trips: [], alerts: [] };
  root.each(f => {
    if (f === 1) { const h = root.sub(); h.each(g => { if (g === 3) { feed.ts = h.varint(); return true; } }); return true; }
    if (f !== 2) return;
    const e = root.sub(); let id = '';
    e.each(g => {
      if (g === 1) { id = e.str(); return true; }
      if (g === 3) {
        const u = e.sub(), t = { id, stops: [] };
        u.each(h => {
          if (h === 1) { t.trip = trip(u.sub()); return true; }
          if (h === 2) { t.stops.push(stu(u.sub())); return true; }
          if (h === 4) { t.ts = u.varint(); return true; }
          if (h === 5) { t.delay = u.signed(); return true; }
        });
        feed.trips.push(t); return true;
      }
      if (g === 5) {
        const a = e.sub(), o = { id, routes: [], periods: [] };
        a.each(h => {
          if (h === 1) { const p = a.sub(), q = {}; p.each(i => { if (i === 1) { q.start = p.varint(); return true; } if (i === 2) { q.end = p.varint(); return true; } }); o.periods.push(q); return true; }
          if (h === 5) { const s = a.sub(); s.each(i => { if (i === 2) { o.routes.push(s.str()); return true; } }); return true; }
          if (h === 6) { o.cause = a.varint(); return true; } if (h === 7) { o.effect = a.varint(); return true; }
          if (h === 10) { o.title = text(a.sub()); return true; } if (h === 11) { o.text = text(a.sub()); return true; }
        });
        feed.alerts.push(o); return true;
      }
    });
    return true;
  });
  return feed;
}
