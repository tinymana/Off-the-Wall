import { BALL, COURT, HYPE } from '../config/balance';
import { TRICKS, TRICK_INDEX, type TrickDef } from '../config/tricks';
import { arenaSDF, bankPoint, launch } from './ball';
import { angDiff, clamp, heading, hyp, lerp, turnTo } from './math';
import { at, DT, noAct, type Match } from './match';
import type { PlayerState } from './types';

const S = { d: 0, nx: 0, nz: 0 };
const RAD = Math.PI / 180;
/** Unit vectors for a heading: forward and the player's right. */
const fwd = (a: number) => [Math.sin(a), Math.cos(a)] as const;
const rgt = (a: number) => [-Math.cos(a), Math.sin(a)] as const;

export function knows(p: PlayerState, d: TrickDef) { return !p.a.tricks || p.a.tricks.includes(d.id); }

/** Nearest opponent roughly ahead of the player. */
export function defenderAhead(m: Match, p: PlayerState, range: number) {
  let best: PlayerState | null = null, bd = range;
  for (const q of m.players) if (q.team !== p.team && !q.out && !q.gk) { const d = hyp(q.x - p.x, q.z - p.z); if (d < bd && Math.abs(angDiff(p.face, heading(q.x - p.x, q.z - p.z))) < 1.1) { bd = d; best = q; } }
  return best;
}
const reqFail = (m: Match, p: PlayerState, d: TrickDef): string | null => {
  const r = d.req, b = m.ball; if (!r) return b.y > 0.85 ? 'Ball is too high' : null;
  if (r.air && b.y < 0.75) return 'Needs the ball in the air'; if (!r.air && b.y > 0.85) return 'Ball is too high';
  arenaSDF(p.x, p.z, S); if (r.wall && S.d > 2.6) return 'Get closer to a wall';
  const v = hyp(p.vx, p.vz); if (r.moving && v < 2.2) return 'Needs a running start'; if (r.still && v > 2.5) return 'Stand still first';
  if (r.near && !defenderAhead(m, p, r.near)) return 'Needs a defender square in front';
  if (r.mate && !m.mates(p).some((q) => !q.gk && hyp(q.x - p.x, q.z - p.z) < 12)) return 'Needs a teammate';
  return null;
};

/** Work out which trick a gesture means here and now. */
export function resolveTrick(m: Match, p: PlayerState, gesture: string, mod: boolean, close: boolean, side: number): { def: TrickDef | null; why: string } {
  if (gesture.startsWith('id:')) { const d = TRICKS[TRICK_INDEX[gesture.slice(3)]]; if (!d) return { def: null, why: '' }; const f = reqFail(m, p, d); return f ? { def: null, why: f } : { def: d, why: '' }; }
  if (gesture === 'auto') return { def: autoTrick(m, p, side), why: '' };
  arenaSDF(p.x, p.z, S); const [rx, rz] = rgt(p.face), toWall = S.d < 2.4 && -(rx * side * S.nx + rz * side * S.nz) > 0.5;
  let why = '';
  const opts = TRICKS.filter((d) => {
    let g = d.gesture; if (g.startsWith('close:')) { if (!close) return false; g = g.slice(6); } if (g.startsWith('wall:')) { if (S.d > 2.6 || (g === 'wall:S' && !toWall)) return false; g = g.slice(5); }
    return g === gesture && (!!d.mod === mod || d.gesture.startsWith('wall:'));
  });
  // the most demanding version that fits the moment wins
  opts.sort((a, b) => score(b) - score(a));
  for (const d of opts) { const f = !knows(p, d) ? 'Not learned yet' : reqFail(m, p, d); if (!f) return { def: d, why: '' }; why ||= `${d.name}: ${f}`; }
  if (mod) return resolveTrick(m, p, gesture, false, close, side); // fall back to the plain version
  return { def: null, why };
}
const score = (d: TrickDef) => (d.req?.air ? 8 : 0) + (d.gesture.includes(':') ? 4 : 0) + (d.req ? 2 : 0) + d.tier * 0.1;

