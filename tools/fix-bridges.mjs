// Line 6 crosses the Seine twice on top of a road bridge. The terrain samples follow the river bed there, which would pull
// road and viaduct down to the water; this puts both back to bridge height. Run once after rebuilding public/data.
import { readFileSync, writeFileSync } from 'node:fs';
const D = new URL('../public/data/', import.meta.url), net = JSON.parse(readFileSync(new URL('network.json', D), 'utf8')), base = JSON.parse(readFileSync(new URL('basemap.json', D), 'utf8'));
if (net.meta?.bridges) { console.log('already done'); process.exit(0); }
const water = (x, z) => { let c = false; for (const w of base.water) for (const r of w) { let i = false; for (let a = 0, b = r.length - 2; a < r.length; b = a, a += 2) if ((r[a + 1] > z) !== (r[b + 1] > z) && x < (r[b] - r[a]) * (z - r[a + 1]) / (r[b + 1] - r[a + 1]) + r[a]) i = !i; if (i) c = !c; } return c; };
for (const r of net.routes) {
  if (r.line !== '6') continue; const G = r.g, N = G.length, wet = G.map((_, i) => { const k = Math.min(r.n - 1, i * 8); return water(r.x[k], r.z[k]); }), add = new Float64Array(r.n);
  for (let i = 0; i < N; i++) {
    if (!wet[i]) continue; let j = i; while (j + 1 < N && (wet[j + 1] || wet[j + 2])) j++;
    const a = i - 2, b = j + 2, ga = G[a], gb = G[b], old = G.slice(a, b + 1);
    for (let k = a; k <= b; k++) { const t = (k - a) / (b - a); G[k] = +Math.max(G[k], ga + (gb - ga) * t + 1.1 * 4 * t * (1 - t)).toFixed(2); }
    for (let k = a * 8; k < b * 8; k++) { const f = k / 8 - a, q = Math.floor(f), mix = A => A[q] * (1 - (f - q)) + A[Math.min(b - a, q + 1)] * (f - q), g = mix(G.slice(a, b + 1)); if (g - mix(old) > .3) add[k] = g + 6.9 - r.y[k]; }
    i = j + 2;
  }
  for (let p = 0; p < 2; p++) { const s = Float64Array.from(add); for (let k = 0; k < r.n; k++) { let v = 0, n = 0; for (let e = -7; e <= 7; e++) if (k + e >= 0 && k + e < r.n) { v += s[k + e]; n++; } add[k] = v / n; } }
  let steep = 0; for (let k = 0; k < r.n; k++) r.y[k] = +(r.y[k] + add[k]).toFixed(2); for (let k = 8; k < r.n; k++) if (Math.abs(add[k]) > .05) steep = Math.max(steep, Math.abs(r.y[k] - r.y[k - 8]) / 40);
  console.log(r.id, r.line, 'steepest', (steep * 100).toFixed(1) + ' %', G.map((g, i) => Math.abs(add[Math.min(r.n - 1, i * 8)]) > .05 ? `${i * 40}:${g}/${r.y[Math.min(r.n - 1, i * 8)]}` : '').filter(Boolean).join(' '));
}
net.meta = { ...net.meta, bridges: 1 }; writeFileSync(new URL('network.json', D), JSON.stringify(net));
