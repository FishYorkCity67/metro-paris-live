// The real street network around the open-air lines: smooth centre lines, junctions, one-way pairs, and the height of the ground.
import * as THREE from 'three';

export const sm = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
export const hash = (x, z, s = 0) => { const v = Math.sin(x * 12.9898 + z * 78.233 + s * 37.719) * 43758.5453; return v - Math.floor(v); };
const WIDTH = { a: 5.6, b: 4.3, c: 3.8 }, CELL = 80;

export class Terrain { // heights known along all lines, spread over the map
  constructor(net, wet) {
    const N = this.N = 256, C = this.C = 80, h = new Float32Array(N * N), w = new Float32Array(N * N);
    for (const r of net.routes) for (let i = 0; i < r.g.length; i++) { const k = Math.min(r.n - 1, i * 8); if (wet(r.x[k], r.z[k])) continue; const X = r.x[k] / C + N / 2, Z = r.z[k] / C + N / 2, a = X | 0, b = Z | 0; for (const [p, q, t] of [[0, 0, (1 - X + a) * (1 - Z + b)], [1, 0, (X - a) * (1 - Z + b)], [0, 1, (1 - X + a) * (Z - b)], [1, 1, (X - a) * (Z - b)]]) { const u = a + p, v = b + q; if (u < 0 || v < 0 || u >= N || v >= N) continue; h[v * N + u] += r.g[i] * t; w[v * N + u] += t; } }
    const fill = (h, w, n) => { // gaps take the average of ever larger surroundings
      if (n === 2) { const s = h[0] + h[1] + h[2] + h[3], t = w[0] + w[1] + w[2] + w[3] || 1; return new Float32Array(4).fill(s / t); }
      const m = n / 2, H = new Float32Array(m * m), W = new Float32Array(m * m), o = new Float32Array(n * n); for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { let s = 0, t = 0; for (let q = 0; q < 4; q++) { const k = (j * 2 + (q >> 1)) * n + i * 2 + (q & 1); s += h[k]; t += w[k]; } const f = t > 1 ? 1 / t : 1; H[j * m + i] = s * f; W[j * m + i] = t * f; }
      const U = fill(H, W, m); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = Math.max(0, Math.min(m - 1.001, i / 2 - .25)), y = Math.max(0, Math.min(m - 1.001, j / 2 - .25)), a = x | 0, b = y | 0, f = x - a, g = y - b, v = (U[b * m + a] * (1 - f) + U[b * m + a + 1] * f) * (1 - g) + (U[(b + 1) * m + a] * (1 - f) + U[(b + 1) * m + a + 1] * f) * g, k = j * n + i, t = w[k]; o[k] = t > 1 ? h[k] / t : h[k] + (1 - t) * v; } return o; };
    let H = fill(h, w, N); for (let p = 0; p < 2; p++) { const o = Float32Array.from(H); for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i; o[k] = H[k] * .4 + (H[k - 1] + H[k + 1] + H[k - N] + H[k + N]) * .15; } H = o; } this.H = H;
  }
  at(x, z) { const N = this.N, X = Math.max(0, Math.min(N - 1.001, x / this.C + N / 2)), Z = Math.max(0, Math.min(N - 1.001, z / this.C + N / 2)), a = X | 0, b = Z | 0, f = X - a, g = Z - b, H = this.H; return (H[b * N + a] * (1 - f) + H[b * N + a + 1] * f) * (1 - g) + (H[(b + 1) * N + a] * (1 - f) + H[(b + 1) * N + a + 1] * f) * g; }
  // ground heights along the line within R of a place: [x, z, height, ...]
  near(route, x, z, R) { const o = []; for (let i = 0; i < route.n; i += 2) if ((route.x[i] - x) ** 2 + (route.z[i] - z) ** 2 < R * R) o.push(route.x[i], route.z[i], route.ground(i * 5)); return o; }
  // close to the line its own heights count
  h(x, z, L) { const g = this.at(x, z); let b = 9e4, v = g; for (let i = 0; i + 5 < L.length; i += 3) { const ax = L[i], az = L[i + 1], dx = L[i + 3] - ax, dz = L[i + 4] - az, q = dx * dx + dz * dz; if (q > 400) continue; const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (q || 1))), d = (ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2; if (d < b) { b = d; v = L[i + 2] + (L[i + 5] - L[i + 2]) * t; } } return v + (g - v) * sm(40, 300, Math.sqrt(b)); }
}

