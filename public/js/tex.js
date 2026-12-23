// Tileable PBR materials made on the GPU at start-up (no image downloads). A recipe returns colour, height in millimetres and
// AO/roughness/metal; normals and crevice shading follow from the true height. The ballast is a heap of real 3D stones seen from above.
import * as THREE from 'three';

const NOISE = /* glsl */`
precision highp float; in vec2 vUv; uniform float uSize;
float h1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h2(vec2 p){ return vec2(h1(p),h1(p+71.7)); }
float vn(vec2 p, vec2 P){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(h1(mod(i,P)),h1(mod(i+vec2(1,0),P)),f.x),mix(h1(mod(i+vec2(0,1),P)),h1(mod(i+vec2(1,1),P)),f.x),f.y); }
float fbm(vec2 uv, float P, int o){ float a=.5,s=0.,n=0.; for(int i=0;i<o;i++){ s+=a*vn(uv*P+float(i)*17.,vec2(P)); n+=a; P*=2.; a*=.5; } return s/n; }
float fb2(vec2 uv, vec2 P, int o){ float a=.5,s=0.,n=0.; for(int i=0;i<o;i++){ s+=a*vn(uv*P+float(i)*17.,P); n+=a; P*=2.; a*=.5; } return s/n; }
vec3 vor(vec2 p, vec2 P){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.; vec2 id=vec2(0); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); vec2 c=mod(i+g,P); vec2 o=g+h2(c)*.86+.07-f; float d=dot(o,o); if(d<a){b=a;a=d;id=c;}else if(d<b)b=d; } return vec3(sqrt(a),sqrt(b),h1(id+3.1)); }
float sat(float x){ return clamp(x,0.,1.); }
`;
const RECIPES = {
  // Paris bevelled white earthenware, 15 x 7.5 cm, laid as running bond (long side along the track = uv.y)
  tile: { m: 1.2, size: 2048, f: `vec2 g=uv*vec2(16.,8.); g.y+=.5*mod(floor(g.x),2.); vec2 id=mod(floor(g),vec2(16.,8.)),q=(fract(g)-.5)*vec2(75.,150.),e=vec2(37.5,75.)-abs(q); float r=h1(id+5.),w=fbm(uv+h2(id),8.,4),wob=fbm(uv,64.,3)-.5; vec2 ee=e-1.2+wob*.7; float mn=min(ee.x,ee.y),ed=mn>2.6?mn:2.6-length(max(2.6-ee,0.)),gl=smoothstep(-.3,.5,ed);
    float x=ed*.34-3.6,b=x-.5*log2(1.+exp2(x*2./.5))*.5+3.6-.11*pow(max(0.,2.6-ed),2.); h=mix(-1.6+wob,b+(fbm(uv,90.,2)-.5)*.016+(w-.5)*.13,gl);
    vec3 gz=mix(vec3(.80,.785,.73),vec3(.765,.765,.745),r)*(.95+.07*h1(id+2.)); float cz=smoothstep(.014,.0,abs(fbm(uv+r,40.,3)-.5))*step(.7,h1(id+9.)); gz*=1.-.09*cz; gz=mix(gz,gz*vec3(.93,.89,.78),smoothstep(5.,0.,ed)*.7*fbm(uv+.6,12.,4));
    c=mix(vec3(.43,.415,.375)*(.6+.8*fbm(uv+.1,20.,4)),gz,gl); arm=vec3(1.,mix(.9,.07+.06*w,gl),0.);` },
  flat: { m: 1.2, size: 1024, f: `vec2 g=uv*8.,id=mod(floor(g),8.),e=75.-abs((fract(g)-.5)*150.); float wob=fbm(uv,64.,3)-.5,ed=min(e.x,e.y)-1.4+wob*.6,gl=smoothstep(-.4,.7,ed),r=h1(id+5.),w=fbm(uv,8.,5); h=mix(-1.2+wob,min(ed*.35,.7)+(w-.5)*.12,gl); vec3 gz=vec3(.80,.795,.77)*(.95+.07*r); c=mix(vec3(.31,.30,.28)*(.6+.8*fbm(uv+.1,20.,4)),gz,gl); arm=vec3(1.,mix(.9,.11+.08*w,gl),0.);` },
  // cement render on old masonry: floated, patched, cracked, damp in places, stones showing where it has come off (uv.y along the track)
  tunnel: { m: 6, size: 2048, f: `float a=fbm(uv,3.,7),b=fbm(uv+.37,9.,6),d=fbm(uv+.7,110.,4),e1=fbm(uv+.21,30.,4),tw=fb2(uv+.03*b,vec2(22.,90.),3); h=(a-.5)*15.+(b-.5)*5.+(e1-.5)*1.6+(tw-.5)*1.2+(d-.5)*1.3;
    c=mix(vec3(.170,.160,.145),vec3(.285,.270,.245),smoothstep(.25,.75,b*.55+e1*.45))*(.78+.44*d)*(.90+.20*tw);
    vec2 g=uv*vec2(6.,2.)+vec2((b-.5)*.06,(e1-.5)*.04); g.y+=.5*mod(floor(g.x),2.); vec2 id=mod(floor(g),vec2(6.,2.)),ee=(.5-abs(fract(g)-.5))*vec2(1000.,3000.); float jn=smoothstep(6.,1.,min(ee.x,ee.y)+(d-.5)*5.)*smoothstep(.36,.60,fbm(uv+.8,7.,4)); c*=(1.-.45*jn)*(.94+.12*h1(id+4.)); h+=(h1(id)-.5)*2.6-jn*2.;
    float sp=a*.5+fbm(uv+.15,14.,6)*.5+(e1-.5)*.12,off=smoothstep(.640,.658,sp),rim=smoothstep(.60,.64,sp)*(1.-off); vec3 co=mix(vec3(.140,.120,.098),vec3(.225,.197,.165),e1)*(.55+.8*d); c=mix(c*(1.-.10*rim),co,off); h-=off*(3.6+(e1-.5)*6.+(d-.5)*4.);
    vec2 pq=uv*vec2(4.,3.)+(vec2(fbm(uv+.4,26.,4),fbm(uv+.9,26.,4))-.5)*.09,pi=floor(pq); float po=step(.70,h1(mod(pi,vec2(4.,3.))+8.)); vec2 pe=(.5-abs(fract(pq)-.5))*vec2(1.5,2.)-(vec2(h1(pi+2.),h1(pi+4.))*.3+.10); float pt=po*smoothstep(0.,.012,min(pe.x,pe.y))*(1.-off); c=mix(c,vec3(.255,.248,.232)*(.75+.5*d)*(.8+.4*tw),pt*.6); h+=pt*2.;
    float ck=abs(fbm(uv+.05*b,4.,6)-.5),cm=smoothstep(.50,.62,fbm(uv+.9,3.,3)),cr=smoothstep(.0016,.0,ck)*cm*(1.-off); c*=1.-.55*cr; h-=cr*.8; c=mix(c,vec3(.40,.39,.35),smoothstep(.035,.0,ck)*smoothstep(.56,.72,fbm(uv+.9,3.,3))*smoothstep(.3,.8,d)*.32*(1.-off));
    vec3 pv=vor(uv*95.,vec2(95.)); float ph=smoothstep(.13,.06,pv.x)*step(.93,pv.z)*(1.-off); c*=1.-.5*ph; h-=ph*1.4; float wet=smoothstep(.55,.80,fbm(uv+.6,4.,6)+(b-.5)*.2); c*=1.-.30*wet; arm=vec3(1.,.94-.15*wet+.08*(d-.5),0.);` },
  // bored tunnel, precast segments
  segment: { m: 6, size: 2048, f: `float a=fbm(uv,6.,7),d=fbm(uv+.3,90.,4),l=fb2(uv,vec2(6.,60.),4); vec2 g=uv*vec2(2.,4.); g.x+=.33*mod(floor(g.y),2.); vec2 e=(.5-abs(fract(g)-.5))*vec2(3000.,1500.); float j=smoothstep(5.,11.,min(e.x,e.y)); vec2 pk=(vec2(abs(fract(g.x)-.5),abs(fract(g.y)-.5))-vec2(.32,.40))*vec2(3000.,1500.); float pc=smoothstep(66.,52.,max(abs(pk.x)*.62,abs(pk.y))),pore=smoothstep(.80,.88,vn(uv*300.,vec2(300.)))*smoothstep(.45,.6,a),r=h1(mod(floor(g),vec2(2.,4.)));
    c=vec3(.355,.35,.335)*(.80+.18*r)*(.68+.55*a)*(.88+.22*d)*(.92+.16*l); c*=mix(.22,1.,j)*(1.-.5*pc)*(1.-.35*pore); float lk=smoothstep(26.,0.,abs(min(e.x,e.y)-14.))*smoothstep(.55,.72,fbm(uv+.6,5.,5)); c=mix(c,vec3(.50,.47,.41),lk*.45); h=(j-1.)*18.+(a-.5)*3.+(d-.5)*.7-pc*26.-pore*2.5; arm=vec3(1.,.80+.14*d-.25*lk,0.);` },
  // mastic asphalt: fine aggregate polished by feet, chewing gum
  asphalt: { m: 2, size: 2048, f: `vec3 v=vor(uv*260.,vec2(260.)),v2=vor(uv*430.+7.,vec2(430.)); float w=fbm(uv,4.,7),w2=fbm(uv+.4,16.,5),rr=mix(.13,.50,pow(h1(vec2(v.z*53.,9.)),2.2)),rs=mix(.12,.46,pow(h1(vec2(v2.z*41.,5.)),2.)),s1=smoothstep(rr,rr*.62,v.x)*step(.38,v.z),s2=smoothstep(rs,rs*.62,v2.x)*step(.45,v2.z); vec3 st=mix(vec3(.070,.069,.070),vec3(.165,.155,.140),pow(h1(vec2(v.z*97.,3.)),3.));
    c=vec3(.050,.050,.053)*(.88+.24*w2); c=mix(c,st,s1*(.34+.26*smoothstep(.35,.72,w))); c=mix(c,vec3(.082,.079,.075),s2*(.20+.20*smoothstep(.35,.75,w2))); c*=.93+.14*w; vec2 gp=uv*9.+(vec2(fbm(uv,34.,3),fbm(uv+.5,34.,3))-.5)*.12; vec3 gv=vor(gp,vec2(9.)); float gm=smoothstep(.060,.048,gv.x)*step(.965,gv.z); c=mix(c,mix(vec3(.028),vec3(.17,.165,.155),step(.9,gv.z)),gm*.8);
    float sc=smoothstep(.006,.0,abs(fbm(uv+.2,5.,6)-.47))*smoothstep(.5,.65,w2); c*=1.+.35*sc; h=-.22*(1.-max(s1,s2))+(w2-.5)*.9+(w-.5)*2.5+gm*.5; arm=vec3(1.,mix(.66,.46,max(s1,s2)*.7)+.05*(w-.5)+.06*(w2-.5)-.1*gm,0.);` },
  // warning strip along the platform edge: cream slabs with rows of studs, trodden and grey in between
  tactile: { m: .6, size: 1024, range: [-3, 6], f: `vec2 g=uv*8.; float l1=length(fract(g+.25)-.5),l2=length(fract(g+.75)-.5),d=min(l1,l2)*75.,hs=l1<l2?h1(mod(floor(g+.25),8.)+3.):h1(mod(floor(g+.75),8.)+17.),dm=smoothstep(12.8,10.6,d),sl=smoothstep(12.9,11.4,d)*smoothstep(6.3,8.4,d),a=fbm(uv,4.,6),b=fbm(uv+.3,22.,5),sk=fb2(uv+.2,vec2(9.,3.),5); float j=smoothstep(2.2,.9,abs(fract(uv.y+.5)-.5)*600.); c=vec3(.56,.54,.485)*(.80+.34*a)*(.86+.28*b); c=mix(c,vec3(.20,.18,.155),smoothstep(18.5,12.4,d)*(1.-dm)*(.10+.50*b)); c*=mix(1.,.86+.20*hs,dm); c=mix(c,vec3(.24,.22,.19),sl*(.12+.34*b)); c=mix(c,vec3(.30,.285,.255),clamp(smoothstep(.55,.72,sk)*.45,0.,.8)); c*=1.+.16*hs*dm*smoothstep(11.,2.,d); c=mix(c,vec3(.09),j*.8); h=4.6*(1.-smoothstep(6.4,12.8,d))+(b-.5)*.4-j*2.; arm=vec3(1.,mix(.66+.2*b,.36+.14*b,smoothstep(9.,4.,d)),0.);` },
  // painted boards under the station roofs
  boards: { m: 1.2, size: 1024, f: `float gx=uv.x*14.,id=floor(gx),e=(.5-abs(fract(gx)-.5))*86.,a=fbm(uv,4.,6),gr=fb2(uv+vec2(0.,h1(vec2(id,1.))*.7),vec2(90.,4.),4),dr=fb2(uv+.4,vec2(10.,3.),5),j=smoothstep(4.6,1.8,e); c=vec3(.655,.645,.595)*(.955+.07*h1(vec2(id,7.)))*(.91+.15*a)*(.96+.08*gr); c=mix(c,vec3(.30,.26,.20),smoothstep(.62,.84,dr)*.16); c*=1.-.72*j; h=(gr-.5)*.7-j*5.+(a-.5)*1.2; arm=vec3(1.,.50+.2*a,0.);` },
  ballast: { m: 2, size: 2048, stones: true, range: [-20, 60] },
  concrete: { m: 3, size: 1024, f: `float a=fbm(uv,4.,7),d=fbm(uv+.3,90.,4),b=fbm(uv+.8,12.,5),p=smoothstep(.82,.90,vn(uv*190.,vec2(190.)))*smoothstep(.4,.6,b); c=vec3(.375,.365,.342)*(.62+.62*a)*(.86+.28*d)*(.86+.28*b); c*=1.-.45*p; float cr=smoothstep(.003,.0,abs(fbm(uv+.05*a,3.,6)-.5))*smoothstep(.52,.62,fbm(uv+.9,3.,3)); c*=1.-.5*cr; h=(a-.5)*3.+(d-.5)*.6+(b-.5)*1.-p*1.8-cr*2.; arm=vec3(1.,.80+.12*d-.1*b,0.);` },
  // fair-faced concrete: poured against smooth boards, a few small pores
  fair: { m: 3, size: 1024, f: `float a=fbm(uv,3.,6),b=fbm(uv+.4,14.,5),d=fbm(uv+.3,110.,3); vec3 v=vor(uv*120.+2.,vec2(120.)); float pr=step(.955,v.z)*smoothstep(.16+.10*h1(vec2(v.z*913.,3.)),.05,v.x)*smoothstep(.42,.62,fbm(uv+.7,9.,4)); c=vec3(.385,.378,.360)*(.88+.22*a)*(.93+.14*b)*(.96+.08*d); c*=1.-.42*pr; h=(a-.5)*1.2+(b-.5)*.35+(d-.5)*.08-pr*1.1; arm=vec3(1.,.66+.12*b-.10*a,0.);` },
  // light granite with dark mica, for steps and platform edges
  granite: { m: 1, size: 1024, f: `vec3 v=vor(uv*230.,vec2(230.)),q=vor(uv*150.+4.,vec2(150.)); float a=fbm(uv,4.,6),d=fbm(uv+.3,60.,4); c=mix(vec3(.40,.385,.355),vec3(.53,.51,.47),q.z)*(.85+.25*a); c=mix(c,vec3(.085,.08,.08),smoothstep(.5,.35,v.x)*step(.84,v.z)*(.15+.55*h1(vec2(v.z*57.,5.)))); c=mix(c,vec3(.33,.27,.21),smoothstep(.5,.3,q.x)*step(.84,h1(vec2(q.z*91.,2.)))*.6); c*=.78+.34*d; h=(d-.5)*.7+(a-.5)*1.; arm=vec3(1.,.52+.2*d-.12*a,0.);` },
  // oil-soaked sleepers: grain and cracks run along the sleeper (uv.x)
  wood: { m: 1.2, size: 1024, f: `float a=fbm(uv,5.,6),g=fb2(uv+vec2(0.,.02*a),vec2(4.,150.),4),k=fb2(uv+vec2(0.,.022*a),vec2(3.,58.),4),cr=smoothstep(.034,.0,abs(k-.5))*smoothstep(.48,.66,fb2(uv+.3,vec2(5.,24.),3)); c=mix(vec3(.058,.048,.039),vec3(.138,.119,.097),sat(g*.62+a*.62-.22)); c*=1.-.62*cr; h=g*1.1-cr*4.5+(a-.5)*2.; arm=vec3(1.,.74+.2*g,0.);` },
  brick: { m: 1.76, size: 1024, f: `vec2 g=uv*vec2(24.,8.); g.y+=.5*mod(floor(g.x),2.); vec2 id=mod(floor(g),vec2(24.,8.)),e=(.5-abs(fract(g)-.5))*vec2(73.,220.); float d=fbm(uv,40.,5),j=smoothstep(3.,7.,min(e.x,e.y)+(d-.5)*4.),r=h1(id); c=mix(vec3(.36,.345,.31)*(.65+.6*d),mix(vec3(.30,.125,.08),vec3(.46,.24,.145),r)*(.65+.6*d),j); h=j*4.+(d-.5)*3.+r*1.2; arm=vec3(1.,.86,0.);` },
  // cut limestone of the facades
  stone: { m: 4, size: 1024, f: `vec2 g=uv*vec2(8.,4.); g.y+=.5*mod(floor(g.x),2.); vec2 id=mod(floor(g),vec2(8.,4.)),e=(.5-abs(fract(g)-.5))*vec2(500.,1000.); float d=fbm(uv,60.,5),a=fbm(uv,4.,6),j=smoothstep(3.,8.,min(e.x,e.y)),r=h1(id); c=vec3(.60,.54,.43)*(.84+.18*r)*(.80+.32*d)*(.74+.42*a)*mix(.62,1.,j); h=j*5.+(d-.5)*2.5; arm=vec3(1.,.86,0.);` },
  steel: { m: 1, size: 1024, f: `float l=fb2(uv+.3,vec2(256.,2.),3),a=fbm(uv,5.,6),p=smoothstep(.78,.9,fbm(uv+.1,140.,2)); c=vec3(.56,.55,.535)*(.80+.3*l); h=l*.02-p*.05; arm=vec3(1.,.20+.16*l+.14*a+.2*p,1.);` },
  rust: { m: 2, size: 1024, f: `float a=fbm(uv,5.,7),d=fbm(uv+.4,70.,5),k=smoothstep(.36,.58,a+(d-.5)*.35); c=mix(vec3(.060,.056,.054),mix(vec3(.122,.076,.050),vec3(.068,.043,.031),d),k)*(.8+.4*a); h=k*.5+(d-.5)*1.1; arm=vec3(1.,mix(.5,.93,k),mix(.4,.02,k));` },
  paint: { m: 2, size: 1024, f: `float a=fbm(uv,4.,6),d=fbm(uv+.4,120.,3),s=smoothstep(.60,.72,fbm(uv,30.,4)); c=vec3(.88)*(.96+.05*a); h=d*.07+(a-.5)*.7; arm=vec3(1.,.35+.06*a+.05*s,0.);` },
  // painted plaster: roller texture, hairline cracks, water rings
  plaster: { m: 3, size: 1024, f: `float a=fbm(uv,3.,6),b=fbm(uv+.4,8.,5),d=fbm(uv+.4,160.,3),ck=abs(fbm(uv+.03*b,5.,6)-.5),cr=smoothstep(.0035,.0,ck)*smoothstep(.48,.6,a),rg=fbm(uv+.7,3.,5),wt=smoothstep(.60,.64,rg),ri=smoothstep(.02,.0,abs(rg-.61)); c=vec3(.74,.725,.68)*(.90+.14*b)*(.95+.08*d); c=mix(c,c*vec3(.86,.77,.60),wt*.35+ri*.3); c*=1.-.55*cr; h=(d-.5)*.5+(b-.5)*2.5+(a-.5)*5.-cr*1.; arm=vec3(1.,.72+.12*b,0.);` },
  // speckled rubber floor of the carriages, scuffed
  rubber: { m: 1, size: 1024, f: `vec3 v=vor(uv*150.,vec2(150.)),b=vor(uv*90.+9.,vec2(90.)); float w=fbm(uv,5.,7),sc=smoothstep(.012,.0,abs(fbm(uv+.2,7.,6)-.47)),ws=fbm(uv+.6,3.,5); c=vec3(.092,.103,.122)*(.94+.12*w); float vr=mix(.16,.40,h1(vec2(v.z*71.,2.))),br=mix(.14,.38,h1(vec2(b.z*37.,4.))); c=mix(c,v.z>.95?vec3(.10,.25,.40):v.z>.90?vec3(.47,.37,.20):vec3(.44,.45,.455),smoothstep(vr,vr*.7,v.x)*step(.66,v.z)*.92); c=mix(c,vec3(.022,.024,.028),smoothstep(br,br*.7,b.x)*step(.62,b.z)); c=mix(c,vec3(.17,.155,.135),smoothstep(.45,.8,ws)*.08); c*=1.-.2*sc; h=(w-.5)*.35+v.x*.05; arm=vec3(1.,.44+.10*(w-.5),0.);` },
  // woven moquette: weave only, tinted and patterned by the seat material
  fabric: { m: .5, size: 1024, f: `vec2 g=uv*150.; float a=sin(g.x*6.2832)*.5+.5,b=sin(g.y*6.2832)*.5+.5,ck=mod(floor(g.x)+floor(g.y),2.),w=mix(a,b,ck),n=h1(mod(floor(uv*1024.),1024.)),q=fbm(uv,7.,5); c=vec3(.62+.32*w)*(.82+.26*n)*(.86+.24*q); h=w*.55+n*.35+q*1.; arm=vec3(1.,.97,0.);` },
  zinc: { m: 3, size: 1024, f: `float s=abs(fract(uv.y*6.)-.5),a=fbm(uv,6.,6),b=fb2(uv+.3,vec2(3.,40.),4); c=vec3(.36,.385,.41)*(.72+.4*a)*(.85+.3*b); h=smoothstep(.455,.48,s)*26.+(a-.5)*5.; arm=vec3(1.,.48+.22*a,.55);` },
  road: { m: 4, size: 1024, f: `vec3 v=vor(uv*330.,vec2(330.)); float w=fbm(uv,4.,7),w2=fbm(uv+.3,14.,5); c=mix(vec3(.060),vec3(.19,.185,.175),h1(vec2(v.z*31.,1.))*smoothstep(.52,.3,v.x))*(.65+.7*w)*(.8+.4*w2); float cr=smoothstep(.0028,.0,abs(fbm(uv+.04*w2,4.,6)-.5))*smoothstep(.5,.6,w2); c*=1.-.6*cr; h=-min(v.x,.6)*3.+(w-.5)*8.-cr*4.; arm=vec3(1.,.78+.16*w2-.2*smoothstep(.55,.7,w),0.);` },
};
// a heap of broken stone, seen straight from above; wraps around at the borders
function heap(m) {
  let q = 77; const R = () => { q |= 0; q = q + 0x6D2B79F5 | 0; let t = Math.imul(q ^ q >>> 15, 1 | q); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }, kinds = [], scene = new THREE.Scene(), d = new THREE.Vector3();
  for (let k = 0; k < 14; k++) { const g = new THREE.IcosahedronGeometry(1, 9), P = g.attributes.position, pl = []; for (let i = 0; i < 13; i++) { const z = R() * 2 - 1, a = R() * 6.283, s = Math.sqrt(1 - z * z); pl.push([s * Math.cos(a), z, s * Math.sin(a), .55 + R() * .38]); } for (let i = 0; i < P.count; i++) { d.fromBufferAttribute(P, i).normalize(); let r = 1.12; for (const n of pl) { const c = d.x * n[0] + d.y * n[1] + d.z * n[2]; if (c > .05) r = Math.min(r, n[3] / c); } P.setXYZ(i, d.x * r, d.y * r, d.z * r); } kinds.push(g); }
  const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: `in vec4 aC; out vec3 vP, vL; out vec4 vC; void main(){ vC=aC; vL=position; vec4 p=modelMatrix*instanceMatrix*vec4(position,1.); vP=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }`,
    fragmentShader: `precision highp float; in vec3 vP, vL; in vec4 vC; layout(location=0) out vec4 oA; layout(location=1) out vec4 oB; float h1(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); } float vn(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z); }
      void main(){ vec3 n=normalize(cross(dFdy(vP),dFdx(vP))); if(n.y<0.) n=-n; vec3 q=vL*4.+vC.w*50.; float a=vn(q)*.5+vn(q*2.7)*.3+vn(q*7.)*.2, up=smoothstep(.35,.95,n.y); vec3 c=vC.rgb*(.62+.75*a); c=mix(c,vec3(.105,.082,.062)*(.7+.6*a),up*.30*smoothstep(-.01,.04,vP.y)+.45); oA=vec4(sqrt(c),vP.y*1000.+(vn(q*9.)-.5)*1.6); oB=vec4(1.,.90-.1*a,0.,1.); }` });
  const N = Math.round(m * m * 1500), list = kinds.map(() => []), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(); for (let i = 0; i < N; i++) { const r = .017 + Math.pow(R(), 1.6) * .019, x = R() * m, z = R() * m, y = R() * .034 - .008, k = R() * 14 | 0; Q.setFromEuler(E.set(R() * 6.3, R() * 6.3, R() * 6.3)); S.set(r * (.8 + R() * .5), r * (.7 + R() * .35), r * (.8 + R() * .5)); const g = R(), c = g < .62 ? [.21, .20, .19] : g < .85 ? [.29, .265, .23] : [.13, .125, .125], b = .75 + R() * .5, C = [...c.map(v => v * b), R()]; for (const dx of [-m, 0, m]) for (const dz of [-m, 0, m]) if (x + dx > -.05 && x + dx < m + .05 && z + dz > -.05 && z + dz < m + .05) list[k].push([new THREE.Matrix4().compose(d.set(x + dx, y, z + dz).clone(), Q, S), C]); }
  kinds.forEach((g, k) => { const L = list[k], im = new THREE.InstancedMesh(g, mat, L.length), C = new Float32Array(L.length * 4); L.forEach(([M, c], i) => { im.setMatrixAt(i, M); C.set(c, i * 4); }); g.setAttribute('aC', new THREE.InstancedBufferAttribute(C, 4)); im.frustumCulled = false; scene.add(im); });
  const base = new THREE.Mesh(new THREE.PlaneGeometry(m * 1.2, m * 1.2).rotateX(-Math.PI / 2).translate(m / 2, -.02, m / 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'precision highp float; layout(location=0) out vec4 oA; layout(location=1) out vec4 oB; void main(){ oA=vec4(sqrt(vec3(.05,.04,.03)),-20.); oB=vec4(1.,.95,0.,1.); }' })); base.frustumCulled = false; scene.add(base);
  const cam = new THREE.OrthographicCamera(0, m, 0, -m, .1, 3); cam.position.set(0, 1.5, 0); cam.rotation.x = -Math.PI / 2; cam.updateMatrixWorld(); return { scene, cam, free() { kinds.forEach(g => g.dispose()); mat.dispose(); } };
}
let RR = null;
// Every translation of a program takes up to some hundred MB for a moment. So only a few of them run side by side, the others wait in line.
// And every question whether one is ready leaves some memory behind, so only this one place asks, 20 times a second.
const PAR = Math.max(4, Math.min(12, (navigator.hardwareConcurrency || 8) - 4)), line = [], fly = []; let soon = 0;
const flying = () => new Set(fly.flatMap(e => e.P)).size;
// swap(material, on): switches a material to the version that is to be made in advance and back
// each program is asked once per round at most, however many meshes wait for it, and never again when it is there
const there = new WeakSet(); let asked = new Map(); const away = p => { if (there.has(p)) return false; let b = asked.get(p); if (b === undefined) { asked.set(p, b = !p.isReady()); if (!b) there.add(p); } return b; };
// the bright versions of a material that have been asked for in advance; bright(m): all of them can be drawn with
const sun = new WeakMap(); export const bright = m => { const S = sun.get(m); if (!S) return false; for (const p of S) if (!there.has(p)) { if (!p.isReady()) return false; there.add(p); } return true; };
// nobody waits for them any more
export const forget = () => { for (let i = line.length; i--;) if (line[i].swap) line.splice(i, 1); };
function pump() {
  asked = new Map();
  for (let i = fly.length; i--;) { const e = fly[i]; if ((e.P = e.P.filter(away)).length) continue; fly.splice(i, 1); e.J.left--; }
  while (line.length && flying() < (line[0].swap && !line[0].swap.rush ? 3 : PAR)) {
    const e = line.shift(), { r, o, swap } = e, old = r.getRenderTarget(), kids = o.children, turn = on => { if (swap) for (const m of [o.material].flat()) swap(m, on); }; o.children = []; r.setRenderTarget(e.rt()); turn(true); r.compile(o, e.cam, e.scene); if (swap) for (const m of [o.material].flat()) { const p = r.properties.get(m).currentProgram; if (p) sun.has(m) ? sun.get(m).add(p) : sun.set(m, new Set([p])); } turn(false); r.setRenderTarget(old); o.children = kids;
    e.P = [o.material].flat().flatMap(m => [...r.properties.get(m).programs?.values() || []]).filter(away); if (e.P.length) fly.push(e); else e.J.left--; }
  if (!soon && (line.length || fly.length)) soon = setTimeout(() => { soon = 0; pump(); }, 50);
}
// asks for the programs of everything in the objects, to be drawn into rt(), without waiting; the answer tells how far they are, 0 to 1
export function ask(r, list, cam, scene, rt, swap) {
  const J = { left: 0 }, seen = new Set(); for (const top of [list].flat()) top.traverse(o => { if (!o.material || !o.geometry) return; const k = [o.material].flat().map(m => m.id) + (o.isInstancedMesh ? o.instanceColor ? 'c' : 'i' : '') + (o.geometry.attributes.color?.itemSize === 4 ? 'a' : ''); if (seen.has(k)) return; seen.add(k); J.left++; const i = swap ? -1 : line.findIndex(e => e.swap); line.splice(i < 0 ? line.length : i, 0, { J, r, o, cam, scene: scene || top, rt, swap }); });
  const n = J.left; pump(); return () => n ? 1 - J.left / n : 1;
}
// what the graphics card has its own copy of does not have to stay in main memory as well: vertex lists and finished drawings
// The bytes are handed back on the spot; left to the garbage collector they pile up to some hundred MB first
export const free = a => { try { a?.buffer?.transfer?.(0); } catch { /* in use elsewhere */ } };
// a growing list of numbers, kept from the start in the form the graphics card wants
export class Nums {
  constructor(T, n) { this.T = T; this.a = new T(n); this.n = 0; }
  size(k) { const o = this.a, T = this.T; if (o.buffer.transfer) this.a = new T(o.buffer.transfer(k * T.BYTES_PER_ELEMENT)); else { this.a = new T(k); this.a.set(o.subarray(0, Math.min(k, this.n))); } }
  room(k) { if (this.n + k > this.a.length) this.size(Math.ceil((this.n + k) * 1.6)); }
  p2(x, y) { if (this.n + 2 > this.a.length) this.room(2); this.a[this.n++] = x; this.a[this.n++] = y; }
  p3(x, y, z) { if (this.n + 3 > this.a.length) this.room(3); this.a[this.n++] = x; this.a[this.n++] = y; this.a[this.n++] = z; }
  p4(x, y, z, w) { if (this.n + 4 > this.a.length) this.room(4); this.a[this.n++] = x; this.a[this.n++] = y; this.a[this.n++] = z; this.a[this.n++] = w; }
  end(T) { let r; if (T && T !== this.T) { r = new T(this.a.subarray(0, this.n)); free(this.a); } else { this.size(this.n); r = this.a; } this.a = null; return r; }
}
const gone = function () { const a = this.array; this.array = null; free(a); }; export const slim = g => { if (!g.boundingSphere) g.computeBoundingSphere(); for (const a of Object.values(g.attributes)) a.onUpload(gone); g.index?.onUpload(gone); return g; };
export const once = t => { t.onUpdate = () => { const c = t.image; if (c?.close) c.close(); else if (c?.getContext) c.width = c.height = 1; t.onUpdate = null; }; return t; };
// Soft shapes: what draw() paints is blurred together in one go, on a smaller sheet if the blur is wide. With the filter set for every single stroke the browser
// takes a full sheet of graphics memory for each of them. box: the part of the canvas, in its pixels
export function soft(g, px, draw, box = [0, 0, g.canvas.width, g.canvas.height]) {
  const m = g.getTransform(), [X, Y, W, H] = box, k = px > 8 ? .25 : px > 2.4 ? .5 : 1, c = document.createElement('canvas'); c.width = Math.ceil(W * k); c.height = Math.ceil(H * k);
  const q = c.getContext('2d'); q.setTransform(k, 0, 0, k, -X * k, -Y * k); q.transform(m.a, m.b, m.c, m.d, m.e, m.f); q.lineCap = g.lineCap; draw(q); g.save(); g.resetTransform(); g.filter = `blur(${px}px)`; g.drawImage(c, X, Y, W, H); g.restore(); c.width = c.height = 1;
}
// data files that several parts of the program read are fetched and parsed one time
const files = {}; export const data = n => files[n] ??= fetch(`data/${n}.json`).then(r => r.json());
// lets the picture go on between the pieces of a long piece of work: at most ms at a time
export const pause = ms => { let t = performance.now(); return async () => { if (performance.now() - t < ms) return; await new Promise(r => setTimeout(r, 0)); t = performance.now(); }; };
// looks again every few milliseconds until something is ready, for five minutes at most
export async function until(ok) { for (const t = performance.now(); !ok() && performance.now() - t < 3e5;) await new Promise(r => setTimeout(r, 25)); }
// a second view of a baked texture with its own repeat, sharing the same GPU image
export function viewOf(t) { const c = t.clone(); Object.assign(RR.properties.get(c), RR.properties.get(t)); return c; }
export async function bakeTextures(renderer, scale = 1) { RR = renderer;
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), sc = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); sc.add(quad);
  const vs = 'out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', out = {}, old = renderer.getRenderTarget(), oldTM = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping;
  const aniso = Math.min(scale < 1 ? 6 : 16, renderer.capabilities.getMaxAnisotropy());
  const run = (mat, rt) => { quad.material = mat; renderer.setRenderTarget(rt); renderer.render(sc, cam); };
  const mk = (size, type = THREE.UnsignedByteType) => { const t = new THREE.WebGLRenderTarget(size, size, { type, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }); t.texture.wrapS = t.texture.wrapT = THREE.RepeatWrapping; t.texture.anisotropy = aniso; return t; };
  // all recipes are translated before the first is drawn; the three that read the height of a finished one are shared. Each has one output and is drawn twice, colour and height first, then shade, roughness and metal: with two outputs it would be translated again at the first draw
  const cook = f => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: f, depthTest: false }), MA = {}; for (const [k, r] of Object.entries(RECIPES)) if (!r.stones) MA[k] = Object.assign(cook(NOISE + `uniform float uPart; layout(location=0) out vec4 oC; void main(){ vec2 uv=vUv; vec3 c=vec3(.5),arm=vec3(1.,.5,0.); float h=0.; ${r.f} oC=uPart<.5?vec4(sqrt(max(c,0.)),h):vec4(arm,1.); }`), { uniforms: { uPart: { value: 0 } } });
  const mN = cook(NOISE + 'out vec4 o; void main(){ vec2 uv=vUv; o=vec4(fbm(uv,16.,6),fbm(uv+.43,16.,6),fbm(uv+.17,64.,4),h1(floor(uv*1024.))); }'), CP = {}, own = { t: { value: null }, t2: { value: null }, px: { value: 0 }, k: { value: 0 }, lh: { value: new THREE.Vector2() } };
  for (const [k, body] of Object.entries({ map: 'o=vec4(textureLod(t,vUv,0.).rgb,1.);',
    // darker where the surface lies below the average height around it
    orm: 'vec4 q=textureLod(t2,vUv,0.); float h=textureLod(t,vUv,0.).a,ao=1.,s=1.; for(int l=2;l<7;l++){ s=exp2(float(l)); float a=0.; for(int y=0;y<2;y++) for(int x=0;x<2;x++) a+=textureLod(t,vUv+(vec2(x,y)-.5)*s*px,float(l)).a*.25; ao*=1./(1.+max(0.,(a-h)*k/s)*1.5); } o=vec4(clamp(q.r*ao,0.,1.),clamp(q.gb,0.,1.),1.);',
    nrm: 'float a=textureLod(t,vUv-vec2(px,0),0.).a,b=textureLod(t,vUv+vec2(px,0),0.).a,c=textureLod(t,vUv-vec2(0,px),0.).a,d=textureLod(t,vUv+vec2(0,px),0.).a; vec3 n=normalize(vec3((a-b)*k*.5,(c-d)*k*.5,1.)); o=vec4(n*.5+.5,(textureLod(t,vUv,0.).a-lh.x)/(lh.y-lh.x));' })) { CP[k] = cook(`precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D t,t2; uniform float px,k; uniform vec2 lh; void main(){ ${body} }`); CP[k].uniforms = own; }
  { const g = new THREE.Group(), tmp = new THREE.WebGLRenderTarget(4, 4), M = [...Object.values(MA), ...Object.values(CP), mN]; for (const m of M) g.add(new THREE.Mesh(quad.geometry, m)); const far = ask(renderer, g, cam, null, () => tmp); await until(() => far() === 1); tmp.dispose(); }
  for (const [k, r] of Object.entries(RECIPES)) {
    const size = Math.max(256, r.size * scale), o = { type: THREE.HalfFloatType, depthBuffer: !!r.stones, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.NearestFilter }, A = r.stones ? [new THREE.WebGLRenderTarget(size, size, { count: 2, ...o })] : [0, 1].map(() => new THREE.WebGLRenderTarget(size, size, o)), [tA, tB] = r.stones ? A[0].textures : A.map(a => a.texture); for (const t of [tA, tB]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (r.stones) { const H = heap(r.m); renderer.setRenderTarget(A[0]); renderer.render(H.scene, H.cam); H.free(); }
    else { for (const i of [0, 1]) { MA[k].uniforms.uPart.value = i; run(MA[k], A[i]); } MA[k].dispose(); }
    const cp = (m, rt) => { own.t.value = tA; own.t2.value = tB; own.px.value = 1 / size; own.k.value = .001 * size / r.m; own.lh.value.set(...(r.range || [-20, 20])); run(CP[m], rt); return rt.texture; };
    out[k] = { m: r.m, map: cp('map', mk(size)), orm: cp('orm', mk(size)), nrm: cp('nrm', mk(size, k === 'tile' || k === 'flat' ? THREE.HalfFloatType : undefined)) };
    for (const a of A) a.dispose();
  }
  { // shared noise: two cloud patterns, a fine one and grains, 16 cells per repeat
    const t = mk(1024); run(mN, t); mN.dispose(); for (const m of Object.values(CP)) m.dispose(); out.noise = { map: t.texture }; }
  renderer.setRenderTarget(old); renderer.toneMapping = oldTM; return out;
}
// standard material fed by a baked set, uv in metres. Metal is read from the same picture as the roughness, see patch()
export function pbr(set, o = {}) {
  const rep = 1 / (set.m * (o.scale || 1)), tex = t => { const c = viewOf(t); c.repeat.set(rep, rep); if (o.rot) c.rotation = o.rot; return c; }; const { scale, rot, normal, ...rest } = o;
  const m = new THREE.MeshStandardMaterial({ map: tex(set.map), normalMap: tex(set.nrm), roughnessMap: tex(set.orm), metalnessMap: null, aoMap: null, roughness: 1, metalness: 0, vertexColors: true, ...rest });
  m.normalScale.set(normal ?? 1, normal ?? 1); return m;
}
export function canvasTex(w, h, draw, { srgb = true, repeat = false, aniso = 8, mip = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; if (!mip) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; } return once(t);
}
