// People on the platforms: on the seats, against the wall, behind the edge. They board the train that calls at their side; others get off
// and leave by the exit passage, and new ones come down its steps. Positions are (u right of the track, s along the line) as everywhere.
import * as THREE from 'three';
import { U, patch, KIND, setHall } from './light.js';
import { HU, HU_V, HU_BONES, HU_F, HU_C, HU_N, POSE, solve, stand, seated, walk, between, alive, grip, sameArm, soles, tread, rear, someone, dye, things, geo, geoOf, skinned, shadowed } from './human.js';
import { PASS } from './world.js';

const PV = 1, TAU = Math.PI * 2, HALF = Math.PI / 2, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k, turn = a => a - Math.round(a / TAU) * TAU;
const rnd = a => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const hash = s => { let h = 7; for (const c of s) h = h * 31 + c.charCodeAt(0) | 0; return h; };
const HOURS = '100001233221122212333221'; // how busy the platforms are, 0 to 3

// the passengers, lit by the hall they stand in; their bones are one row each in a picture, made anew while they move
const MOST = 128, ROW = HU.SLOTS * 12, BN = { value: null }, bones = 'bones(uRow,b0,b1,b2);';
const cloth = () => skinned(patch(new THREE.MeshStandardMaterial({ roughness: .88 }), KIND.WORLD, { key: 'folk', bump: 1, defines: { FOLK: 1, VOFF: '.30' },
  uniforms: { uPl: { value: new THREE.Vector4() }, uPd: { value: new THREE.Vector4() }, uGt: { value: new THREE.Vector4() }, uTc: { value: new THREE.Vector4() }, uRow: { value: 0 }, uBn: BN, uSk: HU.uSk, uSn: HU.uSn },
  vpars: HU_V + HU_BONES + 'uniform vec4 uGt, uTc; uniform float uRow;\n', vmain: '\n vPt = vec3(aU.w*.01,0.,uTc.w); vLo = position; vHu = vec3(aU.xy/65535.,aU.z); vTi = uTc.rgb;\n', fpars: HU_F,
  surf: `{ ${HU_C} diffuseColor.rgb = c; roughnessFactor = ro; metalnessFactor = 0.; gH = hb*smoothstep(26.,8.,eyeD); totalEmissiveRadiance += hc*gl*.9; }`, tilt: HU_N }), bones);
// soft dark patches where shoes and seats touch the floor: middle x and z, width, length, [strength, soft edge across, along]
const pads = L => { const p = [], uv = [], c = [], ix = []; L.forEach(([x, z, w, l, col, dx = 0, dz = 1], i) => { for (const [a, b] of [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]]) { p.push(x + a * w * dz + b * l * dx, 0, z - a * w * dx + b * l * dz); uv.push(a + .5, b + .5); c.push(...col); } ix.push(i * 4, i * 4 + 2, i * 4 + 1, i * 4, i * 4 + 3, i * 4 + 2); }); const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', p, 3], ['uv', uv, 2], ['color', c, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); g.setIndex(ix); return g; };

export class Waiting {
  constructor(world, foot) {
    this.w = world; this.foot = foot; this.on = HU.ok; this.mat = cloth(); this.t = 0; this.sets = new Set(); this.rows = Array.from({ length: MOST }, (_, i) => MOST - 1 - i); this.B = new Float32Array(ROW * MOST); BN.value = new THREE.DataTexture(this.B, HU.SLOTS * 3, MOST, THREE.RGBAFormat, THREE.FloatType); BN.value.needsUpdate = true; this.dark = shadowed({ uBn: BN, uRow: { value: 0 } }, HU_BONES + 'uniform float uRow;\n', bones, 'folkShadow');
  }

