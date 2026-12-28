import * as THREE from 'three';
import { TRICKS, TRICK_INDEX } from '../config/tricks';
import type { BallState, PlayerState } from '../sim/types';
import { angDiff, clamp, heading, hyp, lerp, smooth, wrap } from '../sim/math';
import type { Character } from './character';
import { ACTS, compile, FIELDS, KICKS, sample, TRICK_POSES, type Field, type Pose, type Track } from './poses';

export type PlayerView = Pick<PlayerState, 'x' | 'y' | 'z' | 'vx' | 'vz' | 'face' | 'act' | 'foot' | 'touchT' | 'sinceTouch' | 'jockey' | 'close' | 'sprint' | 'gk' | 'charging' | 'charge' | 'stamina' | 'stun' | 'out'>;
export type BallView = Pick<BallState, 'x' | 'y' | 'z' | 'ctrl' | 'held'>;
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const zero = () => Object.fromEntries(FIELDS.map((f) => [f, 0])) as Pose;
const MIRROR: Partial<Record<Field, [Field, number]>> = {}; for (const f of FIELDS) { if (/^[rl](as|aa|ae|at|ff|fu|fo|fp|h)$/.test(f)) MIRROR[f] = [((f[0] === 'r' ? 'l' : 'r') + f.slice(1)) as Field, 1]; else if (['ps', 'ry', 'rz', 'cy', 'cz', 'hy', 'yaw'].includes(f)) MIRROR[f] = [f, -1]; }

interface Foot { planted: boolean; x: number; z: number; fx: number; fz: number; lift: number; step: number; lx: number; ly: number; lz: number; pitch: number; yaw: number }
const ANK = 0.09;
const _a = V(), _b = V(), _c = V(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = Q(), _q2 = Q(), _e = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);
/** Rotation carrying a rest (direction, pole) frame onto a wanted one. */
function aim(out: THREE.Quaternion, rd: THREE.Vector3, rp: THREE.Vector3, d: THREE.Vector3, p: THREE.Vector3) {
  const f = (m: THREE.Matrix4, u: THREE.Vector3, v: THREE.Vector3) => { _a.crossVectors(u, v).normalize(); _b.crossVectors(_a, u); return m.makeBasis(u, _b, _a); };
  f(_m, rd, rp).transpose(); f(_m2, d, p).multiply(_m); return out.setFromRotationMatrix(_m2);
}

/** Procedural animation: world-locked feet, IK legs, layered action poses. */
export class Animator {
  c: Character; phase = Math.random(); feet: Foot[]; pose = zero(); loco = zero(); w = 0; track: Track | null = null; tmode: 'kick' | 'unit' | 'trick' = 'unit'; tside = 1; lastAct: unknown = null; lastPose: Partial<Pose> = {}; seed = Math.random() * 10; time = 0; px = 0; pz = 0; init = false; lean = 0; roll = 0; pvx = 0; pvz = 0; sway = V(); headP = V(); air = 0; expr = 0; footWorld = [V(), V()]; skeletonDebug = false;
  world: THREE.Quaternion[] = Array.from({ length: 21 }, Q); pos: THREE.Vector3[] = Array.from({ length: 21 }, V);
  rd: Record<string, THREE.Vector3>; Z = new THREE.Vector3(0, 0, 1);
  constructor(c: Character) { this.c = c; const f = (): Foot => ({ planted: true, x: 0, z: 0, fx: 0, fz: 0, lift: 0, step: 1, lx: 0, ly: ANK, lz: 0, pitch: 0, yaw: 0 }); this.feet = [f(), f()]; const r = c.rest, d = (a: number, b: number) => r[b].clone().sub(r[a]).normalize(); this.rd = { uL: d(6, 7), fL: d(7, 8), uR: d(14, 15), fR: d(15, 16), tL: d(9, 10), sL: d(10, 11), tR: d(17, 18), sR: d(18, 19) }; }

