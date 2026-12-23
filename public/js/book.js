// Trains by the published timetable (data/timetable.json), for when there is no live feed to ask. Gives the same list as the feed does.
const FMT = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
const paris = t => { const p = {}; for (const x of FMT.formatToParts(new Date(t * 1000))) p[x.type] = +x.value; return { y: p.year, m: p.month, d: p.day, sec: p.hour * 3600 + p.minute * 60 + p.second }; };
// a public holiday runs like a Sunday
function holiday(y, m, d) {
  if (['1-1', '5-1', '5-8', '7-14', '8-15', '11-1', '11-11', '12-25'].includes(m + '-' + d)) return true;
  const a = y % 19, b = y / 100 | 0, c = y % 100, h = (19 * a + b - (b >> 2) - ((b - ((b + 8) / 25 | 0) + 1) / 3 | 0) + 15) % 30, l = (32 + 2 * (b % 4) + 2 * (c >> 2) - h - c % 4) % 7, k = (a + 11 * h + 22 * l) / 451 | 0, e = h + l - 7 * k + 114, easter = Date.UTC(y, (e / 31 | 0) - 1, e % 31 + 1);
  return [1, 39, 50].includes(Math.round((Date.UTC(y, m - 1, d) - easter) / 864e5));
}
const rnd = (a, b, c) => { let h = Math.imul(a + 11, 374761393) ^ Math.imul(b + 7, 668265263) ^ Math.imul(c + 3, 2147483647 / 3 | 0); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
export class Book {
  constructor(net, j) {
    this.net = net; this.starts = {}; for (const d in j.starts) { const o = this.starts[d] = {}; for (const r in j.starts[d]) { let t = 0; o[r] = j.starts[d][r].map(g => t += g); } }
    this.runs = {}; this.length = {}; for (const r of net.routes) { const L = j.runs[r.id]; this.runs[r.id] = r.stops.map((s, i) => [i ? Math.max(L[i][0], Math.ceil((s.s - r.stops[i - 1].s) / 17 + 14)) : 0, Math.max(16, L[i][1])]); this.length[r.id] = this.runs[r.id].reduce((a, x) => a + x[0] + x[1], 0); }
  }
  // the day of service that is `back` days before the one of t, and its midnight
  day(t, back = 0) { const p = paris(t), D = new Date(Date.UTC(p.y, p.m - 1, p.d - back, 12)), y = D.getUTCFullYear(), m = D.getUTCMonth() + 1, d = D.getUTCDate(), noon = D / 1000, w = D.getUTCDay(); return { zero: noon - (paris(noon).sec - 43200) - 43200, kind: w === 0 || holiday(y, m, d) ? 'su' : w === 6 ? 'sa' : w === 5 ? 'fr' : 'mo', no: Math.round(noon / 86400) }; }
  trains(now) {
    const out = []; for (const back of [1, 0]) { const D = this.day(now, back), S = this.starts[D.kind];
      for (const r of this.net.routes) (S[r.id] || []).forEach((t, k) => {
        const go = D.zero + t + Math.round(rnd(r.id, k, D.no) * 12); if (go > now + 4500 || go + this.length[r.id] * 1.05 < now - 60) return; const f = .98 + rnd(k, D.no, r.id) * .05, stops = []; let at = go;
        this.runs[r.id].forEach(([run, stand], i) => { const arr = i ? Math.round(at + run * f) : go - 40; at = i ? arr + stand + Math.round(rnd(i, k, r.id) * 6 - 2) : go; stops.push([i, arr, i === r.stops.length - 1 ? arr : at]); });
        if (stops.at(-1)[2] > now - 40) out.push({ id: `${r.line}|p${D.no}-${r.id}-${k}`, line: r.line, r: r.id, rt: false, stops });
      }); }
    return out;
  }
  running(now) { return this.trains(now).filter(t => t.stops[0][1] <= now).length; }
  morning(now) { return this.day(now).zero + 8.5 * 3600; } // the rush hour, for whoever plays while the Métro is closed
}
