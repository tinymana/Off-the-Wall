import * as THREE from 'three';

/** Shared look uniforms: arena lighting, pixel size for halftone, hit flashes. */
export const LOOK = {
  uKey: { value: new THREE.Vector3(0.35, 0.8, 0.48).normalize() },
  uKeyCol: { value: new THREE.Color('#fff6dc') },
  uShadeCol: { value: new THREE.Color('#5b6590') },
  uRimCol: { value: new THREE.Color('#ffee55') },
  uFog: { value: new THREE.Color('#1b2130') },
  uFogR: { value: new THREE.Vector2(34, 90) },
  uDot: { value: 5 },
  uTime: { value: 0 },
  uDark: { value: 0 }, // blackout amount
  uOutline: { value: 0.0021 },
  uAspect: { value: 1.6 },
};

/** Cel bands with ink halftone in the terminator, the core of the comic look. */
export const TOON_GLSL = /* glsl */ `
uniform vec3 uKey, uKeyCol, uShadeCol, uRimCol, uFog; uniform vec2 uFogR; uniform float uDot, uTime, uDark;
float halftone(vec2 p, float v){ // v 0 dark .. 1 light; returns 1 where ink dot
  mat2 r = mat2(.7071,-.7071,.7071,.7071); vec2 q = r*p/uDot; vec2 c = fract(q)-.5; float d = length(c); return 1.-smoothstep(-.09,.09, d - (.72-v*.78)); }
float hatch(vec2 p, float v){ float a = abs(fract((p.x+p.y)/(uDot*1.35))-.5)*2.; return 1.-smoothstep(-.14,.14, a-(1.-v*1.12)); }
vec3 toon(vec3 base, vec3 n, vec3 v, float ink, float gloss, float rim){
  float l = dot(n, uKey)*.5+.5; l -= ink*.34; vec2 px = gl_FragCoord.xy;
  float lit = smoothstep(.47,.49,l), mid = smoothstep(.3,.32,l), hi = smoothstep(.86,.875,l);
  vec3 sh = base*uShadeCol*1.22, dk = base*uShadeCol*.62;
  vec3 c = mix(dk, sh, mid); 
  float band = smoothstep(.3,.5,l); c = mix(c, dk*.8, halftone(px, band)*(1.-lit)*mid*.75);
  c = mix(c, base*uKeyCol, lit);
  c = mix(c, base*uShadeCol*.95, halftone(px, .42+smoothstep(.49,.68,l)*.62)*lit*(1.-smoothstep(.62,.66,l))*.6);
  c += base*uKeyCol*hi*.13;
  float s = pow(max(dot(reflect(-uKey,n),v),0.), 22.); c = mix(c, mix(base,vec3(1.),.62)*uKeyCol, smoothstep(.42,.46,s)*gloss);
  c = mix(c, vec3(.02,.02,.035), smoothstep(.6,.72,ink)*.9);
  float f = 1.-max(dot(n,v),0.); float r = smoothstep(.7,.74,f)*smoothstep(.05,.4,dot(n,vec3(-uKey.x,.25,-uKey.z))); c = mix(c, uRimCol, r*rim);
  return c; }
vec3 fogged(vec3 c, float d){ return mix(c, uFog, smoothstep(uFogR.x,uFogR.y,d)*.85); }
`;