/** One-button tricks for touch and beginners: something sensible for the situation. */
export function autoTrick(m: Match, p: PlayerState, _side: number): TrickDef | null {
  const lvl = m.hypeLevel(p.team), q = defenderAhead(m, p, 2.4), ok = (id: string) => { const d = TRICKS[TRICK_INDEX[id]]; return knows(p, d) && !reqFail(m, p, d) ? d : null; };
  const v = hyp(p.vx, p.vz), order = m.ball.y > 0.85 ? ['shoulder_stall', 'chest_stall', 'neck_stall'] : q ? ['nutmeg', 'elastico', 'rainbow', 'roulette', 'sombrero', 'reverse_elastico', 'heel_chop', 'double_stepover', 'inside_out', 'stepover', 'body_feint'] : v > 4 ? ['heel_to_heel', 'stepover', 'roulette', 'inside_out'] : ['around_world', 'sole_roll', 'drag_back', 'stepover'];
  if (lvl >= 2 && q) order.unshift('aerial_spin');
  const can = order.map(ok).filter((d): d is TrickDef => !!d); if (!can.length) return null;
  const fresh = can.filter((d) => !(m.hype[p.team].recent['t:' + d.id]?.n > 0)); return (fresh.length ? fresh : can)[Math.min((fresh.length || can.length) - 1, Math.floor(m.rng.next() * 3))];
}

export function startTrick(m: Match, p: PlayerState, gesture: string, side: number, mod: boolean, close: boolean): boolean {
  const b = m.ball; if (m.busy(p) || p.trickCd > 0) return false;
  const air = b.ctrl < 0 && b.y > 0.75 && b.last >= 0 && m.players[b.last].team === p.team && m.distBall(p) < 1.7;
  if (b.ctrl !== p.i && !air) return false; if (m.distBall(p) > 1.75) { m.emit('trickfail', { p: p.i, s: 'Ball too far away' }); return false; }
  const { def, why } = resolveTrick(m, p, gesture, mod, close, side); if (!def) { m.emit('trickfail', { p: p.i, s: why || 'No trick there' }); return false; }
  if (air) m.gain(p, 'air');
  p.buffer = null; p.charging = false; p.charge = 0;
  if (def.setup === 'pass') {
    m.setAct(p, def.id === 'scorpion_pass' ? 'scorpion' : def.id === 'mate_alley' ? 'lob' : 'backheel', def.dur + 0.1, { contact: 0.14, cancel: def.cancel, side: p.a.foot, aim: p.face, id: def.id, h: b.y });
    const back = def.id !== 'mate_alley', a = back ? p.face + Math.PI : p.face; p.buffer = { kind: def.id === 'mate_alley' ? 'lob' : 'pass', charge: 0.6, ax: Math.sin(a), az: Math.cos(a), mod: false, close: false, t: 0.5, perfect: false, user: m.isUser(p) };
    award(m, p, def, 0, 0.6); return true;
  }
  let face0 = p.face; if (hyp(p.mx, p.mz) > 0.4 && Math.abs(angDiff(p.face, heading(p.mx, p.mz))) < 1.2) face0 = heading(p.mx, p.mz);
  // forward tricks lock on to the defender being attacked
  const q = defenderAhead(m, p, 2.6); if (q && (def.exit === 0 || def.id === 'nutmeg')) { const a = heading(q.x - p.x, q.z - p.z); if (Math.abs(angDiff(face0, a)) < 0.7) face0 = a; }
  m.setAct(p, 'trick', def.dur, { cancel: def.cancel, side, aim: face0, id: def.id });
  p.face = turnTo(p.face, face0, 0.5); p.trickIx = 0; p.stick = false; p.immune = 0; p.trickCd = 0.1;
  p.tr = { face0, speed0: clamp(hyp(p.vx, p.vz), 1.2, 7.4), side, exit: face0 - def.exit * RAD * side, judged: [], beaten: 0, from: [b.x, b.y, b.z], done: false };
  if (def.hop) p.vy = 0; m.emit('trickstart', { p: p.i, s: def.id }); m.seenTricks[def.id] = (m.seenTricks[def.id] ?? 0) + 1;
  return true;
}
const exitTime = (d: TrickDef) => (d.ball.length ? d.ball[d.ball.length - 1].t : d.dur * 0.4);

