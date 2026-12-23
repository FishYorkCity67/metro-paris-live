// On foot: walking through carriages, along platforms and through the exit passages, stepping through open doors.
// Carriage positions are (x right, z backwards) from the car centre; station positions are (u right of the track, s along the line).
import * as THREE from 'three';
import { PASS } from './world.js';

const EDGE = 1.33, PV = 1, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), _w = new THREE.Vector3(), _l = new THREE.Vector3(), _i = new THREE.Matrix4();
const RISE = PASS.N * PASS.R;

export class Foot {
  constructor(game) { this.g = game; this.v = [0, 0]; this.ph = 0; this.amp = 0; this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches; }

  // how far to move this frame, to the right and forward of the track direction; yaw = view direction, left positive
  stride(dt, yaw) {
    const { keys, arrows } = this.g, on = k => keys.has(k) ? 1 : 0; let x = on('d') - on('a'), z = on('w') - on('s'); if (arrows) { x += on('ArrowRight') - on('ArrowLeft'); z += on('ArrowUp') - on('ArrowDown'); }
    const l = Math.hypot(x, z), sp = l ? (keys.has('Shift') ? 3.3 : 1.5) / l : 0, k = 1 - Math.exp(-dt * 10), v = this.v; v[0] += (x * sp - v[0]) * k; v[1] += (z * sp - v[1]) * k; if (!l && Math.hypot(...v) < .02) v[0] = v[1] = 0;
    const c = Math.cos(yaw), s = Math.sin(yaw); return [(v[0] * c - v[1] * s) * dt, (v[1] * c + v[0] * s) * dt];
  }
  get wants() { const { keys, arrows } = this.g; return ['w', 'a', 's', 'd', ...(arrows ? ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'] : [])].some(k => keys.has(k)); }
  // head movement and footsteps follow the distance really covered
  tread(d, dt, car) { const v = d / dt; this.amp += (clamp(v / 1.5, 0, 1) - this.amp) * Math.min(1, dt * 8); const p = Math.floor(this.ph); this.ph += d / .74; if (Math.floor(this.ph) !== p && v > .35) this.g.sound.step(car, clamp(v / 1.5, .6, 1.5)); if (v < .25 * Math.hypot(...this.v)) { this.v[0] *= .6; this.v[1] *= .6; } }
  get bob() { return this.calm ? 0 : (Math.abs(Math.sin(this.ph * Math.PI)) - .62) * .032 * this.amp; }
  get sway() { return this.calm ? 0 : Math.sin(this.ph * Math.PI) * .0035 * this.amp; }

  // ---- in the train
  open(T, x, z) { const f = T.door[x > 0 ? 1 : 0]; return f > .55 && T.S.doors.some(d => Math.abs(d - z) < T.S.doorW / 2 * f - .17); }
  car(dt, T, w, stopped) { // returns true when the walker has stepped out onto the platform
    const S = T.S, h = S.len / 2, [dx, df] = this.stride(dt, this.g.look.y), c = T.cars[w.car], f = c.rear ? -1 : 1, solids = T.model.solids[c.cab ? 1 : 0], x0 = w.x, z0 = w.z, end = S.noCab ? .3 : T.model.cz.part + .33;
    const lo = w.car === 0 ? -h + end : S.gang ? -h - 1 : -h + .42, hi = w.car === T.n - 1 ? h - end : S.gang ? h + 1 : h - .42;
    const ok = (x, z) => z > lo && z < hi && (Math.abs(x) > .93 ? stopped && this.open(T, x, z) : !(Math.abs(z) > h - .42 && Math.abs(x) > .42) && !solids.some(b => x * f > b[0] && x * f < b[1] && z * f > b[2] && z * f < b[3]));
    if (ok(x0, z0)) { if (ok(x0 + dx, z0)) w.x += dx; if (ok(w.x, z0 - df)) w.z -= df; } else { w.x = clamp(x0 + dx, -.92, .92); w.z = clamp(z0 - df, Math.max(lo, -h + .45), Math.min(hi, h - .45)); if (!this.wants && Math.abs(x0) > .92) w.x = x0 - Math.sign(x0) * Math.min(dt, Math.abs(x0) - .9); }
    this.tread(Math.hypot(w.x - x0, w.z - z0), dt, true); if (S.gang) { if (w.z < -h && w.car > 0) { w.car--; w.z += S.len; } else if (w.z > h && w.car < T.n - 1) { w.car++; w.z -= S.len; } } return Math.abs(w.x) > 1.24;
  }

  // ---- in the station
  side(q, u, s) { if (q.kind === 'island') return 0; if (q.kind === 'side') return u > q.uo(s) / 2 ? 1 : -1; return q.R && q.L ? Math.sign(u) || 1 : q.R ? 1 : -1; }
  deck(q, s, sg) { const e = q.ext(s), x = q.uo(s); if (q.kind === 'side') return sg > 0 ? [Math.max(0, x) + EDGE, e[1]] : [Math.min(0, x) - EDGE, e[0]]; if (!sg) return [Math.min(0, x) + EDGE, Math.max(0, x) - EDGE]; return sg > 0 ? [EDGE, e[1]] : [-EDGE, e[0]]; }
  exit(q, sg) { return q.air || !sg ? null : q.a + q.PL * (sg > 0 ? .3 : .7); }
  // metres beyond the station wall (negative on the platform)
  beyond(q, u, s, sg) { return sg ? (u - this.deck(q, s, sg)[1]) * sg + .14 : -1; }
  floor(q, u, s, sg) { return PV + clamp((this.beyond(q, u, s, sg) - PASS.D1) / (PASS.D2 - PASS.D1), 0, 1) * RISE; }
  // the carriage standing behind an open door at this spot, if there is one
  doorway(u, s) {
    const { world, trains, origin } = this.g, p = world.route.pos(s); _w.set(p.x - origin[0] - p.dz * u, p.y - origin[1] + PV, p.z - origin[2] + p.dx * u);
    for (const [id, T] of trains) { if (T.doorF < .55 || Math.abs(T.ms - s) > T.len / 2 + 2) continue; for (let i = 0; i < T.cars.length; i++) { const c = T.cars[i]; if (Math.abs(c.ms - s) > T.S.len / 2 + .5) continue; _l.copy(_w).applyMatrix4(_i.copy(c.g.matrixWorld).invert()); if (Math.abs(_l.z) < T.S.len / 2 && Math.abs(_l.x) < 2.2 && this.open(T, _l.x, _l.z)) return { id, T, car: i, x: _l.x, z: _l.z }; } } return null;
  }
  free(q, u, s, sg, solids) {
    if (s < q.a + .55 || s > q.b - .55) return false; const [e, w] = this.deck(q, s, sg), box = () => solids.some(b => u > b[0] - .12 && u < b[1] + .12 && s > b[2] - .12 && s < b[3] + .12); if (!sg) return u < e + .28 || u > w - .28 ? !!this.doorway(u, s) : !box();
    const d = (u - e) * sg, W = (w - e) * sg; if (d < .28) return !!this.doorway(u, s); if (d > W - .4) { const p = this.exit(q, sg), k = d - W + .14; return p !== null && k < PASS.D3 - .3 && Math.abs(s - p) < (k > PASS.D2 + .25 ? PASS.E0 - .3 : PASS.W - .26); } return !box();
  }
  station(dt, p, yaw) { // returns the carriage when the walker has stepped in
    const q = p.q, sg = p.sg, c = [...this.g.world.live.values()].find(c => c.st === q), solids = c?.solids || [], [du, ds] = this.stride(dt, yaw), u0 = p.u, s0 = p.s, ok = (u, s) => this.free(q, u, s, sg, solids);
    if (ok(u0, s0)) { if (ok(u0 + du, s0)) p.u += du; if (ok(p.u, s0 + ds)) p.s += ds; } else { const [e, w] = this.deck(q, s0, sg), k = dt * 1.8; p.s = clamp(s0 + ds, q.a + .6, q.b - .6); if (!sg) { const m = clamp(u0, e + .3, w - .3); p.u += clamp(m - u0, -k, k) + (m === u0 ? du : 0); } else { const d = (u0 - e) * sg; if (d < .28) p.u += sg * Math.min(.3 - d, k); else p.u += du; } }
    this.tread(Math.hypot(p.u - u0, p.s - s0), dt, false); const h = this.doorway(p.u, p.s); return h && Math.abs(h.x) < 1.1 ? h : null;
  }
  // nearest open doorway to a point on the platform
  nearest(q, s, want) { let best = null, bd = 1e9; for (const [id, T] of this.g.trains) { if (want && T !== want || T.doorF < .5 || Math.abs(T.ms - q.s) > 25) continue; T.cars.forEach((c, car) => { for (const d of T.S.doors) { const sd = c.ms - d * (c.f || 1), e = Math.abs(sd - s); if (e < bd) { bd = e; best = { id, T, car, x: (T.door[1] > .5 ? 1 : -1) * .55, z: d }; } } }); } return best; }
}