const CHAR_VERT = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
attribute vec4 aData; attribute float aMat; uniform vec3 uSway; uniform float uTime;
varying vec3 vN, vV; varying vec2 vUv; varying vec4 vD; varying float vM; varying float vDist;
#ifdef OUTLINE
uniform float uOutline, uAspect;
#endif
#ifdef SHADOW
varying float vH;
#endif
void main(){
  vUv = uv; vD = aData; vM = aMat;
  vec3 transformed = position; vec3 objectNormal = normal;
  if (aMat > 9.5 && aMat < 10.5) { float s = aData.w; transformed += uSway*s*s*.9; transformed.x += sin(uTime*7.+position.y*30.)*s*.004; }
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  vec4 wp = modelMatrix*vec4(transformed,1.); vec3 n = normalize(mat3(modelMatrix)*objectNormal);
  #ifdef SHADOW
    vH = wp.y; vec3 L = vec3(-.16,1.,.22); wp.xz -= L.xz*(wp.y/L.y); wp.y = .012; gl_Position = projectionMatrix*viewMatrix*wp; return;
  #endif
  #ifdef MIRROR
    wp.y = -wp.y; n.y = -n.y;
  #endif
  vN = n; vV = normalize(cameraPosition-wp.xyz); vec4 mv = viewMatrix*wp; vDist = -mv.z; gl_Position = projectionMatrix*mv;
  #ifdef OUTLINE
    vec2 d = normalize((projectionMatrix*viewMatrix*vec4(n,0.)).xy*vec2(uAspect,1.)+1e-5); float w = uOutline*(1.+vD.x*.5)*clamp(gl_Position.w, 1.2, 26.);
    gl_Position.xy += d*vec2(1./uAspect,1.)*w*(aMat>14.5?.75:1.); gl_Position.z += .0006*gl_Position.w;
  #endif
}`;
const CHAR_FRAG = /* glsl */ `
${TOON_GLSL}
uniform vec3 uPal[16]; uniform vec3 uPal2[16]; uniform sampler2D uFace; uniform sampler2D uPrint; uniform vec2 uExpr; uniform vec4 uOpt; uniform float uFlash; uniform vec3 uGlow; uniform float uGlowA; uniform float uAlpha;
varying vec3 vN, vV; varying vec2 vUv; varying vec4 vD; varying float vM; varying float vDist;
float n2(vec2 p){ return sin(p.x*1.7+sin(p.y*2.3))*sin(p.y*1.9+sin(p.x*1.3)); }
void main(){
  int m = int(vM+.5); vec3 n = normalize(vN), v = normalize(vV); vec3 base = uPal[m], alt = uPal2[m]; float ink = vD.x, tr = (vD.y-.5)/10., gloss = 0., rim = .9;
  if (m==15) { gloss = .5; if (abs(vUv.x)>1.2) { float t = abs(vUv.x)-2.; bool left = vUv.x>0.;
        if (uOpt.y>.5 && left && t>.085) { base = uPal[13]; gloss=.1; if (t<.1) ink = 1.; }
        else if (uOpt.x>.5 && (left || uOpt.x>2.5) && t>.02 && t<.43) { vec2 q = vec2(t*42., vUv.y*3.2); float a = uOpt.x<1.5 ? n2(q*1.2)+n2(q.yx*2.1)*.5 : uOpt.x<2.5 ? sin(q.x*1.1+sin(q.y*2.)*1.4)*cos(q.y*1.7+q.x*.4) : uOpt.x<3.5 ? sin(q.x*2.4)*.8+n2(q)*.4 : n2(q*.8+2.)-.25; base = mix(base, base*vec3(.24,.27,.34), smoothstep(.18,.26,a)*.85); } }
      else { float hl = tr*2.5; if (uOpt.z>.5 && vUv.y>-.2) base = mix(base, mix(uPal[10],base,.18), smoothstep(-.004,.004,hl));
        if (vUv.x>0. && vUv.x<1. && vUv.y>0. && vUv.y<1.) { vec4 f = texture2D(uFace, (vUv+uExpr)*.5); base = mix(base, f.rgb, f.a); ink *= .7; } } }
  else if (m==1) { float t = smoothstep(.0135,.0155,tr); base = mix(alt, base, t); if (abs(tr-.0165)<.0022) ink = 1.; vec4 p = texture2D(uPrint, vec2(.5+vUv.x*2.6*uOpt.w*0.+vUv.x*2.7*(vD.w>2.?1.:1.), (vUv.y-1.02)*2.55)); 
        float side = step(0., dot(vN, uKey)*0.+1.); base = mix(base, p.rgb, p.a*side*t); }
  else if (m==3) { base = mix(alt, base, smoothstep(.016,.018,tr)); if (abs(tr-.019)<.002) ink = 1.; }
  else if (m==5) { base = mix(alt, base, step(.009,tr)); }
  else if (m==7) { gloss=.7; base = mix(alt, base, smoothstep(-.001,.001,tr)); if (abs(tr)<.0022) ink = 1.; if (vD.w>.35) { base = alt; if (fract(vUv.y*46.)<.3) ink = 1.; } else if (fract(vUv.y*9.+vD.y*2.)<.16 && tr>0.) base = alt; }
  else if (m==10) { gloss=.3; rim=.22; ink *= .55; }
  else if (m==8) { gloss=1.; }
  vec3 c = toon(base, n, v, ink, gloss, rim);
  c = mix(c, vec3(1.), uFlash); c = mix(c, c*.05+uGlow*pow(1.-max(dot(n,v),0.),1.6)*1.5, uDark); c += uGlow*uGlowA*pow(1.-max(dot(n,v),0.),2.2);
  gl_FragColor = vec4(fogged(c, vDist), uAlpha);
  #include <colorspace_fragment>
}`;

export type CharUniforms = Record<string, THREE.IUniform>;
export function charMaterials(u: CharUniforms) {
  const all = { ...LOOK, ...u };
  const main = new THREE.ShaderMaterial({ vertexShader: CHAR_VERT, fragmentShader: CHAR_FRAG, uniforms: all });
  const outline = new THREE.ShaderMaterial({ defines: { OUTLINE: 1 }, vertexShader: CHAR_VERT, side: THREE.BackSide, uniforms: all, fragmentShader: `uniform float uDark; uniform vec3 uGlow; uniform float uAlpha; void main(){ gl_FragColor = vec4(mix(vec3(.018,.016,.03), uGlow, uDark), uAlpha);\n#include <colorspace_fragment>\n}` });
  const shadow = new THREE.ShaderMaterial({ defines: { SHADOW: 1 }, vertexShader: CHAR_VERT, transparent: true, depthWrite: false, uniforms: all, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    stencilWrite: true, stencilFunc: THREE.EqualStencilFunc, stencilRef: 0, stencilZPass: THREE.IncrementStencilOp, fragmentShader: `uniform float uDark; varying float vH; void main(){ gl_FragColor = vec4(.01,.012,.04, (.62-clamp(vH*.16,0.,.3))*(1.-uDark)); }` });
  const mirror = new THREE.ShaderMaterial({ defines: { MIRROR: 1 }, vertexShader: CHAR_VERT, fragmentShader: CHAR_FRAG, uniforms: all, side: THREE.BackSide });
  return { main, outline, shadow, mirror };
}

