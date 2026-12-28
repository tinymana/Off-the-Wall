import * as THREE from 'three';
import { BALL, COURT } from '../config/balance';
import type { ArenaDef } from '../config/world';
import type { Look } from '../career/roster';
import type { PlayerState, SimEvent, TeamSetup } from '../sim/types';
import { clamp, hyp, lerp } from '../sim/math';
import { arenaSDF } from '../sim/ball';
import { Arena } from './arena';
import { Animator, type BallView, type PlayerView } from './anim';
import { Character } from './character';
import { ballMesh, Fx } from './fx';
import { LOOK, toonMat } from './toon';
import { canvas, tex } from './paint';

export interface ViewFrame { players: (PlayerView & { i: number; team: number })[]; ball: BallView & { vx: number; vy: number; vz: number; wx: number; wy: number; wz: number; shot?: unknown } }
export type CamMode = 'broadcast' | 'close' | 'sideline' | 'end' | 'player';
export interface CamOpts { mode: CamMode; distance: number; height: number; shake: number; motion: boolean }
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export class Stage {
  r: THREE.WebGLRenderer; scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(34, 1.6, 0.2, 160); arena!: Arena; chars: Character[] = []; anims: Animator[] = []; ball: ReturnType<typeof ballMesh>; ballM!: THREE.Mesh; ballShadow: THREE.Mesh; fx = new Fx(); quality: number; markers: THREE.Mesh[] = []; time = 0; shake = 0; look = V(0, 0.8, 0); pos = V(0, 12, 18); fov = 34; zoom = 1; cine: null | { t: number; dur: number; f: (t: number, s: Stage) => { p: THREE.Vector3; l: THREE.Vector3; fov?: number } } = null; hitstop = 0; ghosts: THREE.Group[] = []; dark = 0; darkT = 0; opts: CamOpts = { mode: 'broadcast', distance: 1, height: 1, shake: 1, motion: false }; teams: TeamSetup[] = []; mirrorOn = true; confetti: THREE.InstancedMesh | null = null; confT = 0; dpr = 1; w = 1; h = 1; frameMs = 16; lastPR = 1;
  constructor(canvasEl: HTMLCanvasElement, quality: number) {
    this.quality = quality; this.r = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true, stencil: true, powerPreference: 'high-performance' }); this.r.setClearColor('#0b0c14'); this.r.info.autoReset = false; this.scene.add(this.fx.root);
    this.ball = ballMesh(); this.ballM = this.ball.mesh; this.ballM.renderOrder = 2; this.scene.add(this.ballM); const br = this.ballM.clone(); br.layers.set(2); br.name = 'ballmirror'; this.scene.add(br);
    const [c, g] = canvas(64, 64); g.fillStyle = 'rgba(2,3,10,.8)'; g.beginPath(); g.arc(32, 32, 30, 0, 7); g.fill(); this.ballShadow = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.46), new THREE.MeshBasicMaterial({ map: tex(c), transparent: true, depthWrite: false })); this.ballShadow.rotation.x = -Math.PI / 2; this.ballShadow.position.y = 0.015; this.scene.add(this.ballShadow);
    this.resize();
  }
  resize() { this.w = innerWidth; this.h = innerHeight; const cap = [1, 1.5, 2][this.quality]; this.dpr = Math.min(devicePixelRatio || 1, cap) * this.lastPR; this.r.setPixelRatio(this.dpr); this.r.setSize(this.w, this.h, false); this.cam.aspect = this.w / this.h; this.cam.updateProjectionMatrix(); LOOK.uAspect.value = this.cam.aspect; LOOK.uDot.value = Math.max(2.6, (Math.min(this.w, this.h) / 150) * this.dpr); if (this.arena) this.r.getDrawingBufferSize(this.arena.floorMat.uniforms.uRes.value); }
  /** Drop resolution, then reflections, if the device cannot hold frame rate. */
  adapt(ms: number) { this.frameMs = lerp(this.frameMs, ms, 0.03); if (this.time < 4) return; if (this.frameMs > 21 && this.lastPR > 0.62) { this.lastPR -= 0.12; this.frameMs = 16; this.resize(); } else if (this.frameMs > 24 && this.mirrorOn) { this.mirrorOn = false; this.frameMs = 16; this.arena.floorMat.uniforms.uGlossy.value = 0; } }
  load(arena: ArenaDef, teams: [TeamSetup, TeamSetup], logo: HTMLImageElement | null, outfield = 4) {
    this.arena?.dispose(); this.clearPlayers(); this.teams = teams; this.arena = new Arena(arena, this.r, this.quality, logo, teams[0].colors); this.scene.add(this.arena.root); this.mirrorOn = this.quality > 0; this.resize();
    for (const t of teams) t.players.slice(0, outfield + 1).forEach((p, i) => { const c = new Character(p.look as Look, t.colors, { gk: i === 0, lite: this.quality < 2, number: p.number, name: p.name }); this.scene.add(c.group); this.chars.push(c); this.anims.push(new Animator(c)); });
    const cols = ['#ffee00', '#19d3ff', '#ff2f92', '#8dff3a']; for (let i = 0; i < 4; i++) { const [c, g] = canvas(128, 128); g.lineWidth = 15; g.strokeStyle = '#0c0a10'; g.beginPath(); g.arc(64, 64, 50, 0, 7); g.stroke(); g.lineWidth = 8; g.strokeStyle = cols[i]; g.beginPath(); g.arc(64, 64, 50, 0, 7); g.stroke(); g.fillStyle = cols[i]; g.strokeStyle = '#0c0a10'; g.lineWidth = 4; g.beginPath(); g.moveTo(64, 128); g.lineTo(50, 106); g.lineTo(78, 106); g.closePath(); g.fill(); g.stroke(); const m = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 1.35), new THREE.MeshBasicMaterial({ map: tex(c), transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = 0.02; m.renderOrder = 1; const a = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.26, 3), toonMat({ color: cols[i], emissive: 1.2 })); a.rotation.x = Math.PI; a.name = 'arrow'; const h = new THREE.Group(); h.add(m, a); this.scene.add(h); this.markers.push(h as never); }
    this.look.set(0, 0.8, 0); this.time = 0; this.frameMs = 16;
  }
  clearPlayers() { this.chars.forEach((c) => c.dispose()); this.chars = []; this.anims = []; this.markers.forEach((m) => m.removeFromParent()); this.markers = []; }

  // ------------------------------------------------------------------- events
  onEvents(ev: SimEvent[], f: ViewFrame) {
    const X = (e: SimEvent) => e.x ?? 0, Y = (e: SimEvent) => e.y ?? 0.2, Z = (e: SimEvent) => e.z ?? 0, col = (e: SimEvent) => this.teams[f.players[e.p ?? 0]?.team ?? 0].colors.primary, c = this.arena.crowd, bump = (v: number) => { c.target = Math.min(1, Math.max(c.target, v)); };
    const N = { d: 0, nx: 0, nz: 0 };
    for (const e of ev) switch (e.type) {
      case 'kick': if (e.s?.startsWith('shot') || e.s === 'mayhem') { this.fx.burst(X(e), Y(e), Z(e), 1.5 + (e.v ?? 20) * 0.03); this.fx.streaks(X(e), Y(e), Z(e), e.n ? 9 : 5, 6, e.n ? '#ff2f92' : '#ffee00'); this.shake = Math.max(this.shake, 0.16 + (e.v ?? 0) * 0.005); if (e.n) this.hitstop = 0.045; bump(0.55); } else { this.fx.burst(X(e), Y(e), Z(e), 0.65, '#ffffff'); } break;
      case 'mayhemshot': this.fx.burst(X(e), Y(e), Z(e), 4, '#ff2f92'); this.fx.streaks(X(e), Y(e), Z(e), 18, 11, '#ffee00'); this.shake = 0.8; this.hitstop = 0.09; break;
      case 'wall': if ((e.v ?? 0) > 3) { arenaSDF(X(e), Z(e), N); this.fx.wallHit(X(e), Y(e), Z(e), N.nx, N.nz, e.v!); if (e.v! > 9) { this.fx.burst(X(e) + N.nx * 0.2, Y(e), Z(e) + N.nz * 0.2, 0.7 + e.v! * 0.035); this.shake = Math.max(this.shake, e.v! * 0.007); } } break;
      case 'post': this.fx.burst(X(e), Y(e), Z(e), 1.8, '#ffffff'); this.shake = Math.max(this.shake, 0.35); bump(0.8); break;
      case 'net': this.arena.punch(X(e), Y(e), Z(e), e.v ?? 10); break;
      case 'tackle': this.fx.dust(X(e), Z(e), 5, 0.42); this.fx.burst(X(e), 0.3, Z(e), e.s === 'poke' ? 0.6 : 1.3, '#ffffff'); if (e.s !== 'poke') this.shake = Math.max(this.shake, 0.18); break;
      case 'slide': { const p = f.players[e.p!]; this.fx.dust(p.x, p.z, 4, 0.4, p.vx, p.vz); break; }
      case 'save': bump(e.n ? 0.95 : 0.6); this.fx.burst(X(e), Y(e), Z(e), e.n ? 2.3 : 1.3, '#ffffff'); if (e.n) { this.hitstop = 0.05; this.shake = Math.max(this.shake, 0.3); } break;
      case 'parry': case 'block': case 'deflect': this.fx.burst(X(e), Y(e), Z(e), 0.9, '#ffffff'); break;
      case 'ankle': bump(1); this.fx.dust(X(e), Z(e), 7, 0.5); this.hitstop = e.s === 'fall' ? 0.05 : 0.025; break;
      case 'nutmeg': bump(1); this.hitstop = 0.05; break;
      case 'goal': bump(1); c.wave = -26; this.fx.burst(X(e), Y(e), Z(e), 3.6, col(e)); this.fx.streaks(X(e), Y(e), Z(e), 16, 10, col(e)); this.shake = 0.6; this.party(e.team ?? 0); break;
      case 'counter': bump(1); this.fx.burst(X(e), Y(e), Z(e), 4); this.shake = 0.8; this.hitstop = 0.1; break;
      case 'mayhem': bump(1); break;
      case 'level': bump(0.8); break;
    }
  }
  party(team: number) { if (!this.confetti) { this.confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.16, 0.09), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), this.quality ? 260 : 120); this.confetti.frustumCulled = false; this.scene.add(this.confetti); } const t = this.teams[team].colors, C = [t.primary, t.accent, '#ffee00', '#ffffff'].map((q) => new THREE.Color(q)); for (let i = 0; i < this.confetti.count; i++) this.confetti.setColorAt(i, C[i % 4]); this.confetti.instanceColor!.needsUpdate = true; this.confT = 6.5; this.confetti.visible = true; }

  // -------------------------------------------------------------------- frame
  update(f: ViewFrame, dt: number, info: { controlled: { i: number; user: number }[]; attack: number; focus?: number; levels: number[]; ghosts?: number }) {
    this.time += dt; LOOK.uTime.value = this.time; const b = f.ball;
    f.players.forEach((p, k) => { const c = this.chars[k]; if (!c) return; c.group.visible = !p.out; if (p.out) return; this.anims[k].update(p, b, dt, b.ctrl === p.i); const g = c.u.uGlowA; g.value = lerp(g.value, info.levels[p.team] >= 2 ? 0.55 + Math.sin(this.time * 9) * 0.2 : info.levels[p.team] >= 1 ? 0.22 : 0, 0.1); if (p.sprint && hyp(p.vx, p.vz) > 7 && Math.random() < dt * 5) this.fx.dust(p.x - p.vx * 0.05, p.z - p.vz * 0.05, 1, 0.2); });
    // ball
    this.ballM.position.set(b.x, b.y, b.z); const w = hyp(b.wx, b.wy, b.wz); if (w > 0.01) this.ballM.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(V(b.wx / w, b.wy / w, b.wz / w), Math.min(w, 45) * dt)); const br = this.scene.getObjectByName('ballmirror')!; br.position.set(b.x, -b.y, b.z); br.quaternion.copy(this.ballM.quaternion); this.ballShadow.position.set(b.x + b.y * 0.12, 0.016, b.z - b.y * 0.16); const ss = clamp(1 - b.y * 0.08, 0.45, 1); this.ballShadow.scale.setScalar(ss); (this.ballShadow.material as THREE.MeshBasicMaterial).opacity = clamp(1 - b.y * 0.1, 0.35, 1);
    const sp = hyp(b.vx, b.vy, b.vz), hot = info.attack >= 0 && info.levels[info.attack] >= 2; this.ball.u.uHot.value = lerp(this.ball.u.uHot.value, hot || sp > 26 ? 1 : 0, 0.12); this.fx.ribbon(b.x, b.y, b.z, b.shot ? sp + 5 : sp - 3, this.cam, b.shot ? '#ffee00' : hot ? '#ff2f92' : '#ffffff', b.held < 0);
    // who am I
    this.markers.forEach((m, i) => { const c = info.controlled.find((q) => q.user === i), p = c && f.players[c.i]; m.visible = !!p && !this.cine; if (p) { m.position.set(p.x, 0, p.z); m.children[0].rotation.z = p.face + Math.PI; const ar = m.children[1]; ar.position.set(0, p.y + (this.chars[c!.i]?.scale ?? 1) * 1.98 + 0.28 + Math.sin(this.time * 6) * 0.05, 0); ar.rotation.y = this.time * 2; } });
    this.darkT = lerp(this.darkT, this.dark, 1 - Math.exp(-dt * 7)); LOOK.uDark.value = this.darkT < 0.004 ? 0 : this.darkT;
    if (this.confetti && this.confT > 0) { this.confT -= dt; const m = new THREE.Matrix4(), q = new THREE.Quaternion(), T = 6.5 - this.confT; for (let i = 0; i < this.confetti.count; i++) { const h1 = (i * 0.618) % 1, h2 = (i * 0.7548) % 1, y = 11 - (T * (1.5 + h2 * 1.1) - h1 * 4); q.setFromEuler(new THREE.Euler(T * 4 + i, T * 3 * h1 + i, i)); m.compose(V((h1 - 0.5) * 34 + Math.sin(T * 1.6 + i) * 0.5, Math.max(0.03, y), (h2 - 0.5) * 19), q, V(1, 1, 1)); this.confetti.setMatrixAt(i, m); } this.confetti.instanceMatrix.needsUpdate = true; if (this.confT <= 0) this.confetti.visible = false; }
    this.arena.update(dt, this.time); this.fx.update(dt); this.camera(f, dt, info);
  }
  private camera(f: ViewFrame, dt: number, info: { controlled: { i: number; user: number }[]; attack: number; focus?: number }) {
    const b = f.ball, o = this.opts, me = info.controlled.length === 1 ? f.players[info.controlled[0].i] : null; this.shake = Math.max(0, this.shake - dt * (1.5 + this.shake * 2.5)); const sk = o.motion ? 0 : this.shake * this.shake * o.shake, jx = (Math.sin(this.time * 61) + Math.sin(this.time * 97)) * sk * 0.35, jy = Math.sin(this.time * 83) * sk * 0.35;
    if (this.cine) { this.cine.t += dt; const c = this.cine.f(this.cine.t, this); this.cam.position.copy(c.p); this.cam.position.x += jx; this.cam.position.y += jy; this.cam.up.set(0, 1, 0); this.cam.lookAt(c.l); this.setFov(c.fov ?? 34); if (this.cine.t >= this.cine.dur) this.cine = null; return; }
    const lead = clamp(b.vx * 0.13, -2.4, 2.4), follow = o.mode === 'player' && me ? me : null; let fx = follow ? follow.x + Math.sin(follow.face) * 2 : b.x * 0.93 + lead + (info.attack >= 0 ? (info.attack ? -1 : 1) * 1.1 : 0), fz = follow ? follow.z : b.z * 0.62; if (me && !follow) { fx = lerp(fx, me.x, 0.24); fz = lerp(fz, me.z * 0.62, 0.24); } const gap = me ? Math.abs(me.x - b.x) : 0;
    const k = 1 - Math.exp(-dt * (o.motion ? 2.2 : 3.6)); this.look.x = lerp(this.look.x, clamp(fx, -14.5, 14.5), k); this.look.z = lerp(this.look.z, clamp(fz, -5, 5), k * 0.8); this.look.y = lerp(this.look.y, 0.7 + clamp(b.y - 2.4, 0, 4) * 0.35 + 0.35, k * 0.6);
    // fit: enough court to plan a pass on any screen shape
    const asp = this.cam.aspect, near = Math.abs(b.x) > 11 ? 0.93 : 1, tz = o.motion ? 1 : near * (1 + clamp((gap - 6) * 0.04, 0, 0.3)); this.zoom = lerp(this.zoom, tz, 1 - Math.exp(-dt * 1.3)); const base = { broadcast: 1, close: 0.76, sideline: 0.92, end: 1, player: 0.84 }[o.mode] * o.distance * this.zoom; const halfV = Math.max(4.7, 8.4 / asp) * base, fov = o.mode === 'close' ? 40 : 33, dist = halfV / Math.tan((fov * Math.PI) / 360); const tilt = (o.mode === 'sideline' ? 0.36 : o.mode === 'close' ? 0.42 : 0.53) * o.height, L = this.look;
    if (o.mode === 'end') { const s = 1; this.pos.set(L.x - s * dist * Math.cos(0.5), L.y + dist * Math.sin(0.5), L.z * 0.8); } else { const yaw = 0.075 - L.x * 0.0065; this.pos.set(L.x + Math.sin(yaw) * dist * 0.6, L.y + Math.sin(tilt) * dist, L.z + Math.cos(tilt) * dist); }
    this.cam.position.copy(this.pos); this.cam.position.x += jx; this.cam.position.y += jy; this.cam.up.set(0, 1, 0); this.cam.lookAt(L.x + jx * 0.6, L.y, L.z); this.setFov(fov);
  }
  private setFov(f: number) { if (Math.abs(this.cam.fov - f) > 0.01) { this.cam.fov = f; this.cam.updateProjectionMatrix(); } }
  /** Move the camera with a shot function for a while. */
  shoot(dur: number, f: NonNullable<Stage['cine']>['f']) { this.cine = { t: 0, dur, f }; }

  // afterimages for tricks and Mayhem
  ghost(k: number, col: string) { const c = this.chars[k]; if (!c || this.ghosts.length > 7) return; const src = c.mesh, g = new THREE.Group(), p = src.geometry.attributes.position.count, out = new Float32Array(p * 3), t = V(); src.updateMatrixWorld(true); src.skeleton.update(); for (let i = 0; i < p; i++) { src.getVertexPosition(i, t); t.applyMatrix4(src.matrixWorld); out[i * 3] = t.x; out[i * 3 + 1] = t.y; out[i * 3 + 2] = t.z; } const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(out, 3)); geo.setIndex(src.geometry.index); const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.55, depthWrite: false })); m.frustumCulled = false; g.add(m); g.userData.t = 0; this.scene.add(g); this.ghosts.push(g); }
  render(dt: number) {
    for (const g of this.ghosts) { g.userData.t += dt; const m = g.children[0] as THREE.Mesh; (m.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - g.userData.t / 0.45); if (g.userData.t > 0.45) { m.geometry.setIndex(null); m.geometry.dispose(); (m.material as THREE.Material).dispose(); g.removeFromParent(); } } this.ghosts = this.ghosts.filter((g) => g.userData.t <= 0.45);
    LOOK.uOutline.value = 0.0032; this.r.info.reset();
    if (this.mirrorOn) { this.cam.layers.set(2); const c = this.r.getClearColor(new THREE.Color()).clone(); this.r.setRenderTarget(this.arena.mirrorRT); this.r.setClearColor(0, 0); this.r.clear(); this.scene.updateMatrixWorld(); this.r.render(this.scene, this.cam); this.r.setRenderTarget(null); this.r.setClearColor(c, 1); this.cam.layers.set(0); }
    this.r.render(this.scene, this.cam);
  }
  viewOf(ps: PlayerState[]) { return ps; }
}
void BALL; void COURT;