/** Planned body velocity at a moment in the trick. The ball is aimed at where this leads. */
function plan(p: PlayerState, d: TrickDef, t: number): [number, number] {
  const r = p.tr!, te = exitTime(d), base = r.speed0 * d.slow, out = Math.min(d.burst, 5.2 + at(p, 'accel') * 2 + at(p, 'speed') * 2) * (0.86 + at(p, 'agility') * 0.16);
  const k = clamp((t - te + 0.05) / 0.16, 0, 1), a = heading(...mix(fwd(r.face0), fwd(r.exit), k)), s = lerp(base, out, k); return [Math.sin(a) * s, Math.cos(a) * s];
}
const mix = (a: readonly [number, number], b: readonly [number, number], k: number): [number, number] => { const x = lerp(a[0], b[0], k), z = lerp(a[1], b[1], k); return hyp(x, z) < 0.05 ? [b[0], b[1]] : [x, z]; };

export function trickMove(m: Match, p: PlayerState) {
  const d = TRICKS[TRICK_INDEX[p.act.id]], r = p.tr; if (!d || !r) return; const t = p.act.t;
  // a little steering on the way out keeps the player in charge
  if (t > exitTime(d) && hyp(p.mx, p.mz) > 0.5) { const w = heading(p.mx, p.mz), df = angDiff(r.exit, w); if (Math.abs(df) < 1.3) r.exit += clamp(df, -2.2 * DT, 2.2 * DT); }
  const [vx, vz] = plan(p, d, t), k = clamp((38 + at(p, 'agility') * 25) * DT / (hyp(vx - p.vx, vz - p.vz) || 1), 0, 1);
  p.vx += (vx - p.vx) * k; p.vz += (vz - p.vz) * k; p.x += p.vx * DT; p.z += p.vz * DT;
  const face = t > exitTime(d) - 0.04 ? r.exit : r.face0; p.face = turnTo(p.face, face, 13 * DT);
  if (d.hop) { const u = clamp((t - 0.1) / (d.dur * 0.72), 0, 1); p.y = 4 * d.hop * u * (1 - u); p.vy = 0; if (u >= 1) p.y = 0; }
}

