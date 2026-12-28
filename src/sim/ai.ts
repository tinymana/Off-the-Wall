import { COURT, KICK, PLAYSTYLES } from '../config/balance';
import { arenaSDF, bankPoint, predict } from './ball';
import { angDiff, clamp, heading, hyp, lerp } from './math';
import { at, DT, type Match } from './match';
import { startTrick, defenderAhead, autoTrick } from './tricks';
import { startMayhem } from './mayhem';
import type { PlayerState } from './types';

const { halfL: L, halfW: W, goalHalfW: GW } = COURT;
const S = { d: 0, nx: 0, nz: 0 };

export function aiUpdate(m: Match) {
  for (const t of [0, 1] as const) { m.brain[t] -= DT; if (m.brain[t] <= 0) { m.brain[t] = 0.16; assign(m, t); } }
  const b = m.ball;
  for (const p of m.players) {
    if (p.gk || p.out || m.isUser(p)) continue;
    // everyone sees the carrier with a small delay; this is what makes feints work
    const c = m.carrier; if (c) { const k = 1 - Math.exp(-DT / Math.max(0.04, m.skill(p.team).react * (1.25 - at(p, 'awareness') * 0.5))); p.percVx += (c.vx - p.percVx) * k; p.percVz += (c.vz - p.percVz) * k; }
    p.sprint = false; p.close = false; p.jockey = false;
    if (m.freeze && p.team === 1) { p.mx = p.mz = 0; continue; }
    if (b.ctrl === p.i) carrier(m, p); else mover(m, p);
  }
}

