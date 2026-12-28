import { BALL, COURT, KEEPER } from '../config/balance';
import { arenaSDF } from './ball';
import { clamp, heading, hyp, lerp } from './math';
import { at, DT, noAct, type Match } from './match';
import type { PlayerState, SimEvent } from './types';

interface KMem { shotT: number; seen: number; decided: boolean; hold: number; rushT: number; tz: number; ty: number }
const mem = new WeakMap<PlayerState, KMem>();
const S = { d: 0, nx: 0, nz: 0 };
const { halfL: L, goalHalfW: GW, goalH: GH } = COURT;

/** Keepers only read the ball's current position and speed. They never see spin, aim or the shooter's input. */
export function keeperUpdate(m: Match) { for (const t of [0, 1]) { const g = m.keeper(t); if (g && !g.out) one(m, g); } }

function one(m: Match, g: PlayerState) {
  let k = mem.get(g); if (!k) mem.set(g, (k = { shotT: -1, seen: -1, decided: false, hold: 0, rushT: 0, tz: 0, ty: 0 }));
  const b = m.ball, own = -m.goalX(g.team), out = m.dir(g.team), user = m.isUser(g) && b.held !== g.i;
  // --- holding the ball
  if (b.held === g.i) {
    k.hold += DT; g.role = 'hold'; const pr = m.pressure(g);
    if (g.act.type === 'none') m.setAct(g, 'hold', 99, { cancel: 0 });
    if (!m.isUser(g)) { g.mx = g.mz = 0; g.face = turn(g.face, heading(out, 0)); }
    if (k.hold > (m.isUser(g) ? KEEPER.holdMax : KEEPER.holdAI + pr * 0.6) && g.act.type === 'hold') {
      const ms = m.mates(g).filter((q) => q.stun <= 0); const best = ms.sort((a, c) => value(m, g, c) - value(m, g, a))[0]; g.mx = out; g.mz = 0;
      const far = best ? hyp(best.x - g.x, best.z - g.z) : 9; m.keeperThrow(g, far > 15 ? 'punt' : far > 8 ? 'throw' : 'roll', best ? best.i : -1);
    }
    return;
  }
  k.hold = 0; if (g.act.type === 'hold') g.act = noAct();
  if (b.ctrl === g.i) { g.role = 'sweeper'; if (g.act.type === 'none' && !m.isUser(g)) { const best = m.mates(g).sort((a, c) => value(m, g, c) - value(m, g, a))[0]; m.request(g, { kind: 'pass', charge: 0.5, ax: out, az: 0, mod: false, close: false, t: 0.6, perfect: false, target: best?.i, user: false }); } return; }

  const sp = hyp(b.vx, b.vy, b.vz), coming = b.vx * -out > 3 && b.ctrl < 0;
  // --- shot reading
  if (coming && sp > 8.5 && b.sinceKick < 3) {
    if (k.seen < 0) { k.seen = 0; k.decided = false; } k.seen += DT;
    const plane = own + out * Math.max(0.35, Math.abs(g.x - own)), t = (plane - b.x) / b.vx, tl = (own - b.x) / b.vx;
    const py = (u: number) => { let y = b.y + b.vy * u - 0.5 * BALL.gravity * u * u; if (y < BALL.r) y = BALL.r + Math.abs(y - BALL.r) * 0.45; return y; };
    const zl = b.z + b.vz * tl, onFrame = Math.abs(zl) < GW + 0.55 && py(tl) < GH + 0.5;
    // bodies in the way delay the read
    let screen = 0; for (const q of m.players) if (q !== g && !q.out) { const u = ((q.x - b.x) * (g.x - b.x) + (q.z - b.z) * (g.z - b.z)) / (hyp(g.x - b.x, g.z - b.z) ** 2 || 1); if (u > 0.08 && u < 0.92 && hyp(b.x + (g.x - b.x) * u - q.x, b.z + (g.z - b.z) * u - q.z) < 0.4) screen = 0.05; }
    const brain = m.skill(g.team), delay = KEEPER.react - at(g, 'gkReflex') * KEEPER.reactAttr + brain.react * 0.12 + screen;
    const go = user ? g.diveReq : k.seen > delay; g.diveReq = false; // in the keeper career you time the dive yourself
    if (go && t > -0.02 && t < 1.2 && onFrame && !m.busy(g)) {
      const wob = (1.1 - at(g, 'gkPosition')) * 0.35 * m.rng.gauss() * clamp(t * 2, 0.3, 1), z = b.z + b.vz * t + wob, y = clamp(py(t) + wob * 0.5, 0.15, GH + 0.2), dz = z - g.z, ad = Math.abs(dz);
      if (user || t < 0.5 + ad * 0.05 || k.decided) {
        const side = Math.sign(dz) * out; // +1 keeper's right
        const reach = KEEPER.armSpan + 0.25;
        if (ad < 0.5) m.setAct(g, 'save', 0.5, { side: side || 1, h: y, reach: ad, cancel: 0.42, aim: heading(out, 0) });
        else { const need = Math.max(0, ad - reach * 0.55), v = clamp(need / Math.max(0.1, Math.min(t, 0.45)), 1.6, KEEPER.diveSpeed + at(g, 'gkReflex') * KEEPER.diveAttr + at(g, 'agility') * 0.6); m.setAct(g, 'dive', 1.05, { side: side || 1, h: y, reach: ad, cancel: 0.8, aim: heading(out, 0), contact: 0 }); g.vz = Math.sign(dz) * v; g.vx = out * 0.4; if (y > 1.1) g.vy = Math.sqrt(2 * BALL.gravity * clamp(y - 1.35, 0.05, 0.75)); }
        g.face = heading(out, 0); k.decided = true; m.emit('dive', { p: g.i, v: ad });
      } else { g.mz = clamp(dz * 1.2, -1, 1); g.mx = 0; }
      if (g.act.type !== 'none') return;
    }
  } else { k.seen = -1; k.decided = false; }

  if (user) { if (g.diveReq && !m.busy(g)) { g.diveReq = false; const s = Math.sign(g.mz || b.z - g.z) || 1; m.setAct(g, 'dive', 1.05, { side: s * out, h: 0.8, reach: 1.3, cancel: 0.8, aim: heading(out, 0) }); g.vz = s * (KEEPER.diveSpeed + at(g, 'gkReflex') * 1.2); g.face = heading(out, 0); } g.jockey = true; return; }
  if (g.act.type !== 'none') { g.mx = g.mz = 0; return; }
  // --- positioning
  const c = b.ctrl >= 0 ? m.players[b.ctrl] : null, dx = b.x - own, dist = hyp(dx, b.z), box = Math.abs(dx) < KEEPER.boxX && Math.abs(b.z) < KEEPER.boxZ;
  // one on one: nobody goal-side
  let alone = !!c && c.team !== g.team && dist < 8.5 && dist > 2.2; if (alone) for (const q of m.mates(g)) if ((q.x - own) * out < dx * out - 0.4 && Math.abs(q.z - b.z) < 3 && hyp(q.x - b.x, q.z - b.z) < 3.5) alone = false;
  const looseNear = b.ctrl < 0 && box && !(coming && sp > 8) && m.foes(g).every((q) => m.distBall(q) > m.distBall(g) - 0.3 - at(g, 'gkPosition') * 0.4);
  let tx: number, tz: number, sprint = false;
  if (m.rush[g.team] || looseNear) { tx = b.x + b.vx * 0.15; tz = b.z + b.vz * 0.15; sprint = true; g.role = 'rush'; }
  else {
    const depth = alone ? clamp(dist * 0.42, 1.4, 3.6) : clamp(0.7 + dist * 0.085, 0.8, 2.4) * (0.75 + at(g, 'gkPosition') * 0.35); const a = Math.atan2(b.z, Math.max(0.6, dx * out)); g.role = alone ? 'rush' : 'keeper'; sprint = alone;
    tx = own + out * Math.max(0.45, Math.cos(a) * depth); tz = clamp(Math.sin(a) * depth * 1.05 + b.z * 0.03, -GW - 0.2, GW + 0.2);
  }
  tx = own + out * clamp((tx - own) * out, 0.4, KEEPER.boxX + 1.2); const gx = tx - g.x, gz = tz - g.z, gl = hyp(gx, gz); g.sprint = sprint;
  const s = clamp(gl * 2.4, 0, 1); g.mx = gl > 0.06 ? (gx / gl) * s : 0; g.mz = gl > 0.06 ? (gz / gl) * s : 0; g.jockey = true; if (gl < 0.06) g.face = turn(g.face, heading(b.x - g.x, b.z - g.z));
  // smother at the attacker's feet
  if (b.y < 0.9 && m.distBall(g) < 0.95 && c && c.team !== g.team && c.immune <= 0 && c.sinceTouch > 0.07 && (b.x - own) * out < 7) { grab(m, g, 'smother'); }
}
const turn = (a: number, b: number) => { let d = b - a; while (d > Math.PI) d -= 6.2832; while (d < -Math.PI) d += 6.2832; return a + clamp(d, -0.16, 0.16); };
const value = (m: Match, g: PlayerState, q: PlayerState) => Math.min(4, m.openness(q)) * 1.1 - Math.abs(hyp(q.x - g.x, q.z - g.z) - 8) * 0.14 + m.dir(g.team) * q.x * 0.03;