/** Comic material for props and architecture. Set `map` for painted surfaces. */
export function toonMat(o: { color?: string; map?: THREE.Texture | null; side?: THREE.Side; transparent?: boolean; opacity?: number; emissive?: number; hatchy?: number; gloss?: number; alphaTest?: number; vertexColors?: boolean; instanced?: boolean; depthWrite?: boolean }) {
  return new THREE.ShaderMaterial({
    side: o.side ?? THREE.FrontSide, transparent: o.transparent ?? false, depthWrite: o.depthWrite ?? true, vertexColors: o.vertexColors ?? false,
    uniforms: { ...LOOK, uCol: { value: new THREE.Color(o.color ?? '#fff') }, uMap: { value: o.map ?? null }, uOp: { value: o.opacity ?? 1 }, uEm: { value: o.emissive ?? 0 }, uGl: { value: o.gloss ?? 0 } },
    defines: { ...(o.map ? { MAP: 1 } : {}), ...(o.alphaTest ? { ATEST: o.alphaTest.toFixed(2) } : {}) },
    vertexShader: /* glsl */ `
#include <common>
#include <color_pars_vertex>
varying vec3 vN, vV; varying vec2 vUv; varying float vDist; void main(){ vUv = uv;
#include <color_vertex>
vec4 p = vec4(position,1.); vec3 n = normal;
#ifdef USE_INSTANCING
 p = instanceMatrix*p; n = mat3(instanceMatrix)*n;
#endif
vec4 w = modelMatrix*p; vN = normalize(mat3(modelMatrix)*n); vV = cameraPosition-w.xyz; vec4 mv = viewMatrix*w; vDist = -mv.z; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `${TOON_GLSL}
#include <common>
#include <color_pars_fragment>
uniform vec3 uCol; uniform sampler2D uMap; uniform float uOp, uEm, uGl; varying vec3 vN, vV; varying vec2 vUv; varying float vDist;
void main(){ vec4 b = vec4(uCol,uOp);
#ifdef MAP
 b *= texture2D(uMap, vUv);
#endif
#ifdef USE_COLOR
 b.rgb *= vColor.rgb;
#endif
#ifdef ATEST
 if (b.a < ATEST) discard;
#endif
 vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; vec3 c = uEm>0. ? b.rgb*uEm : toon(b.rgb, n, normalize(vV), 0., uGl, .25); c *= 1.-uDark*(uEm>0.?.55:.93); gl_FragColor = vec4(uEm>1. ? c : fogged(c, vDist), b.a);
 #include <colorspace_fragment>
}` });
}
