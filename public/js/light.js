// Track-space lighting. Every surface knows its position as (u = metres right of the track centre, v = metres above rail,
// s = metres along the line). Lamps are evaluated per pixel; which lamps a place sees and how much light walls and floor
// throw back comes from the ray-traced light fields of gi.js.
import * as THREE from 'three';

export const MAXST = 3, MAXTR = 3;
const v4 = n => Array.from({ length: n }, () => new THREE.Vector4());
export const U = { // shared uniforms
  uTime: { value: 0 }, uStN: { value: 0 }, uSt: { value: v4(MAXST) }, uStL: { value: v4(MAXST) }, uStC: { value: v4(MAXST) }, uStA: { value: v4(MAXST) }, uStP: { value: v4(MAXST) },
  uTr: { value: v4(MAXTR) }, uTrC: { value: v4(MAXTR) }, uTrU: { value: v4(MAXTR) }, uLampSp: { value: 11 }, uLampC: { value: new THREE.Vector3(1.0, 0.86, 0.66) },
  uHaze: { value: new THREE.Vector4(0.02, 0.022, 0.026, 0.002) }, uAmbT: { value: new THREE.Vector3(0.004, 0.0044, 0.005) }, uNight: { value: 0 }, uSky: { value: new THREE.Color(0.3, 0.35, 0.45) },
  uHd0: { value: new THREE.Vector4() }, uHd1: { value: new THREE.Vector4() }, uHdD: { value: new THREE.Vector3(0, 0, -1) }, uHdC: { value: new THREE.Vector3() }, // headlamps, in view space
  uKer: { value: null }, uPv0: { value: null }, uPv1: { value: null }, uPvOn: { value: 0 }, uNz: { value: null },
  uGd: { value: null }, uGp: { value: new THREE.Vector4(.06, 3200, 1, 1) }, uGj: { value: new THREE.Vector2() }, uGa: { value: null }, uGb: { value: null }, uGo: { value: 0 }, uPan: { value: new THREE.Vector4(0, 2.4, 0, 1) }, uZm: { value: 1 }, uCmp: { value: 1 }, uShd: { value: 0 }, uMth: { value: new THREE.Vector4(1e9, 0, 1e9, 0) }, uCut: { value: new THREE.Vector4(1, 0, 0, 0) }, uLp: { value: v4(24) }, uFk: { value: v4(12) }, uFc: { value: v4(12) }, // the nearest street lamps; depth of the finished picture, for the glass drawn on top of it
};
export const KIND = { WORLD: 0, TRAIN: 1, INTERIOR: 2 };
// the scene as the panes next to the viewer mirror it (drawn by glassView in main.js)
export const MIRROR = { uMirOn: { value: 0 }, uM0: { value: null }, uM1: { value: null }, uMx0: { value: new THREE.Matrix4() }, uMx1: { value: new THREE.Matrix4() }, uMirCar: { value: 0 }, uMirP: { value: new THREE.Vector4() } };
export const see = { others: 1 }; // how bright the inside of other trains comes out
export const PG = [[-.3, 1.0, -5], [9.6, 5.6, 5], [40, 20, 40]]; // passage volume: corner, corner, cells