export function trickTick(m: Match, p: PlayerState) {
  const d = TRICKS[TRICK_INDEX[p.act.id]], r = p.tr, b = m.ball, t = p.act.t; if (!d || !r) return;
  if (b.ctrl !== p.i) { p.stick = false; if (t > 0.1) { p.act.cancel = Math.min(p.act.cancel, t + 0.12); p.act.dur = Math.min(p.act.dur, t + 0.2); } return; }
  const inBeat = t >= d.beat[0] && t <= d.beat[1] + 0.06, exposed = t >= d.counter[0] && t <= d.counter[1]; p.immune = inBeat && !exposed ? 0.05 : 0;
  // --- ball touches
  const cur = d.ball[p.trickIx - 1];
  if (cur?.stick) {
    const [fx, fz] = fwd(p.face), [rx, rz] = rgt(p.face), o = cur.to, k = clamp((t - cur.t) / 0.12, 0, 1);
    if (t < cur.at) { p.stick = true; b.x = lerp(b.x, p.x + fx * o[0] + rx * o[2] * r.side, k); b.y = lerp(b.y, p.y + o[1], k); b.z = lerp(b.z, p.z + fz * o[0] + rz * o[2] * r.side, k); b.vx = p.vx; b.vz = p.vz; b.vy = 0; } else p.stick = false;
  }
  const n = d.ball[p.trickIx];
  if (n && t >= n.t) {
    p.stick = false; if (m.distBall(p) > 1.9) { b.ctrl = -1; p.trickCd = 0.3; m.emit('trickfail', { p: p.i, s: 'Lost the ball mid-trick' }); return; }
    p.trickIx++;
    if (!n.stick) {
      let x = p.x, z = p.z; for (let u = t; u < n.at; u += DT) { const [vx, vz] = plan(p, d, u); x += vx * DT; z += vz * DT; }
      const [fx, fz] = fwd(n.at > exitTime(d) + 0.05 && d.exit > 100 ? r.face0 : n.at > exitTime(d) + 0.05 ? lerpAng(r.face0, r.exit, 0.75) : r.face0), [rx, rz] = rgt(r.face0), T = n.at - t;
      const err = (1.15 - at(p, 'freestyle')) * d.risk * 0.5 * (p.stamina < 0.2 ? 1.6 : 1);
      let tx = x + fx * n.to[0] + rx * n.to[2] * r.side + m.rng.gauss() * err, tz = z + fz * n.to[0] + rz * n.to[2] * r.side + m.rng.gauss() * err; const ty = Math.max(BALL.r, n.to[1] + (n.to[1] > 0.3 ? p.y * 0.5 : 0));
      arenaSDF(tx, tz, S); if (S.d < 0.24) { tx += S.nx * (0.24 - S.d); tz += S.nz * (0.24 - S.d); }
      if (n.part === 'wall') {
        const w = p.z > 0 ? 'S' : 'N', bk = bankPoint(b.x, b.z, tx, tz, w);
        if (bk) { const s = (bk.len * 1.03) / T, a = heading(bk.x - b.x, bk.z - b.z); b.vx = Math.sin(a) * s; b.vz = Math.cos(a) * s; b.vy = d.id === 'wall_dribble' ? 0 : 0.5 * BALL.gravity * T; b.walls = 0; } else { const v = launch(b.x, b.y, b.z, tx, ty, tz, T); b.vx = v.vx; b.vy = v.vy; b.vz = v.vz; }
      } else if (ty < 0.22 && b.y < 0.35) { b.vx = (tx - b.x) / T; b.vz = (tz - b.z) / T; const s = hyp(b.vx, b.vz), k = s > 0.1 ? (s + 0.5 * BALL.rollDecel * T) / s : 1; b.vx *= k; b.vz *= k; b.vy = 0; b.wx = b.vz / BALL.r; b.wz = -b.vx / BALL.r; }
      else { const v = launch(b.x, b.y, b.z, tx, ty, tz, T); b.vx = v.vx; b.vy = v.vy; b.vz = v.vz; b.wx = -fz * 12; b.wz = fx * 12; }
      m.airGrace = T + 0.3; p.sinceTouch = 0; p.touchT = Math.max(0.05, T - 0.04); m.emit('touch', { p: p.i, v: hyp(b.vx, b.vy, b.vz), s: 'trick', x: b.x, y: b.y, z: b.z });
    } else { m.airGrace = 1; m.emit('touch', { p: p.i, v: 3, s: 'stall' }); }
  }
  // --- duels
  if (inBeat) for (const q of m.players) {
    if (q.team === p.team || q.out || q.gk || q.stun > 0 || r.judged.includes(q.i)) continue; const dist = hyp(q.x - p.x, q.z - p.z); if (dist > 2.5) continue;
    const dx = (p.x - q.x) / (dist || 1), dz = (p.z - q.z) / (dist || 1), closing = q.vx * dx + q.vz * dz, committed = q.act.type === 'tackle' || q.act.type === 'slide';
    if (committed || (dist < 1.9 && (closing > 1.2 || dist < 1.5)) || (t > d.beat[1] - 0.06 && dist < 2.1)) { r.judged.push(q.i); if (judge(m, p, q, d, dist, closing, committed)) r.beaten++; if (b.ctrl !== p.i) return; }
  }
  if (!r.done && t >= Math.min(d.dur - 0.02, d.beat[1])) { r.done = true; award(m, p, d, r.beaten, 1); }
  if (d.setup === 'shot' && p.trickIx >= d.ball.length && t > d.ball[d.ball.length - 1].at - 0.26 && !p.buffer) {
    const heavy = d.id === 'flick_heel_volley' ? 'volley' : 'bicycle'; p.act.cancel = 0; p.act.dur = Math.min(p.act.dur, t + DT); const gx = m.goalX(p.team);
    b.ctrl = -1; b.sinceKick = 1; p.noTouch = 0; p.act = noAct(); p.buffer = { kind: 'shot', charge: 0.78, ax: p.mx, az: p.mz, mod: heavy === 'bicycle', close: false, t: 0.7, perfect: true, user: m.isUser(p) }; void gx; m.tryBuffer(p);
  }
}
const lerpAng = (a: number, b: number, k: number) => a + angDiff(a, b) * k;