  update(p: PlayerView, b: BallView, dt: number, mine: boolean) {
    const c = this.c, S = c.scale, P = this.pose; this.time += dt; if (dt <= 0) dt = 1e-4;
    if (!this.init || hyp(p.x - this.px, p.z - this.pz) > 2.5) { this.init = true; this.feet.forEach((f, i) => { const s = i ? -1 : 1; f.x = p.x + Math.cos(p.face) * 0.12 * s; f.z = p.z - Math.sin(p.face) * 0.12 * s; f.planted = true; f.step = 1; }); this.pvx = p.vx; this.pvz = p.vz; }
    // measured velocity keeps the feet honest whatever the simulation did
    const mvx = clamp((p.x - this.px) / dt, -14, 14), mvz = clamp((p.z - this.pz) / dt, -14, 14), jump = hyp(mvx - p.vx, mvz - p.vz) > 4; const vx = jump ? p.vx : lerp(p.vx, mvx, 0.5), vz = jump ? p.vz : lerp(p.vz, mvz, 0.5); this.px = p.x; this.pz = p.z;
    const act = p.act, a = act.type, v = hyp(vx, vz);
    // ---- pick the action track
    if (act !== this.lastAct && (a !== (this.lastAct as { type?: string })?.type || act.t < 0.05)) this.choose(p);
    this.lastAct = act;
    const active = a !== 'none' && !!this.track, tail = act.dur - act.t; const want = active && tail > 0.09 ? 1 : 0; this.w += clamp(want - this.w, -dt * 7.5, dt * 14);
    const yawA = p.face + 0; const fx = Math.sin(yawA), fz = Math.cos(yawA), lx = fz, lz = -fx; // forward and left in world space
    // ---- locomotion
    const L = this.loco, sf = clamp(v / 7.5, 0, 1.15), vf = vx * fx + vz * fz, vl = vx * lx + vz * lz;
    const ax = (vx - this.pvx) / dt, az = (vz - this.pvz) / dt, k8 = 1 - Math.exp(-dt * 8); this.pvx = vx; this.pvz = vz; this.lean = lerp(this.lean, clamp((ax * fx + az * fz) * 0.011, -0.3, 0.32), k8); this.roll = lerp(this.roll, clamp(-(ax * lx + az * lz) * 0.013, -0.42, 0.42), k8);
    const freq = v < 0.25 ? 0 : 0.8 + 0.27 * Math.pow(v, 0.8), duty = clamp(0.66 - 0.055 * v, 0.25, 0.62); this.phase = (this.phase + freq * dt) % 1;
    const airborne = p.y > 0.12, stanceW = p.jockey && !mine ? 0.2 : p.gk && v < 3 ? 0.2 : v < 0.4 ? 0.125 : lerp(0.105, 0.045, clamp(sf, 0, 1)), low = p.jockey && !mine ? 0.13 : p.gk && !p.charging ? 0.12 : 0;
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i], s = i ? -1 : 1, ph = (this.phase + i * 0.5) % 1; const nx = p.x + lx * stanceW * s * S, nz = p.z + lz * stanceW * s * S; let wx: number, wy = ANK * S, wz: number, pitch = 0;
      if (freq > 0) {
        const T = 1 / freq, st = duty * T;
        if (ph < duty) { if (!f.planted) { f.planted = true; f.x = f.fx; f.z = f.fz; } const u = ph / duty; wx = f.x; wz = f.z; if (hyp(wx - nx, wz - nz) > 0.78) { f.x = wx = nx + (wx - nx) * 0.8; f.z = wz = nz + (wz - nz) * 0.8; } pitch = u < 0.2 ? -0.28 * sf * (1 - u / 0.2) : u > 0.55 ? ((u - 0.55) / 0.45) * (0.35 + 0.65 * sf) : 0; if (pitch > 0) wy += Math.sin(pitch) * 0.125 * S; f.lift = 0; }
        else {
          if (f.planted) { f.planted = false; f.fx = f.x; f.fz = f.z; f.lx = f.x; f.lz = f.z; f.ly = wy; }
          const u = (ph - duty) / (1 - duty), rem = (1 - u) * (1 - duty) * T, tx = nx + vx * (rem + st * 0.46), tz = nz + vz * (rem + st * 0.46); const e = smooth(u) * 0.75 + u * 0.25; wx = lerp(f.lx, tx, e); wz = lerp(f.lz, tz, e); f.fx = tx; f.fz = tz; const back = vf < -0.5 ? 0.35 : 1, hi = (0.07 + 0.5 * sf * back) * Math.pow(Math.sin(Math.PI * Math.min(1, Math.pow(u, 0.78))), 1.15); wy += hi * S; pitch = back * lerp(0.9 * sf + 0.35, -0.3 * sf, smooth(u * 1.15)); f.lift = hi;
        }
      } else { // standing: shuffle a foot only when it is out of place
        const other = this.feet[1 - i], off = hyp(f.x - nx, f.z - nz); if (f.step >= 1 && !f.planted) { f.planted = true; }
        if (f.step >= 1 && other.step >= 1 && off > 0.13) { f.step = 0; f.lx = f.x; f.lz = f.z; }
        if (f.step < 1) { f.step = Math.min(1, f.step + dt / 0.17); const e = smooth(f.step); f.x = lerp(f.lx, nx, e); f.z = lerp(f.lz, nz, e); wy += Math.sin(Math.PI * f.step) * 0.08 * S; pitch = Math.sin(Math.PI * f.step) * 0.3; } wx = f.x; wz = f.z;
      }
      const dx = (wx - p.x) / S, dz = (wz - p.z) / S; let ff = dx * fx + dz * fz, fo = (dx * lx + dz * lz) * s, fu = wy / S;
      if (airborne) { const k = clamp((p.y - 0.1) * 4, 0, 1); ff = lerp(ff, i ? 0.12 : -0.22, k); fu = lerp(fu, i ? 0.32 : 0.22, k); fo = lerp(fo, 0.1, k); pitch = lerp(pitch, 0.6, k); f.planted = false; }
      // legs never cross through each other
      fo = Math.max(fo, 0.018 + (v < 1 ? 0.05 : 0)); if (i) { L.rff = ff; L.rfu = fu; L.rfo = fo; L.rfp = pitch; } else { L.lff = ff; L.lfu = fu; L.lfo = fo; L.lfp = pitch; }
    }
    const cyc = Math.sin(this.phase * Math.PI * 2 + 0.6), breathe = Math.sin(this.time * 2.1 + this.seed), back = vf < -0.6 ? -1 : 1, amp = clamp(v / 6.5, 0, 1.1) * back;
    L.py = -0.035 - low - 0.055 * clamp(sf, 0, 1) - (p.charging ? 0.03 : 0) + Math.cos(this.phase * Math.PI * 4 - 1.2) * 0.022 * clamp(v / 3, 0, 1) + breathe * 0.003; L.pf = 0; L.ps = 0; L.rx = 0.05 + clamp(vf, -4, 9) * 0.021 + this.lean + low * 0.7; L.ry = cyc * 0.16 * amp; L.rz = this.roll * 0.9 + Math.cos(this.phase * Math.PI * 2) * 0.03 * amp; L.cx = 0.05 + low * 0.9 + sf * 0.06 + breathe * 0.012 - Math.max(0, -this.lean) * 0.8; L.cy = -cyc * 0.34 * amp; L.cz = -this.roll * 0.4; L.hx = -L.rx * 0.6 - L.cx * 0.5; L.yaw = 0; L.rh = L.lh = 0;
    // look at the ball
    const bx = b.x - p.x, bz = b.z - p.z, bd = hyp(bx, bz); L.hy = bd > 0.4 ? clamp(angDiff(p.face, heading(bx, bz)), -1.05, 1.05) * 0.75 - L.cy * 0.6 : 0; if (bd < 1.4) L.hx += 0.26 * (1 - sf * 0.6); else L.hx -= clamp((b.y - 1.4) * 0.12, 0, 0.5);
    const el = lerp(0.42, 1.62, clamp(v / 5, 0, 1)), sw = 0.16 + 0.98 * Math.abs(amp), wide = (mine ? 0.26 : 0) + low * 3.4 + Math.abs(this.roll) * 0.7 + (airborne ? 0.6 : 0);
    // right arm swings with the left leg (left foot leads when sin > 0)
    L.ras = cyc * sw * 0.9 * Math.sign(amp || 1) * (v > 0.4 ? 1 : 0) - 0.12 + low; L.las = -cyc * sw * 0.9 * Math.sign(amp || 1) * (v > 0.4 ? 1 : 0) - 0.12 + low; L.raa = 0.2 + wide; L.laa = 0.2 + wide; L.rae = el + Math.max(0, L.ras) * 0.45; L.lae = el + Math.max(0, L.las) * 0.45; L.rat = 0.35 * sf; L.lat = 0.35 * sf; if (p.stamina < 0.2 && v < 1) { L.cx += 0.35; L.py -= 0.06; }

    // ---- layer the action over it
    const track = this.track, w = smooth(this.w); const T: Partial<Pose> = this.lastPose;
    if (track && active) { const u = this.tmode === 'kick' ? (act.t < act.contact ? act.t / act.contact : 1 + (act.t - act.contact) / 0.3) : clamp(act.t / (act.type === 'celebrate' || act.type === 'sad' ? 9 : act.dur), 0, 1); const ch = compile(track); for (const f of FIELDS) { const cc = ch[f]; if (!cc) { delete T[f]; continue; } T[f] = sample(cc, u); } }
    if (this.w <= 0) { this.track = null; for (const f of FIELDS) delete T[f]; }
    const m = this.tside < 0, k28 = 1 - Math.exp(-dt * 26), snap = active && act.t < 0.3 ? 1 - Math.exp(-dt * 60) : k28; const fr = { air: !!track?.air && w > 0, ff: [0, 0], fu: [0, 0], fo: [0, 0], has: [false, false] };
    for (const f of FIELDS) { let tv = T[f], src: Field = f; if (m && MIRROR[f]) { const [g, sg] = MIRROR[f]!; src = g; tv = T[g] === undefined ? undefined : T[g]! * sg; } void src; const isFoot = f[1] === 'f' && (f[0] === 'r' || f[0] === 'l'); if (isFoot) { const i = f[0] === 'l' ? 0 : 1; if (f === 'rfp' || f === 'lfp') { P[f] = tv === undefined ? L[f] : lerp(L[f], tv, w); continue; } P[f] = L[f]; if (tv !== undefined) { fr.has[i] = true; if (f[2] === 'f') fr.ff[i] = tv; else if (f[2] === 'u') fr.fu[i] = tv; else fr.fo[i] = tv; } else { if (f[2] === 'f') fr.ff[i] = fr.air ? 0 : L[f]; else if (f[2] === 'u') fr.fu[i] = fr.air ? -0.8 : L[f]; else fr.fo[i] = fr.air ? 0 : L[f]; } continue; } const goal = tv === undefined ? L[f] : lerp(L[f], tv, w); if (f === 'yaw') { P.yaw = goal; continue; } P[f] += (goal - P[f]) * snap; }
    if (act.type === 'dive') this.dive(p, P, fr, w); if (act.type === 'save') { P.rh = P.lh = w; if (act.h < 0.7) { P.py = lerp(P.py, -0.5, w); P.cx = lerp(P.cx, 0.5, w); } else if (act.h > 1.6) { P.cx = lerp(P.cx, -0.1, w); } }

    // ---- solve the skeleton in root space
    const W = this.world, O = this.pos, r = c.rest; const g = c.group; g.position.set(p.x, p.y, p.z); g.rotation.y = p.face + P.yaw; g.updateMatrixWorld();
    const hipY = c.dims.hip; W[0].setFromEuler(_e.set(P.rx, P.ry, P.rz, 'YXZ')); O[0].set(-P.ps, r[0].y + P.py, P.pf - Math.sin(P.rx) * 0.02);
    // keep a planted leg from over-reaching: sink the pelvis instead of stretching
    if (!fr.air) for (let i = 0; i < 2; i++) { const s = i ? -1 : 1, fo = i ? P.rfo : P.lfo, ff = i ? P.rff : P.lff, fu = i ? P.rfu : P.lfu; if (this.feet[i].planted || freq === 0) { _c.set((r[9].x) * s, r[9].y - r[0].y, 0).applyQuaternion(W[0]).add(O[0]); const mx = c.dims.thigh + c.dims.shin - 0.006, hd = hyp(_c.x - fo * s, _c.z - ff), rise = Math.sqrt(Math.max(0.05, mx * mx - hd * hd)); if (_c.y - fu > rise) O[0].y -= _c.y - fu - rise; } }
    const child = (i: number, pi: number) => { _c.copy(r[i]).sub(r[pi]).applyQuaternion(W[pi]); O[i].copy(O[pi]).add(_c); };
    child(1, 0); W[1].copy(W[0]).multiply(_q.setFromEuler(_e.set(P.cx * 0.45, P.cy * 0.45, P.cz * 0.5, 'YXZ'))); child(2, 1); W[2].copy(W[1]).multiply(_q.setFromEuler(_e.set(P.cx * 0.55, P.cy * 0.55, P.cz * 0.5, 'YXZ')));
    child(3, 2); W[3].copy(W[2]).multiply(_q.setFromEuler(_e.set(P.hx * 0.4, P.hy * 0.4, 0, 'YXZ'))); child(4, 3); W[4].copy(W[3]).multiply(_q.setFromEuler(_e.set(P.hx * 0.6, P.hy * 0.6, 0, 'YXZ')));
    const inv = _q2.setFromAxisAngle(UP, -(p.face + P.yaw)).clone(), ballL = V().set((b.x - p.x) / S, (b.y - p.y) / S, (b.z - p.z) / S).applyQuaternion(inv);
    // arms
    for (const s of [1, -1]) {
      const o = s > 0 ? 5 : 13, L_ = s > 0; const sw2 = L_ ? P.las : P.ras, ab = L_ ? P.laa : P.raa, e = L_ ? P.lae : P.rae, tw = L_ ? P.lat : P.rat, h = L_ ? P.lh : P.rh; const raise = clamp(Math.max(ab - 0.9, (sw2 - 1.2) * 0.8), 0, 1);
      child(o, 2); W[o].copy(W[2]).multiply(_q.setFromEuler(_e.set(0, 0, s * raise * 0.32))); child(o + 1, o);
      const d = V().set(s * Math.sin(ab), -Math.cos(ab) * Math.cos(sw2), Math.cos(ab) * Math.sin(sw2)), pl = V().set(-s * (tw * 0.6 + 0.12), Math.sin(sw2) * 0.999 + Math.max(0, Math.sin(ab) - 0.7) * 0.9, Math.cos(sw2)); pl.addScaledVector(d, -pl.dot(d)).normalize(); const f = d.clone().multiplyScalar(Math.cos(e)).addScaledVector(pl, Math.sin(e)), fp = pl.clone().multiplyScalar(Math.cos(e)).addScaledVector(d, -Math.sin(e)); d.applyQuaternion(W[2]); pl.applyQuaternion(W[2]); f.applyQuaternion(W[2]); fp.applyQuaternion(W[2]);
      if (h > 0.01) { // reach for the ball
        const tgt = _c.copy(ballL).add(_a.set(s * 0.13, 0, act.type === 'hold' ? 0.02 : -0.06)).sub(O[o + 1]), u = c.dims.upper, fo = c.dims.fore + 0.07, D = clamp(tgt.length(), 0.18, u + fo - 0.01), dir = tgt.normalize().clone(), pole = V().set(s * 0.8, -0.7, -0.35); pole.addScaledVector(dir, -pole.dot(dir)).normalize(); const ca = clamp((u * u + D * D - fo * fo) / (2 * u * D), -1, 1), sa = Math.sqrt(1 - ca * ca), ud = dir.clone().multiplyScalar(ca).addScaledVector(pole, sa), el2 = ud.clone().multiplyScalar(u), fd = dir.clone().multiplyScalar(D).sub(el2).normalize(); d.lerp(ud, h).normalize(); f.lerp(fd, h).normalize(); pl.copy(f).addScaledVector(d, -f.dot(d)); if (pl.lengthSq() < 1e-4) pl.copy(pole).negate(); pl.normalize(); fp.copy(d).negate().addScaledVector(f, f.dot(d)); if (fp.lengthSq() < 1e-4) fp.copy(pl); fp.normalize(); }
      aim(W[o + 1], L_ ? this.rd.uL : this.rd.uR, this.Z, d, pl); child(o + 2, o + 1); aim(W[o + 2], L_ ? this.rd.fL : this.rd.fR, this.Z, f, fp); child(o + 3, o + 2); W[o + 3].copy(W[o + 2]).multiply(_q.setFromEuler(_e.set(0, 0, s * -0.12)));
    }
    // legs
    const con = this.contact(p, b, ballL, mine);
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, o = i ? 17 : 9; child(o, 0); const ff = i ? P.rff : P.lff, fu = i ? P.rfu : P.lfu, fo = i ? P.rfo : P.lfo; let pitch = i ? P.rfp : P.lfp; const t = V().set(fo * s, fu, ff); let shinRel = 0;
      if (w > 0 && (fr.has[i] || fr.air)) { const q = V(); if (fr.air) { q.set(fr.fo[i] * s, fr.fu[i] * (c.dims.thigh + c.dims.shin) / 0.84, fr.ff[i]).applyQuaternion(W[0]).add(O[o]); shinRel = w; } else q.set(fr.fo[i] * s, fr.fu[i], fr.ff[i]); t.lerp(q, w); }
      if (con.w > 0 && con.i === i) { t.lerp(con.t, con.w); pitch = lerp(pitch, con.pitch, con.w); shinRel *= 1 - con.w * 0.6; }
      if (p.y < 0.3) t.y = Math.max(t.y, ANK - p.y / S + Math.max(0, Math.sin(clamp(pitch, 0, 1.4))) * 0.1 * (1 - shinRel));
      const rel = _c.copy(t).sub(O[o]), u = c.dims.thigh, l = c.dims.shin, D = clamp(rel.length(), 0.24, u + l - 0.004), dir = rel.normalize().clone(), pole = V().set(s * 0.12, 0, 1).applyQuaternion(W[0]); pole.y = Math.max(pole.y, -0.6); pole.addScaledVector(dir, -pole.dot(dir)); if (pole.lengthSq() < 0.02) pole.set(0, 1, 0).applyQuaternion(W[0]).addScaledVector(dir, -dir.y); pole.normalize();
      const ca = clamp((u * u + D * D - l * l) / (2 * u * D), -1, 1), sa = Math.sqrt(1 - ca * ca), td = dir.clone().multiplyScalar(ca).addScaledVector(pole, sa), kn = td.clone().multiplyScalar(u), sd = dir.clone().multiplyScalar(D).sub(kn).normalize(); const tp = pole.clone().addScaledVector(td, -pole.dot(td)).normalize(), sp = pole.clone().addScaledVector(sd, -pole.dot(sd)).normalize();
      aim(W[o], i ? this.rd.tR : this.rd.tL, this.Z, td, tp); child(o + 1, o); aim(W[o + 1], i ? this.rd.sR : this.rd.sL, this.Z, sd, sp); child(o + 2, o + 1);
      // foot: level with the floor when standing on it, following the shin in the air
      _q.setFromEuler(_e.set(clamp(pitch, -0.6, 1.5), s * 0.16 + P.ry * 0.3, 0, 'YXZ')); W[o + 2].copy(W[o + 1]).multiply(_q2.setFromEuler(_e.set(0.15 + pitch * 0.5, s * 0.1, 0))); W[o + 2].slerp(_q, 1 - shinRel);
      child(o + 3, o + 2); const heel = clamp(pitch, 0, 0.9) * (1 - shinRel) * clamp(1 - (t.y - ANK - 0.14) * 8, 0, 1); W[o + 3].copy(W[o + 2]).multiply(_q.setFromEuler(_e.set(-heel, 0, 0)));
      this.footWorld[i].copy(O[o + 2]).multiplyScalar(S).applyAxisAngle(UP, p.face + P.yaw).add(g.position);
    }
    // ---- write local rotations
    const par = [-1, 0, 1, 2, 3, 2, 5, 6, 7, 0, 9, 10, 11, 2, 13, 14, 15, 0, 17, 18, 19]; c.bones[0].position.copy(O[0]); for (let i = 0; i < 21; i++) { if (par[i] < 0) c.bones[i].quaternion.copy(W[i]); else c.bones[i].quaternion.copy(_q.copy(W[par[i]]).invert()).multiply(W[i]); }
    // hair reacts to head acceleration
    _c.copy(O[4]).applyAxisAngle(UP, p.face + P.yaw).add(g.position); const hv = _a.copy(_c).sub(this.headP).divideScalar(dt); if (hv.length() > 25) hv.set(0, 0, 0); this.headP.copy(_c); _b.copy(hv).multiplyScalar(-0.021); _b.y += Math.abs(hv.y) * 0.004; _b.applyQuaternion(_q.setFromAxisAngle(UP, -(p.face + P.yaw))).applyQuaternion(_q2.copy(W[4]).invert()); _b.clampLength(0, 0.17); this.sway.lerp(_b, 1 - Math.exp(-dt * 9)); (c.u.uSway.value as THREE.Vector3).copy(this.sway);
    const ex = a === 'celebrate' ? (act.t % 3 < 2 ? 1 : 2) : ['fall', 'trip', 'wallsplat', 'stumble', 'sad', 'spinout', 'nutmegged'].includes(a) ? 3 : a === 'shot' || a === 'bicycle' || a === 'volley' || a === 'slide' || a === 'dive' || a === 'mayhem' ? 1 : a === 'trick' ? 2 : 0; if (ex !== this.expr) { this.expr = ex; c.expression(ex); }
    void wrap; void hipY;
  }

  private choose(p: PlayerView) {
    const a = p.act.type, id = p.act.id; let tr: Track | undefined; this.tmode = 'unit'; this.tside = p.act.side || 1;
    if (a === 'trick') { tr = TRICK_POSES[id]; this.tmode = 'trick'; }
    else if (a === 'celebrate') { tr = ACTS['cele' + (+id || 0) % 8]; this.tside = 1; } else if (a === 'sad') { tr = ACTS['sad' + (+id || 0) % 3]; this.tside = 1; }
    else if (a === 'punt') { tr = KICKS.lob; this.tmode = 'kick'; }
    else if (KICKS[a]) { tr = KICKS[a]; this.tmode = 'kick'; } else tr = ACTS[a];
    if (a === 'wrongfoot' || a === 'spinout' || a === 'stumble' || a === 'fall') this.tside = p.act.side || 1;
    if (a !== 'none') { this.track = tr ?? null; if (!tr && (a === 'dive' || a === 'save')) this.track = { air: a === 'dive', keys: [[0, {}]] }; for (const f of FIELDS) delete this.lastPose[f]; }
  }
  private dive(p: PlayerView, P: Pose, fr: { air: boolean; ff: number[]; fu: number[]; fo: number[]; has: boolean[] }, w: number) {
    const a = p.act, s = a.side, t = a.t, far = clamp(a.reach / 1.4, 0.35, 1), up = smooth(t / 0.2), down = smooth((t - 0.38) / 0.22), rise = smooth((t - 0.72) / 0.3), ang = lerp(0.5, 1.42, far) * lerp(a.h < 0.6 ? 1.15 : 1, 1, 0.3); const air = clamp(a.h - 1.05, -0.62, 0.55);
    P.rz = lerp(P.rz, s * ang * up * (1 - rise * 0.9), w); P.py = lerp(P.py, lerp(lerp(-0.12, air * 0.75, up), -0.72, down) * (1 - rise * 0.75), w); P.cz = lerp(P.cz, s * -0.14 * up, w); P.cx = lerp(P.cx, 0.06, w); P.rx = lerp(P.rx, 0.08, w); const reach = (1 - smooth((t - 0.45) / 0.3)) * w; P.rh = P.lh = reach; P.ras = P.las = lerp(P.ras, 1.6, w * 0.7); P.rae = P.lae = 0.6;
    const lead = s > 0 ? 1 : 0, trail = 1 - lead; fr.air = true; fr.has[0] = fr.has[1] = true; fr.ff[lead] = lerp(0.05, 0.12, up) + rise * 0.2; fr.fu[lead] = lerp(-0.6, -0.8, up) + rise * 0.3; fr.fo[lead] = 0.02; fr.ff[trail] = lerp(0.05, 0.34, up) * (1 - down * 0.5); fr.fu[trail] = lerp(-0.8, -0.55, up) - down * 0.12; fr.fo[trail] = 0.1; if (a.h < 0.45) { fr.fu[lead] = -0.82; }
  }
  /** Which foot should be on the ball right now, and how strongly. */
  private contact(p: PlayerView, b: BallView, ball: THREE.Vector3, mine: boolean): { i: number; w: number; t: THREE.Vector3; pitch: number } {
    const a = p.act, out = { i: 1, w: 0, t: V(), pitch: 0 }; const place = (kind: string, dirx: number, dirz: number) => { const l = hyp(dirx, dirz) || 1, r = 0.17 / this.c.scale; if (kind === 'sole') { out.t.set(ball.x, ball.y + r + 0.09, ball.z - 0.09); out.pitch = -0.1; } else if (kind === 'heel') { out.t.set(ball.x, Math.max(ANK, ball.y - 0.02), ball.z + r + 0.07); out.pitch = 0.25; } else { out.t.set(ball.x - (dirx / l) * (r + 0.1), Math.max(ANK, ball.y - 0.05), ball.z - (dirz / l) * (r + 0.12)); out.pitch = ball.y > 0.5 ? 0.8 : 0.5; } };
    const bump = (d: number, pre: number, post: number) => (d > 0 ? smooth(1 - d / pre) : smooth(1 + d / post));
    if (a.contact > 0 && KICKS[a.type] && a.type !== 'header' && a.type !== 'divehead') { const d = a.contact - a.t; if (d < 0.1 && d > -0.05 && ball.length() < 2.2) { out.i = a.side > 0 ? 1 : 0; out.w = bump(d, 0.1, 0.05) * 0.95; const k = angDiff(p.face, a.aim); place(a.type === 'backheel' ? 'heel' : 'foot', a.type === 'bicycle' ? 0 : Math.sin(k), a.type === 'bicycle' ? 0.2 : Math.cos(k)); if (a.type === 'bicycle') { out.t.set(ball.x, ball.y - 0.02, ball.z + 0.24); } if (a.type === 'scorpion') out.t.set(ball.x, ball.y, ball.z + 0.2); } return out; }
    if (a.type === 'trick') { const d = TRICKS[TRICK_INDEX[a.id]]; if (d) for (const n of d.ball) { if (n.part && !['foot', 'sole', 'heel', 'wall'].includes(n.part)) continue; const dd = n.t - a.t; if (dd < 0.09 && dd > -0.05) { out.w = bump(dd, 0.09, 0.05) * 0.92; out.i = a.side > 0 ? 1 : 0; if (n.part === 'heel' && a.id.includes('rainbow')) out.i = 1 - out.i; place(n.part === 'wall' ? 'foot' : n.part ?? 'foot', n.to[2] * -a.side, n.to[0]); } } return out; }
    if (a.type === 'trap' && a.t < 0.12) { out.i = a.side > 0 ? 1 : 0; out.w = (1 - a.t / 0.12) * 0.85; place('foot', 0, 1); return out; }
    if (a.type === 'none' && mine && ball.y < 0.6) { // dribble touches alternate feet; reach just before each one
      const next = p.foot > 0 ? 0 : 1, last = 1 - next; if (p.touchT < 0.1 && p.touchT > -0.02 && ball.length() < 1.25) { out.i = next; out.w = smooth(1 - p.touchT / 0.1) * 0.88; } else if (p.sinceTouch < 0.07) { out.i = last; out.w = smooth(1 - p.sinceTouch / 0.07) * 0.88; } if (out.w > 0) { place('foot', ball.x * 0.4, 1); const s = out.i ? -1 : 1; if (out.t.x * s < 0.02) out.t.x = 0.02 * s; } }
    return out;
  }
}