const VPARS = /* glsl */`
#if KIND == 0
#ifdef FOLK
uniform vec4 uPl, uPd; // place (right, height, along, turn), then direction of the track and the walls
#elif !defined(STONES) && !defined(OUTD)
attribute vec4 aT; attribute vec4 aD; uniform vec4 uPan; // unrolled picture of a hall: on, height of the axis, middle, half length
#endif
#else
uniform mat4 uCarInv; uniform vec4 uCarP; uniform vec4 uCarD;
#endif
varying vec3 vT; varying vec4 vDir;
#if KIND == 1
varying float vOu;
#define vOut vOu
#else
varying float vOut;
#endif
`;
const VMAIN = /* glsl */`
#include <project_vertex>
#if KIND == 0
  #ifdef STONES
  vT = vec3(bu+dot(bp,bR), by+bp.y, bs+dot(bp.xz,bh)); vOut = uBx.z; vDir = vec4(bh,uBx.xy);
  #elif defined(FOLK)
  { float fc = cos(uPl.w), fs = sin(uPl.w); vT = vec3(uPl.x+transformed.x*fc+transformed.z*fs, uPl.y+transformed.y, uPl.z+transformed.x*fs-transformed.z*fc); } vOut = uGt.w; vDir = uPd;
  #elif defined(OUTD)
  vT = vec3(0.,8.,-1e6); vOut = 1.; vDir = vec4(0.,-1.,0.,0.);
  #else
  vT = aT.xyz; vOut = aT.w; vDir = aD;
  if (uPan.x > .5) { vec2 pd = vec2(vT.x-.5*(vDir.z+vDir.w), vT.y-uPan.y); float pa = atan(pd.x,-pd.y)*.15915494; gl_Position = vec4((pa-.05*sin(12.566371*pa))*2., (vT.z-uPan.z)/uPan.w, length(pd)/7.-1., 1.); mvPosition.xyz = (viewMatrix*vec4(-vDir.y*pd.x, pd.y, vDir.x*pd.x, 0.)).xyz; }
  #endif
#else
  vec4 wpT = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    wpT = instanceMatrix * wpT;
  #endif
  wpT = uCarInv * (modelMatrix * wpT); vT = vec3(wpT.x, wpT.y, uCarP.x - wpT.z); vOut = uCarP.y; vDir = vec4(uCarD.xy, uCarP.zw);
#endif
`;
const FPARS = /* glsl */`
#define MAXST ${MAXST}
#define MAXTR ${MAXTR}
varying vec3 vT; varying vec4 vDir;
#ifdef DARK
const float vOut = 0.;
#elif KIND == 1
varying float vOu; float vOut;
#else
varying float vOut;
#endif
uniform float uTime; uniform int uStN; uniform vec4 uSt[MAXST], uStL[MAXST], uStC[MAXST], uStA[MAXST], uStP[MAXST], uTr[MAXTR], uTrC[MAXTR], uTrU[MAXTR];
uniform float uLampSp; uniform vec3 uLampC; uniform vec4 uHaze; uniform vec3 uAmbT; uniform float uNight; uniform vec3 uSky; uniform sampler2D uNz; uniform float uZm, uCmp, uShd;
#define eyeD (length(vViewPosition)*uZm)
#if KIND != 0
uniform vec4 uCarP; uniform vec4 uCarL; uniform vec4 uWin; uniform vec4 uIntC; uniform float uCls;
#endif
#if KIND == 2
#define sunAt(P) uShd
uniform vec4 uCarD; uniform sampler2D iV0,iV1; uniform vec4 uIv; // half width, half length, side (+1/-1), ready
uniform vec4 uIl; // lamps: from, to, +-x, y
uniform vec3 uIw,uIu,uIc;
#endif
#ifdef GLASS
uniform sampler2D uGd, uGa; uniform vec4 uGp; uniform vec2 uGj; uniform float uGo; float gCov;
float gDep(vec2 u){ float z = texture2D(uGd, u+uGj).r*2.-1.; return 2.*uGp.x*uGp.y/(uGp.y+uGp.x-z*(uGp.y-uGp.x)); }
#endif
#if KIND == 0
uniform vec4 uGrime; // amount, streaks, warm soot, wetness
#endif
#if KIND != 2
uniform sampler2D hE, hD, hV0, hV1, hR, uKer; uniform vec4 uHall, uHl, uHv; uniform vec3 uHc; uniform vec4 uHd0, uHd1; uniform vec3 uHdD, uHdC;
#endif
#if KIND != 2 && !defined(OUTD)
uniform vec4 uLp[24]; uniform vec4 uPan;
#endif
#ifdef FAM
uniform int uSf; uniform vec4 uSx; // which surface of the family; see patch()
#define PANQ (uSx.y > .5)
#else
#define PANQ true
#endif
#if KIND == 1 || defined(GLASS) || defined(PANO)
uniform sampler2D hP;
#endif
#if KIND == 0
uniform sampler2D hVis, uPv0, uPv1; uniform vec4 uPs[2]; uniform float uPvOn;
#endif
#ifdef FLOOR
uniform vec4 uFk[12], uFc[12];
// people standing on this floor as upright shapes: u, s, height, width. Half their width at the height y
float folkR(float y, vec4 f){ float t=y/f.z; return f.w*mix(mix(.112,.178,smoothstep(.34,.50,t)),.215,smoothstep(.55,.76,t))*mix(1.,.44,smoothstep(.80,.87,t)); }
float folkAmb(vec3 P){ float k=1.; for(int i=0;i<12;i++){ vec4 f=uFk[i]; if(f.z<.1) break; float D=length(vec2(f.x-P.x,f.y-P.z)), r=.165*f.w; if(D>4.) continue; float a=D>r?asin(r/D)*.3183:mix(.92,.5,D/r); k*=1.-a*f.z*f.z/(f.z*f.z+D*D); } return k; }
// which part of an endless row of lamps they hide from a point of the floor
float folkHide(vec3 P, vec2 L){ float H=L.y-P.y, a=L.x-P.x, aa=max(abs(a),.03), K=H*H+aa*aa, hid=0.; if(H<.5) return 0.; for(int i=0;i<12;i++){ vec4 f=uFk[i]; if(f.z<.1) break; vec2 d=vec2((f.x-P.x)*(a<0.?-1.:1.),abs(f.y-P.z)); float D=max(length(d),.01); if(D>6.) continue;
  float r=folkR(H*max(d.x,0.)/aa,f), al=asin(min(r/D,.999)), p0=atan(d.y,d.x), f1=p0-al; if(f1>=1.5707) continue; float q=min(f.z*aa/(H*D),1.), th=sqrt(max(0.,1.-q*q)), t1=sin(f1), t2=sin(min(p0+al,1.5707)), A=max(t1,th), B=min(t2,-th);
  if(t2>A) hid+=t2/sqrt(K-H*H*t2*t2)-A/sqrt(K-H*H*A*A); if(B>t1) hid+=B/sqrt(K-H*H*B*B)-t1/sqrt(K-H*H*t1*t1); } return clamp(.5*aa*hid,0.,.95); }
vec4 folkRefl(vec3 P, vec3 R, float rough){ vec4 c=vec4(0.); float rh=length(R.xz); if(rh<.03||R.y<.01) return c; vec2 d=R.xz/rh; for(int i=0;i<12;i++){ vec4 f=uFk[i]; if(f.z<.1) break; vec2 e=vec2(f.x-P.x,f.y-P.z); float t=dot(e,d); if(t<.02||t>7.) continue; float y=t*R.y/rh, w=.012+.95*rough*rough*t/rh; if(y>f.z+w) continue;
  float o=abs(e.x*d.y-e.y*d.x), r=folkR(y,f), k=clamp((r+w-o)/(2.*w),0.,1.); k*=k*(3.-2.*k)*min(1.,1.35*r/w)*(1.-smoothstep(f.z-w,f.z+w,y)); if(k<.004) continue; float h=y/f.z; vec3 b=mix(mix(vec3(uFc[i].a),uFc[i].rgb,smoothstep(.44,.54,h)),vec3(.10,.075,.055),smoothstep(.84,.90,h)); c=vec4(mix(c.rgb,b,k),c.a+(1.-c.a)*k); } return c; }
#endif
float h11(float p){ p = fract(p*.1031); p *= p+33.33; p *= p+p; return fract(p); }
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float lodN(float m) { return max(0.,log2(m)+10.); } // mip level of uNz for a pixel that covers m of its repeats
float fbm(vec2 p){ return texture2D(uNz,p*.0625).r; }
// distance of train j from the middle of our track at z
float trU(int j, float z){ vec4 a=uTrU[j]; float t=2.*clamp((z-uTr[j].x)/max(uTr[j].y-uTr[j].x,1.),0.,1.); return t<1.?mix(a.x,a.y,t):mix(a.y,a.z,t-1.); }
float gH = 0.; float gSp = 1.; float gLs = 1.; float gLm = 1.; float gSm = 1.; float gCav = 1.; vec2 gSk = vec2(1.); vec2 gTid = vec2(0.); vec2 gUv = vec2(0.);
// irradiance from a glowing line parallel to the track
float lineE(vec3 P, vec3 N, vec2 L, float s0, float s1){
  vec2 d = L - P.xy; float d2 = dot(d,d)+.004, nd = dot(N.xy,d), a = s0-P.z, b = s1-P.z; // only the part of the line in front of the surface counts
  if (N.z > .001) a = max(a,-nd/N.z); else if (N.z < -.001) b = min(b,-nd/N.z);
  if (b <= a) return 0.; float ra = sqrt(d2+a*a), rb = sqrt(d2+b*b);
  return max(0., nd*(b/rb-a/ra)/d2 + N.z*(1./ra-1./rb)); }
// a pane is far smoother than anything painted: a lamp shows in it with clean edges and never brighter than it is
#ifdef GLASS
#define SAL(r) .0006
#if KIND != 2
float tubes(vec3 P, vec3 R, vec2 L){ vec2 d=L-P.xy; float t=dot(d,R.xy)/max(dot(R.xy,R.xy),1e-4), w=2.*uHall.y-2., n=max(1.,floor(w/1.55+.5)), q=(P.z+R.z*t-uHall.x+uHall.y-1.)/w*n, e=min(fract(q),1.-fract(q))*w/n, f=length(vViewPosition)*uZm*.0012+.004; return (.70+.42*h11(floor(q)+3.))*mix(.10,1.,smoothstep(.022-f,.062+f,e)); }
#define TUBES(p,r,l) tubes(p,r,l)
#endif
#define SLIM(x) min(x,9.)
#else
#define SAL(r) max(r*r,.004)
#define TUBES(p,r,l) 1.
#define SLIM(x) min(x,16.)
#endif
// GGX highlight of a glowing line from A along Bv (representative point)
float segS(vec3 A, vec3 Bv, vec3 N, vec3 V, float rough, float width){
  vec3 R = reflect(-V,N); float RoB = dot(R,Bv), BB = dot(Bv,Bv);
  float t = clamp((dot(R,A)*RoB - dot(A,Bv))/max(BB-RoB*RoB,1e-4),0.,1.); vec3 Q = A+Bv*t; vec3 c = dot(Q,R)*R-Q; Q += c*clamp(width/max(length(c),1e-4),0.,1.);
  float dist = length(Q); vec3 Ld = Q/dist; float al = SAL(rough), al2 = clamp(al+width/(2.*dist),0.,1.); vec3 H = normalize(Ld+V);
  float NL = clamp(dot(N,Ld),0.,1.), NH = clamp(dot(N,H),0.,1.), NV = clamp(dot(N,V),0.,1.)+1e-3; float a2 = al*al, q = NH*NH*(a2-1.)+1.; float D = a2/(3.14159*q*q); float k = al*.5+.05; float G = 1./((NL*(1.-k)+k)*(NV*(1.-k)+k)*4.);
  return SLIM(D*G*NL*(al/al2)*2./max(dist,.35)); }
float lineS(vec3 P, vec3 N, vec3 V, vec2 L, float s0, float s1, float rough, float width){ return segS(vec3(L-P.xy,s0-P.z), vec3(0.,0.,s1-s0), N, V, rough, width); }
#ifdef RAIL
float railS(vec3 P, vec3 N, vec3 V, vec2 L, float s0, float s1, float rough, float width){ vec2 d=L-P.xy; float vz=clamp(V.z,-.995,.995), z=clamp(-vz*length(d)/sqrt(1.-vz*vz),s0-P.z,s1-P.z); vec3 Q=vec3(d,z); float r=length(Q); vec3 l=Q/r, H=normalize(l+V); if(dot(N,l)<=0.) return 0.;
  const float ax=.46; float az=.085*mix(.30,1.,smoothstep(.02,.34,dot(N,V))), hz=H.z/az, hx=dot(H,normalize(vec3(1.,0.,0.)-N*N.x))/ax, nh=max(dot(N,H),0.), c2=hx*hx+hz*hz+nh*nh, an=(s1-s0)*.5*sqrt(max(1.-l.z*l.z,.02))/r; return an/(an+az*1.6)*1.25/(ax*pow(c2,1.5)*4.*max(dot(N,V),.14)*r); }
#define LINES railS
#define RENV max(rough,.5)
#define LAMPK 5.5
#else
#define LINES lineS
#define RENV rough
#define LAMPK 1.4
#endif
// soft shadow of an upright box in the cross-section plane between P and a lamp
float boxOcc(vec2 P, vec2 L, vec2 lo, vec2 hi, float soft){ vec2 d = L-P; d += vec2(abs(d.x)<1e-4?1e-4:0., abs(d.y)<1e-4?1e-4:0.); vec2 a=(lo-P)/d,b=(hi-P)/d; vec2 mn=min(a,b),mx=max(a,b); float t0=max(max(mn.x,mn.y),0.),t1=min(min(mx.x,mx.y),1.); return 1.-smoothstep(0.,soft,(t1-t0)*length(d)); }
float inSt(float s){ float w=0.; for(int i=0;i<MAXST;i++){ if(i>=uStN)break; w=max(w,step(uSt[i].x,s)*step(s,uSt[i].y)); } return w; }
// how much of the light at a place reaches a surface facing N, from average brightness 1 and main direction D
float lobe(vec3 N, vec3 D){ float l=min(length(D),.98); if(l<1e-3) return 1.; float q=.5+.5*dot(N,D)/l,p=1.+2.*l,a=(1.-l)/(1.+l); return a+(1.-a)*(p+1.)*pow(max(q,0.),p); }
void grid(sampler2D A, sampler2D B, vec3 q, vec3 n, out vec4 a, out vec4 b){ q=clamp(q,0.,1.); float fy=clamp(q.y*n.y-.5,0.,n.y-1.), y0=floor(fy), y1=min(y0+1.,n.y-1.), k=fy-y0, x=clamp(q.x*n.x,.5,n.x-.5); vec2 u=vec2((y0*n.x+x)/(n.x*n.y),q.z), w=vec2((y1*n.x+x)/(n.x*n.y),q.z); a=mix(textureLod(A,u,0.),textureLod(A,w,0.),k); b=mix(textureLod(B,u,0.),textureLod(B,w,0.),k); a.rgb=max(a.rgb,vec3(0.)); }
#if KIND != 2 && !defined(OUTD) && !defined(DARK)
uniform vec4 uMth, uCut; // the two nearest tunnel mouths: place, +1 where the tunnel lies further along; cutting: from, to, depth
float outF(float s, float v){ for(int i=0;i<2;i++){ vec2 m=i==0?uMth.xy:uMth.zw; if(m.y!=0.&&abs(s-m.x)<24.) v=smoothstep(.3,-.3,(s-m.x)*m.y); } return v; }
float sunAt(vec3 P){ float w=.5*(vDir.w-vDir.z)+.55, ax=abs(P.x-.5*(vDir.z+vDir.w)), un=step(ax,w)*step(-.5,P.y)*step(P.y,mix(5.32,4.32,clamp((ax/w-.42)/.58,0.,1.))), o=1.; for(int i=0;i<MAXST;i++) o*=1.-un*step(float(i)+.5,float(uStN))*step(.5,uStL[i].w)*step(uSt[i].x-.3,P.z)*step(P.z,uSt[i].y+.3); return max(o,uShd); }
// share of the sky dome that a surface sees through a long opening from a to b in the cross-section, clockwise
float slot(vec2 p, vec3 n, vec2 a, vec2 b){ vec2 x=a-p, y=b-p; x/=max(length(x),.04); y/=max(length(y),.04); return .5*max(0.,dot(n.xy,vec2(x.y-y.y,y.x-x.x)))+.159*abs(n.z)*acos(clamp(dot(x,y),-1.,1.)); }
// what roofs, decks, cutting walls and trains leave of the daylight: x = of the irradiance, y = of the mirrored sky
vec2 skyAt(vec3 P, vec3 N, vec3 R, float rough){
  vec2 k=vec2(1.); float hw=.5*(vDir.w-vDir.z), up=.5+.5*N.y, en=.15+.78*up*up, bl=.06+rough*1.4, ho=0.; vec2 p=vec2(P.x-.5*(vDir.z+vDir.w),P.y); float ax=abs(p.x), rx=abs(R.x)<1e-3?(R.x>0.?1e-3:-1e-3):R.x, rz=abs(R.z)<1e-3?(R.z>0.?1e-3:-1e-3):R.z;
  vec4 st=vec4(0.); for(int i=0;i<MAXST;i++) if(i<uStN&&uStL[i].w>.5&&min(P.z-uSt[i].x,uSt[i].y-P.z)>=-.6){ st=uSt[i]; ho=.5; }
  if(ho>.1){ float e0=P.z-st.x, e1=st.y-P.z, w=hw+.55, rl=mix(5.3,4.3,clamp((ax/w-.42)/.58,0.,1.));
    if(!(ax>w-.32||(ax>w-.5&&N.x*p.x>.3*ax)||(P.y>rl-.02&&N.y>.1)||P.y<-.5)){ e0=max(e0,0.); e1=max(e1,0.);
    float o0=min(abs(uMth.x-st.x),abs(uMth.z-st.x))<3.?0.:1., o1=min(abs(uMth.x-st.y),abs(uMth.z-st.y))<3.?0.:1., g0=o0*(1.-e0/sqrt(e0*e0+8.)), g1=o1*(1.-e1/sqrt(e1*e1+8.));
    float F=.42*(slot(p,N,vec2(w-.5,4.15),vec2(w-.5,2.05))+slot(p,N,vec2(.5-w,2.05),vec2(.5-w,4.15)))+.50*slot(p,N,vec2(-.42*w,5.3),vec2(.42*w,5.3))+.26*(g0+g1)*(1.-N.z*N.z)*(.35+.65*up)+.5*abs(N.z)*(N.z<0.?g0:g1);
    float t3=(5.3-p.y)/max(R.y,1e-3), t1=((R.x>0.?w-.5:.5-w)-p.x)/rx, hx=abs(p.x+R.x*t3), hy=p.y+R.y*t1, b2=.03+bl*.3*min(t1,8.), sk=step(0.,R.y)*(1.-smoothstep(.42*w-bl,.42*w+bl,hx))*.55, sw=smoothstep(2.05-b2,2.05+b2,hy)*(1.-smoothstep(4.15-b2,4.15+b2,hy))*.5, te=(R.z>0.?e1:-e0)/rz, tn=min(t1,R.y>0.?t3:(1.-p.y)/min(R.y,-1e-3)), oe=smoothstep(.8,1.25,tn/max(te,.01))*(R.z>0.?o1:o0);
    k=vec2(min(1.,(F+.036)/en),0.); k.y=mix(min(1.,mix(max(sk,sw),1.,oe)+.035),k.x,smoothstep(.40,.85,rough)); } }
  if(P.z>uCut.x&&P.z<uCut.y&&P.y<uCut.z+.8){ float h=uCut.z+.9, hh=hw+.2; k.x=min(k.x,(slot(p,N,vec2(-hh,h),vec2(hh,h))+.05)/en); k.y=min(k.y,max(.12,step(0.,R.y)*(1.-smoothstep(hh-bl*2.,hh+bl*2.,abs(p.x+R.x*(h-p.y)/max(R.y,1e-3)))))); }
  #if KIND == 0
  if(P.y<-.5) k*=mix(1.,mix(.20,.46,smoothstep(-1.4,-7.,P.y)),smoothstep(-.03,-.05,ax-hw-ho));
  #endif
  for(int j=0;j<MAXTR;j++){ if(uTr[j].w<.5) continue; float ins=smoothstep(uTr[j].x-1.,uTr[j].x+1.,P.z)*(1.-smoothstep(uTr[j].y-1.,uTr[j].y+1.,P.z)); if(ins<=0.) continue; float uc=trU(j,P.z); vec2 q=vec2(P.x-uc,P.y);
    #if KIND == 1
    if(abs(uc-uCarL.x)<.6){ k*=mix(.22,1.,smoothstep(.12,.76,P.y)); continue; }
    #endif
    if(P.y>3.4||P.y<-.5) continue; bool le=q.x<-1.2, ri=q.x>1.2; float s=slot(q,N,le?vec2(-1.2,3.45):ri?vec2(1.2,.35):vec2(-1.2,.35),ri?vec2(1.2,3.45):le?vec2(-1.2,.35):vec2(1.2,.35)); k.x*=1.-ins*clamp(s/max(up,.25),0.,.94);
    float t=((q.x>0.?1.2:-1.2)-q.x)/rx, hy=q.y+R.y*t; if(abs(q.x)>1.2&&t>0.) k.y*=1.-ins*.86*smoothstep(.3-bl*.5,.5+bl*.5,hy)*(1.-smoothstep(3.3-bl*.5,3.5+bl*.5,hy)); else if(abs(q.x)<=1.2) k.y*=1.-.8*ins; }
  return clamp(k,0.,1.); }
#endif
#if KIND != 2
// what a mirror direction meets on the walls of the hall
vec3 hallRefl(vec3 o, vec3 R, float rough){ float t=2.5; vec4 c=vec4(0.); float te=(R.z>0.?uHall.y-o.z:-uHall.y-o.z)/(abs(R.z)<1e-4?(R.z>0.?1e-4:-1e-4):R.z), a=max(dot(R.xy,R.xy),1e-4), b=dot(o.xy,R.xy), oo=dot(o.xy,o.xy), fl=0.; vec2 m=vec2(0.);
  for(int i=0;i<4;i++){ vec3 q=o+R*t; m=vec2(atan(q.x,-q.y)/6.2831853+.5, q.z/(2.*uHall.y)+.5); float d=textureLod(hR,m,0.).a; t=min((-b+sqrt(max(b*b-a*(oo-d*d),0.)))/a, te); }
  if (R.y<-.002) { float ct=.5*(vDir.z+vDir.w), tf=(1.-uHall.z-o.y)/R.y, xf=o.x+R.x*tf+ct; if (tf>0.&&tf<te&&xf<vDir.w&&xf>vDir.z) for (int i=0;i<MAXST;i++) { if (i>=uStN) break; if (uHall.x<uSt[i].x||uHall.x>uSt[i].y) continue; fl=max(smoothstep(-.02,.05,xf-uStP[i].x),smoothstep(-.02,.05,uStP[i].y-xf)); t=mix(t,tf,fl); } }
  vec3 q=o+R*t; m=vec2(atan(q.x,-q.y)/6.2831853+.5, q.z/(2.*uHall.y)+.5); vec3 h=textureLod(hR,m,clamp(log2(1.+t*rough*rough*16.)+fl,0.,8.)).rgb;
  #if KIND == 1 || defined(GLASS) || defined(PANO)
  if (PANQ && uHl.w > .5) { float a=m.x-.5, fp=max((length(vViewPosition)+t)*uZm*.10, t*rough*rough*70.), gz=fp/max(abs(dot(R.xy,q.xy))/max(length(q.xy),.1),.05); fp=max(fp,gz*.17); vec2 sz=vec2(textureSize(hP,0)); vec4 e=textureGrad(hP,vec2(a-.05*sin(12.566371*a)+.5,m.y),vec2(fp/sz.x,0.),vec2(0.,gz/sz.y)); if (e.a > .3) { vec3 c=e.rgb/e.a; c*=c; h=mix(h,c/max(1.-c,vec3(.02)),smoothstep(.3,.8,e.a)*(1.-fl)); } }
  #endif
  return h; }
// a pair of headlamps: bright core, wide soft skirt, no edge
vec3 headE(vec3 p, vec3 n){ vec3 E=vec3(0.); if(uHdC.r<=0.) return E; for(int i=0;i<2;i++){ vec3 L=(i==0?uHd0.xyz:uHd1.xyz)-p; float d2=dot(L,L)+.25, d=sqrt(d2); L/=d; float c=dot(-L,uHdD); if(c<=0.) continue; float a2=2.*(1.-c); E+=uHdC*(exp(-a2*90.)+.16*exp(-a2*11.)+.022*c)*max(0.,dot(n,L))/d2; } return E; }
vec3 headS(vec3 p, vec3 n, vec3 v, float rough, vec3 ax){ vec3 S=vec3(0.); if(uHdC.r<=0.) return S; float al=max(rough*rough,.014), a2=al*al, k=al*.5+.05, NV=clamp(dot(n,v),0.,1.)+1e-3; for(int i=0;i<2;i++){ vec3 L=(i==0?uHd0.xyz:uHd1.xyz)-p; float d2=dot(L,L)+.25; L*=inversesqrt(d2); float c=dot(-L,uHdD), NL=dot(n,L); if(c<=0.||NL<=0.) continue; float e=2.*(1.-c), b=(exp(-e*90.)+.16*exp(-e*11.)+.022*c)/d2; vec3 H=normalize(L+v); float NH=clamp(dot(n,H),0.,1.), D;
#ifdef RAIL
 { float hz=dot(H,ax), hx=length(H-n*NH-ax*hz)/.46, az=.085*mix(.30,1.,smoothstep(.02,.34,NV)); hz/=az; float q=hx*hx+hz*hz+NH*NH; D=1./(3.1416*.46*az*q*q); }
#else
 { float q=NH*NH*(a2-1.)+1.; D=a2/(3.1416*q*q); }
#endif
 S+=uHdC*b*NL*min(D,300.)/((NL*(1.-k)+k)*(NV*(1.-k)+k)*4.); } return min(S,vec3(24.)); }
#endif
#if KIND == 2
float winMask(vec3 P, vec3 L){ float side = sign(L.x-P.x)*1.18; float t=(side-P.x)/(L.x-P.x); if(t<=0.||t>=1.) return 0.; vec3 q=mix(P,L,t); float z=q.z-uCarP.x; float m=abs(mod(z+uWin.x*.5,uWin.x)-uWin.x*.5); float so=.03+.12*t; return (1.-smoothstep(uWin.y-so,uWin.y+so,m))*smoothstep(uWin.z-so,uWin.z+so,q.y)*(1.-smoothstep(uWin.w-so,uWin.w+so,q.y)); }
// carriage frame: x right, y up, z towards the rear
void inVol(vec3 p, out vec4 a, out vec4 b){ grid(iV0,iV1,(p-vec3(-uIv.x,1.,-uIv.y))/vec3(2.*uIv.x,2.14,2.*uIv.y),vec3(32.,24.,160.),a,b); a.rgb *= gLm; }
vec3 inE(vec3 p, vec3 n, vec3 ic){ vec4 a,b; inVol(p+n*.08,a,b); return a.rgb*lobe(n,b.xyz)+ic*(lineE(p,n,uIl.zw,uIl.x,uIl.y)*a.a+lineE(p,n,vec2(-uIl.z,uIl.w),uIl.x,uIl.y)*b.a); }
// what a mirror direction meets inside the carriage
vec3 carRefl(vec3 p, vec3 r, vec3 ic, vec3 wo){ float wq=0.; vec3 s=vec3(r.x<0.?-1.:1.,r.y<0.?-1.:1.,r.z<0.?-1.:1.), t3=max((s*vec3(uIv.x-.03,1.04,uIv.y-.1)+vec3(0.,2.07,0.)-p)/(s*max(abs(r),vec3(1e-4))),0.); float t=min(t3.x,min(t3.y,t3.z)); vec3 q=p+r*t, n, c;
  if(t==t3.y){ n=vec3(0.,-s.y,0.); c=r.y>0.?uIc:vec3(.11,.112,.118); } else if(t==t3.x){ n=vec3(-s.x,0.,0.); float m=abs(mod(q.z+uWin.x*.5,uWin.x)-uWin.x*.5), w=(1.-smoothstep(uWin.y-.1,uWin.y+.05,m))*smoothstep(uWin.z-.05,uWin.z+.05,q.y)*(1.-smoothstep(uWin.w-.05,uWin.w+.05,q.y)); c=mix(q.y<uWin.z?uIu:uIw,vec3(.02),w); wq=w; } else { n=vec3(0.,0.,-s.z); c=uIw*.7; }
  return c*inE(q,n,ic)*.3183+wo*wq*(.55+.6*smoothstep(1.7,2.8,q.y)); }
// light coming in through the windscreen
float screenMask(vec3 p, vec3 l){ float t=(-uIv.y-.25-p.z)/(l.z-p.z); if(t<=0.||t>=1.) return 0.; vec3 q=mix(p,l,t); return (1.-smoothstep(.82,1.02,abs(q.x)))*smoothstep(1.62,1.85,q.y)*(1.-smoothstep(2.72,2.95,q.y)); }
#endif
`;
// Runs right after three's own lights: adds our terms to reflectedLight, in track space
const FLIGHT = /* glsl */`
#include <lights_fragment_begin>
{
  vec3 fw = vec3(vDir.x,0.,vDir.y), rt = vec3(-vDir.y,0.,vDir.x);
  vec3 nW = inverseTransformDirection(geometryNormal, viewMatrix), vW = inverseTransformDirection(geometryViewDir, viewMatrix);
  vec3 N = normalize(vec3(dot(nW,rt),nW.y,dot(nW,fw))), V = normalize(vec3(dot(vW,rt),vW.y,dot(vW,fw))), P = vT, R = reflect(-V,N);
  #if KIND == 2
  float uo = uCarL.x; P.x -= uo;
  #else
  const float uo = 0.; vec3 gW = inverseTransformDirection(normalize(nonPerturbedNormal), viewMatrix), Ng = normalize(vec3(dot(gW,rt),gW.y,dot(gW,fw)));
  #endif
  float rough = material.roughness; vec3 E = vec3(0.), S = vec3(0.), amb = vec3(0.), env = vec3(0.); float NV = clamp(dot(N,V),0.,1.);
  float indoor = 1.-vOut, stW = 0., inH = 0.;
  #if KIND != 2 && !defined(DARK)
  if (vOut > .01) gSk = skyAt(P, N, R, rough)*mix(1., gCav, .85);
  #endif
  #ifdef FLOOR
  float fA = folkAmb(P); vec4 fr = rough < .66 ? folkRefl(P, R, rough) : vec4(0.);
  #endif
  #if KIND != 2
  if (uHall.w > .5) { // inside a ray-traced hall
    vec3 q = vec3(P.x-.5*(vDir.z+vDir.w), P.y-uHall.z, P.z-uHall.x); float az = abs(q.z);
    #if KIND == 0
    inH = step(az, uHall.y+.02);
    #else
    inH = 1.-smoothstep(uHall.y-.5, uHall.y+.25, az);
    #endif
    if (inH > 0.) { vec4 a, b; vec2 vs; vec3 ei; float zt = q.z/(2.*uHall.y)+.5, ao = 1.;
      #if KIND == 0
        vec2 m = vec2(atan(q.x,-q.y)/6.2831853+.5, zt); vec4 e1 = textureLod(hE,m,0.); float off = length(q.xy)-e1.a, ws = 1.-smoothstep(.09,.22,abs(off)), door = 0.;
        #ifdef FAM
        ws *= step(uSx.z, 0.);
        #define VOFF (uSx.z > 0. ? uSx.z : .12)
        #elif defined(VOFF)
        ws = 0.;
        #else
        #define VOFF .12
        #endif
        vec4 v1 = textureLod(hVis,m,0.), d1 = textureLod(hD,m,0.); ei = e1.rgb*max(.15,1.+1.7*dot(d1.xyz,N-Ng)); vs = v1.rg; ao = mix(1.,v1.b,.75);
        if (ws < .995) { vec3 g = vec3((q.x+uHv.x)/(2.*uHv.x), (P.y-uHv.y)/(uHv.z-uHv.y), zt) + Ng*VOFF/vec3(2.*uHv.x,uHv.z-uHv.y,2.*uHall.y); grid(hV0,hV1,g,vec3(32.,24.,160.),a,b); vec3 ev = a.rgb*lobe(N,b.xyz);
          if (off > .2 && uPvOn > .5) for (int i=0;i<2;i++) { vec4 p = uPs[i]; if (p.w < .5 || q.x*p.y < 0. || abs(P.z-p.x) > 5.2) continue; vec3 l = vec3((P.x-p.z)*p.y, P.y, P.z-p.x)+Ng*vec3(p.y,1.,1.)*.12; vec4 c, d; grid(uPv0,uPv1,(l-vec3(${PG[0].map(x => x.toFixed(2))}))/vec3(${PG[1].map((x, i) => (x - PG[0][i]).toFixed(2))}),vec3(${PG[2].map(x => x.toFixed(1))}),c,d); d.xyz *= vec3(p.y,1.,1.); ev = c.rgb*lobe(N,d.xyz); a.a = b.a = 0.; door = 1.; env += c.rgb*.318;
            float k = smoothstep(.0,.6,l.x)*(1.-rough*.6); S += vec3(1.9,1.77,1.52)*.85*(segS(vec3((.7-l.x)*p.y,3.38-P.y,-l.z), vec3(2.1*p.y,0.,0.), N,V,rough,.06)*step(l.x,7.)+segS(vec3((8.29-l.x)*p.y,5.4-P.y,-4.3-l.z), vec3(0.,0.,8.6), N,V,rough,.06)*step(4.,l.x))*k; }
          ei = mix(ev, ei, ws); vs = mix(vec2(a.a,b.a), vs, ws); ao = mix(1.,ao,ws); }
        ei *= ao;
        #ifdef FLOOR
        ei *= fA;
        #endif
      #else
        vec3 g = vec3((q.x+Ng.x*.35+uHv.x)/(2.*uHv.x), (P.y+Ng.y*.25-uHv.y)/(uHv.z-uHv.y), zt); grid(hV0,hV1,g,vec3(32.,24.,160.),a,b); ei = a.rgb*lobe(N,b.xyz); vs = vec2(a.a,b.a); float lowb = smoothstep(-.15,.8,P.y)*.85+.15; ei *= lowb; const float door = 0.;
      #endif
      #if KIND == 0
      float shade = 1.; // a standing train darkens the pit and what is behind it
      #endif
      for (int k=0;k<2;k++) { float lx = k==0? uHl.x : uHl.y; if (lx>900.) continue; vec2 L = vec2(lx+.5*(vDir.z+vDir.w), uHl.z); float o = k==0? vs.x : vs.y;
        for (int j=0;j<MAXTR;j++) { if (uTr[j].w<.5) continue; float ins = smoothstep(uTr[j].x-1.2,uTr[j].x+1.,P.z)*(1.-smoothstep(uTr[j].y-1.,uTr[j].y+1.2,P.z)); if (ins<=0.) continue; float uc = trU(j,P.z);
          #if KIND == 1
          if (abs(uc-uCarL.x)<.6) { o *= mix(1., smoothstep(-.1,.75,P.y)*.85+.15, ins); continue; }
          #endif
          float bo = mix(1., .05+.95*boxOcc(P.xy, L, vec2(uc-1.18,.35), vec2(uc+1.18,3.45), .7), ins); o *= bo;
          #if KIND == 0
          shade = min(shade, .35+.65*bo);
          #endif
        }
        #ifdef FLOOR
        o *= 1.-folkHide(P, L);
        #endif
        if (o < .003) continue; E += uHc*lineE(P,N,L,uHall.x-uHall.y+1.,uHall.x+uHall.y-1.)*o; S += uHc*LINES(P,N,V,L,uHall.x-uHall.y+1.,uHall.x+uHall.y-1.,rough,.08)*o*TUBES(P,R,L); }
      #if KIND == 0
      ei *= shade; ao *= shade;
      #endif
      E = E*inH + ei*inH; if (door < .5) { vec3 hr = hallRefl(q, R, RENV);
        #if KIND == 0 && defined(PANO)
        if (PANQ && rough < .55 && abs(R.x) > .03) for (int j=0;j<MAXTR;j++) { if (uTr[j].w<.5) continue; float uc = trU(j,P.z), sg = P.x>uc?1.:-1., t = (uc+sg*1.2-P.x)/R.x; if (abs(P.x-uc)<1.3||t<=0.) continue; vec3 h = P+R*t; float bl = .02+t*rough*rough*1.6, in1 = smoothstep(uTr[j].x-bl,uTr[j].x+bl,h.z)*(1.-smoothstep(uTr[j].y-bl,uTr[j].y+bl,h.z))*smoothstep(.12-bl,.22+bl,h.y)*(1.-smoothstep(3.30-bl,3.42+bl,h.y)); if (in1<.01) continue;
          vec3 lw = textureLod(hR, vec2(P.x>uc?.75:.25, clamp((h.z-uHall.x)/(2.*uHall.y)+.5,.02,.98)), 4.).rgb, bc = mix(vec3(.10),mix(vec3(.05,.42,.30),vec3(.80,.80,.78),smoothstep(1.46-bl,1.50+bl,h.y)),smoothstep(.72-bl,.78+bl,h.y)); bc = mix(bc,vec3(.42),smoothstep(2.97-bl,3.01+bl,h.y)); float bz = bl*.4, wz = abs(mod(h.z-uTr[j].x,uTrC[j].w)/uTrC[j].w-.5), fl = clamp(bl*1.6,0.,1.), wm = smoothstep(1.94-bl,1.96+bl,h.y)*(1.-smoothstep(2.65-bl,2.67+bl,h.y))*mix(1.-smoothstep(.362-bz,.370+bz,wz),.72,fl), wf = smoothstep(1.89-bl,1.91+bl,h.y)*(1.-smoothstep(2.70-bl,2.72+bl,h.y))*mix(1.-smoothstep(.384-bz,.392+bz,wz),.76,fl); vec3 tb = mix(bc*lw*1.25,vec3(.012),wf); hr = mix(hr, mix(tb, lw*mix(.20,1.05,smoothstep(2.0-bl,2.52+bl,h.y)), wm), in1); }
        #endif
        #ifdef FLOOR
        if (fr.a > .003) hr = mix(hr, fr.rgb*textureLod(hR, vec2(.75, clamp(zt,.02,.98)), 5.).rgb*1.15, fr.a);
        #endif
        env += hr*ao*inH; } stW = inH; }
  }
  #endif
  if (inH < 1.) { float nh = 1.-inH;
  for (int i=0;i<MAXST;i++) { if (i>=uStN) break;
    vec4 st = uSt[i]; float outside = max(max(st.x-P.z, P.z-st.y),0.); if (outside > 70.) continue;
    vec3 lc = uStC[i].rgb; vec4 sl = uStL[i], pl = uStP[i]; float air = step(.5,sl.w), sp0 = 1./(1.+outside*outside*.05), spill = mix(sp0,1.,air);
    float eo = smoothstep(0.,7.,outside), w = spill*mix(1.,mix(.6,1.,air),eo)*nh; stW = max(stW, sp0*sp0); lc *= vec3(1.03,1.,.90);
    for (int k=0;k<2;k++) { float lu = k==0? sl.x : sl.y; if (lu>900.) continue; vec2 L = vec2(lu-uo, sl.z); float o = 1.;
      #if KIND == 0
        // platforms shade the track bed, trains shade whatever is behind them
        if (P.y < pl.z-.03) { o *= boxOcc(P.xy, L, vec2(pl.x,-3.), vec2(pl.x+9.,pl.z-.02), .5); if (pl.y>-900.) o *= boxOcc(P.xy, L, vec2(pl.y-9.,-3.), vec2(pl.y,pl.z-.02), .5); }
      #endif
      #if KIND != 2
      for (int j=0;j<MAXTR;j++) { if (uTr[j].w<.5) continue; float ins = smoothstep(uTr[j].x-1.2,uTr[j].x+1.,P.z)*(1.-smoothstep(uTr[j].y-1.,uTr[j].y+1.2,P.z)); if (ins<=0.) continue; float uc = trU(j,P.z);
        #if KIND == 1
          if (abs(uc-uCarL.x)<.6) { o *= mix(1., smoothstep(-.1,.75,P.y)*.85+.15, ins); continue; }
        #endif
        o *= mix(1., .06+.94*boxOcc(P.xy, L, vec2(uc-1.18,.35), vec2(uc+1.18,3.45), .7), ins); }
      #else
        vec3 q = vec3(L, clamp(P.z, st.x, st.y)); o *= winMask(P, q)*.9;
      #endif
      if (o < .003) continue;
      #ifdef FLOOR
      o *= 1.-folkHide(P, L);
      #endif
      float z0 = st.x+1., z1 = st.y-1., wo = w;
      #if KIND == 1
      if (air < .5 && outside > 0.) { float bo = step(abs(sl.x)+abs(sl.y),900.), dx = L.x-P.x, lm = (dx>0.?1.:-1.)*(mix(uCarL.x,.5*(sl.x+sl.y),bo)-P.x)+mix(1.70,2.85,bo), t = outside*max(0.,abs(dx)/max(lm,.22)-1.); if (P.z>st.y) z1 -= t; else z0 += t; if (z1<=z0) continue; wo = nh; } // through the mouth only the far part of the tubes is seen
      #endif
      E += lc*lineE(P,N,L,z0,z1)*o*wo; S += lc*LINES(P,N,V,L,z0,z1,rough,.09)*o*wo; }
    #if KIND != 2
    vec3 A = uStA[i].rgb*vec3(1.05,1.,.86); float wA = mix(sp0*sp0*mix(1.,.5,eo), mix(1.,.25+1.6*max(0.,P.z<st.x?N.z:-N.z),step(.01,outside))/(1.+outside*outside*.02), air)*nh; float deep = P.y<pl.z? mix(.35,1.,clamp(P.y/pl.z,0.,1.)) : 1.;
    amb += A*wA*(.62+.38*N.y*.5+.19)*deep;
    float up = smoothstep(-.35,.25,R.y); vec3 er = mix(A*.35, A*1.15, up); float ends = smoothstep(.55,.97,abs(R.z)); er = mix(er, A*.45, ends*(1.-rough)); env += er*wA;
    #else
    amb += uStA[i].rgb*.12*w;
    #endif
  }
  #if KIND != 2
  if (indoor > .01) { // tunnel tubes, alternating walls
    float sp = uLampSp, k0 = floor(P.z/sp), ct = .5*(vDir.z+vDir.w), th = atan(P.x-ct,2.4-P.y)/6.2831853+.5, kd = smoothstep(2.7,3.3,.5*(vDir.w-vDir.z)); vec3 bnc = vec3(0.);
    for (int j=-3;j<=3;j++) { float k = k0+float(j), ls = (k+.5)*sp+(h11(k+51.)-.5)*8.0; if (inSt(ls)>.5) continue; float r = h11(k+3.); if (r<.19) continue; bool rs = mod(k,2.)<.5; float sd = rs? vDir.w-.14 : vDir.z+.14; vec3 lc = uLampC*mix(vec3(1.),vec3(.78,.98,1.22),step(.8,r))*(.42+1.35*r*r)*2.6*indoor*nh;
      vec2 kk = textureLod(uKer, vec2(rs?th:1.-th,(P.z-ls)/66.+.5), 0.).rg; bnc += lc*mix(kk.r,kk.g,kd); float ds = abs(P.z-ls), at = 1.-smoothstep(sp*1.4,sp*2.,ds); if (at<=0.) continue;
      float o = at; for (int q=0;q<MAXTR;q++) { if (uTr[q].w<.5) continue; float uc = trU(q,P.z);
        #if KIND == 1
        if (abs(uc-uCarL.x)<.6) continue;
        #endif
        if (ls>uTr[q].x && ls<uTr[q].y && P.z>uTr[q].x && P.z<uTr[q].y) o *= .04+.96*boxOcc(P.xy, vec2(sd,2.75), vec2(uc-1.18,.35), vec2(uc+1.18,3.45), .5); }
      vec2 L = vec2(sd,2.75); o*=1.-.88*step(h11(k+91.),.52)*smoothstep(-.03,.24,P.y-2.75-.25*(abs(P.x-sd)-.14)); E += lc*lineE(P,N,L,ls-.6,ls+.6)*o*1.9; S += lc*LINES(P,N,V,L,ls-.6,ls+.6,rough,.03)*o*LAMPK; }
    #ifdef RAIL
    if (N.y>.6) { float tz=clamp(R.z/max(R.y,.010)*(2.75-P.y),-170.,170.), kq=floor((P.z+tz)/sp); // low over the rail the lamps far ahead shine in its polished head
      for (int j=-2;j<=2;j++) { float k=kq+float(j), ls=(k+.5)*sp+(h11(k+51.)-.5)*8.0, aw=smoothstep(sp*1.4,sp*2.,abs(P.z-ls)), r=h11(k+3.); if (aw<=0.||r<.19||inSt(ls)>.5) continue; S += uLampC*(.42+1.35*r*r)*2.6*indoor*nh*aw*railS(P,N,V,vec2(mod(k,2.)<.5?vDir.w-.14:vDir.z+.14,2.75),ls-.6,ls+.6,rough,.03)*LAMPK*(1.+2.6*smoothstep(.20,.045,NV)); } }
    #endif
    for (int q=0;q<MAXTR;q++) { if (uTr[q].w<.5) continue; float ins = smoothstep(uTr[q].x-2.,uTr[q].x+2.,P.z)*(1.-smoothstep(uTr[q].y-2.,uTr[q].y+2.,P.z)); bnc *= 1.-.55*ins; }
    #if KIND == 1
    bnc *= .4+.6*smoothstep(-.1,.9,P.y);
    #endif
    E += bnc; env += bnc*.10; amb += uAmbT*indoor*(1.-stW)*nh;
  }
  #ifndef DARK
  if (vOut > .5 && uNight > .01) { // street lamps below and beside the line
    vec3 sl = vec3(1.,.77,.50)*uNight, wp = cameraPosition+(vec4(-vViewPosition,0.)*viewMatrix).xyz; amb += sl*.034*(.75-.25*N.y); env += sl*.014; float al = max(rough*rough,.02), a2 = al*al, k = al*.5, e = 0., hs = 0.;
    for (int i=0;i<24;i++) { if (uLp[i].w<=0.) continue; vec3 L = uLp[i].xyz-wp; float d2 = dot(L,L); if (d2>4900.) continue; L *= inversesqrt(d2); float NL = dot(nW,L); if (NL<=0.) continue; float I = uLp[i].w*mix(.05,1.,smoothstep(-.05,.55,L.y))*NL/(d2+3.); e += I; vec3 H = normalize(L+vW); float NH = max(dot(nW,H),0.), q = NH*NH*(a2-1.)+1., Dg = a2/(3.1416*q*q);
        #ifdef RAIL
        { float hx = dot(H,fw)/.075, hy = dot(H,rt)/.62; q = hx*hx+hy*hy+NH*NH; Dg = mix(Dg, 1./(3.1416*.075*.62*q*q), step(.8,nW.y)); }
        #endif
        hs += I*min(Dg,300.)*.25/((NL*(1.-k)+k)*(NV*(1.-k)+k)); }
    E += sl*e; S += sl*min(hs*1.3,24.); }
  #endif
  #endif
  }
  #if KIND != 2
  // light falling out of passing carriages
  for (int j=0;j<MAXTR;j++) { if (uTr[j].w<.5) continue; float past = max(uTr[j].x-P.z,P.z-uTr[j].y); if (past>26.) continue; float uc = trU(j,P.z);
    #if KIND == 1
    if (abs(uc-uCarL.x)<.6) continue;
    #endif
    float sg = sign(P.x-uc); vec2 L = vec2(uc+sg*1.22, 2.45); float below = smoothstep(.0,1.3,P.y+abs(P.x-uc)*.55-.4); float pat = .55+.45*smoothstep(-.35,.35,cos((P.z-uTr[j].x)*6.2832/uTrC[j].w)); float near = exp(-max(0.,abs(P.x-L.x)-.2)*.5); pat = mix(1.,pat,near); float ce = sg*(P.x-L.x); if (ce<=0.) continue; ce /= max(length(P.xy-L),.05);
    E += uTrC[j].rgb*lineE(P,N,L,uTr[j].x,uTr[j].y)*below*pat*min(ce*1.4,1.15)*smoothstep(26.,12.,past)*(1.+.9*(1.-stW)*(1.-vOut)); }
  { vec3 h = headE(-vViewPosition, geometryNormal); E += h*.55; }
  #ifndef GLASS
  S += headS(-vViewPosition, geometryNormal, geometryViewDir, rough, (viewMatrix*vec4(fw,0.)).xyz)*.37
  #ifndef RAIL
   *(1.-.93*metalnessFactor*smoothstep(.24,.42,rough))
  #else
   *2.4
  #endif
  ;
  #endif
  #ifndef DARK
  if (vOut < .99) for (int i=0;i<2;i++) { vec2 m = i==0? uMth.xy : uMth.zw; if (m.y == 0.) continue; float d = (P.z-m.x)*m.y; if (d < 0. || d > 110.) continue; // daylight falling in through the mouth of the tunnel
    float hw = .5*(vDir.w-vDir.z)+.1, r2 = hw*2., b = 1.-vOut; for (int j=0;j<MAXTR;j++) { if (uTr[j].w<.5) continue; float a0 = (uTr[j].x-m.x)*m.y, a1 = (uTr[j].y-m.x)*m.y; if (max(a0,a1)>0. && min(a0,a1)<d-2.) b *= hw>3.? .55 : .18; }
    float sd = .5*(1.-d/sqrt(d*d+r2)), fr = max(0.,-N.z*m.y)*r2/(d*d+r2); E += uSky*mix(vec3(.26,.25,.23),vec3(.80),smoothstep(-.6,.7,N.y))*2.26*(sd*(1.-N.z*N.z)*1.4+fr*.75)*b/1.9;
    float zr = -R.z*m.y; if (zr > .02) { float t = d/zr, bl = .15+rough*t*.5; vec2 h = vec2(P.x-.5*(vDir.z+vDir.w),P.y)+R.xy*t; env += uSky*mix(.20,.66,smoothstep(-.02,.20,R.y))*(1.-smoothstep(hw-bl,hw+bl,abs(h.x)))*smoothstep(-.4-bl,-.4+bl,h.y)*(1.-smoothstep(4.5-bl,4.5+bl,h.y))*b/1.9; } }
  #endif
  #ifdef FLOOR
  gSk *= vec2(fA, 1.-.9*fr.a);
  #endif
  #endif
  #if KIND == 2
  { // carriage lighting: two lamp strips, their shadows and bounced light come from the volume
    gLm = mix(1.,mix(.30,.62,uCarD.z),vOut*(1.-uNight)); float q=uIv.z; vec3 ic=uIntC.rgb*gLm, bp=vec3(P.x*q,P.y,(uCarP.x-P.z)*q), bn=vec3(N.x*q,N.y,-N.z*q), bv=vec3(V.x*q,V.y,-V.z*q), br=vec3(R.x*q,R.y,-R.z*q); vec2 L1=uIl.zw, L2=vec2(-uIl.z,uIl.w); float cab=step(bp.z,uIl.x-.1);
    if (uIv.w>.5) { vec4 a,b; inVol(bp+bn*vec3(.05,.05,.07),a,b); E += ic*(lineE(bp,bn,L1,uIl.x,uIl.y)*a.a+lineE(bp,bn,L2,uIl.x,uIl.y)*b.a)+a.rgb*lobe(bn,b.xyz);
      S += ic*(lineS(bp,bn,bv,L1,uIl.x,uIl.y,rough,.07)*a.a+lineS(bp,bn,bv,L2,uIl.x,uIl.y,rough,.07)*b.a); vec3 avg=a.rgb*.3183*lobe(br,b.xyz); float k=(1.-smoothstep(.25,.6,rough))*(1.-cab); if(k>.01){ vec3 wo=uSky*.5*vOut; for(int i=0;i<MAXST;i++){ if(i>=uStN) break; float ou=max(max(uSt[i].x-P.z,P.z-uSt[i].y),0.); wo+=uStA[i].rgb*.42/(1.+ou*ou*.06); } env+=mix(avg,carRefl(bp,br,ic,wo),k); } else env+=avg; }
    else { amb += ic*.62*(1.-cab); env += ic*.4*(1.-cab); }
    // tunnel lamps sweeping through the windows and the windscreen
    if (indoor>.01) { float sp=uLampSp,k0=floor(P.z/sp); for(int j=-1;j<=3;j++){ float k=k0+(j<2?float(j):float(j)*q), ls=(k+.5)*sp+(h11(k+51.)-.5)*8.0; if(inSt(ls)>.5) continue; if(j>1&&cab<.5) break; float r=h11(k+3.); if(r<.19) continue; float sd=mod(k,2.)<.5? vDir.w-.14:vDir.z+.14; vec3 Lp=vec3(sd-uo,2.75,ls), Lv=Lp-P; float d2=dot(Lv,Lv); float o=winMask(P,Lp); if(cab>.5) o=max(o,screenMask(bp,vec3(Lp.x*q,Lp.y,(uCarP.x-ls)*q))); float lb=.42+1.35*r*r; E+=uLampC*lb*max(0.,dot(N,Lv)/sqrt(d2))/d2*o*3.4*indoor; if(cab>.5&&o>.02) S+=uLampC*lb*2.2*o*indoor*segS(Lv-vec3(0.,0.,.6),vec3(0.,0.,1.2),N,V,max(rough,.12),.04); } }
    if (cab>.5) { float f=.66-.32*bn.z; for(int i=0;i<MAXST;i++){ if(i>=uStN) break; float outside=max(max(uSt[i].x-P.z,P.z-uSt[i].y),0.); vec3 l=uStA[i].rgb*(outside<=0.?1.:1./(1.+outside*outside*.02)); float fw2=smoothstep(uIl.x+.2,-uIv.y-.4,bp.z); amb+=l*f*(.55+.75*fw2); env+=l*.4*f; } vec3 g=uAmbT*15.*f; vec3 dg=vec3(-.05,1.98,-uIv.y-.02)-bp; float rg=length(dg); amb+=g+vec3(.034,.037,.036)*(.35+.65*max(0.,dot(bn,dg)/max(rg,.05)))/(1.+rg*rg*5.)*smoothstep(2.2,.6,rg); env+=g*.4; }
    // daylight: each row of windows is a band of sky, house fronts and street, seen from this point
    if (vOut>.01) { float op=clamp(2.*uWin.y/uWin.x+.12,0.,.85)*.8, z=P.z-uCarP.x; vec3 wl=vec3(0.); for(int i=0;i<2;i++){ float sx=i==0?1.:-1.; vec2 a=vec2(sx*1.18-P.x,uWin.z-P.y), b=vec2(sx*1.18-P.x,uWin.w-P.y); float la=length(a), lb=length(b); vec2 ua=a/max(la,.02), ub=b/max(lb,.02), F=sx*vec2(ub.y-ua.y,ua.x-ub.x); float up=normalize(ua+ub+1e-4).y, e=1.5708*max(0.,dot(N.xy,F))+.5*abs(N.z)*length(ub-ua), pat=mix(1.,.35+1.3*smoothstep(-.1,.7,cos(z*6.2832/uWin.x)),exp(-min(la,lb)*1.3));
      wl+=uSky*mix(mix(.14,.40,smoothstep(-.25,.05,up)),.95,smoothstep(.05,.55,up))*e*pat; } E+=wl*op*vOut*(1.-.60*uCarD.z)*mix(.45,1.,smoothstep(1.0,1.6,P.y))*(1.+.9*step(.3,uCls))/1.9; }
  }
  #endif
  vec3 dif = material.diffuseColor*RECIPROCAL_PI; vec3 F = EnvironmentBRDF(N, V, material.specularColor, material.specularF90, rough);
  E *= mix(1.,gCav,.35); S *= mix(1.,gCav,.7)*gSp*gLs; env *= gCav*gSp; amb *= gCav;
  #ifdef FLOOR
  amb *= fA; env *= mix(1.-.85*fr.a, 1., inH);
  #endif
  reflectedLight.directDiffuse += E*dif*1.9; reflectedLight.directSpecular += S*(material.specularColor + (vec3(material.specularF90)-material.specularColor)*pow(1.-NV,5.)*.6*(1.-.86*rough))*1.5;
  reflectedLight.indirectDiffuse += amb*dif*PI; reflectedLight.indirectSpecular += env*1.9*F*mix(1.,.8,rough);
}
`;
// the city above ground brings its own street lamps; here only the train's headlamps are added
const FLOUT = `
#include <lights_fragment_begin>
{ vec3 h = headE(-vViewPosition, geometryNormal); reflectedLight.directDiffuse += h*.3327*material.diffuseColor; }
`;
// look down between the stones: follow the view ray through the height stored with the normals
const RELIEF = `{ float dist = eyeD; if (dist < 16.) { vec3 vW = inverseTransformDirection(normalize(vViewPosition), viewMatrix), V = vec3(dot(vW,vec3(-vDir.y,0.,vDir.x)), vW.y, dot(vW,vec3(vDir.x,0.,vDir.y))); float hr = HR*(1.-smoothstep(9.,16.,dist)), lod = max(0.,log2(max(length(dFdx(vMapUv)),length(dFdy(vMapUv)))*SIZE)-.5); const int N = 18; vec2 d = -V.xz*vec2(dFdx(vMapUv.x)*dFdx(vT.x)+dFdy(vMapUv.x)*dFdy(vT.x)<0.?-1.:1.,1.)/max(V.y,.14)*hr*REP/float(N), u = vMapUv; float y = 1., a = textureLod(normalMap,u,lod).a, pa = a, py = y; for (int i=0;i<N;i++) { if (a >= y) break; pa = a; py = y; y -= 1./float(N); u += d; a = textureLod(normalMap,u,lod).a; } float k = clamp((a-y)/max((a-y)+(py-pa),1e-4),0.,1.); gUv = u-d*k; } }\n`;
const BUMP = '{ vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition); float hx=dFdx(gH), hy=dFdy(gH); vec3 r1=cross(sy,normal), r2=cross(normal,sx); float dt=dot(sx,r1); normal=normalize(abs(dt)*normal-sign(dt)*(hx*r1+hy*r2)); }';
// what feet leave on a floor: gum, black and grey, and the short dark arcs of rubber heels. POS = place on the floor in metres
export const SPOTS = `{ vec2 p=POS; float px=fwidth(p.y)+.0008; vec2 wq=(texture2D(uNz,p*7.).rg-.5)*.010; float dn=smoothstep(.52,.70,texture2D(uNz,p*.047+.17).r*.72+texture2D(uNz,p*.21).g*.28), hg=.35+.9*texture2D(uNz,p*11.).r; for(int i=0;i<3;i++){ float z=i==0?3.1:i==1?5.7:9.1; vec2 g=p*z+float(i)*5.1,id=floor(g),f=fract(g),o=.2+.6*vec2(h21(id+3.3),h21(id+7.9)); float h=h21(id+11.),rr=.006+.013*h21(id+5.5),d=length((f-o)/z*vec2(1.,.70+.5*h21(id+1.7))+wq); diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.030,.028,.026),vec3(.20,.19,.175),step(.74,h21(id+9.9))),smoothstep(rr+px*.5,rr*.55,d)*step(h,.02+.62*dn)*min(1.,rr/px)*(.45+.45*h21(id+2.2))); }
  for(int i=0;i<2;i++){ vec2 s=i==0?vec2(2.3,1.3):vec2(3.7,2.9), g=p*s+2.7+float(i)*4.3,id=floor(g); float h=h21(id+4.),a=(h21(id+6.)-.5)*1.7+1.57,w=.0015+.0045*h21(id+2.),l=.03+.08*h21(id+5.); vec2 e=(fract(g)-.5)/s; e=vec2(e.x*cos(a)+e.y*sin(a),e.y*cos(a)-e.x*sin(a)); e.y+=e.x*e.x*(h21(id+8.)-.5)*4.; diffuseColor.rgb*=1.-.50*step(h,.34)*smoothstep(w+px,w*.3,abs(e.y))*smoothstep(l,l*.4,abs(e.x))*min(1.,w*2./px)*hg; } }`;