  // fill a new station; x: { wallU, doors: platform => exits }
  fill(c, q, plats, x) {
    const F = c.folk = { c, q, plats, x, L: [], calls: new Map(), grp: new THREE.Group(), busy: +HOURS[new Date().getHours()], next: 3 + Math.random() * 8, R: rnd(hash(q.name + this.w.route.line) ^ Math.floor(Date.now() / 9e5)) }; F.grp.name = 'folk'; c.group.add(F.grp); F.want = plats.map(() => 0); if (!HU.ok) return; this.sets.add(F); F.want = plats.map(p => Math.round([1.4, 3.4, 5.4, 7.6][F.busy] * (.65 + .7 * F.R()) * clamp((q.b - q.a) / 75, .6, 1.4) * (p.sd ? 1 : 1.7)));
    plats.forEach((p, i) => { for (let k = 0; k < F.want[i]; k++) { const z = this.spot(F, p); if (!z) continue; if (z.sit || z.lean || k + 1 >= F.want[i] || F.R() > .30) { this.add(F, p, z); continue; } const d = .82 + F.R() * .26, a = z.a + (F.R() - .5) * .8, t = { u: z.u - Math.sin(a) * d, s: z.s + Math.cos(a) * d, a: a + Math.PI + (F.R() - .5) * .9, sg: z.sg, two: 1 }, e = p.e(t.s), v = p.w(t.s), lo = Math.min(e, v), hi = Math.max(e, v); if (t.u < lo + (p.sd && e > v ? .4 : .95) || t.u > hi - (p.sd && e < v ? .4 : .95) || c.solids.some(b => t.u > b[0] - .28 && t.u < b[1] + .28 && t.s > b[2] - .28 && t.s < b[3] + .28)) { this.add(F, p, z); continue; } z.two = 1; this.add(F, p, z); this.add(F, p, t); k++; } });
  }
  // a free place: a seat, the wall, or somewhere behind the edge
  spot(F, p) {
    const { q, x, L, c, R } = F, sg = p.sd, near = (u, s, r) => L.some(o => Math.hypot(o.z.u - u, o.z.s - s) < r), hit = (u, s) => c.solids.some(b => u > b[0] - .30 && u < b[1] + .30 && s > b[2] - .30 && s < b[3] + .30), start = this.w.route.stops.find(o => Math.abs(o.s - q.s) < 1)?.s - 14;
    for (let t = 0; t < 40; t++) {
      const r = R(), s = q.a + 4 + R() * (q.b - q.a - 8), w = p.w(s), e = p.e(s);
      if (sg && r < .46) { const S = (c.sit || []).filter(z => z.sg === sg); if (!S.length) continue; const z = S[Math.floor(R() * S.length)]; if (!near(z.u, z.s, R() < .8 ? 1 : .5)) return { u: z.u, s: z.s, a: sg * HALF, sit: 1, sg }; continue; }
      if (Math.abs(s - start) < 7.5 && t < 34) continue;
      if (sg && r < .70) { const lean = R() < .62 ? .070 + R() * .045 : 0, wall = x.wallU(s, lean ? PV + 1.32 : 1.3, sg) - sg * (lean && (c.posters || []).some(b => b.sg === sg && Math.abs(b.s - s) < 2.2) ? .03 : 0), u = wall - sg * (lean ? .24 : .40); if (x.doors(p).every(d => Math.abs(d - s) > 1.9) && !near(u, s, .8) && !hit(u - sg * .1, s)) return { u, s, a: sg * HALF + (R() - .5) * (lean ? .08 : .9), lean, wall, sg }; continue; }
      const side = sg || (R() < .5 ? 1 : -1), u = (side > 0 || sg ? e : w) + side * (1.12 + R() * R() * 1.5); if (near(u, s, 1.1) || hit(u, s) || sg && Math.abs(u - w) < .5) continue; return { u, s, a: R() < .62 ? side * HALF + (R() - .5) * .9 : (R() < .5 ? 0 : Math.PI) + (R() - .5) * .9, sg: side };
    } return null;
  }
  // who it is: nobody has a double within sight
  dress(F, z) { const k = someone(F.R, k => F.L.some(o => o.q.k === k && Math.hypot(o.z.u - z.u, o.z.s - z.s) < 26)); return [k, dye(F.R, k)]; }
  add(F, p, z) {
    const R = F.R, [k, c] = this.dress(F, z), G = HU.A[k].G, h = .92 + R() * .115, w = .95 + R() * .10, b = R(), bag = z.sit ? b < .24 ? 4 : b < .40 ? 5 : 0 : z.lean ? b < .30 ? 8 : b < .45 ? 9 : 0 : b < .26 ? 7 : b < .48 ? 8 : b < .60 ? 6 : b < .76 ? 9 : 0, o = z.sit ? seated(R, G, .455 / h, { bag }) : stand(R, G, { lean: z.lean, bag, pair: z.two }), top = HU.A[k].top; if (z.lean) z.u = z.wall - z.sg * (rear(k, o) * h * w + .006);
    const m = { p, z, u: z.u, s: z.s, a: z.a, k: 0, ph: R() * TAU, pace: 1.12 + R() * .35, hold: 0, state: 'wait', y: PV, y0: PV, row: this.rows.pop() ?? 0, A: new Float64Array(POSE), W: new Float64Array(POSE), n: Math.floor(R() * 8), q: { k, w, h, c, col: top.map((v, i) => v * c[i]), s: R(), o, bag } }; m.box = [0, 0, 0, 0]; F.c.solids.push(m.box);
    const me = m.me = new THREE.Mesh(geo(k, 1), this.mat); this.set(F, m, me); this.wear(F, m); const sh = m.sh = new THREE.Mesh(this.under(m.q), this.w.M.shade); sh.name = 'shade'; sh.renderOrder = -1; F.grp.add(me, sh); F.L.push(m); return m;
  }
  // the things drawn for one of them: the body and what it carries
  set(F, m, me) {
    me.name = 'folk'; me.receiveShadow = me.castShadow = !!F.q.air; me.customDepthMaterial = this.dark; me.visible = me !== m.me; me.onBeforeShadow = (r, o, cam, lc, g, mat) => { const u = mat.userData.sh?.uniforms; if (u) u.uRow.value = m.row; r.state.useProgram(null); };
    me.onBeforeRender = (r, sc, cam, g, mat) => { const u = mat.userData.sh?.uniforms, q = m.q; if (!u || !m.d) return; const e = F.q.ext(m.s); u.uPl.value.set(m.u, m.y, m.s, m.a); u.uPd.value.set(m.d[0], m.d[1], e[0], e[1]); u.uGt.value.set(0, 0, 0, F.q.air ? 1 : 0); u.uTc.value.set(q.c[0], q.c[1], q.c[2], q.s); u.uRow.value = m.row; setHall(u, F.c.hall?.F.ready ? F.c.hall : null); r.state.useProgram(null); }; }
  wear(F, m) { const g = this.kits ??= new Map(); m.me.clear(); m.me.scale.set(m.q.h * m.q.w, m.q.h, m.q.h * m.q.w); for (const t of things(m.q)) { let k = g.get(t); if (!k) g.set(t, k = geoOf(t)); const e = new THREE.Mesh(k, this.mat); this.set(F, m, e); m.me.add(e); } }
  under(q) { const k = q.h * q.w; return pads([q.o.sit ? [0, -.10, .66, .92, [.34, .985, .985]] : [0, 0, .56, .50, [.30, .985, .985]], ...soles(q.o).map(f => [f.x * k, f.z * k, .150, .330, [.88 * (1 - clamp((f.y * q.h - .02) / .10, 0, 1)), .80, .56], f.dx, f.dz])]); }
  drop(F, m) { m.sh.geometry.dispose(); F.grp.remove(m.me, m.sh); this.rows.push(m.row); const i = F.c.solids.indexOf(m.box); if (i >= 0) F.c.solids.splice(i, 1); m.gone = true; }
  // the bones of this moment: a breathing figure, or on the way from its pose into the walk
  move(m) {
    const q = m.q, o = q.o, G = o.G; let P = alive(o.P, this.t, q.s, m.A); if (m.k > 0) { const w = m.k, busy = s => q.bag === 8 && o.bs === s || q.bag === 6 && o.cs === s || q.bag === 9 && o.to === s; walk(m.W, G, m.ph / TAU, [!busy(0), !busy(1)]); between(P, m.W, w, m.W); for (const s of [0, 1]) if (busy(s)) sameArm(m.W, P, s); P = m.W; if (o.sit) { const b = Math.sin(Math.PI * w); P[6] += .50 * b; P[4] -= .16 * b; P[9] -= .25 * b; } if (q.bag === 6) grip(P, G, o.cs, o.wr); }
    const X = solve(P, G, this.B, m.row * ROW, o); this.fresh = true; if (m.k > 0 || m.trod) { this.stamp(m, tread(X)); m.trod = m.k > 0; } }
  // the dark patches go along with the feet, weaker while a foot is in the air
  stamp(m, T) {
    const q = m.q, g = m.sh.geometry, p = g.attributes.position, c = g.attributes.color, k = q.h * q.w, e = q.o.sit ? 1 - m.k : 0, W = mix(.56, .66, e), H = mix(.50, .92, e);
    [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]].forEach(([a, b], i) => { p.setXYZ(i, a * W, 0, b * H - .10 * e); T.forEach((f, j) => { const n = 4 + j * 4 + i, u = a * .150, v = b * .330; p.setXYZ(n, f.x * k + u * f.dz + v * f.dx, 0, f.z * k - u * f.dx + v * f.dz); c.setX(n, .88 * (1 - clamp((f.y * q.h - .02) / .10, 0, 1))); }); }); p.needsUpdate = c.needsUpdate = true; }
  // ---- one frame; ride: the train one is in, cam: the camera
  update(dt, trains, cam, ride, walk) {
    for (const F of this.sets) if (![...this.w.live.values()].includes(F.c)) { for (const m of F.L) this.rows.push(m.row); F.L = []; this.sets.delete(F); } this.moving = this.fresh = false; this.t += dt; this.tick = (this.tick || 0) + 1; for (const c of this.w.live.values()) { const F = c.folk; if (!F) continue; F.grp.visible = this.on; if (!this.on || !c.group.visible) continue; if (dt > 0) { this.calls(F, trains, ride, walk); this.come(F, dt, cam); } for (const m of F.L) { if (dt > 0) this.step(F, m, dt); if (!m.gone) this.show(F, m, cam); if (m.path && m.me.visible) this.moving = true; } F.L = F.L.filter(m => !m.gone); } if (this.fresh) BN.value.needsUpdate = true;
    // the floor shader works out the shadows and the mirror images of those nearest to the camera
    const N = []; for (const c of this.w.live.values()) { const F = c.folk; if (F && this.on && c.group.visible) for (const m of F.L) if (m.me.visible && Math.abs(m.y - (m.k < .5 ? m.y0 : PV)) < .12) N.push([_v.copy(m.me.position).add(c.group.position).sub(cam.position).lengthSq(), m]); } N.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < 12; i++) { const m = N[i]?.[1], k = U.uFk.value[i]; if (!m) { k.set(0, 0, 0, 0); continue; } const q = m.q, sit = q.o.sit && m.k < .5; k.set(m.u, m.s, sit ? 1.24 : 1.74 * q.h, q.w * q.h * (sit ? 1.15 : 1)); U.uFc.value[i].set(q.col[0], q.col[1], q.col[2], .035); }
  }
  // trains at this station: who boards, who gets off
  calls(F, trains, ride, walk) {
    const { q, c } = F, R = Math.random; for (const [id, T] of trains) {
      if (!T.cars[0] || Math.abs(T.ms - q.s) > 15) { F.calls.delete(id); continue; } const f = T.cars[0].f || 1, op = Math.max(T.door[0], T.door[1]), sg = (T.door[1] >= T.door[0] ? 1 : -1) * f, p = F.plats.find(p => p.sd === sg) || F.plats.find(p => !p.sd); let V = F.calls.get(id); if (op < .01 || !p) { if (V && op < .01) F.calls.delete(id); continue; }
      const edge = s => p.sd || sg > 0 ? p.e(s) : p.w(s), own = ride?.tr?.id === id, D = []; T.cars.forEach((k, i) => { if (own && walk && Math.abs(i - walk.car) < 1) return; for (const d of T.S.doors) D.push(k.ms - d * (k.f || 1)); });
      if (!V) { F.calls.set(id, V = { op: 0 }); if (!q.air && p.sd && D.length) { const n = Math.floor(R() * (1.6 + F.busy * 1.5)), x0 = F.x.doors(p)[0]; for (let i = 0; i < n && x0 !== undefined; i++) { const s = D[Math.floor(R() * D.length)], z = { u: edge(s) - sg * (.72 + R() * .25), s: s + (R() - .5) * .4, a: -sg * HALF, sg }, m = this.add(F, p, z), l = 1.35 + R() * 1.0, j = (R() - .5) * 1.3, w = p.w(x0), k = R() < .5 ? -1 : 1; m.state = 'leave'; m.k = 1; m.hold = 1.6 + R() * 1.8; m.path = [[edge(s) + sg * .9, s], [edge(x0) + sg * l, s + Math.sign(x0 - s) * 1.4], [edge(x0) + sg * l, x0 + j * .8], [w + sg * (PASS.D2 + 1.1), x0 + j * .8], [w + sg * (PASS.D2 + 1.1 + j * .2), x0 + k * (PASS.E0 - .4)]]; } } }
      if (op > .8 && !V.on && D.length) { V.on = true; for (const m of F.L) { if (m.p !== p || m.state !== 'wait' || !p.sd && m.z.sg !== sg || R() < .06) continue; const s = D.reduce((a, b) => Math.abs(b - m.s) < Math.abs(a - m.s) ? b : a); if (Math.abs(s - m.s) > 9) continue; const j = (R() - .5) * .5; m.state = 'board'; m.edge = edge(s); m.in = -sg; m.hold = .2 + R() * 1.6; m.path = [[m.edge + sg * .55, s + j], [m.edge - sg * .5, s + j * .6], [m.edge - sg * 1.05, s + j]]; } }
      if (op < V.op - .001 && op < .75) for (const m of F.L) if (m.state === 'board' && (m.u - m.edge) * m.in < .05) { m.path = null; m.hold = 0; if (m.q.o.sit && !m.up) { m.state = 'settle'; m.t = 1 - clamp(m.t || 0, 0, 1); continue; } m.state = 'wait'; m.z = { u: m.u, s: m.s, a: (p.sd || sg) * HALF + (R() - .5) * .6, sg }; this.rise(F, m); } V.op = op; }
  }
  // a passenger who has left the seat and missed the train goes on waiting on their feet
  rise(F, m) { if (!m.q.o.sit) return; if (m.q.bag === 4 || m.q.bag === 5) m.q.bag = 9; m.q.o = stand(F.R, HU.A[m.q.k].G, { bag: m.q.bag }); m.up = false; m.t = 0; this.wear(F, m); m.sh.geometry.dispose(); m.sh.geometry = this.under(m.q); }
  // newcomers: down the steps of the exit passage; at elevated stations they are only placed where nobody is looking
  come(F, dt, cam) {
    if ((F.next -= dt) > 0) return; F.next = [26, 13, 7, 4.5][F.busy] * (.5 + Math.random()); const i = Math.floor(Math.random() * F.plats.length), p = F.plats[i]; if (!this.rows.length || F.L.filter(m => m.p === p && m.state !== 'leave').length >= F.want[i]) return; const z = this.spot(F, p); if (!z) return; const x0 = F.q.air || !p.sd ? undefined : F.x.doors(p)[0];
    if (x0 === undefined) { const P = this.at(F, z.u, z.s, 1.2).add(F.c.group.position), v = P.sub(cam.position), l = v.length(); if (l < 6 || l < 70 && v.dot(_v.set(0, 0, -1).applyQuaternion(cam.quaternion)) > -.2 * l) return; this.add(F, p, z); return; }
    const m = this.add(F, p, z), sg = p.sd, w = p.w(x0), k = Math.random() < .5 ? -1 : 1, j = (Math.random() - .5) * 1.4, l = 1.3 + Math.random() * 1.1; m.state = 'come'; m.k = 1; m.u = w + sg * (PASS.D2 + 1.2 + j * .2); m.s = x0 + k * (PASS.E0 - .5); m.a = k > 0 ? Math.PI : 0; m.path = [[m.u, x0 + j * .8], [w - sg * .8, x0 + j * .8], ...(Math.abs(z.s - x0) > 2 ? [[p.e(x0) + sg * l, x0 + Math.sign(z.s - x0) * 1.2], [p.e(z.s) + sg * l, z.s - Math.sign(z.s - x0) * .6]] : []), ...(z.sit ? [[z.u - sg * .5, z.s]] : [[z.u, z.s]])];
  }
  // walking, turning, sitting down and getting up
  step(F, m, dt) {
    const T = m.path, sit = m.q.o.sit, sg = m.z.sg; let y = PV; if (m.hold > 0) { m.hold -= dt; if (m.state === 'leave') m.ph = (m.ph + dt * .2) % TAU; return; }
    if (T) {
      if (sit && m.state === 'board' && !m.up) { m.t = (m.t || 0) + dt / .95; const t = clamp(m.t, 0, 1), e = t * t * (3 - 2 * t); m.k = e; m.u = m.z.u - sg * .5 * e; m.y = mix(m.y0, PV, e); if (t >= 1) m.up = true; return; }
      const [u, s] = T[0], du = u - m.u, ds = s - m.s, d = Math.hypot(du, ds); m.k = Math.min(1, m.k + dt / .45); if (d > .02) { const e = turn(Math.atan2(-du, ds) - m.a); m.a += clamp(e, -dt * 5.5, dt * 5.5); const go = Math.min(d, m.pace * dt * clamp(1.25 - Math.abs(e) * .8, .12, 1) * clamp(m.k * 1.6, .1, 1)); m.u += du / d * go; m.s += ds / d * go; m.ph = (m.ph + go / (1.4 * m.q.h) * TAU) % TAU; } if (d < .06 + m.pace * dt) { T.shift(); if (!T.length) { m.path = null; if (m.state === 'board' || m.state === 'leave') return this.drop(F, m); m.state = 'settle'; m.t = 0; } }
      if (!F.q.air && m.p.sd) y = this.foot.floor(F.q, m.u, m.s, m.p.sd); m.y = y; return; }
    const e = turn(m.z.a - m.a); if (sit && m.state === 'settle') { if (Math.abs(e) > .12) { m.a += clamp(e, -dt * 4, dt * 4); return; } m.a = m.z.a; m.t += dt / 1.0; const t = clamp(m.t, 0, 1), k = t * t * (3 - 2 * t); m.k = 1 - k; m.u = m.z.u - sg * .5 * (1 - k); m.y = mix(PV, m.y0, k); if (t >= 1) { m.state = 'wait'; m.up = false; m.t = 0; } return; }
    if (m.k > 0 || Math.abs(e) > .01) { m.k = Math.max(0, m.k - dt / .5); m.a += clamp(e, -dt * 3, dt * 3); } else if (m.state === 'settle') m.state = 'wait';
  }
  at(F, u, s, y) { const r = this.w.route.pos(s, this.P ??= {}), o = F.c.o; return new THREE.Vector3(r.x - r.dz * u - o[0], r.y - o[1] + y, r.z + r.dx * u - o[2]); }
  show(F, m, cam) {
    const r = this.w.route.pos(m.s, m.P ??= {}), o = F.c.o, G = F.c.group.position, me = m.me; m.d = [r.dx, r.dz]; me.position.set(r.x - r.dz * m.u - o[0], r.y - o[1] + m.y, r.z + r.dx * m.u - o[2]); me.rotation.y = Math.atan2(-r.dx, -r.dz) + m.a; const y = m.state === 'wait' && !m.path ? PV : m.y; m.sh.position.set(me.position.x, r.y - o[1] + (m.q.o.sit && m.k < .5 ? PV : y) + .004, me.position.z); m.sh.rotation.y = me.rotation.y; m.sh.visible = m.state !== 'board' || (m.u - m.edge) * m.in < -.1;
    if (m.path) m.box.fill(0); else { m.box[0] = m.u - .2; m.box[1] = m.u + .2; m.box[2] = m.s - .2; m.box[3] = m.s + .2; }
    const d = _v.copy(me.position).add(G).sub(cam.position).length() * U.uZm.value; m.fine = d < (m.fine ? 13 : 11.5); const g = geo(m.q.k, m.fine ? 0 : 1); if (me.geometry !== g) me.geometry = g; me.visible = d < 160; if (me.visible && (!m.posed || m.path || m.k > 0 || (this.tick + m.n) % (d < 9 ? 1 : d < 25 ? 2 : 8) === 0)) { m.posed = true; this.move(m); } }
}
const _v = new THREE.Vector3();
