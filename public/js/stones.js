// Loose ballast as real geometry. One ten-metre pattern of broken stones is drawn again and again around the camera and
// bent along the track in the vertex shader; it leaves room for rails and sleepers. Far away the baked texture takes over.
import * as THREE from 'three';
import { patch, KIND, setHall } from './light.js';

export const LEN = 10, TOP = -.169, SHOULDER = .035; const WID = 8.2;
const rnd = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const sm = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const lattice = (q, nx, ns, d) => { const a = Float32Array.from({ length: nx * ns }, rnd(q)), at = (p, r) => a[((r % ns + ns) % ns) * nx + ((p % nx + nx) % nx)]; return (x, s) => { const X = x / d, S = s / d, i = Math.floor(X), j = Math.floor(S), f = sm(X - i), g = sm(S - j); return (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g; }; };
const n1 = lattice(11, 24, 20, .5), n2 = lattice(12, 48, 50, .2);
// unevenness of the bed, x metres from its left edge; repeats every LEN metres along the line
export const bump = (x, s) => .036 * (n1(x, s) - .5) + .018 * (n2(x, s) - .5);

// convex body cut out by random planes: flat broken faces with slightly worn edges
function stone(R, count) {
  const P = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map(n => [new THREE.Vector3(...n).add(new THREE.Vector3(R() - .5, R() - .5, R() - .5).multiplyScalar(.62)).normalize(), .80 + R() * .28]);
  for (let i = 0; i < count; i++) { const z = Math.max(-1, Math.min(1, 1 - 2 * (i + .5) / count + (R() - .5) * .4)), a = i * 2.39996 + (R() - .5) * 1.1, r = Math.sqrt(1 - z * z); P.push([new THREE.Vector3(r * Math.cos(a), z, r * Math.sin(a)), .66 + R() * .36]); }
  const sq = new THREE.Vector3(1.02 + R() * .42, .62 + R() * .26, .82 + R() * .26), pos = [], nor = [], idx = [], u = new THREE.Vector3(), v = new THREE.Vector3(), t = new THREE.Vector3();
  for (const [n, d] of P) {
    t.set(Math.abs(n.x) > .8 ? 0 : 1, Math.abs(n.x) > .8 ? 1 : 0, 0); u.crossVectors(t, n).normalize(); v.crossVectors(n, u); let poly = [[-3, -3], [3, -3], [3, 3], [-3, 3]].map(([a, b]) => n.clone().multiplyScalar(d).addScaledVector(u, a).addScaledVector(v, b));
    for (const [m, e] of P) { if (m === n) continue; const out = []; for (let i = 0; i < poly.length; i++) { const A = poly[i], B = poly[(i + 1) % poly.length], a = A.dot(m) - e, b = B.dot(m) - e; if (a <= 0) out.push(A); if (a < 0 && b > 0 || a > 0 && b < 0) out.push(A.clone().lerp(B, a / (a - b))); } poly = out; if (poly.length < 3) break; }
    if (poly.length < 3) continue; const base = pos.length / 3, N = n.clone().divide(sq).normalize();
    for (const q of poly) { const p = q.clone().multiply(sq), w = p.clone().normalize().multiplyScalar(.13).add(N).normalize(); pos.push(p.x, p.y, p.z); nor.push(w.x, w.y, w.z); } for (let i = 1; i < poly.length - 1; i++) idx.push(base, base + i, base + i + 1);
  }
  return { pos, nor, idx };
}
const VARS = /* glsl */`
attribute vec4 iP, iQ, iC; attribute float iH; uniform vec3 uBm, uBe; uniform vec4 uBs, uBw, uBo, uBx; varying float vCav, vRail; varying vec3 vStone;
vec3 rotq(vec3 v, vec4 q){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
`;
// iP: metres from the left edge, height above the bed, metres along, size; uBw: both edges at both ends of the piece;
// uBo: other track at both ends, sleeper spacing, is there one
const PLACE = /* glsl */`
  float bz = iP.w, bs = uBs.x+iP.z, bk = clamp((bs-uBs.y)/max(uBs.z-uBs.y,.01),0.,1.), bt = iP.z/${LEN.toFixed(1)};
  float bl = mix(uBw.x,uBw.z,bk), br = mix(uBw.y,uBw.w,bk), bo = mix(uBo.x,uBo.y,bk), bu = bl+iP.x, by = ${TOP}+iP.y;
  { float e = min(iP.x,br-bu); by += ${SHOULDER}*(1.-smoothstep(0.,.5,e)); float d = abs(bu); if (uBo.w>.5) d = min(d,abs(bu-bo)); vRail = d;
    float row = abs(mod(bs+uBo.z*.5,uBo.z)-uBo.z*.5);
    if (bs<uBs.y||bs>uBs.z||bu>br-.01) bz = 0.;
    if (d<1.205+bz && row<.112+bz*.75) { if (iC.w>.93 && abs(d-.7525)>.13 && d<1.15) by = -.147+bz*.55; else bz = 0.; }
    else if (abs(d-.7525)<.08+bz && by+bz*.8>-.152) by = -.154-bz*.8;
    if (uBx.w>.5 && d<.165+bz*.8 && by+bz*.7>-.150) bz = 0.; }
  vec3 bc = 4.*bt*(1.-bt)*uBm+bt*(2.*bt-1.)*uBe, bv = 4.*(1.-2.*bt)*uBm+(4.*bt-1.)*uBe; vec2 bh = normalize(bv.xz); vec3 bR = vec3(-bh.y,0.,bh.x), bp = rotq(position,iQ);
  vCav = mix(.14,1.,smoothstep(-.75,.80,iH+bp.y*.85)); bp *= bz; vec3 bPos = bc+bR*bu+vec3(0.,by,0.)+bp; vStone = iC.rgb;
  vec3 objectNormal = rotq(normal,iQ);
`;
const SURF = /* glsl */`{ vec3 gn = inverseTransformDirection(normalize(vNormal),viewMatrix); vec4 n = texture2D(uNz,vT.xz*3.1+vT.y*4.3), m = texture2D(uNz,vT.xz*.23); float up = smoothstep(-.1,.95,gn.y), rd = vRail-.7525;
  diffuseColor.rgb *= .70+.60*n.b; vec3 dust = mix(vec3(.112,.094,.074),vec3(.128,.078,.046),exp(-rd*rd*16.)*.75)*(.72+.56*n.r);
  diffuseColor.rgb = mix(diffuseColor.rgb,dust,(1.-.24*vOut)*(.34+.46*up)*(.62+.62*m.r)); diffuseColor.rgb *= 1.-.24*vOut*(.45+.95*m.g); gCav = vCav; diffuseColor.rgb *= mix(.5,1.,vCav)*(1.-.40*(1.-vOut)*exp(-vRail*vRail*7.)*(.6+.8*m.g)); metalnessFactor = 0.; roughnessFactor = .93-.10*n.g; }`;

export class Stones {
  constructor(scene) {
    const R = rnd(4242), KINDS = 4, N = Math.round(LEN * WID * 430 / KINDS), v4 = () => ({ value: new THREE.Vector4() }), v3 = () => ({ value: new THREE.Vector3() }); this.group = new THREE.Group(); scene.add(this.group); this.pool = []; this.on = true; this.lod = [[], [], []]; this.used = 0;
    const mat = this.mat = patch(new THREE.MeshStandardMaterial({ roughness: .92, metalness: 0 }), KIND.WORLD, { key: 'stones', defines: { STONES: 1 }, uniforms: { uBm: v3(), uBe: v3(), uBs: v4(), uBw: v4(), uBo: v4(), uBx: v4() }, vpars: VARS, fpars: 'varying float vCav, vRail; varying vec3 vStone;\n', surf: SURF });
    const obc = mat.onBeforeCompile; mat.onBeforeCompile = sh => { obc(sh); sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', PLACE).replace('#include <begin_vertex>', 'vec3 transformed = bPos;'); sh.fragmentShader = sh.fragmentShader.replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( vStone, opacity );'); };
    const q = new THREE.Quaternion(), e = new THREE.Euler();
    for (let k = 0; k < KINDS; k++) {
      const L = []; for (let i = 0; i < N; i++) { const x = R() * WID, s = R() * LEN, z = .0125 + .0165 * Math.pow(R(), 1.25), rel = -.72 + 1.0 * R(); q.setFromEuler(e.set(R() * 6.283, R() * 6.283, R() * 6.283)); const g = R(), c = g < .55 ? [.215, .205, .190] : g < .74 ? [.165, .140, .122] : g < .90 ? [.120, .116, .112] : [.250, .236, .212], b = .78 + R() * .44; L.push([x, bump(x, s) + z * rel, s, z, q.x, q.y, q.z, q.w, c[0] * b, c[1] * b, c[2] * b, R(), rel, rel + R() * .55]); }
      L.sort((a, b) => b[13] - a[13]); const A = [0, 4, 8].map(o => { const a = new Float32Array(N * 4); L.forEach((l, i) => a.set(l.slice(o, o + 4), i * 4)); return new THREE.InstancedBufferAttribute(a, 4); }), H = new THREE.InstancedBufferAttribute(Float32Array.from(L, l => l[12]), 1), full = stone(R, 8), mid = stone(R, 4), low = stone(R, 0);
      [[full, 1], [mid, .86], [low, .5]].forEach(([S, f], l) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(S.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(S.nor, 3)); g.setIndex(S.idx); ['iP', 'iQ', 'iC'].forEach((n, i) => g.setAttribute(n, A[i])); g.setAttribute('iH', H); g.instanceCount = Math.round(N * f); this.lod[l].push(g); });
    }
  }
  mesh(i) {
    let m = this.pool[i]; if (m) return m; this.pool[i] = m = new THREE.Mesh(this.lod[0][0], this.mat); m.name = 'stones'; m.frustumCulled = false; m.receiveShadow = true; m.matrixAutoUpdate = false; this.group.add(m);
    m.onBeforeRender = (r, sc, cam, geo, mat) => { const u = mat.userData.sh?.uniforms, p = m.userData.p; if (!u || !p) return; u.uBm.value.copy(p.m); u.uBe.value.copy(p.e); u.uBs.value.copy(p.s); u.uBw.value.copy(p.w); u.uBo.value.copy(p.o); u.uBx.value.copy(p.x); setHall(u, p.c.hall?.F.ready ? p.c.hall : null); r.state.useProgram(null); }; return m; }
  // pieces: the stretches of loose bed near the camera, clipped where tunnels and stations meet
  update(world, s0, cam, fwd, zm = 1) {
    let n = 0; const r = world.route, o = world.origin; if (this.on && r && cam) {
      const s = r.nearest(cam.x + o[0], cam.z + o[2], s0, 160).s, P = {}, at = q => { r.pos(q, P); return new THREE.Vector3(P.x, P.y, P.z); }, O = new THREE.Vector3(...o), k0 = Math.floor(s / LEN);
      const K = zm < .8 ? Math.min(12, Math.ceil(4 / zm)) : 4; for (let k = k0 - K; k <= k0 + K; k++) { const a = k * LEN, b = a + LEN; if (b < 0 || a > r.L) continue; const pm = at((a + b) / 2), c = pm.clone().sub(O).sub(cam), d = Math.max(0, c.length() - 5), al = c.dot(fwd); if (d * zm > 34 || al < -7 || zm < .8 && Math.sqrt(Math.max(0, c.lengthSq() - al * al)) > Math.max(0, al) * zm * 1.1 + 8) continue; const l = d < 3 ? 0 : d * zm < 13 ? 1 : 2, p0 = at(a), p1 = at(b);
        for (const c of world.live.values()) { const g = c.g; if (!c.bed || g.b <= a || g.a >= b) continue; const x0 = Math.max(a, g.a), x1 = Math.min(b, g.b), e0 = c.bed(x0 + .001), e1 = c.bed(x1 - .001), ex = world.plan.ext((x0 + x1) / 2);
          const pc = { m: pm.clone().sub(p0), e: p1.clone().sub(p0), s: new THREE.Vector4(a, x0, x1, 0), w: new THREE.Vector4(e0[0], e0[1], e1[0], e1[1]), o: new THREE.Vector4(c.two ? -r.latAt(x0) : 0, c.two ? -r.latAt(x1) : 0, c.step || .62, c.two ? 1 : 0), x: new THREE.Vector4(ex[0], ex[1], c.out ? 1 : 0, c.mat ? 1 : 0), c };
          for (const geo of this.lod[l]) { const m = this.mesh(n++); m.visible = true; m.geometry = geo; m.userData.p = pc; m.matrix.makeTranslation(p0.x - o[0], p0.y - o[1], p0.z - o[2]); m.matrixWorldNeedsUpdate = true; } } } }
    for (let i = n; i < this.pool.length; i++) this.pool[i].visible = false; this.used = n; }
}
