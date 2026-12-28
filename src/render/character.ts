import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Look } from '../career/roster';
import { charMaterials, type CharUniforms } from './toon';
import { drawFace, drawPrint } from './paint';
import { clamp, lerp } from '../sim/math';

export const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'clavL', 'armL', 'foreL', 'handL', 'thighL', 'shinL', 'footL', 'toeL', 'clavR', 'armR', 'foreR', 'handR', 'thighR', 'shinR', 'footR', 'toeR'] as const;
export type BoneName = (typeof BONES)[number];
const PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 7, 0, 9, 10, 11, 2, 13, 14, 15, 0, 17, 18, 19];

interface Part { pos: Float32Array; nrm: Int8Array | Float32Array; uv: Float32Array; joints: Uint8Array; weights: Uint8Array; data: Uint8Array; tag: Uint8Array; idx: Uint16Array | Uint32Array; n: number; ns: number }
const parts: Record<string, Part> = {}; const rest: Record<'m' | 'f', THREE.Vector3[]> = { m: [], f: [] };
let ready: Promise<void> | null = null;
export function loadCharacters(url = './models/characters.glb') {
  return (ready ??= new Promise((ok, bad) => new GLTFLoader().load(url, (g) => {
    g.scene.updateMatrixWorld(true);
    for (const s of ['m', 'f'] as const) rest[s] = BONES.map((b) => new THREE.Vector3().setFromMatrixPosition(g.scene.getObjectByName(`${s}_${b}`)!.matrixWorld));
    g.scene.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const a = m.geometry.attributes, raw = (k: string) => { const x = a[k] as THREE.BufferAttribute | THREE.InterleavedBufferAttribute; return ('data' in x ? x.data.array : x.array) as never; }; const nr = a.normal as THREE.InterleavedBufferAttribute;
      parts[o.name.replace('mesh_', '')] = { pos: raw('position'), nrm: raw('normal'), ns: 'data' in nr ? nr.data.stride : 3, uv: raw('uv'), joints: raw('skinIndex'), weights: raw('skinWeight'), data: raw('_data'), tag: raw('_tag'), idx: m.geometry.index!.array as Uint16Array, n: a.position.count }; });
    ok();
  }, undefined, bad)));
}

const hex = (c: string) => new THREE.Color(c);
const shade = (c: string, k: number) => new THREE.Color(c).multiplyScalar(k);
export interface Kit { primary: string; secondary: string; accent: string; gk: string }