// ------------------------------------------------------------- team structure
function assign(m: Match, team: 0 | 1) {
  const b = m.ball, d = m.dir(team), st = PLAYSTYLES[m.setup.teams[team].style], sk = m.skill(team), own = -m.goalX(team);
  const out = m.players.filter((p) => p.team === team && !p.gk && !p.out), free = out.filter((p) => p.i !== b.ctrl);
  const c = m.carrier, attacking = c ? c.team === team : b.target >= 0 ? m.players[b.target].team === team : false, loose = !c;
  let pool = [...free];
  const take = (role: string, cost: (p: PlayerState) => number) => { if (!pool.length) return null; let best = pool[0], bc = 1e9; for (const p of pool) { const k = cost(p) - (p.role === role ? 0.9 : 0); if (k < bc) { bc = k; best = p; } } pool = pool.filter((p) => p !== best); best.role = role; return best; };
  if (loose) {
    // read rebounds: go where the ball will be, not where it is
    const tr = predict(b, 1.7, 0.1); const eta = (p: PlayerState) => { const sp = 6.2 + at(p, 'speed') * 1.5; for (const s of tr) if (s.y < 1.5 && hyp(s.x - p.x, s.z - p.z) / sp < s.t) return { t: s.t, s }; const e = tr[tr.length - 1]; return { t: 1.7 + hyp(e.x - p.x, e.z - p.z) / sp, s: e }; };
    const tgt = b.target >= 0 && m.players[b.target].team === team ? m.players[b.target] : null; const userChase = out.find((p) => m.isUser(p) && m.distBall(p) < 6);
    const n = (tgt ? 1 : 1 + (st.press >= 2 ? 1 : 0)); const pick = tgt && !tgt.gk ? tgt : null;
    for (let i = 0; i < n; i++) { const p = i === 0 && pick ? (pool = pool.filter((q) => q !== pick), pick.role = 'chase', pick) : take('chase', (q) => eta(q).t + (m.isUser(q) ? 0.0 : userChase && userChase !== q ? 0.35 : 0)); if (p) { const e = eta(p); p.tx = e.s.x; p.tz = e.s.z; } }
  }
  if (attacking || (loose && m.possTeam === team)) {
    const cx = c ? c.x : b.x, cz = c ? c.z : b.z, wide = (cz > 0.5 ? -1 : cz < -0.5 ? 1 : m.rng.chance(0.5) ? 1 : -1);
    const spots: [string, number, number][] = [['anchor', cx - d * (6 - st.line * 0.3), -cz * 0.25], ['outlet', cx + d * 2.2, wide * 6.6 * st.width], ['runner', cx + d * 8, cz * 0.2 + wide * 1.5], ['support', cx + d * 0.5, cz + (cz > 0 ? -5.5 : 5.5)]];
    for (const [role, bx, bz] of spots) {
      if (!pool.length) break; const p = take(role, (q) => hyp(q.x - bx, q.z - bz)); if (!p) break;
      if (p.runT > 0) { p.role = 'runner'; p.tx = clamp(m.goalX(team) - d * 3.4, -L, L); p.tz = clamp(p.z * 0.6, -4, 4); continue; }
      let best = -1e9; const vis = 0.5 + sk.vision;
      for (let i = 0; i < 9; i++) {
        const a = i * 0.698, rr = i === 0 ? 0 : i % 2 ? 1.8 : 3.4; const x = clamp(bx + Math.cos(a) * rr, -L + 2.2, L - 2.6), z = clamp(bz + Math.sin(a) * rr, -W + 1.2, W - 1.2); let s = -hyp(x - p.x, z - p.z) * 0.12 - hyp(x - bx, z - bz) * 0.16;
        let near = 9; for (const q of m.players) { if (q === p || q.out) continue; const dd = hyp(q.x - x, q.z - z); if (q.team !== team) near = Math.min(near, dd); else if (!q.gk && dd < 4.2) s -= (4.2 - dd) * 0.75; }
        s += Math.min(near, 4) * 0.55 * vis + lane(m, b.x, b.z, x, z, team) * 1.7 * vis; if (role === 'runner') s += (x * d) * 0.05; if (s > best) { best = s; p.tx = x; p.tz = z; }
      }
    }
    return;
  }
  // --- defending: nobody chases without cover
  const tx = c ? c.x : b.x, tz = c ? c.z : b.z, gd = hyp(tx - own, tz); const foes = m.players.filter((q) => q.team !== team && !q.gk && !q.out && q.i !== b.ctrl);
  if (!loose) {
    const userD = out.find((p) => m.isUser(p)); const u = userD && hyp(userD.x - tx, userD.z - tz) < 3.2 && (userD.x - tx) * d < 0.6;
    if (!u || m.pressAll[team]) { const p = take('press', (q) => hyp(q.x - tx, q.z - tz) + ((q.x - tx) * d > 0.4 ? 2.4 : 0) + (q.stun > 0.2 ? 5 : 0)); if (p) { p.tx = tx; p.tz = tz; } } else if (userD) pool = pool.filter((q) => q !== userD);
    if ((st.press >= 2 && sk.press > 0.5 && gd < 24) || m.pressAll[team] || (gd < 8 && sk.press > 0.65)) { const p = take('double', (q) => hyp(q.x - tx, q.z - tz)); if (p) { p.tx = tx; p.tz = tz; } }
  }
  const cov = take('cover', (q) => hyp(q.x - lerp(tx, own, 0.38), q.z - tz * 0.6)); if (cov) { const k = clamp(3.6 / Math.max(gd, 1), 0.2, 0.6); cov.tx = lerp(tx, own + d * 1.6, k); cov.tz = lerp(tz, 0, k); }
  // mark the most dangerous free men, sitting in the passing lane goal-side
  const danger = foes.map((q) => ({ q, v: -hyp(q.x - own, q.z) })).sort((a, z) => z.v - a.v);
  for (const { q } of danger) { if (!pool.length) break; const p = take('mark', (r) => hyp(r.x - q.x, r.z - q.z)); if (!p) break; const k = 0.2 + st.line * -0.02, gx = lerp(q.x, own, k), gz = lerp(q.z, 0, k); p.tx = lerp(gx, b.x, 0.14); p.tz = lerp(gz, b.z, 0.14); }
  for (const p of pool) { p.role = 'anchor'; p.tx = own + d * 6; p.tz = tz * 0.3; }
}

/** 0 blocked .. 1 clear, for a ground pass between two points. */
export function lane(m: Match, ax: number, az: number, bx: number, bz: number, team: number) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, l = Math.sqrt(l2); let v = 1;
  for (const q of m.players) if (q.team !== team && !q.out && q.stun <= 0.2) { const u = ((q.x - ax) * dx + (q.z - az) * dz) / l2; if (u < 0.04 || u > 1.02) continue; const dd = hyp(ax + dx * u - q.x, az + dz * u - q.z), need = 0.6 + u * l * 0.13; if (dd < need) v = Math.min(v, dd / need < 0.55 ? 0 : (dd / need - 0.55) * 2); }
  return v;
}

