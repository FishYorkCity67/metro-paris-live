// Light of bright lamps scattered in the lens: a core, a soft halo and faint rays. One quad per lamp, always the same size for the
// same amount of light at the eye, however far away the lamp is. A lamp that moves during the exposure leaves a streak instead of a
// dot. Drawn on top of the finished picture, because the scattering happens in the camera and not out there.
import * as THREE from 'three';
import { U } from './light.js';

const MAX = 128;
export class Glare {
  constructor(scene, gfx) {
    const g = new THREE.InstancedBufferGeometry(), at = n => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; }; g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iP', this.p = at(4)); g.setAttribute('iC', this.c = at(4)); g.instanceCount = 0; this.g = g; this.n = 0;
    const m = new THREE.ShaderMaterial({ uniforms: { d: U.uGd, gp: U.uGp, gj: U.uGj, bl: { value: gfx.bl }, sh: gfx.sh }, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: /* glsl */`attribute vec4 iP, iC; uniform sampler2D d; uniform vec4 gp; uniform vec2 gj; uniform mat4 bl[4]; uniform float sh; varying vec2 q; varying vec3 c; varying vec2 S;
        void main(){ q=vec2(0.); S=vec2(1.,0.); c=vec3(0.); gl_Position=vec4(2.,2.,2.,1.); vec4 v=viewMatrix*vec4(iP.xyz,1.); if(v.z>-.4) return; vec4 p=projectionMatrix*v; vec2 n=p.xy/p.w, A=vec2(gp.w/gp.z,1.); if(any(greaterThan(abs(n),vec2(1.25)))) return;
          float s=0., z=-v.z; vec2 r=A*max(iP.w/z*projectionMatrix[1][1]*.5,.0009); for(int i=0;i<13;i++){ float a=float(i)*2.39996; vec2 u=n*.5+.5+gj+r*vec2(cos(a),sin(a))*sqrt(float(i)/12.); float e=texture2D(d,clamp(u,.001,.999)).r*2.-1.; s+=step(z-.30-z*.004,2.*gp.x*gp.y/(gp.y+gp.x-e*(gp.y-gp.x))); } if(s<.5) return;
          vec4 o=bl[int(iC.w+.5)]*v; vec2 m=o.w>0.?(n-o.xy/o.w)*.5*sh/A:vec2(0.); float L=min(length(m),.6); vec2 t=L>1e-5?normalize(m):vec2(1.,0.);
          c=iC.rgb*s/13.; float E=max(c.r,max(c.g,c.b)), R=clamp(.018+.075*sqrt(E/(1.+L*60.)),.02,.7); S=vec2(R,L*.5); q=position.xy*vec2(R+L*.5,R); gl_Position=vec4(n+(t*q.x+vec2(-t.y,t.x)*q.y)*2.*A,0.,1.); }`,
      fragmentShader: /* glsl */`varying vec2 q; varying vec3 c; varying vec2 S; void main(){ float h=S.y, r=length(vec2(max(abs(q.x)-h,0.),q.y)), e=1.-smoothstep(.55,1.,r/S.x); if(e<=0.) discard; const float s=.0033; float k=h>.0012?.4431*s/h*exp(-q.y*q.y/(s*s))*(tanh(1.2*(q.x+h)/s)-tanh(1.2*(q.x-h)/s)):exp(-dot(q,q)/(s*s)); k+=.050/(1.+pow(r/.008,2.4))/(1.+h/.012);
        float a=atan(q.y,q.x); k+=(pow(abs(cos(a*3.+.35)),34.)*.0055+pow(abs(cos(a*7.+1.1)),9.)*.004)*exp(-r*24.)/(1.+r*34.)*(1.-smoothstep(.001,.008,h)); gl_FragColor=vec4(c*k*e,0.); }` });
    const o = this.mesh = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 60; o.layers.set(3); scene.add(o);
  }
  begin(cam) { this.n = 0; this.cam = cam.position; }
  // position, radius of the lamp, direction it shines in, colour, strength, function (cosine to the viewer) -> share, what it moves with
  add(x, y, z, r, dx, dy, dz, col, I, beam, k = 0) {
    if (this.n >= MAX) return; const c = this.cam, ex = c.x - x, ey = c.y - y, ez = c.z - z, d2 = ex * ex + ey * ey + ez * ez, E = I * beam((ex * dx + ey * dy + ez * dz) / Math.sqrt(d2)) / (d2 + .5); if (!(E > .02)) return; this.p.setXYZW(this.n, x, y, z, r); this.c.setXYZW(this.n++, col[0] * E, col[1] * E, col[2] * E, k); }
  on(o, r, col, I, beam, k = 0) { const e = o.matrixWorld.elements; this.add(e[12], e[13], e[14], r, e[8], e[9], e[10], col, I, beam, k); }
  end() { this.g.instanceCount = this.n; this.mesh.visible = this.n > 0; this.p.needsUpdate = this.c.needsUpdate = true; }
}
// headlamp: a narrow beam with a wide weak skirt
export const HEAD = c => { if (c <= 0) return 0; const a = 2 * (1 - c); return Math.exp(-a * 60) + .20 * Math.exp(-a * 8) + .020 * c; };
export const BACK = c => c <= 0 ? 0 : c * c;
export const NARROW = c => c <= 0 ? 0 : c ** 8;
