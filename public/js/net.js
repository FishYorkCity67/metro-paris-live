// Network geometry. Everything is addressed by (route, s) with s = metres along the real track.
export const STEP = 5;
const lerp = (a, b, t) => a + (b - a) * t;

export class Route {
  constructor(d, net) {
    Object.assign(this, { id: d.id, line: d.line, oppId: d.opp, n: d.n, x: d.x, y: d.y, z: d.z, g: d.g, stops: d.stops });
    this.net = net; this.L = (d.n - 1) * STEP;
    this.raw = Float32Array.from(d.lat, v => v === null ? NaN : v); // traced by hand, the tracks lie up to a metre off; nearly all tunnels keep them 2.95 m apart
    this.lat = this.raw.map(v => { const a = Math.abs(v); if (!(a < 6)) return v; const t = Math.min(1, Math.max(0, (a - 4.2) / 1.8)), w = 1 - t * t * (3 - 2 * t); return Math.sign(v) * (a - .75 * (a - 2.95) * w); });
    this.cls = new Uint8Array(d.n); d.cls.forEach(([i, c], k) => this.cls.fill(c, i, d.cls[k + 1]?.[0] ?? d.n));
    this.dest = d.stops.at(-1).name; this.orig = d.stops[0].name;
    this.curv = new Float32Array(d.n); // signed curvature 1/m, + = turning right
    for (let i = 2; i < d.n - 2; i++) { const a = Math.atan2(d.x[i] - d.x[i - 2], -(d.z[i] - d.z[i - 2])), b = Math.atan2(d.x[i + 2] - d.x[i], -(d.z[i + 2] - d.z[i])); let e = b - a; if (e > Math.PI) e -= 2 * Math.PI; if (e < -Math.PI) e += 2 * Math.PI; this.curv[i] = e / (2 * STEP); }
    // permitted speed from curve radius and stations (m/s)
    const line = net.lines[d.line], top = d.line === '14' ? 22.2 : 19.4;
    this.vmax = new Float32Array(d.n).fill(top);
    for (let i = 0; i < d.n; i++) { const R = 1 / Math.max(1e-5, Math.abs(this.curv[i])); this.vmax[i] = Math.min(top, Math.max(5.5, Math.floor(Math.sqrt(R * 1.05) * 3.6 / 5) * 5 / 3.6)); }
    for (let k = 0; k < 2; k++) { const v = Float32Array.from(this.vmax); for (let i = 3; i < d.n - 3; i++) this.vmax[i] = Math.min(v[i - 3], v[i - 2], v[i - 1], v[i], v[i + 1], v[i + 2], v[i + 3]); }
    this.lineInfo = line;
  }
  _a(arr, s) { const f = Math.min(this.n - 1.001, Math.max(0, s / STEP)), i = f | 0; return lerp(arr[i], arr[i + 1], f - i); }
  _cr(arr, s) { // Catmull-Rom for smooth motion between 5 m samples
    const f = Math.min(this.n - 1.001, Math.max(0, s / STEP)), i = f | 0, t = f - i, p1 = arr[i], p2 = arr[i + 1], p0 = i > 0 ? arr[i - 1] : 2 * p1 - p2, p3 = i + 2 < this.n ? arr[i + 2] : 2 * p2 - p1;
    return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
  }
  pos(s, o = {}) {
    let e = 0; if (s < 0) { e = s; s = 0; } else if (s > this.L) { e = s - this.L; s = this.L; }
    o.x = this._cr(this.x, s); o.y = this._cr(this.y, s); o.z = this._cr(this.z, s);
    const a = Math.max(0, s - 1), b = Math.min(this.L, s + 1), dx = this._cr(this.x, b) - this._cr(this.x, a), dz = this._cr(this.z, b) - this._cr(this.z, a), dy = this._cr(this.y, b) - this._cr(this.y, a), l = Math.hypot(dx, dz) || 1;
    o.dx = dx / l; o.dz = dz / l; o.gr = dy / l; if (e) { o.x += o.dx * e; o.z += o.dz * e; o.y += o.gr * e; } return o;
  }
  latAt(s, L = this.lat) { const f = Math.min(this.n - 1.001, Math.max(0, s / STEP)), i = f | 0, a = L[i], b = L[i + 1]; return isNaN(a) ? b : isNaN(b) ? a : lerp(a, b, f - i); }
  ground(s) { const f = Math.min(this.g.length - 1.001, Math.max(0, s / STEP / 8)), i = f | 0; return lerp(this.g[i], this.g[i + 1], f - i); }
  clsAt(s) { return this.cls[Math.min(this.n - 1, Math.max(0, Math.round(s / STEP)))]; }
  vmaxAt(s) { return this.vmax[Math.min(this.n - 1, Math.max(0, Math.round(s / STEP)))]; }
  curvAt(s) { return this._a(this.curv, Math.max(0, Math.min(this.L, s))); }
  nearest(x, z, s0, range = 400) { let b = 1e18, bi = 0; const a = s0 === undefined ? 0 : Math.max(0, ((s0 - range) / STEP) | 0), e = s0 === undefined ? this.n : Math.min(this.n, ((s0 + range) / STEP) | 0); for (let i = a; i < e; i++) { const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2; if (d < b) { b = d; bi = i; } } return { s: bi * STEP, d: Math.sqrt(b) }; }
}
export async function loadNetwork() {
  const j = await (await fetch('data/network.json')).json(); const net = { lines: j.lines, meta: j.meta, routes: [] }; net.routes = j.routes.map(r => new Route(r, net)); for (const r of net.routes) r.opp = net.routes[r.oppId] || null;
  net.byLine = {}; for (const r of net.routes) (net.byLine[r.line] ??= []).push(r);
  net.platLen = l => l === '14' ? 120 : l === '1' || l === '4' ? 90 : 76;
  // unique stations for the map
  const st = new Map(); for (const r of net.routes) for (const s of r.stops) { const x = r._a(r.x, s.s), z = r._a(r.z, s.s), k = s.name; let e = st.get(k); if (!e) st.set(k, e = { name: k, x: 0, z: 0, n: 0, lines: new Set() }); e.x += x; e.z += z; e.n++; e.lines.add(r.line); }
  net.stations = [...st.values()].map(e => ({ name: e.name, x: e.x / e.n, z: e.z / e.n, lines: Object.keys(net.lines).filter(l => e.lines.has(l)) })); net.stationByName = new Map(net.stations.map(s => [s.name, s])); return net;
}
export const STOCK = {
  MP05: { name: 'MP 05', carLen: 15.0, tyre: true }, MF01: { name: 'MF 01', carLen: 15.2 }, MF67: { name: 'MF 67', carLen: 14.9 }, MF77: { name: 'MF 77', carLen: 15.3 },
  MP89: { name: 'MP 89', carLen: 15.0, tyre: true }, MP14: { name: 'MP 14', carLen: 15.1, tyre: true }, MP14A: { name: 'MP 14', carLen: 15.1, tyre: true }, MF19: { name: 'MF 19', carLen: 15.3 },
};
export const trainLength = l => l.cars * STOCK[l.stock].carLen;