function goTo(m: Match, p: PlayerState, x: number, z: number, urgency: number) {
  let dx = x - p.x, dz = z - p.z; const d = hyp(dx, dz); if (d < 0.25) { p.mx = p.mz = 0; return d; } dx /= d; dz /= d;
  for (const q of m.players) if (q.team === p.team && q !== p && !q.out) { const ex = p.x - q.x, ez = p.z - q.z, e = hyp(ex, ez); if (e < 1.7 && e > 0.01) { const k = (1.7 - e) * 0.6; dx += (ex / e) * k; dz += (ez / e) * k; } }
  const l = hyp(dx, dz) || 1, s = clamp(d / 1.1, 0.25, 1); p.mx = (dx / l) * s; p.mz = (dz / l) * s; p.sprint = d > urgency && p.stamina > 0.12; return d;
}

// --------------------------------------------------------------- off the ball
function mover(m: Match, p: PlayerState) {
  const b = m.ball, sk = m.skill(p.team), st = PLAYSTYLES[m.setup.teams[p.team].style], d = m.dir(p.team), own = -m.goalX(p.team), c = m.carrier;
  if (p.role === 'chase') {
    const tr = predict(b, 0.9, 0.1), sp = 6.4 + at(p, 'speed') * 1.4; let e = tr[tr.length - 1]; for (const s of tr) if (s.y < 1.6 && hyp(s.x - p.x, s.z - p.z) / sp < s.t + 0.05) { e = s; break; }
    if (m.distBall(p) < 1.1) { goTo(m, p, b.x + b.vx * 0.1, b.z + b.vz * 0.1, 0.8); } else goTo(m, p, e.x, e.z, 0.9);
    // first-time finishes
    if (b.last >= 0 && m.players[b.last].team === p.team && !b.shot && !p.buffer && b.sinceKick < 1.6) { const gx = m.goalX(p.team), dg = hyp(gx - p.x, p.z); if (dg < 9.5 && m.distBall(p) < 4 && (b.y > 0.5 || m.pressure(p) > 0.35) && m.rng.chance(0.09 * (0.4 + sk.vision))) m.request(p, aiShot(m, p, 0.62)); }
    return;
  }
  if (p.role === 'press' || p.role === 'double') {
    if (!c || c.team === p.team) { goTo(m, p, p.tx, p.tz, 2); return; }
    if (c.gk && b.held === c.i) { goTo(m, p, own + d * 14, c.z * 0.4, 4); return; }
    const lag = sk.react * 0.8, cx = c.x + p.percVx * (0.28 - lag * 0.4), cz = c.z + p.percVz * (0.28 - lag * 0.4), gx = own - cx, gz = -cz, gl = hyp(gx, gz) || 1, danger = hyp(c.x - own, c.z) < 9;
    const gap = p.role === 'double' ? 0.5 : lerp(1.75, 0.95, clamp(sk.press * st.press * 0.8 + (danger ? 0.3 : 0), 0, 1)), side = p.role === 'double' ? 0.9 : 0;
    const tx = cx + (gx / gl) * gap - (gz / gl) * side, tz = cz + (gz / gl) * gap + (gx / gl) * side, dist = goTo(m, p, tx, tz, 1.6); const db = m.distBall(p);
    p.jockey = db < 2.6 && dist < 1.6 && m.rng.next() < 0.6 + sk.tackle * 0.4;
    // tackle only when the ball is actually there to be won
    p.think -= DT; if (p.think <= 0 && p.tackleCd <= 0) { p.think = lerp(0.2, 0.07, sk.tackle);
      const exposed = m.distBall(c) > 0.72 || c.sinceTouch > 0.2 || c.act.type === 'shot' || c.charging, front = Math.abs(angDiff(p.face, heading(b.x - p.x, b.z - p.z))) < 1;
      const bait = c.act.type === 'trick' && c.immune > 0, reads = m.rng.chance(sk.tackle * (0.45 + at(p, 'awareness') * 0.5));
      if (db < 1.2 && front && b.y < 0.7 && !c.close && ((exposed && (!bait || !reads)) || danger) && m.rng.chance((0.05 + sk.tackle * 0.2 + at(p, 'tackling') * 0.1) * st.tackle)) m.tackle(p, false);
      else if (db < 2.7 && db > 1.4 && exposed && hyp(c.vx, c.vz) > 5 && m.rng.chance(0.035 * st.tackle * (danger ? 2 : 1))) m.tackle(p, true); }
    return;
  }
  const dd = goTo(m, p, p.tx, p.tz, p.role === 'runner' ? 2.2 : p.role === 'cover' || p.role === 'mark' ? 2.4 : 4.2);
  if ((p.role === 'cover' || p.role === 'mark') && dd < 1.5) p.jockey = true;
  // step out if the carrier has beaten the first man
  if (p.role === 'cover' && c && c.team !== p.team && m.distBall(p) < 1.9) { p.role = 'press'; }
}