// the picture is stored compressed (c/(1+c)): averaging the samples of an edge then gives steps the eye takes for a straight line. gfx.js undoes it
const SQUEEZE = '{ vec3 pq = max(gl_FragColor.rgb,vec3(0.)); gl_FragColor.rgb = pq/(1.+uCmp*max(pq.r,max(pq.g,pq.b))); }';
// Materials that differ only in their surface share one program, a "family": translating the lighting costs the driver seconds for every program, one more surface next to nothing.
// The program holds the surfaces of all members and uSf picks one. uSx: relief from gH, sharp mirror image of the hall, distance of the light volume (0 = close to the wall), a measure of its own.
// All members have to be there before the first of them is drawn
// Far from any stretch in the open the programs do without everything that only daylight needs: sun and shadows, sky, street lamps, the mouths of tunnels. That is more than half of the
// driver's work. daylight(true) has to come before such a place is in sight; three keeps both versions of a program, dawn() lets the queue in tex.js make the bright ones in advance
const lit = new Set(), late = new Set(), held = new Set(), turn = (m, on) => { if (on === !('DARK' in m.defines)) return; if (on) delete m.defines.DARK; else m.defines.DARK = 1; m.needsUpdate = true; }; let day = true;
// daylight(true, ok): only the materials ok() says yes to change over, the others with the next call; it answers how many are left
export const isDay = () => day, daylight = (on, ok) => { if (on !== day) { day = on; late.clear(); for (const m of lit) late.add(m); } for (const m of late) if (!ok || ok(m)) { late.delete(m); turn(m, on); } return late.size; }, dawn = (m, on) => { if (on ? lit.has(m) && 'DARK' in m.defines : held.delete(m)) { if (on) held.add(m); turn(m, on); } };
const FAMS = { tile: { PANO: 1 }, floor: { PANO: 1, FLOOR: 1 }, raw: {}, part: { PANO: 1 }, open: { PANO: 1 }, sign: { PANO: 1 }, lit: { PANO: 1 }, pane: { GLASS: 1 }, outside: {}, lining: {}, inside: {} }, fams = {};
export function patch(mat, kind = KIND.WORLD, opt = {}) {
  const fam = opt.fam && (fams[opt.fam] ??= []), D = opt.defines || {}; let me = 0; if (fam) { me = fam.findIndex(o => o.key === opt.key && o.surf === opt.surf); if (me < 0) me = fam.push(opt) - 1; }
  // the text k of this material, or those of the whole family, each under the numbers of its members
  const each = (k, w = t => t) => { if (!fam) return opt[k] ? w(opt[k]) : ''; const by = new Map(); fam.forEach((o, i) => o[k] && by.set(o[k], [...(by.get(o[k]) || []), i])); return [...by].map(([t, L]) => `\n${L.length < fam.length ? 'if (' + L.map(i => 'uSf == ' + i).join(' || ') + ') ' : ''}{\n${w(t)}\n}\n`).join(''); }, some = k => fam ? fam.some(o => o[k]) : !!opt[k], uni = k => fam ? [...new Set(fam.map(o => o[k] || ''))].join('') : opt[k] || '';
  const grime = new THREE.Vector4(...(opt.grime || [0, 0, 0, 0])), baked = !!opt.baked, extra = opt.uniforms || {}, V = () => ({ value: new THREE.Vector4() });
  if (opt.defines?.GLASS) { mat.blendSrcAlpha = THREE.ZeroFactor; mat.blendDstAlpha = THREE.OneFactor; } mat.userData.kind = kind; mat.defines = { ...(mat.defines || {}), KIND: kind, ...(baked ? { BAKED: 1 } : {}), ...(opt.outd ? { OUTD: 1 } : {}), ...(fam ? { FAM: 1, ...FAMS[opt.fam] } : D) };
  if (!opt.outd) { lit.add(mat); mat.addEventListener('dispose', () => (lit.delete(mat), late.delete(mat))); if (!day) mat.defines.DARK = 1; }
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U, { uGrime: { value: grime } }, extra); if (fam) Object.assign(sh.uniforms, { uSf: { value: me }, uSx: { value: new THREE.Vector4(opt.bump ? 1 : 0, kind || D.PANO || D.GLASS ? 1 : 0, +(D.VOFF || 0), opt.w || 0) } });
    if (kind !== 0) Object.assign(sh.uniforms, { uCarInv: { value: new THREE.Matrix4() }, uCarP: V(), uCarD: V(), uCarL: V(), uWin: { value: new THREE.Vector4(2.5, .6, 1.9, 2.8) }, uIntC: V(), uCls: { value: 1 } }); if (kind === 2) Object.assign(sh.uniforms, { iV0: { value: null }, iV1: { value: null }, uIv: { value: new THREE.Vector4(1.1, 7.5, 1, 0) }, uIl: { value: new THREE.Vector4(-7, 7, .6, 3.085) }, uIw: { value: new THREE.Vector3() }, uIu: { value: new THREE.Vector3() }, uIc: { value: new THREE.Vector3() } });
    if (kind !== 2) Object.assign(sh.uniforms, { hE: { value: null }, hD: { value: null }, hV0: { value: null }, hV1: { value: null }, hR: { value: null }, hP: { value: null }, uHall: V(), uHl: V(), uHv: V(), uHc: { value: new THREE.Vector3() } }); if (kind === 0) Object.assign(sh.uniforms, { hVis: { value: null }, uPs: { value: v4(2) } });
    mat.userData.sh = { uniforms: sh.uniforms };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VPARS + uni('vpars')).replace('#include <project_vertex>', uni('vpre') + VMAIN + uni('vmain'));
    let f = sh.fragmentShader.replace('void main() {', 'void main() {' + (kind === 1 ? '\n#ifndef DARK\n vOut = outF(vT.z, vOu);\n#endif\n' : '')).replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + FPARS + uni('fpars'));
    if (baked) f = f.replace('#include <map_fragment>', 'gUv = vMapUv;\n' + each('warp') + each('relief', r => RELIEF.replace(/HR/g, r[0].toFixed(3)).replace(/REP/g, r[1].toFixed(4)).replace(/SIZE/g, r[2].toFixed(1))) + 'vec4 sampledDiffuseColor = texture2D(map, gUv); sampledDiffuseColor.rgb *= sampledDiffuseColor.rgb; diffuseColor *= sampledDiffuseColor;')
      .replace('#include <roughnessmap_fragment>', THREE.ShaderChunk.roughnessmap_fragment.replace('vRoughnessMapUv', 'gUv') + '\n gCav = texelRoughness.r; diffuseColor.rgb *= mix(1., gCav, .55);');
    if (some('warp')) f = f.replace('texture2D(map, gUv)', 'textureGrad(map, gUv, dFdx(vMapUv)*.71, dFdy(vMapUv)*.71)').replace(/texture2D\( roughnessMap, gUv \)/, 'textureGrad(roughnessMap, gUv, dFdx(vMapUv)*.71, dFdy(vMapUv)*.71)');
    if (kind === 0 && !opt.outd) f = f.replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
      { vec3 gn = inverseTransformDirection(normalize(vNormal), viewMatrix); float gA = uGrime.x;
        #ifdef BAKED
        if (gA > 0.) { vec2 q = vec2(vT.x*.9+vT.y*1.3, vT.z); vec4 z1 = texture2D(uNz,q*vec2(.034,.022)), z2 = texture2D(uNz,q*vec2(.17,.12)+.7); float wl = 1.-smoothstep(.5,.9,abs(gn.y)), n1 = z1.r, n2 = z2.g; float st = vn(vec2(vT.z*2.6, vT.y*.22+floor(vT.z*.13)))*vn(vec2(vT.z*7.,vT.y*.5)); float g = clamp(n1*1.5-.35+n2*.35,0.,1.)*gA + st*uGrime.y*smoothstep(-.2,2.4,vT.y)*.9*wl + (1.-gCav)*gA*.8; g = clamp(g,0.,.93);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*mix(vec3(.17,.16,.15),vec3(.3,.2,.11),uGrime.z*n2), g); roughnessFactor = clamp(roughnessFactor + (g*.28)*(1.-uGrime.w) - uGrime.w*smoothstep(.5,.75,n1)*.55 + (z2.r-.5)*.06, .05, 1.); }
        #else
        // plain painted and metal parts: dust on top, smears, uneven sheen
        { vec2 q = abs(gn.y)>.6 ? vT.xz : vec2(vT.z+vT.x*.7,vT.y); vec4 n = texture2D(uNz,q*1.1), m = texture2D(uNz,q*.21+.3); float du = smoothstep(.75,.97,gn.y)*(.2+.7*n.r); diffuseColor.rgb = mix(diffuseColor.rgb*(.90+.20*m.r), vec3(.12,.11,.097), du*.6); metalnessFactor *= 1.-du*.7; float rk = smoothstep(.12,.42,roughnessFactor); roughnessFactor = clamp(roughnessFactor*(1.+(n.g-.5)*.10*(1.-rk))+((n.g-.5)*.12+(m.g-.45)*.10)*rk*gSm+du*.4, .04, 1.); }
        #endif
      }`);
    if (some('surf')) f = f.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + each('surf') + each('also'));
    if (baked) f = f.replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness*texelRoughness.b;'); // the same picture holds shade, roughness and metal
    f = f.replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('vNormalMapUv', baked ? 'gUv' : 'vNormalMapUv').replace('mapN.xy *= normalScale;', 'float nLen = clamp(length(mapN),.3,1.); nVar = max(0.,(1.-nLen)/nLen-.012); mapN.xy *= normalScale/(1.+pow(eyeD*.05,2.));').replace(/^/, 'float nVar = 0.;\n') + `\n ${some('bump') ? (fam ? 'if (uSx.x > .5) ' : '') + BUMP : ''} ${each('tilt')} { vec3 ndx=dFdx(normal), ndy=dFdy(normal); float nv=min(.4,.6*(dot(ndx,ndx)+dot(ndy,ndy))+nVar*.7); roughnessFactor = sqrt(sqrt(clamp(pow(roughnessFactor,4.)+nv,0.,1.))); }`);
    if (some('warp')) f = f.replace(/texture2D\( normalMap, gUv \)/, 'textureGrad(normalMap, gUv, dFdx(vMapUv)*.71, dFdy(vMapUv)*.71)');
    if (some('norm')) f = f.replace('#include <lights_physical_fragment>', each('norm') + '\n#include <lights_physical_fragment>');
    f = f.replace('#include <lights_fragment_begin>', opt.outd ? FLOUT : FLIGHT).replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )', '( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct ) && !defined( DARK )').replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= vOut*' + (opt.outd ? 'gSh;' : 'sunAt(vT);')));
    // sky reflections / skylight only reach open-air surfaces
    f = f.replace('#include <lights_fragment_end>', `${each('pre')}
      #if defined(RE_IndirectDiffuse)
        #if KIND == 2
        { float bz=(uCarP.x-vT.z)*uIv.z, cb=step(bz,uIl.x-.1); gSk = vec2(mix(.05,mix(.09,.34,smoothstep(uIl.x,-uIv.y-.3,bz)),cb), mix(.12,.22,cb))*(1.-uCarD.z); }
        #endif
        irradiance *= vOut*gSk.x; iblIrradiance *= vOut*gSk.x;
      #endif
      #if defined(RE_IndirectSpecular)
        radiance *= vOut*gSk.y;
      #endif
      #include <lights_fragment_end>`);
    f = f.replace('#include <opaque_fragment>', `${each('post')}
      { float hz = 1.-exp(-length(vViewPosition)*uHaze.w*(1.-vOut)*(KIND == 2 ? .2 : 1.)); outgoingLight = mix(outgoingLight, uHaze.rgb, hz); float ha = (1.-exp(-max(0.,length(vViewPosition)-mix(20.,60.,uNight))*mix(.00030,.00034,uNight)))*step(.5,vOut); outgoingLight = mix(outgoingLight, uSky*mix(.80,1.,uNight), ha); }
      #include <opaque_fragment>
      #if KIND != 0 && !defined(GLASS) && !defined(DECAL)
      gl_FragColor.a = uCls;
      #ifdef LIVE
      gl_FragColor.a += .01; // needles and displays: no long memory
      #endif
      #endif
      #ifdef MOVER
      gl_FragColor.a = gAl;
      #endif
      #if KIND == 0 && !defined(GLASS) && !defined(OUTD) && !defined(STONES)
      if (uPan.x > .5) { vec3 pc = max(gl_FragColor.rgb,vec3(0.)); gl_FragColor = vec4(sqrt(pc/(1.+pc)),1.); } else
      #endif
      #ifndef GLASS
      ${SQUEEZE}
      #endif`);
    if (mat.defines.GLASS) f = f.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      { vec2 gu = gl_FragCoord.xy/uGp.zw, o = 1./uGp.zw; float vz = vViewPosition.z, iz = 1./vz, ix = dFdx(iz), iy = dFdy(iz); bool hid = vz > gDep(gu)*1.0012+.004; float n = hid ? 0. : 4.; vec4 nb = vec4(0.); gCov = 1.;
        // the pane goes on past this pixel as a plane: seen along the wall its distance changes a lot from one pixel to the next
        for (int i=0;i<4;i++) { vec2 e = vec2(i<2?float(i*2-1):0.,i<2?0.:float(i*2-5)); nb[i] = step(gDep(gu+e*o)*1.0012+.004, 1./max(iz+ix*e.x+iy*e.y,1e-4)); n += 2.*(1.-nb[i]); e = vec2((i&1)*2-1,(i>>1)*2-1); n += 1.-step(gDep(gu+e*o)*1.0012+.004, 1./max(iz+ix*e.x+iy*e.y,1e-4)); }
        float a = uGo > .5 ? texture2D(uGa,gu).a : 1.; if (uGo > .5 && a > .97) gCov = 1.; else if (uGo < .5 || a < .02) { gCov = n/16.; if (gCov < .07) discard; }
        else { bool fr = hid; float mx = max(a,.35), mn = a; for (int i=0;i<4;i++) { vec2 e = vec2(i<2?float(i*2-1):0.,i<2?0.:float(i*2-5)); float b = textureLod(uGa,gu+e*o,0.).a; mx = max(mx,b); mn = min(mn,b); if (b < .5 && nb[i] > .5) fr = true; } if (fr) gCov = mn < .3 ? clamp(a/mx,0.,1.) : hid ? 0. : 1.; if (gCov < .02) discard; } }`).replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor *= gCov;');
    for (const k of ['map_fragment', 'roughnessmap_fragment', 'emissivemap_fragment']) f = f.replace('#include <' + k + '>', THREE.ShaderChunk[k]);
    sh.fragmentShader = '#ifdef DARK\n#undef USE_ENVMAP\n#undef USE_SHADOWMAP\n#endif\n' + f.replace(/texture2D\(\s*(map|normalMap|roughnessMap|emissiveMap),\s*(\w+)\s*\)/g, 'texture2D( $1, $2, -.5 )');
  };
  mat.customProgramCacheKey = () => [kind, baked, fam ? 'family ' + opt.fam + ' ' + fam.length : opt.key || '', JSON.stringify(fam ? {} : D)].join('|');
  return mat;
}
// unlit parts of a train (displays, lamps) also need to say that they move with it
export function tag(mat) { mat.onBeforeCompile = sh => { sh.uniforms.uCls = { value: 1 }; sh.uniforms.uCmp = U.uCmp; mat.userData.sh = { uniforms: sh.uniforms }; sh.fragmentShader = 'uniform float uCls, uCmp;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.a = uCls; ' + SQUEEZE); }; mat.customProgramCacheKey = () => 'tag'; return mat; }
// unlit parts of the world
export function flat(mat) { mat.onBeforeCompile = sh => { sh.uniforms.uCmp = U.uCmp; sh.fragmentShader = 'uniform float uCmp;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n ' + SQUEEZE); }; mat.customProgramCacheKey = () => 'flat'; return mat; }
// hand a hall's light field to a material (null = none); returns true when something changed
export function setHall(u, h) { const id = h ? h.F.pan || h : 0; if (!u.uHall || u.uHall.cur === id) return false; u.uHall.cur = id; if (!h) { u.uHall.value.w = 0; return true; } const F = h.F; u.uHall.value.set(h.s, h.H, h.axis, 1); u.uHl.value.set(h.l[0], h.l[1], h.l[2], F.pan ? 1 : 0); u.hP.value = (F.pan || F.rad).texture; u.uHc.value.set(...h.c); u.uHv.value.set(h.W, h.y0, h.y1, 0); u.hE.value = F.g.textures[0]; u.hD.value = F.g.textures[1]; u.hV0.value = F.v.textures[0]; u.hV1.value = F.v.textures[1]; u.hR.value = F.rad.texture; if (u.hVis) { u.hVis.value = F.vis.texture; for (let i = 0; i < 2; i++) u.uPs.value[i].set(...(h.doors[i] || [0, 0, 0, 0])); } return true; }
// three only refreshes material uniforms when the material changes; forgetting the bound program makes it refresh for this draw
export function bindWorld(mesh, c) { mesh.onBeforeRender = (r, sc, cam, geo, mat) => { const u = mat.userData.sh?.uniforms; if (u && setHall(u, c.hall?.F.ready ? c.hall : null)) r.state.useProgram(null); }; }
// attach per-carriage lighting data to a mesh drawn with a TRAIN/INTERIOR material
export function bindCar(mesh, car) {
  mesh.onBeforeRender = (r, sc, cam, geo, mat) => { const u = mat.userData.sh?.uniforms; if (!u) return; u.uCls.value = car.cls; if (!u.uCarInv) { r.state.useProgram(null); return; } u.uCarInv.value.copy(car.inv); u.uCarP.value.copy(car.P); u.uCarD.value.copy(car.D); u.uCarL.value.copy(car.L); u.uWin.value.copy(car.W); { const C = car.C, k = car.cls > .3 ? see.others : 1; u.uIntC.value.set(C.x * k, C.y * k, C.z * k, C.w); } if (u.iV0) { const v = car.vol, on = v?.F.ready; if (v) { u.uIv.value.set(v.W, v.H, car.q * car.f, on ? 1 : 0); u.uIl.value.set(v.l0, v.l1, car.L.w, v.y); u.uIw.value.set(...v.wall); u.uIu.value.set(...v.wall2); u.uIc.value.set(...v.ceil); if (on) { u.iV0.value = v.F.v.textures[0]; u.iV1.value = v.F.v.textures[1]; } } } setHall(u, car.hall?.F.ready ? car.hall : null); r.state.useProgram(null); };
}
