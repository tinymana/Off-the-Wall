// One compact frame format shared by instant replay and online snapshots.
import type { Match } from '../sim/match';
import type { Act, ActType } from '../sim/types';
import { TRICKS } from '../config/tricks';
import type { ViewFrame } from '../render/stage';
import { angDiff, lerp } from '../sim/math';

const ACTS: ActType[] = ['none', 'pass', 'shot', 'lob', 'volley', 'header', 'divehead', 'bicycle', 'scorpion', 'backheel', 'rabona', 'toe', 'trick', 'tackle', 'slide', 'stumble', 'wrongfoot', 'spinout', 'fall', 'nutmegged', 'wallsplat', 'trip', 'trap', 'chest', 'dive', 'save', 'hold', 'throw', 'roll', 'punt', 'getup', 'celebrate', 'sad', 'jump', 'mayhem'];
const AI = Object.fromEntries(ACTS.map((a, i) => [a, i]));
const IDS = ['', ...TRICKS.map((t) => t.id), ...'0123456789']; const II = Object.fromEntries(IDS.map((a, i) => [a, i]));
export const PF = 20, BF = 14;
export function encode(m: Match, out?: Float32Array): Float32Array {
  const n = m.players.length, a = out ?? new Float32Array(BF + n * PF), b = m.ball;
  a.set([b.x, b.y, b.z, b.vx, b.vy, b.vz, b.wx, b.wy, b.wz, b.ctrl, b.held, b.shot ? 1 : 0, m.tick, n]);
  m.players.forEach((p, i) => { const o = BF + i * PF, c = p.act; a[o] = p.x; a[o + 1] = p.y; a[o + 2] = p.z; a[o + 3] = p.vx; a[o + 4] = p.vz; a[o + 5] = p.face; a[o + 6] = AI[c.type]; a[o + 7] = c.t; a[o + 8] = c.dur; a[o + 9] = c.contact; a[o + 10] = c.side; a[o + 11] = c.aim; a[o + 12] = c.h; a[o + 13] = c.reach; a[o + 14] = II[c.id] ?? 0; a[o + 15] = (p.jockey ? 1 : 0) | (p.close ? 2 : 0) | (p.sprint ? 4 : 0) | (p.charging ? 8 : 0) | (p.out ? 16 : 0) | (p.foot > 0 ? 32 : 0) | (p.gk ? 64 : 0) | (p.team ? 128 : 0); a[o + 16] = p.charge; a[o + 17] = p.stamina; a[o + 18] = p.touchT; a[o + 19] = Math.min(9, p.sinceTouch); });
  return a;
}
/** Rebuilds view objects, interpolating between two frames. Keeps action objects stable so animation can follow them. */
export class Decoder {
  acts: Act[] = []; frame: ViewFrame | null = null;
  decode(a: Float32Array, b: Float32Array = a, k = 0): ViewFrame {
    const n = a[13], L = (i: number) => lerp(a[i], b[i], k), f: ViewFrame = { players: [], ball: { x: L(0), y: L(1), z: L(2), vx: L(3), vy: L(4), vz: L(5), wx: L(6), wy: L(7), wz: L(8), ctrl: a[9], held: a[10], shot: a[11] ? {} : null } };
    for (let i = 0; i < n; i++) { const o = BF + i * PF, type = ACTS[a[o + 6]], t = a[o + 7]; let act = this.acts[i]; if (!act || act.type !== type || t < act.t - 0.02 || act.id !== IDS[a[o + 14]]) act = this.acts[i] = { type, t, dur: 0, contact: 0, cancel: 0, side: 1, aim: 0, h: 0, reach: 0, id: IDS[a[o + 14]] };
      const same = b[o + 6] === a[o + 6] && b[o + 7] >= t; act.t = same ? lerp(t, b[o + 7], k) : t; act.dur = a[o + 8]; act.contact = a[o + 9]; act.side = a[o + 10]; act.aim = a[o + 11]; act.h = a[o + 12]; act.reach = a[o + 13]; const fl = a[o + 15], far = Math.hypot(a[o] - b[o], a[o + 2] - b[o + 2]) > 3, q = far ? 0 : k;
      f.players.push({ i, team: fl & 128 ? 1 : 0, x: lerp(a[o], b[o], q), y: lerp(a[o + 1], b[o + 1], q), z: lerp(a[o + 2], b[o + 2], q), vx: L(o + 3), vz: L(o + 4), face: a[o + 5] + angDiff(a[o + 5], b[o + 5]) * k, act, jockey: !!(fl & 1), close: !!(fl & 2), sprint: !!(fl & 4), charging: !!(fl & 8), out: !!(fl & 16), foot: fl & 32 ? 1 : -1, gk: !!(fl & 64), charge: a[o + 16], stamina: a[o + 17], touchT: a[o + 18], sinceTouch: a[o + 19], stun: 0 }); }
    return (this.frame = f);
  }
}