// --------------------------------------------------------------- on the ball
const aiShot = (m: Match, p: PlayerState, charge: number, target?: number) => {
  const k = m.keeper(1 - p.team), sk = m.skill(p.team), open = k.z > 0 ? -1 : 1, z = open * (GW - 0.45) * (0.65 + at(p, 'finishing') * 0.35), perfect = m.rng.chance((0.05 + sk.vision * 0.2) * (0.5 + at(p, 'finishing')));
  return { kind: 'shot' as const, charge, ax: m.dir(p.team), az: target === 99 ? (p.z > 0 ? 1 : -1) * z || z : z, mod: at(p, 'curve') > 0.74 && m.rng.chance(0.4), close: false, t: 0.7, perfect, target, user: false };
};
function carrier(m: Match, p: PlayerState) {
  const b = m.ball, sk = m.skill(p.team), st = PLAYSTYLES[m.setup.teams[p.team].style], d = m.dir(p.team), gx = m.goalX(p.team), dg = hyp(gx - p.x, p.z);
  const held = (p as PlayerState & { mem?: number }).mem ?? heading(d, 0); p.role = 'carrier';
  p.mx = Math.sin(held); p.mz = Math.cos(held); p.sprint = m.pressure(p) < 0.4 && p.stamina > 0.3 && m.openness(p) > 2.6; p.close = m.pressure(p) > 0.75 && dg > 6;
  if (m.busy(p) || p.buffer) return; p.think -= DT; if (p.think > 0) return; p.think = sk.decide * (0.7 + m.rng.next() * 0.7) + 0.05;
  const near = m.openness(p), q = defenderAhead(m, p, 2.2), k = m.keeper(1 - p.team);
  // ---- Mayhem and signature moments
  if (m.rules.abilities && m.hypeLevel(p.team) >= 3 && p.x * d > -2 && m.rng.chance(0.3) && startMayhem(m, p.team)) return;
  const user = m.users.some((u) => u.team === p.team); void user;
  // ---- shoot
  const ang = Math.atan2(GW * 2 * Math.abs(gx - p.x), (gx - p.x) ** 2 + p.z * p.z - GW * GW), clear = lane(m, b.x, b.z, gx, (k.z > 0 ? -1 : 1) * 1.3, p.team), range = 7.6 + (at(p, 'power') + at(p, 'finishing')) * 3.2 * st.shoot;
  let sv = ang * 2.15 * (0.35 + clear * 0.65) * st.shoot * (0.55 + at(p, 'finishing') * 0.7) - Math.max(0, dg - range) * 0.13; if (dg < 5.5) sv += 0.32; if (Math.abs(k.z) > 1.1) sv += 0.12;
  // ---- pass
  let bestP: { v: number; i: number; kind: 'pass' | 'lob' | 'through' | 'wallpass' } | null = null;
  for (const r of m.mates(p)) {
    if (r.stun > 0) continue; const ds = hyp(r.x - p.x, r.z - p.z); if (ds < 2.2 || ds > 22) continue; const ln = lane(m, b.x, b.z, r.x + r.vx * 0.3, r.z + r.vz * 0.3, p.team), op = Math.min(m.openness(r), 4) / 4, adv = ((r.x - p.x) * d) / 12, rg = hyp(gx - r.x, r.z);
    let v = 0.02 + op * 0.36 + adv * 0.42 + clamp((9 - rg) * 0.05, 0, 0.3) - (r.gk ? 0.55 : 0) + m.rng.next() * 0.22 * (1.3 - sk.vision);
    if (ln > 0.4) { const thr = r.role === 'runner' && adv > 0.2 && m.rng.chance(0.55); const vv = v * st.pass + (thr ? 0.05 : 0); if (!bestP || vv > bestP.v) bestP = { v: vv, i: r.i, kind: thr ? 'through' : 'pass' }; }
    else if (!r.gk) {
      if (m.rng.chance(sk.wall * st.wall * (0.45 + at(p, 'wall') * 0.6))) for (const w of ['N', 'S'] as const) { const bk = bankPoint(b.x, b.z, r.x + r.vx * 0.6, r.z + r.vz * 0.6, w); if (bk && bk.len < 20 && lane(m, b.x, b.z, bk.x, bk.z, p.team) > 0.5 && lane(m, bk.x, bk.z, r.x, r.z, p.team) > 0.4) { const vv = v * 1.02 + 0.06 * st.wall; if (!bestP || vv > bestP.v) bestP = { v: vv, i: r.i, kind: 'wallpass' }; } }
      if (ds > 6 && m.rng.chance(0.4 * st.lob)) { const vv = v * 0.72 * Math.min(1.35, st.lob ** 0.4); if (!bestP || vv > bestP.v) bestP = { v: vv, i: r.i, kind: 'lob' }; }
    }
  }
  // ---- dribble: look for the best open heading
  let bh = held, bs = -9; const prev = held;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, x = p.x + Math.sin(a) * 3, z = p.z + Math.cos(a) * 3; arenaSDF(x, z, S); if (S.d < 0.7) continue; let s = ((dg - hyp(gx - x, z)) / 3) * 0.62 - Math.abs(angDiff(prev, a)) * 0.09;
    for (const f of m.players) if (f.team !== p.team && !f.out && f.stun < 0.3) { const u = clamp((f.x - p.x) * Math.sin(a) + (f.z - p.z) * Math.cos(a), 0, 3.4), dd = hyp(p.x + Math.sin(a) * u - f.x, p.z + Math.cos(a) * u - f.z); if (dd < 1.8) s -= (1.8 - dd) * (f.gk ? 0.2 : 0.5); }
    if (s > bs) { bs = s; bh = a; }
  }
  (p as PlayerState & { mem?: number }).mem = bh; const dv = 0.42 + bs * 0.3 + clamp((near - 1.5) * 0.08, -0.12, 0.15) + (at(p, 'dribbling') - 0.5) * 0.15;
  // ---- take on the defender
  if (q && p.trickCd <= 0 && dg > 3 && m.rng.chance(sk.trick * st.trick * (0.04 + at(p, 'freestyle') * 0.3))) { const t = autoTrick(m, p, 1); if (t && startTrick(m, p, 'id:' + t.id, sideOpen(m, p), false, false)) { p.trickCd = 4.5; return; } }
  const pv = bestP ? bestP.v + (near < 1.5 ? 0.14 : 0) : -1;
  if (sv > pv && sv > dv && sv > 0.34) { const wallShot = clear < 0.3 && m.rng.chance(sk.wall * st.wall * 0.6) && Math.abs(p.z) > 3; m.request(p, aiShot(m, p, clamp(0.35 + dg * 0.032 + m.rng.next() * 0.12, 0.3, 0.95), wallShot ? 99 : undefined)); return; }
  if (bestP && pv > dv) { const r = m.players[bestP.i]; m.request(p, { kind: bestP.kind, charge: 0.5, ax: r.x - p.x, az: r.z - p.z, mod: false, close: false, t: 0.5, perfect: false, target: bestP.i, user: false }); p.runT = 0; return; }
  void KICK;
}
function sideOpen(m: Match, p: PlayerState) { let l = 9, r = 9; for (const f of m.foes(p)) { const dx = f.x - p.x, dz = f.z - p.z, d = hyp(dx, dz), s = -Math.cos(p.face) * dx + Math.sin(p.face) * dz; if (s > 0) r = Math.min(r, d); else l = Math.min(l, d); } arenaSDF(p.x - Math.cos(p.face) * 2, p.z + Math.sin(p.face) * 2, S); if (S.d < 0.8) return -1; return r > l ? 1 : -1; }