/** Decide a duel from what both players were doing. No dice: the same situation gives the same answer. */
function judge(m: Match, p: PlayerState, q: PlayerState, d: TrickDef, dist: number, closing: number, committed: boolean): boolean {
  const seen = m.hype[p.team].recent['t:' + d.id]?.n ?? 0;
  const square = Math.abs(angDiff(q.face, heading(p.x - q.x, p.z - q.z))) < 0.7;
  let s = d.power - 0.12 + (at(p, 'freestyle') - 0.5) * 0.4 - (at(q, 'awareness') - 0.5) * 0.45 - (at(q, 'balance') - 0.5) * 0.15;
  s += dist > 0.85 && dist < 1.95 ? 0.1 : -0.08; s += clamp(closing, 0, 7) * 0.045; if (committed) s += 0.3; if (q.jockey) s -= 0.24; s -= Math.min(0.36, seen * 0.13); if (q.sprint) s += 0.08;
  const exitSide = -Math.sign(angDiff(p.tr!.face0, p.tr!.exit)) || 1;
  if (d.id === 'nutmeg') {
    if (!square || q.jockey) { m.ball.ctrl = -1; m.deflect(q, 0.3); q.noTouch = 0; p.noTouch = 0.3; m.emit('trickfail', { p: p.i, s: 'Nutmeg blocked: legs were closed' }); return false; }
    s += 0.12; p.stats.nutmegs++; m.react(q, 'nutmegged', 0.72, exitSide); m.trickStyle = HYPE.points.nutmeg; m.addHype(p, 'nutmeg', 't:nutmeg'); m.trickStyle = null; m.emit('nutmeg', { p: p.i, q: q.i, x: q.x, y: 1.5, z: q.z }); return true;
  }
  if (s > 1.02) { const type = committed && q.act.type === 'slide' ? 'fall' : hyp(q.vx, q.vz) > 4 ? 'spinout' : 'fall'; m.react(q, type, type === 'fall' ? 1.25 : 0.95, exitSide); breakAnkles(m, p, q, type); return true; }
  if (s > 0.82) { m.react(q, 'wrongfoot', 0.62, exitSide); breakAnkles(m, p, q, 'wrongfoot'); return true; }
  if (s > 0.6) { m.react(q, 'stumble', 0.36, exitSide); return true; }
  return false;
}
function breakAnkles(m: Match, p: PlayerState, q: PlayerState, s: string) { p.stats.ankles++; m.addHype(p, 'ankle', 'ankle', s === 'wrongfoot' ? 0.5 : 1); m.emit('ankle', { p: p.i, q: q.i, s, x: q.x, y: 1.7, z: q.z }); }

function award(m: Match, p: PlayerState, d: TrickDef, beaten: number, base: number) {
  // full points need a beaten defender or a real opening
  const ahead = defenderAhead(m, p, 3.2), advantage = beaten > 0 ? 1 : d.setup ? base : ahead ? 0.35 : 0.2;
  m.trickStyle = d.style * (1 + Math.max(0, beaten - 1) * 0.5); m.addHype(p, 'trick' + d.tier, 't:' + d.id, advantage); m.trickStyle = null;
  if (beaten > 0 || d.setup) { p.stats.tricks++; m.trickThisPoss[p.team] = true; }
  m.emit('trick', { p: p.i, s: d.id, n: beaten, v: Math.round(d.style * advantage), x: p.x, y: 2, z: p.z });
}
void COURT;