function grab(m: Match, g: PlayerState, how: string) {
  const b = m.ball, c = b.ctrl >= 0 ? m.players[b.ctrl] : null; if (c) { c.noTouch = 0.5; m.react(c, 'stumble', 0.35); }
  arenaSDF(g.x, g.z, S); m.touchBy(g); b.ctrl = -1; b.held = g.i; b.target = -1; b.shot = null; b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0; if (m.possTeam !== g.team && m.possTeam >= 0) m.lostBall(m.possTeam); m.possTeam = g.team; b.prevMate = -1; m.airGrace = 0; m.emit('keepergrab', { p: g.i, s: how });
}

/** Physical save test, run after the ball and bodies have moved. Hands must actually reach the ball. */
export function keeperContact(m: Match): SimEvent | null {
  const b = m.ball; if (b.held >= 0 || b.ctrl >= 0) return null;
  for (const t of [0, 1]) {
    const g = m.keeper(t); if (!g || g.out || g.noTouch > 0 || g.stun > 0) continue; const own = -m.goalX(t), out = m.dir(t); if (Math.abs(b.x - own) > KEEPER.boxX + 1.5 || Math.abs(b.x) > L + 0.15) continue;
    const a = g.act, sp = hyp(b.vx, b.vy, b.vz); let hz = g.z, hy = 1.05 + g.y, hit = false, low = false;
    const R = KEEPER.reach + at(g, 'gkHandling') * KEEPER.reachAttr, dx = Math.abs(b.x - g.x);
    if (dx > 0.62 + sp * DT) continue;
    if (a.type === 'dive') { // arms extend during the first part of the dive
      const ext = clamp((a.t - 0.03) / 0.2, 0, 1) * KEEPER.armSpan * clamp(a.reach, 0.6, 1.4), dir = Math.sign(a.side * out); hz = g.z + dir * ext; hy = lerp(1.0, a.h, clamp(a.t / 0.22, 0, 1)) + g.y * 0.35;
      // hands, then the body stretched behind them
      for (let u = 0; u <= 1; u += 0.25) if (hyp(b.z - lerp(hz, g.z - dir * 0.5, u), (b.y - lerp(hy, Math.max(0.35, hy * 0.7), u)) * 0.85) < R * (1 - u * 0.18)) hit = true; low = a.h < 0.6;
    } else { const top = a.type === 'save' ? 2.35 + g.y : 2.0, w = a.type === 'save' ? 0.62 + at(g, 'gkReflex') * 0.12 : 0.44; if (Math.abs(b.z - g.z) < w && b.y < top) hit = true; low = b.y < 0.5; }
    if (!hit) continue;
    const mate = b.last >= 0 && m.players[b.last].team === g.team, hot = b.shot && b.shot.team !== g.team, off = Math.abs(b.z - g.z);
    const lim = KEEPER.catchSpeed + at(g, 'gkHandling') * KEEPER.catchAttr - (a.type === 'dive' ? 5 : 0) - off * 2 - m.pressure(g) * 3;
    const shot = b.shot;
    if (hot && shot) { g.stats.saves++; const s = m.players[shot.by]; s.stats.onTarget++; const big = sp > 24 || off > 1.1 || shot.from < 6; m.addHype(g, big ? 'bigsave' : 'save', 'save' + (g.stats.saves % 3)); m.emit('save', { p: g.i, q: shot.by, v: sp, s: low ? 'low' : hy > 1.6 ? 'high' : 'mid', n: big ? 1 : 0, x: b.x, y: b.y, z: b.z }); }
    if (sp < lim || (mate && sp < lim + 6)) { grab(m, g, 'catch'); if (a.type !== 'dive') m.setAct(g, 'hold', 99, { cancel: 0 }); return null; }
    // parry wide and away from goal
    m.touchBy(g); const sd = Math.sign(b.z - g.z) || (m.rng.chance(0.5) ? 1 : -1); b.vx = out * (3 + sp * 0.16 + m.rng.next() * 2); b.vz = sd * (3.5 + sp * 0.22 + m.rng.next() * 2.5); b.vy = hy > 1.3 ? 3 + m.rng.next() * 2 : 1.5 + m.rng.next() * 1.5; b.shot = null; b.target = -1; b.sinceKick = 1; g.noTouch = 0.35; g.act.cancel = Math.min(g.act.cancel, g.act.t + 0.45); if (a.type === 'dive') g.act.dur = Math.min(g.act.dur, g.act.t + 0.6); m.emit('parry', { p: g.i, v: sp, x: b.x, y: b.y, z: b.z });
  }
  return null;
}