export class Roads {
  constructor(base, hot) {
    const L = this.L = [], H = this.H = new Map();
    for (const k of 'abc') for (const f of base.roads[k]) {
      let P = []; for (let i = 0; i < f.length; i += 2) if (!i || Math.hypot(f[i] - P.at(-1)[0], f[i + 1] - P.at(-1)[1]) > .3) P.push([f[i], f[i + 1]]); if (P.length < 2 || !P.some(p => hot(p[0], p[1]))) continue;
      for (const cut of [11, 3.5]) { const o = [P[0]]; for (let i = 1; i < P.length - 1; i++) { const a = P[i - 1], b = P[i], c = P[i + 1], l0 = Math.hypot(b[0] - a[0], b[1] - a[1]), l1 = Math.hypot(c[0] - b[0], c[1] - b[1]), s = Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) / (l0 * l1); if (s < .04) { o.push(b); continue; } const t0 = Math.min(cut, l0 * .3) / l0, t1 = Math.min(cut, l1 * .3) / l1; o.push([b[0] + (a[0] - b[0]) * t0, b[1] + (a[1] - b[1]) * t0], [b[0] + (c[0] - b[0]) * t1, b[1] + (c[1] - b[1]) * t1]); } o.push(P.at(-1)); P = o; }
      const c = [0]; for (let i = 1; i < P.length; i++) c.push(c[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const X = P.map(p => p[0]), Z = P.map(p => p[1]); L.push({ id: L.length, k, hw: WIDTH[k], P, c, len: c.at(-1), J: [], x0: Math.min(...X), x1: Math.max(...X), z0: Math.min(...Z), z1: Math.max(...Z), r: hash(P[0][0], P[0][1]) });
    }
    for (const r of L) for (let i = 0; i < r.P.length - 1; i++) { const a = r.P[i], b = r.P[i + 1], e = r.hw + 6; for (let p = Math.floor((Math.min(a[0], b[0]) - e) / CELL); p <= Math.floor((Math.max(a[0], b[0]) + e) / CELL); p++) for (let q = Math.floor((Math.min(a[1], b[1]) - e) / CELL); q <= Math.floor((Math.max(a[1], b[1]) + e) / CELL); q++) { const k = p + ',' + q; (H.get(k) || H.set(k, []).get(k)).push([r, i]); } }
    // junctions: where another street crosses, joins or ends
    for (const [, S] of H) for (const [A, i] of S) for (const [B, j] of S) {
      if (A === B) continue; const p = A.P[i], q = A.P[i + 1], a = B.P[j], b = B.P[j + 1], rx = q[0] - p[0], rz = q[1] - p[1], sx = b[0] - a[0], sz = b[1] - a[1], lr = Math.hypot(rx, rz), ls = Math.hypot(sx, sz), D = rx * sz - rz * sx, sn = Math.abs(D) / (lr * ls); if (sn < .25) continue;
      const t = ((a[0] - p[0]) * sz - (a[1] - p[1]) * sx) / D, u = ((a[0] - p[0]) * rz - (a[1] - p[1]) * rx) / D, eu = (A.hw + 2) / ls, et = (B.hw + 2) / lr, au = i === 0, aw = i === A.P.length - 2, bu = j === 0, bw = j === B.P.length - 2; if (u < (bu ? -eu : 0) || u > 1 + (bw ? eu : 0) || t < (au ? -et : 0) || t > 1 + (aw ? et : 0)) continue;
      const s = A.c[i] + Math.max(0, Math.min(1, t)) * lr, ends = (au && t < .1 || aw && t > .9) && (bu && u < .1 || bw && u > .9) && Math.abs(rx * sx + rz * sz) / (lr * ls) > .9; if (!ends) A.J.push([s - Math.min(14, B.hw / sn) - .8, s + Math.min(14, B.hw / sn) + .8]);
    }
    for (const r of L) { r.J.sort((a, b) => a[0] - b[0]); const o = []; for (const q of r.J) if (o.length && q[0] < o.at(-1)[1] + 9) o.at(-1)[1] = Math.max(o.at(-1)[1], q[1]); else o.push([...q]); r.J = o; }
    // a parallel neighbour makes both one-way: traffic keeps to the right, so the neighbour lies on the left
    for (const r of L) { let n = 0, l = 0, R = 0; for (let s = 10; s < r.len; s += 25) { n++; const p = this.at(r, s); let a = 0, b = 0; for (const e of [-22, 22]) for (const [o, i] of this.around(p.x - p.dz * e, p.z + p.dx * e)) { if (o === r) continue; const u = o.P[i], v = o.P[i + 1], dx = v[0] - u[0], dz = v[1] - u[1], q = Math.hypot(dx, dz), t = ((p.x - u[0]) * dx + (p.z - u[1]) * dz) / (q * q); if (t < -.1 || t > 1.1 || Math.abs(dx * p.dx + dz * p.dz) / q < .955) continue; const d = -(u[0] + dx * t - p.x) * p.dz + (u[1] + dz * t - p.z) * p.dx; if (d > 11 && d < 36) b = 1; if (d < -11 && d > -36) a = 1; } l += a; R += b; }
      r.way = Math.max(l, R) > n * .55 ? (R > l ? -1 : 1) : 0; r.park = r.way ? (r.way > 0 ? 1 : 2) | (r.r < .3 && r.hw > 4 ? 3 : 0) : r.k === 'a' ? 3 : r.r < .5 ? 1 : 2; const lo = -r.hw + (r.park & 2 ? 2.05 : .3), hi = r.hw - (r.park & 1 ? 2.05 : .3), w = hi - lo; r.lanes = r.way ? (w > 5.4 ? [lo + w * .25, lo + w * .75] : [(lo + hi) / 2]) : [(lo + hi) / 2 + Math.max(1.3, w * .25), (lo + hi) / 2 - Math.max(1.3, w * .25)]; }
  }
  around(x, z) { return this.H.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)) || []; }
  at(r, s, o = {}) { const c = r.c; let a = 0, b = c.length - 2; while (a < b) { const m = (a + b + 1) >> 1; if (c[m] <= s) a = m; else b = m - 1; } const p = r.P[a], q = r.P[a + 1], l = c[a + 1] - c[a], t = (s - c[a]) / l; o.dx = (q[0] - p[0]) / l; o.dz = (q[1] - p[1]) / l; o.x = p[0] + (q[0] - p[0]) * t; o.z = p[1] + (q[1] - p[1]) * t; return o; }
  // metres to the next junction, 0 inside
  jd(r, s) { let d = 99; for (const [a, b] of r.J) d = Math.min(d, s < a ? a - s : s > b ? s - b : 0); return d; }
  // how far inside a carriageway a place is, negative = outside
  sdf(x, z) { let m = -99; for (const [r, i] of this.around(x, z)) { const a = r.P[i], b = r.P[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); m = Math.max(m, r.hw - Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z)); } return m; }
  nearest(x, z, not) { let m = 1e9, o = null; for (const [r, i] of this.around(x, z)) { if (r === not) continue; const a = r.P[i], b = r.P[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], q = dx * dx + dz * dz, t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / q)), d = Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z); if (d < m) { m = d; o = { r, s: r.c[i] + t * Math.sqrt(q), d }; } } return o; }
  // ribbons for the map drawn from above; the widest reach is the pavement 8 m beyond the kerb
  strips() {
    const P = [], A = [], E = [], I = []; for (const r of this.L) {
      const S = new Set([0, r.len, ...r.c]); r.J.forEach((q, i) => { S.add(q[0]); S.add(q[1]); const n = r.J[i + 1]; if (n) S.add((q[1] + n[0]) / 2); }); const T = [...S].filter(s => s >= 0 && s <= r.len).sort((a, b) => a - b).filter((s, i, a) => !i || s - a[i - 1] > .02), w = r.hw + 8, f = r.hw + 10 * r.park, row = (x, z, nx, nz, e, j) => { for (const d of [-w, w]) { P.push(x + nx * d, z + nz * d, 0); A.push(d, e, j, f); } };
      const b0 = P.length / 3, a = this.at(r, 0), z = this.at(r, r.len); let n = 0; row(a.x - a.dx * w, a.z - a.dz * w, -a.dz, a.dx, w, this.jd(r, 0)); n++;
      for (const s of T) { const p = this.at(r, Math.max(0, s - .02)), q = this.at(r, Math.min(r.len, s + .02)), mx = -(p.dz + q.dz), mz = p.dx + q.dx, l = Math.hypot(mx, mz) || 1, k = Math.min(1.5, 2 / l); row((p.x + q.x) / 2, (p.z + q.z) / 2, mx / l * k, mz / l * k, 0, this.jd(r, s)); n++; }
      row(z.x + z.dx * w, z.z + z.dz * w, -z.dz, z.dx, w, this.jd(r, r.len)); n++; for (let i = 0; i < n - 1; i++) { const k = b0 + i * 2; I.push(k, k + 1, k + 3, k, k + 3, k + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(A, 4)); g.setIndex(I); return g;
  }
  // the middle of a road pair belongs to the same bridge
  decks() { const P = [], I = []; for (const r of this.L) { if (!r.way) continue; const e = r.way > 0 ? -1 : 1; for (let s = 0; s < r.len; s += 12) { const a = this.at(r, s), b = this.at(r, Math.min(r.len, s + 12.2)), k = P.length / 3; for (const p of [a, b]) for (const d of [r.hw - 1, r.hw + 11]) P.push(p.x - p.dz * d * e, p.z + p.dx * d * e, 0); I.push(k, k + 1, k + 3, k, k + 3, k + 2); } } return [P, I]; }
}
