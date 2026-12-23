// Global light: the graphics card traces rays through a simplified copy of a hall, tunnel or passage (walls as a cross-section
// drawn out along the track, furniture as boxes) and stores how lamps and bounced light reach every place.
//   shell maps   angle around the hall's axis x distance along it: lamp visibility, bounced light and its main direction
//   volume       the same for any point inside the hall: furniture, signs and trains read it
//   radiance     what the hall looks like from its axis, for reflections in tiles, paint and glass
import * as THREE from 'three';

export const MS = 56, MB = 96;
const VS = 'out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const LIB = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D; in vec2 vUv;
#define PI 3.14159265359
uniform int nS, nB, nL, nD, nM, nP; uniform vec4 sg[${MS}], sm[${MS}], sc[${MS}], b0[${MB}], b1[${MB}], bc[${MB}], l0[3], l1[3]; uniform vec3 lc[3]; uniform vec2 sz[${MS}];
uniform vec4 uA;    // axis height, half length, seed, -
uniform vec4 uD[4]; // doors: centre, half width, side, clear height above the platform
uniform vec4 uM[4]; // tunnel mouths: centre, half width, top, end (-1/1)
uniform vec3 uEnd, uDoorE;
float hs(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
mat3 basis(vec3 n){ float s=n.z>=0.?1.:-1., a=-1./(s+n.z), b=n.x*n.y*a; return mat3(vec3(1.+s*n.x*n.x*a,s*b,-s*n.x),vec3(b,s+n.y*n.y*a,-n.y),n); }
vec2 muv(vec3 p){ return vec2(atan(p.x,uA.x-p.y)/(2.*PI)+.5, p.z/(2.*uA.y)+.5); }
struct Hit { float t; vec3 n; vec3 c; int k; }; // k: 0 shell, 1 furniture, 2 nothing, 3 door to a lit passage
bool mouth(vec3 p){ for(int i=0;i<nM;i++){ if(uM[i].w*p.z<0.) continue; float x=(p.x-uM[i].x)/uM[i].y; if(abs(x)<1. && p.y<1.5+(uM[i].z-1.5)*sqrt(1.-x*x)) return true; } return false; }
Hit trace(vec3 o, vec3 d){ Hit h; h.t=1e9; h.k=2; h.n=vec3(0.); h.c=vec3(0.); int is=-1, ib=-1; float sw=0.;
  for(int i=0;i<nS;i++){ vec4 s=sg[i]; vec2 e=s.zw-s.xy, q=s.xy-o.xy; float den=d.x*e.y-d.y*e.x; if(abs(den)<1e-8) continue; float t=(q.x*e.y-q.y*e.x)/den; if(t<1e-4||t>=h.t) continue; float w=(q.x*d.y-q.y*d.x)/den; if(w<-1e-4||w>1.0001) continue; float z=o.z+t*d.z; if(z<sz[i].x||z>sz[i].y) continue; h.t=t; is=i; sw=w; }
  if(abs(d.z)>1e-6){ float te=((d.z>0.?uA.y:-uA.y)-o.z)/d.z; if(te<h.t&&te>0.){ h.t=te; is=-2; } }
  vec3 iv=1./(d+vec3(equal(d,vec3(0.)))*1e-7);
  for(int i=0;i<nB;i++){ vec3 a=(b0[i].xyz-o)*iv,b=(b1[i].xyz-o)*iv,mn=min(a,b),mx=max(a,b); float t0=max(max(mn.x,mn.y),mn.z),t1=min(min(mx.x,mx.y),mx.z); if(t1>t0&&t1>2e-3&&t0<h.t){ if(t0<1e-4){ h.t=0.; h.k=2; return h; } h.t=t0; ib=i; } }
  vec3 p=o+d*h.t;
  if(ib>=0){ h.k=1; h.c=bc[ib].rgb; vec3 q=(p-(b0[ib].xyz+b1[ib].xyz)*.5)/(b1[ib].xyz-b0[ib].xyz)*2., aq=abs(q); h.n=aq.x>aq.y&&aq.x>aq.z?vec3(sign(q.x),0.,0.):aq.y>aq.z?vec3(0.,sign(q.y),0.):vec3(0.,0.,sign(q.z)); return h; }
  if(is==-2){ h.n=vec3(0.,0.,-sign(d.z)); if(mouth(p)) return h; h.k=0; h.c=uEnd; return h; }
  if(is>=0){ h.k=0; h.c=sc[is].rgb; h.n=normalize(vec3(mix(sm[is].xy,sm[is].zw,sw),1e-6)); if(sc[is].w>.5) for(int i=0;i<nD;i++) if(abs(p.z-uD[i].x)<uD[i].y&&p.x*uD[i].z>0.&&p.y<1.+uD[i].w) h.k=3; }
  return h; }
float vis(vec3 o, vec3 q){ vec3 d=q-o;
  vec3 iv=1./(d+vec3(equal(d,vec3(0.)))*1e-7);
  for(int i=0;i<nB;i++){ vec3 a=(b0[i].xyz-o)*iv,b=(b1[i].xyz-o)*iv,mn=min(a,b),mx=max(a,b); float t0=max(max(mn.x,mn.y),mn.z),t1=min(min(mx.x,mx.y),mx.z); if(t1>t0&&t1>1e-4&&t0<.9995) return 0.; }
  for(int i=0;i<nS;i++){ vec4 s=sg[i]; vec2 e=s.zw-s.xy, r=s.xy-o.xy; float den=d.x*e.y-d.y*e.x; if(abs(den)<1e-8) continue; float t=(r.x*e.y-r.y*e.x)/den; if(t<1e-4||t>.9995) continue; float w=(r.x*d.y-r.y*d.x)/den; if(w<0.||w>1.) continue; float z=o.z+t*d.z; if(z<sz[i].x||z>sz[i].y) continue; return 0.; }
  return 1.; }
// lamps are glowing lines; samples are spread evenly over the angle they fill. returns lit, unlit totals; adds direction to D
vec2 lamp(int i, vec3 P, vec3 N, float omni, int n, vec3 r, inout vec3 D){ vec3 A=l0[i].xyz, u=l1[i].xyz-A; float L=length(u); u/=L; float t0=dot(P-A,u); vec3 dv=A+u*t0-P; float h=max(length(dv),.03); float a=atan(-t0/h), b=atan((L-t0)/h), sv=0., sw=0.; vec3 sd=normalize(cross(u,vec3(.31,.77,.55))), dd=vec3(0.);
  for(int j=0;j<n;j++){ float ph=mix(a,b,(float(j)+fract(r.x+float(j)*.618034))/float(n)); float w=omni>.5?1./h:max(0.,dot(N,dv)*cos(ph)+dot(N,u)*h*sin(ph))/(h*h); if(w<=0.) continue; vec3 T=P+dv+u*h*tan(ph)+sd*(fract(r.y+float(j)*.7548777)-.5)*2.*l1[i].w; float v=vis(P,T); sw+=w; sv+=w*v; dd+=normalize(T-P)*w*v; } D+=dd*(b-a)/float(n);
  return vec2(sv,sw)*(b-a)/float(n); }
float lineE(vec3 P, vec3 N, vec3 A, vec3 B){ vec2 d=A.xy-P.xy; float d2=dot(d,d)+.004, a=A.z-P.z, b=B.z-P.z, ra=sqrt(d2+a*a), rb=sqrt(d2+b*b); return max(0.,dot(N.xy,d)*(b/rb-a/ra)/d2+N.z*(1./ra-1./rb)); }
uniform sampler2D tP, tC, tE, tVis, tG0, tG1; uniform vec3 uG0, uG1, uN; uniform int nR; uniform vec2 uRes;
void shell(float x, out vec3 p, out vec3 n){ vec4 q=texture(tP,vec2(x,.5)); p=vec3(q.xy,0.); n=normalize(vec3(q.zw,0.)); }
vec3 geom(float r, vec3 N, vec3 D){ float l=length(D); if(l<1e-4) return vec3(r); float q=.5+.5*dot(N,D)/l, p=1.+2.*l, a=(1.-l)/(1.+l); return vec3(r*(a+(1.-a)*(p+1.)*pow(q,p))); }
void vol(vec3 P, out vec4 a, out vec4 b){ vec3 q=clamp((P-uG0)/(uG1-uG0),0.,1.); float fy=clamp(q.y*uN.y-.5,0.,uN.y-1.), y0=floor(fy), y1=min(y0+1.,uN.y-1.), k=fy-y0, x=clamp(q.x*uN.x,.5,uN.x-.5); vec2 A=vec2((y0*uN.x+x)/(uN.x*uN.y),q.z), B=vec2((y1*uN.x+x)/(uN.x*uN.y),q.z); a=mix(texture(tG0,A),texture(tG0,B),k); b=mix(texture(tG1,A),texture(tG1,B),k); }
vec3 bounce(vec3 p, Hit h){ if(h.k==2) return vec3(0.); if(h.k==3) return uDoorE;
  #ifdef FROMVOL
    vec4 a,b; vol(p+h.n*.2,a,b); return h.c*max(a.rgb,vec3(0.))*geom(1.,h.n,b.xyz).x;
  #else
    return h.c*texture(tE,muv(p)).rgb*(h.k==1?.8:1.);
  #endif
}
const vec2 R2=vec2(.7548776662,.5698402910); const vec3 LUM=vec3(.25,.65,.1);
`;
const PASS = {
  // where a ray from the axis meets the shell, for every angle
  shell: [2, `float th=(vUv.x-.5)*2.*PI; vec3 o=vec3(0.,uA.x,0.), d=vec3(sin(th),-cos(th),0.); float bt=1e9; int is=0; float sw=0.; for(int i=0;i<nS;i++){ vec4 s=sg[i]; vec2 e=s.zw-s.xy, q=s.xy-o.xy; float den=d.x*e.y-d.y*e.x; if(abs(den)<1e-8) continue; float t=(q.x*e.y-q.y*e.x)/den; if(t<1e-4||t>=bt) continue; float w=(q.x*d.y-q.y*d.x)/den; if(w<-1e-4||w>1.0001) continue; bt=t; is=i; sw=w; } vec2 n=normalize(mix(sm[is].xy,sm[is].zw,sw)); o0=vec4(o.xy+d.xy*bt,n); o1=vec4(sc[is].rgb,1.);`],
  // share of each lamp strip seen from the shell, and close-range occlusion
  vis: [1, `vec3 P,N,D=vec3(0.); shell(vUv.x,P,N); P.z=(vUv.y-.5)*2.*uA.y; P+=N*.012; vec3 r=vec3(hs(vec3(gl_FragCoord.xy,1.)),hs(vec3(gl_FragCoord.xy,2.)),0.); vec2 v=vec2(1.); for(int i=0;i<min(nL,2);i++){ vec2 e=lamp(i,P,N,0.,nR,r,D); v[i]=e.y>1e-6?e.x/e.y:1.; } float ao=0.; mat3 B=basis(N); for(int i=0;i<12;i++){ vec2 x=fract(r.xy+R2*float(i)); float q=sqrt(x.x),f=2.*PI*x.y; vec3 d=B*vec3(q*cos(f),q*sin(f),sqrt(1.-x.x)); float lo=.45; for(int b=0;b<nB;b++){ vec3 iv=1./(d+1e-7),a=(b0[b].xyz-P)*iv,c=(b1[b].xyz-P)*iv,mn=min(a,c),mx=max(a,c); float t0=max(max(mn.x,mn.y),mn.z),t1=min(min(mx.x,mx.y),mx.z); if(t1>t0&&t1>1e-3) lo=min(lo,max(t0,0.)); } ao+=smoothstep(0.,.45,lo); } o0=vec4(v,ao/12.,1.);`],
  tot: [1, `vec3 P,N; shell(vUv.x,P,N); P.z=(vUv.y-.5)*2.*uA.y; vec2 v=texture(tVis,vUv).rg; vec3 e=texture(tG0,vUv).rgb; for(int i=0;i<min(nL,2);i++) e+=lc[i]*lineE(P,N,l0[i].xyz,l1[i].xyz)*v[i]; o0=vec4(e,1.);`],
  gather: [2, `vec3 P,N; shell(vUv.x,P,N); P.z=(vUv.y-.5)*2.*uA.y; float r0=length(P.xy-vec2(0.,uA.x)); P+=N*.02; mat3 B=basis(N); vec3 E=vec3(0.),D=vec3(0.); float L=0.; vec2 j=vec2(hs(vec3(gl_FragCoord.xy,uA.z)),hs(vec3(gl_FragCoord.yx,uA.z+5.))); for(int i=0;i<nR;i++){ vec2 x=fract(j+R2*float(i)); float q=sqrt(x.x),f=2.*PI*x.y; vec3 d=B*vec3(q*cos(f),q*sin(f),sqrt(1.-x.x)); Hit h=trace(P,d); vec3 b=bounce(P+d*h.t,h); E+=b; float l=dot(b,LUM); D+=d*l; L+=l; } o0=vec4(E/float(nR),r0); o1=vec4(D/max(L,1e-5),1.);`],
  blur: [2, `vec3 P,N; shell(vUv.x,P,N); vec4 A=vec4(0.),D=vec4(0.); float w=0.; vec2 px=1./uRes; for(int y=-2;y<=2;y++) for(int x=-2;x<=2;x++){ vec2 u=vUv+vec2(x,y)*px; vec3 p,n; shell(fract(u.x),p,n); float g=exp(-float(x*x+y*y)*.35)*step(.8,dot(n,N))*step(abs(dot(p-P,N)),.12); A+=texture(tG0,u)*g; D+=texture(tG1,u)*g; w+=g; } o0=vec4(A.rgb/w,texture(tG0,vUv).a); o1=D/w;`],
  smooth: [1, `vec3 P,N; shell(vUv.x,P,N); vec4 A=vec4(0.); float w=0.; vec2 px=1./uRes; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 u=vUv+vec2(x,y)*px; vec3 p,n; shell(fract(u.x),p,n); float g=exp(-float(x*x+y*y)*.5)*step(.8,dot(n,N))*step(abs(dot(p-P,N)),.05); A+=texture(tG0,u)*g; w+=g; } o0=A/w;`],
  vol: [2, `ivec2 f=ivec2(gl_FragCoord.xy); int NX=int(uN.x); vec3 P=uG0+(vec3(f.x%NX,f.x/NX,f.y)+.5)/uN*(uG1-uG0); int cr=0; for(int i=0;i<nS;i++){ vec4 s=sg[i]; if(P.z<sz[i].x||P.z>sz[i].y) continue; if((s.x>P.x)!=(s.z>P.x)&&mix(s.y,s.w,(P.x-s.x)/(s.z-s.x))>P.y) cr++; } bool ok=(cr&1)==1; for(int i=0;i<nB;i++) if(all(greaterThan(P,b0[i].xyz))&&all(lessThan(P,b1[i].xyz))) ok=false; if(!ok){ o0=vec4(-1.); o1=vec4(0.); return; }
    vec2 j=vec2(hs(vec3(gl_FragCoord.xy,uA.z)),hs(vec3(gl_FragCoord.yx,uA.z+5.))); vec3 A=vec3(0.),D=vec3(0.); for(int i=0;i<nR;i++){ vec2 x=fract(j+R2*float(i)); float z=1.-2.*x.x,q=sqrt(max(0.,1.-z*z)),h1=2.*PI*x.y; vec3 d=vec3(q*cos(h1),q*sin(h1),z); Hit h=trace(P,d); vec3 b=bounce(P+d*h.t,h); A+=b; D+=d*dot(b,LUM); } A/=float(nR); D/=float(nR); vec2 v=vec2(1.);
    for(int i=0;i<nL;i++){ vec3 q=vec3(0.); vec2 e=lamp(i,P,vec3(0.),1.,24,vec3(j,0.),q); if(i<2) v[i]=e.y>1e-6?e.x/e.y:1.;
    #if defined(FROMVOL) && !defined(SPLIT)
      A+=lc[i]*e.x*.25; D+=q*dot(lc[i],LUM)*.25;
    #endif
    } o0=vec4(A,v.x); o1=vec4(D/max(dot(A,LUM),1e-5),v.y);`],
  dilate: [2, `ivec2 f=ivec2(gl_FragCoord.xy), sz=textureSize(tG0,0); vec4 a=texelFetch(tG0,f,0),b=texelFetch(tG1,f,0); if(a.r>=0.){ o0=a; o1=b; return; } int NX=int(uN.x),ix=f.x%NX,iy=f.x/NX; vec4 A=vec4(0.),B=vec4(0.); float w=0.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) for(int z=-1;z<=1;z++){ int qx=ix+x,qy=iy+y,qz=f.y+z; if(qx<0||qx>=NX||qy<0||qy>=int(uN.y)||qz<0||qz>=sz.y) continue; ivec2 p=ivec2(qy*NX+qx,qz); vec4 c=texelFetch(tG0,p,0); if(c.r<0.) continue; float g=1./float(1+x*x+y*y+z*z); A+=c*g; B+=texelFetch(tG1,p,0)*g; w+=g; } if(w>0.){ o0=A/w; o1=B/w; } else { o0=a; o1=b; }`],
  pair: [1, `o0=vec4(dot(texture(tG0,vUv).rgb,LUM),dot(texture(tG1,vUv).rgb,LUM),0.,1.);`],
  rad: [1, `float th=(vUv.x-.5)*2.*PI; vec3 o=vec3(0.,uA.x,(vUv.y-.5)*2.*uA.y), d=vec3(sin(th),-cos(th),0.); Hit h=trace(o,d); vec3 p=o+d*h.t, c=h.c; for(int i=0;i<nP;i++){ vec4 q=po[i],u=pu[i]; if(h.k==0&&p.x*sign(q.y)>0.&&abs(p.z-q.x)<abs(q.y)&&p.y>q.z&&p.y<q.w){ vec2 k=vec2((p.z-q.x)/q.y*-.5+.5,(p.y-q.z)/(q.w-q.z)); vec3 a=textureLod(tAds,mix(u.xy,u.zw,k),3.).rgb; c=a; } } vec3 e=h.k==3?uDoorE:h.k==2?vec3(0.):c*texture(tE,muv(p)).rgb*(h.k==1?.85:1.); o0=vec4(e/PI,h.t<.05?length(texture(tP,vec2(vUv.x,.5)).xy-o.xy):h.t);`, 'uniform vec4 po[48], pu[48]; uniform sampler2D tAds;'],
};
const HF = (w, h, o = {}) => { const t = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o }); for (const x of t.textures) { x.wrapS = THREE.RepeatWrapping; x.wrapT = THREE.ClampToEdgeWrapping; } return t; };

export class Light {
  constructor(r) { this.r = r; this.q = []; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.sc = new THREE.Scene(); this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.mesh.frustumCulled = false; this.sc.add(this.mesh); this.u = {}; for (const n of ['nS', 'nB', 'nL', 'nD', 'nM', 'nP', 'nR']) this.u[n] = { value: 0 }; for (const n of ['tP', 'tC', 'tE', 'tVis', 'tG0', 'tG1', 'tAds']) this.u[n] = { value: null };
    const A = (n, k) => { this.u[n] = { value: new Float32Array(k) }; }; for (const n of ['sg', 'sm', 'sc']) A(n, MS * 4); A('sz', MS * 2); for (const n of ['b0', 'b1', 'bc']) A(n, MB * 4); A('l0', 12); A('l1', 12); A('lc', 9); A('uD', 16); A('uM', 16); A('po', 192); A('pu', 192); this.u.uA = { value: new THREE.Vector4() }; for (const n of ['uEnd', 'uDoorE', 'uG0', 'uG1', 'uN']) this.u[n] = { value: new THREE.Vector3() }; this.u.uRes = { value: new THREE.Vector2() };
    this.m = {}; const mk = (k, def = '') => { const [n, body, pre] = PASS[k]; return new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, uniforms: this.u, depthTest: false, depthWrite: false, fragmentShader: def + LIB + (pre || '') + '\n' + Array.from({ length: n }, (_, i) => `layout(location=${i}) out vec4 o${i};`).join('') + `\nvoid main(){ ${body} }` }); }; for (const k of Object.keys(PASS)) this.m[k] = mk(k); this.m.volT = mk('vol', '#define FROMVOL\n'); this.m.volS = mk('vol', '#define FROMVOL\n#define SPLIT\n'); }
  *draw(k, rt, tiles = 1, set = {}) { const r = this.r, th = Math.ceil(rt.height / tiles); for (let i = 0; i < tiles; i++) { for (const n in set) this.u[n].value = set[n]; this.load(this.cur); this.u.uRes.value.set(rt.width, rt.height); const ac = r.autoClear, old = r.getRenderTarget(); r.autoClear = false; rt.scissorTest = tiles > 1; rt.scissor.set(0, i * th, rt.width, Math.min(th, rt.height - i * th)); this.mesh.material = this.m[k]; r.setRenderTarget(rt); r.render(this.sc, this.cam); r.autoClear = ac; r.setRenderTarget(old); if (tiles > 1 && i < tiles - 1) yield; } rt.scissorTest = false; yield; }
  // scene: { segs:[{a,b,n0,n1,c,z,wall}], boxes:[{a,b,c}], lamps:[{a,b,c,w}], H, axis, end, doors, doorE, mouths, posters, ads }
  load(S) { if (this.loaded === S) return; this.loaded = S; const u = this.u, put = (a, i, ...v) => { for (let k = 0; k < v.length; k++) a[i * v.length + k] = v[k]; }; u.nS.value = Math.min(MS, S.segs.length); S.segs.slice(0, MS).forEach((s, i) => { put(u.sg.value, i, ...s.a, ...s.b); const d = [s.b[0] - s.a[0], s.b[1] - s.a[1]], l = Math.hypot(...d) || 1, n = s.n || [-d[1] / l, d[0] / l]; put(u.sm.value, i, ...(s.n0 || n), ...(s.n1 || n)); put(u.sc.value, i, ...s.c, s.wall ? 1 : 0); put(u.sz.value, i, ...(s.z || [-1e4, 1e4])); });
    u.nB.value = Math.min(MB, S.boxes.length); S.boxes.slice(0, MB).forEach((b, i) => { put(u.b0.value, i, ...b.a, 0); put(u.b1.value, i, ...b.b, 0); put(u.bc.value, i, ...b.c, 0); }); u.nL.value = S.lamps.length; S.lamps.forEach((l, i) => { put(u.l0.value, i, ...l.a, 0); put(u.l1.value, i, ...l.b, l.w ?? .06); put(u.lc.value, i, ...l.c); });
    u.nD.value = (S.doors || []).length; (S.doors || []).forEach((d, i) => put(u.uD.value, i, ...d)); u.nM.value = (S.mouths || []).length; (S.mouths || []).forEach((d, i) => put(u.uM.value, i, ...d)); const P = (S.posters || []).slice(0, 48); u.nP.value = P.length; P.forEach((p, i) => { put(u.po.value, i, ...p.r); put(u.pu.value, i, ...p.uv); }); u.tAds.value = S.ads || null; u.uA.value.set(S.axis, S.H, 1, 0); u.uEnd.value.set(...(S.end || [.2, .2, .2])); u.uDoorE.value.set(...(S.doorE || [0, 0, 0])); if (S.grid) { u.uG0.value.set(...S.grid[0]); u.uG1.value.set(...S.grid[1]); u.uN.value.set(...S.grid[2]); } }
  *hall(S, F, k) { // a whole station
    const D = k.scale || 1, P = HF(1024, 1, { count: 2, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), V0 = HF(1024 * D, 2048 * D, { type: THREE.UnsignedByteType }), EW = 512, EH = 384 * D, G = HF(EW, EH, { count: 2 }), Z = HF(EW, EH, { count: 2 }), E = HF(EW, EH); F.vis = HF(1024 * D, 2048 * D, { type: THREE.UnsignedByteType }); F.g = HF(EW, EH, { count: 2 }); const tmp = [P, V0, G, Z, E], T = P.textures; this.r.setRenderTarget(Z); this.r.clear(); this.r.setRenderTarget(null);
    const go = (...a) => { this.cur = S; return this.draw(...a); };
    yield* go('shell', P); yield* go('vis', V0, k.fast ? 8 : 24, { nR: 14, tP: T[0], tG0: null }); yield* go('smooth', F.vis, 1, { tP: T[0], tG0: V0.texture }); yield* go('tot', E, 1, { tP: T[0], tVis: F.vis.texture, tG0: Z.textures[0] });
    for (let i = 0; i < 4; i++) { const last = i === 3; this.u.uA.value.z = i * 7 + 1; yield* go('gather', G, last ? (k.fast ? 6 : 20) : (k.fast ? 2 : 6), { nR: last ? 220 : 56, tP: T[0], tE: E.texture }); yield* go('blur', last ? F.g : Z, 1, { tP: T[0], tG0: G.textures[0], tG1: G.textures[1] }); yield* go('tot', E, 1, { tP: T[0], tVis: F.vis.texture, tG0: (last ? F.g : Z).textures[0] }); }
    const [nx, ny, nz] = S.grid[2], W = HF(nx * ny, nz, { count: 2 }); F.v = HF(nx * ny, nz, { count: 2 }); tmp.push(W); yield* go('vol', W, k.fast ? 3 : 8, { nR: 96, tE: E.texture }); yield* go('dilate', F.v, 1, { tG0: W.textures[0], tG1: W.textures[1] }); yield* go('dilate', W, 1, { tG0: F.v.textures[0], tG1: F.v.textures[1] }); yield* go('dilate', F.v, 1, { tG0: W.textures[0], tG1: W.textures[1] });
    F.rad = HF(512, 1024, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); yield* go('rad', F.rad, 2, { tP: T[0], tE: E.texture }); for (const t of tmp) t.dispose(); F.ready = true; }
  *tube(S, F) { // bounced light of a single tunnel lamp
    const P = HF(1024, 1, { count: 2, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), V = HF(256, 256, { type: THREE.UnsignedByteType }), G = HF(128, 192, { count: 2 }), Z = HF(128, 192, { count: 2 }), E = HF(128, 192), T = P.textures; this.r.setRenderTarget(Z); this.r.clear(); this.r.setRenderTarget(null); const go = (...a) => { this.cur = S; return this.draw(...a); }; F.g = HF(128, 192, { count: 2 });
    yield* go('shell', P); yield* go('vis', V, 1, { nR: 12, tP: T[0], tG0: null }); yield* go('tot', E, 1, { tP: T[0], tVis: V.texture, tG0: Z.textures[0] }); for (let i = 0; i < 4; i++) { const last = i === 3; yield* go('gather', G, last ? 3 : 1, { nR: last ? 400 : 120, tP: T[0], tE: E.texture }); yield* go('blur', last ? F.g : Z, 1, { tP: T[0], tG0: G.textures[0], tG1: G.textures[1] }); yield* go('tot', E, 1, { tP: T[0], tVis: V.texture, tG0: (last ? F.g : Z).textures[0] }); } for (const t of [P, V, G, Z, E]) t.dispose(); F.ready = true; }
  *room(S, F, k = {}) { // any shape, all light stored in the volume (passages, carriages); split: lamps themselves left out, only their visibility kept
    const [nx, ny, nz] = S.grid[2]; let A = HF(nx * ny, nz, { count: 2 }), B = HF(nx * ny, nz, { count: 2 }), C = HF(nx * ny, nz, { count: 2 }); this.r.setRenderTarget(A); this.r.clear(); this.r.setRenderTarget(null); const go = (...a) => { this.cur = S; return this.draw(...a); };
    for (let i = 0; i < 5; i++) { const z = i === 4; yield* go(z && k.split ? 'volS' : 'volT', B, z ? 8 : 2, { nR: z ? 256 : 64, tG0: A.textures[0], tG1: A.textures[1] }); yield* go('dilate', C, 1, { tG0: B.textures[0], tG1: B.textures[1] }); yield* go('dilate', B, 1, { tG0: C.textures[0], tG1: C.textures[1] }); yield* go('dilate', A, 1, { tG0: B.textures[0], tG1: B.textures[1] }); } B.dispose(); C.dispose(); F.v = A; F.ready = true; }
  *kernels(S, F) { const a = { }, b = { }; yield* this.tube(S[0], a); yield* this.tube(S[1], b); F.g = HF(128, 192); this.cur = S[1]; yield* this.draw('pair', F.g, 1, { tG0: a.g.textures[0], tG1: b.g.textures[0] }); a.g.dispose(); b.g.dispose(); F.ready = true; }
  add(kind, S, k = {}) { const F = { ready: false, S, dead: false, dispose() { this.dead = true; for (const t of [this.vis, this.g, this.v, this.rad, this.pan]) t?.dispose(); } }; this.q.push({ F, it: this[kind](S, F, k) }); return F; }
  get busy() { return this.q.length > 0; }
  step(n = 1) { while (n-- > 0 && this.q.length) { const j = this.q[0]; if (j.F.dead) { this.q.shift(); continue; } if (j.it.next().done) this.q.shift(); } }
}