export class Character {
  geos: THREE.BufferGeometry[]; group = new THREE.Group(); bones: THREE.Bone[] = []; rest: THREE.Vector3[] = []; mesh: THREE.SkinnedMesh; outline: THREE.SkinnedMesh; shadow: THREE.SkinnedMesh; mirror: THREE.SkinnedMesh;
  u: CharUniforms; look: Look; scale: number; gk: boolean; dims: { hip: number; thigh: number; shin: number; upper: number; fore: number; ankle: number; hipW: number };
  constructor(look: Look, kit: Kit, opt: { gk?: boolean; lite?: boolean; number?: number; name?: string; crest?: string }) {
    this.look = look; this.gk = !!opt.gk; const s = look.sex, top = opt.gk ? 'jersey' : look.top, wear = [`${s}_${top}`, `${s}_${look.bottom}`, `${s}_socks`, `${s}_shoes`];
    if (opt.gk) wear.push(`${s}_gloves`); if (look.wrist && !opt.gk && !look.sleeve) wear.push(`${s}_wrist`);
    const hatted = !!look.hat; let hair = look.hair; const painted = hair === 'buzz' || hair === 'fade' || hair === 'mohawk' || hair === 'undercut' || hatted;
    if (hatted && !['dreads', 'braids', 'ponytail', 'long', 'bald'].includes(hair)) hair = hair === 'bald' ? 'bald' : 'buzz';
    if (hair !== 'bald' && hair !== 'buzz') wear.push('hair_' + hair); if (look.headband && !hatted) wear.push('acc_headband'); if (hatted) wear.push('acc_' + look.hat.split(':')[0]); if (look.earring) wear.push('acc_hoops');
    const cover = (1 << ['tank', 'jersey', 'hoodie'].indexOf(top)) | (look.bottom === 'shorts' ? 8 : 16) | 32 | (opt.gk ? 64 : 0);
    // --- body shape: mass, shoulder width and leg length are baked in per athlete
    const mass = (look.build - 0.42) * (s === 'm' ? 0.034 : 0.024), sh = (look.shoulders - 0.5) * 0.05, lk = 1 + (look.legs - 0.5) * 0.1, hipY = 0.93;
    const warp = (v: THREE.Vector3) => { const ax = Math.abs(v.x), k = clamp((ax - 0.09) / 0.1, 0, 1) * clamp((v.y - 0.9 - Math.max(0, 0.35 - ax)) / 0.12, 0, 1); v.x += Math.sign(v.x) * sh * k; v.y = v.y < hipY ? v.y * lk : v.y + hipY * (lk - 1); return v; };
    const assemble = (pre: string) => {
    let nv = 0, ni = 0; const list = [`${s}_body`, ...wear].map((k) => { const p = parts[pre + k]; if (!p) throw new Error('missing part ' + k); return p; });
    for (const p of list) { nv += p.n; ni += p.idx.length; }
    const pos = new Float32Array(nv * 3), nrm = new Int8Array(nv * 4), uv = new Float32Array(nv * 2), jn = new Uint8Array(nv * 4), wt = new Uint8Array(nv * 4), dt = new Uint8Array(nv * 4), mt = new Uint8Array(nv * 4), idx: number[] = []; let o = 0; const t = new THREE.Vector3();
    list.forEach((p, li) => {
      for (let i = 0; i < p.n; i++) { const m = (p.data[i * 4 + 2] / 255) * mass, nx = p.nrm[i * p.ns] / 127, ny = p.nrm[i * p.ns + 1] / 127, nz = p.nrm[i * p.ns + 2] / 127; t.set(p.pos[i * 3] + nx * m, p.pos[i * 3 + 1] + ny * m * 0.3, p.pos[i * 3 + 2] + nz * m); warp(t); pos.set([t.x, t.y, t.z], (o + i) * 3); nrm.set([nx * 127, ny * 127, nz * 127, 0], (o + i) * 4); mt[(o + i) * 4] = p.tag[i * 4]; }
      uv.set(p.uv.subarray(0, p.n * 2), o * 2); jn.set(p.joints.subarray(0, p.n * 4), o * 4); wt.set(p.weights.subarray(0, p.n * 4), o * 4); dt.set(p.data.subarray(0, p.n * 4), o * 4);
      for (let i = 0; i < p.idx.length; i += 3) { const a = p.idx[i], b = p.idx[i + 1], c = p.idx[i + 2]; if (li === 0 && p.tag[a * 4 + 1] & p.tag[b * 4 + 1] & p.tag[c * 4 + 1] & cover) continue; idx.push(a + o, b + o, c + o); }
      o += p.n;
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(nrm, 4), 3, 0, true)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('skinIndex', new THREE.BufferAttribute(jn, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(wt, 4, true)); g.setAttribute('aData', new THREE.BufferAttribute(dt, 4, true)); g.setAttribute('aMat', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(mt, 4), 1, 0, false)); g.setIndex(nv < 65536 ? new THREE.BufferAttribute(new Uint16Array(idx), 1) : idx); return g; };
    const gLo = assemble('lo_'), g = opt.lite ? gLo : assemble(''); this.geos = [g, gLo];
    this.rest = rest[s].map((v) => warp(v.clone()));
    this.bones = BONES.map((n) => { const b = new THREE.Bone(); b.name = n; return b; }); BONES.forEach((_, i) => { const p = PARENT[i]; this.bones[i].position.copy(this.rest[i]); if (p >= 0) { this.bones[i].position.sub(this.rest[p]); this.bones[p].add(this.bones[i]); } });
    this.bones[4].scale.setScalar(1.1); const inv = this.rest.map((r) => new THREE.Matrix4().makeTranslation(-r.x, -r.y, -r.z)), sk = new THREE.Skeleton(this.bones, inv);
    const d = (a: number, b: number) => this.rest[a].distanceTo(this.rest[b]); this.scale = look.height / 181; this.dims = { hip: this.rest[9].y, thigh: d(9, 10), shin: d(10, 11), upper: d(6, 7), fore: d(7, 8), ankle: this.rest[11].y, hipW: this.rest[9].x };
    // --- palette
    const p1 = Array.from({ length: 16 }, () => hex('#ffffff')), p2 = Array.from({ length: 16 }, () => hex('#ffffff')), skin = SKIN(look.skin), set = (i: number, a: THREE.Color, b?: THREE.Color) => { p1[i] = a; p2[i] = b ?? a; };
    const shirt = opt.gk ? kit.gk : kit.primary, trim = opt.gk ? '#1b1c22' : kit.secondary; set(0, skin); set(15, skin); set(1, hex(shirt), hex(trim)); set(3, hex(opt.gk ? '#1f2026' : kit.secondary), hex(opt.gk ? kit.gk : contrast(kit.secondary) ? '#f4f1ea' : kit.accent)); set(5, hex(look.socks), hex(kit.accent === '#ffffff' ? kit.primary : kit.accent)); set(7, hex(look.shoe), hex(look.shoeAccent)); set(8, hex('#ffc93a')); set(9, hex(look.hat.split(':')[1] ?? '#ffffff')); set(10, hex(look.hairColor)); set(11, hex(look.headband || '#ffffff')); set(12, hex(look.wrist || '#ffffff')); set(13, hex(look.sleeve || '#ffffff')); set(14, hex('#e9f03a'));
    this.u = { uPal: { value: p1 }, uPal2: { value: p2 }, uFace: { value: drawFace(look, '#' + skin.getHexString()) }, uPrint: { value: drawPrint(opt.number ?? 0, opt.name ?? '', trim === shirt ? kit.accent : inkOn(shirt, trim, kit.accent), opt.crest) }, uExpr: { value: new THREE.Vector2(0, 1) }, uOpt: { value: new THREE.Vector4(look.tattoo, look.sleeve ? 1 : 0, painted && look.hair !== 'bald' ? 1 : 0, 0) }, uFlash: { value: 0 }, uGlow: { value: hex(kit.primary === '#0d0d10' || kit.primary === '#1d1d22' ? kit.accent : kit.primary) }, uGlowA: { value: 0 }, uAlpha: { value: 1 }, uSway: { value: new THREE.Vector3() } };
    const m = charMaterials(this.u); const mk = (mat: THREE.Material, order: number, geo = g) => { const k = new THREE.SkinnedMesh(geo, mat); k.bind(sk, new THREE.Matrix4()); k.frustumCulled = false; k.renderOrder = order; return k; };
    this.mesh = mk(m.main, 2); this.outline = mk(m.outline, 2); this.shadow = mk(m.shadow, 1, gLo); this.mirror = mk(m.mirror, 0, gLo); this.mirror.layers.set(2); this.shadow.layers.set(0);
    this.group.add(this.bones[0], this.mesh, this.outline, this.shadow, this.mirror); this.group.scale.setScalar(this.scale);
  }
  /** 0 neutral, 1 shout, 2 grin, 3 pain */
  expression(i: number) { (this.u.uExpr.value as THREE.Vector2).set(i % 2, i < 2 ? 1 : 0); }
  dispose() { this.geos.forEach((g) => g.dispose()); (this.u.uFace.value as THREE.Texture).dispose(); (this.u.uPrint.value as THREE.Texture).dispose(); for (const m of [this.mesh, this.outline, this.shadow, this.mirror]) (m.material as THREE.Material).dispose(); this.mesh.skeleton.dispose(); this.group.removeFromParent(); }
}
import { SKINS } from '../career/roster';
const SKIN = (i: number) => hex(SKINS[clamp(i, 0, SKINS.length - 1)]);
const lum = (c: string) => { const k = new THREE.Color(c); return k.r * 0.3 + k.g * 0.6 + k.b * 0.1; };
const contrast = (c: string) => lum(c) < 0.25;
const inkOn = (shirt: string, a: string, b: string) => (Math.abs(lum(shirt) - lum(a)) > 0.18 ? a : Math.abs(lum(shirt) - lum(b)) > 0.18 ? b : lum(shirt) > 0.3 ? '#15151b' : '#f4f1ea');
void lerp; void shade;
