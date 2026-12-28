import { BALL, COURT, HYPE } from '../config/balance';
import { MAYHEM, MAYHEM_TIMING as T } from '../config/mayhem';
import { launch } from './ball';
import { clamp, heading, hyp, lerp } from './math';
import { at, DT, noAct, type Match } from './match';
import { emptyInput, type UserInput } from './types';

export const mayhemDef = (id: string) => MAYHEM.find((d) => d.id === id) ?? MAYHEM[0];

export function startMayhem(m: Match, team: 0 | 1): boolean {
  const c = m.carrier; if (!m.rules.abilities || m.hypeLevel(team) < 3 || !c || c.team !== team || c.gk || m.busy(c)) return false;
  const def = mayhemDef(m.setup.teams[team].mayhem), mates = m.mates(c).filter((p) => !p.gk && p.stun <= 0);
  const order = [c, ...mates.sort((a, b) => at(b, 'finishing') + at(b, 'volley') - at(a, 'finishing') - at(a, 'volley'))]; while (order.length < 3) order.push(order[order.length - 1]);
  const h = m.hype[team]; h.bank = 0; m.tstats[team].mayhem++;
  // 0 starts it, 1 links, 2 finishes
  const hitters = [order[0].i, (order[2] ?? order[0]).i, order[1].i];
  const gx = m.goalX(team), d = m.dir(team), spots = def.legs.map((l): [number, number] => [gx - d * l.to[0], l.to[2] * (m.ball.z < 0 && def.id !== 'wrecking_ball' ? -1 : 1)]);
  m.mayhem = { def: def.id, team, t: 0, leg: 0, legT: 0, from: [m.ball.x, m.ball.y, m.ball.z], hitters, quality: 0.35, hits: 0, prompt: -1, pressed: false, stage: 'intro', shotT: 0, eta: 0, counter: 0, countered: false, spots, lastGrade: -1 };
  m.ball.ctrl = -1; for (const p of m.players) { p.buffer = null; p.charging = false; p.charge = 0; p.act = noAct(); p.stun = 0; p.mx = p.mz = 0; }
  m.setPhase('mayhem'); m.emit('mayhem', { team, s: def.id, p: c.i }); return true;
}

export function mayhemTick(m: Match, inputs: UserInput[]) {
  const s = m.mayhem; if (!s) { m.setPhase('play'); return; }
  const def = mayhemDef(s.def), b = m.ball, d = m.dir(s.team); s.t += DT;
  const atk = m.users.findIndex((u) => u.team === s.team), dfn = m.users.findIndex((u) => u.team !== s.team);
  const pressed = (i: number) => { if (i < 0) return false; const n = inputs[i] ?? emptyInput(), p = m.users[i].prev; return (n.shoot && !p.shoot) || (n.pass && !p.pass); };
  const press = pressed(atk), block = pressed(dfn);
  // opponents hold shape and shuffle across
  const k = m.keeper(1 - s.team), own = m.goalX(s.team);
  for (const p of m.players) if (p.team !== s.team && !p.gk) { p.mx = clamp((b.x - p.x) * 0.1, -0.25, 0.25); p.mz = clamp((b.z - p.z) * 0.1, -0.25, 0.25); p.sprint = false; }
  const steer = (i: number, x: number, z: number, t: number) => { const p = m.players[i], dx = x - p.x, dz = z - p.z, dl = hyp(dx, dz); if (dl < 0.12) { p.mx = p.mz = 0; p.vx *= 0.7; p.vz *= 0.7; return; } const v = Math.min(dl / Math.max(t, 0.12), 15); p.vx = (dx / dl) * v; p.vz = (dz / dl) * v; p.mx = dx / dl; p.mz = dz / dl; p.sprint = true; };

  if (s.stage === 'intro') {
    const c = m.players[s.hitters[0]]; steer(c.i, c.x, c.z, 1); b.x = lerp(b.x, c.x + Math.sin(c.face) * 0.5, 0.2); b.z = lerp(b.z, c.z + Math.cos(c.face) * 0.5, 0.2); b.y = BALL.r; b.vx = b.vy = b.vz = 0; s.from = [b.x, b.y, b.z];
    if (s.t > T.intro) { s.stage = 'legs'; s.leg = 0; s.legT = 0; m.setAct(c, 'pass', 0.4, { contact: 0.05, cancel: 0.3, side: 1, aim: heading(s.spots[0][0] - c.x, s.spots[0][1] - c.z) }); m.emit('kick', { p: c.i, v: 22, s: 'mayhem', x: b.x, y: b.y, z: b.z }); }
    keeperShuffle(); return;
  }
  if (s.stage === 'legs') {
    const l = def.legs[s.leg], [tx, tz] = s.spots[s.leg], last = s.leg === def.legs.length - 1; s.legT += DT; const u = clamp(s.legT / l.dur, 0, 1);
    b.x = lerp(s.from[0], tx, u); b.z = lerp(s.from[2], tz, u); b.y = Math.max(BALL.r, lerp(s.from[1], l.to[1], u) + 4 * l.arc * u * (1 - u)); b.vx = (tx - s.from[0]) / l.dur; b.vz = (tz - s.from[2]) / l.dur; b.vy = 0; b.wx = b.vz * 5; b.wz = -b.vx * 5;
    // move this leg's and the next leg's hitters into place
    const place = (j: number, extra: number) => { const L = def.legs[j]; if (!L || L.via) return; const id = s.hitters[L.who], [x, z] = s.spots[j]; steer(id, x - d * (def.finish === 'bicycle' && j === def.legs.length - 1 ? 0 : 0.45), z, L.dur - (j === s.leg ? s.legT : 0) + extra); };
    place(s.leg, 0); if (s.leg + 1 < def.legs.length) { place(s.leg + 1, l.dur - s.legT); if (def.legs[s.leg + 1].via || l.via) place(s.leg + 2, l.dur - s.legT + (def.legs[s.leg + 1]?.dur ?? 0)); }
    const eta = l.dur - s.legT; s.prompt = eta; const auto = atk < 0;
    if (press && !s.pressed && eta < 0.34) { s.pressed = true; grade(Math.abs(eta)); }
    if (last && !l.via && eta < 0.26) { const f = m.players[s.hitters[l.who]]; if (f.act.type === 'none') { const air = def.finish === 'bicycle' ? 'bicycle' : def.finish === 'volley' ? 'volley' : 'shot'; m.setAct(f, air, 0.95, { contact: 0.26, cancel: 0.9, side: 1, h: l.to[1], aim: heading(own - f.x, -f.z) }); f.face = heading(own - f.x, -f.z) + (air === 'bicycle' ? Math.PI : 0); if (air === 'bicycle') f.vy = 6.2; } }
    if (s.legT >= l.dur) {
      if (!s.pressed && auto) { const sk = m.skill(s.team); grade(Math.abs(m.rng.gauss()) * 0.1 * sk.error); } else if (!s.pressed) s.lastGrade = 0; // early next press can still count below
      m.emit(l.via ? 'wall' : 'kick', { p: s.hitters[l.who], v: 24, s: 'mayhem', x: tx, y: b.y, z: tz });
      if (!last) { s.from = [tx, l.to[1], tz]; s.leg++; s.legT = 0; s.pressed = false; const n = def.legs[s.leg], p = m.players[s.hitters[l.who]]; if (!l.via && p.act.type === 'none') m.setAct(p, 'pass', 0.32, { contact: 0.03, cancel: 0.2, side: 1, aim: heading(s.spots[s.leg][0] - p.x, s.spots[s.leg][1] - p.z) }); void n; }
      else fire();
    }
    keeperShuffle(); return;
  }
  // --- the shot is live physics from here
  s.shotT += DT; for (const p of m.players) if (p.team === s.team) { p.mx = p.mz = 0; }
  const left = s.eta - s.shotT;
  if (block && !s.countered && !s.pressed) { s.pressed = true; const e = Math.abs(left - 0.05); s.lastGrade = e < T.counterWindow ? 2 : 0; if (e < T.counterWindow * (1.25 - s.quality * 0.35)) s.countered = true; m.emit('counterpress', { v: e, n: s.countered ? 1 : 0 }); }
  const g = m.step2(); // ball flight + goal test
  if (g) { m.goal(g > 0 ? 0 : 1); return; }
  if (k.act.type === 'none' && left < 0.3) { const z = b.z + b.vz * left, y = clamp(b.y + b.vy * left - 0.5 * BALL.gravity * left * left, 0.2, 2.2), dz = z - k.z; m.setAct(k, Math.abs(dz) > 0.5 ? 'dive' : 'save', 1, { side: Math.sign(dz) * -d || 1, h: y, reach: Math.abs(dz), cancel: 0.8, aim: heading(-d, 0) }); k.vz = Math.sign(dz) * Math.min(Math.abs(dz) / Math.max(left, 0.1), s.countered ? 9 : 4.2); if (y > 1.2) k.vy = 3; }
  if (s.countered && Math.abs(b.x) > COURT.halfL - 1.1) { // perfectly read: the keeper beats it away
    k.stats.saves++; m.players[s.hitters[2]].stats.onTarget++; m.addHype(k, 'counter', 'counter'); b.vx = -d * (13 + m.rng.next() * 5); b.vz = (m.rng.next() - 0.5) * 14; b.vy = 5; b.shot = null; m.touchBy(k); m.emit('counter', { p: k.i, team: k.team, x: b.x, y: b.y, z: b.z }); end(); return;
  }
  if (s.shotT > 1.3 || (s.shotT > s.eta + 0.25)) { b.shot = null; end(); }

  function grade(e: number) { const l = def.legs[s!.leg], w = l.via ? 0.6 : 1, q = e < T.perfect ? 1 : e < T.window ? 0.55 : -0.15; s!.quality = clamp(s!.quality + (q * w * 0.62) / def.legs.length, 0.1, 1); s!.lastGrade = q === 1 ? 2 : q > 0 ? 1 : 0; if (q > 0) s!.hits++; m.emit('grade', { n: s!.lastGrade, x: b.x, y: b.y + 0.6, z: b.z }); }
  function fire() {
    const f = m.players[s!.hitters[def.legs[def.legs.length - 1].who]], q = s!.quality; const kz = k.z, side = kz > 0 ? -1 : 1, miss = (1 - q) * 0.75;
    const tz = clamp(side * (COURT.goalHalfW - 0.4) * (0.55 + q * 0.45) + m.rng.gauss() * miss * 1.3, -2.9, 2.9), ty = clamp(0.5 + q * 1.1 + m.rng.gauss() * miss * 0.9, 0.2, 2.9), sp = def.speed * (0.8 + q * 0.2) * (0.92 + at(f, 'power') * 0.1), dist = hyp(own - b.x, tz - b.z), t = dist / sp, v = launch(b.x, b.y, b.z, own, ty, tz, t);
    m.touchBy(f); const pm = m.players[s!.hitters[def.legs.length > 1 ? 1 : 0]]; b.prevMate = pm !== f ? pm.i : -1; Object.assign(b, v); b.sinceKick = 0; b.wallHits = 0; b.wy = def.finish === 'curve' ? 30 * side * d : 0;
    b.shot = { by: f.i, team: s!.team, kind: def.finish === 'bicycle' ? 'bicycle' : def.finish, t: 0, from: dist, perfect: q > 0.85, wall: false, onTarget: false, judged: false, mayhem: m.rules.mayhemValue }; f.stats.shots++; m.tstats[s!.team].shots++;
    s!.stage = 'shot'; s!.shotT = 0; s!.eta = t; s!.pressed = false; s!.lastGrade = -1; m.emit('mayhemshot', { p: f.i, v: sp, s: def.id, x: b.x, y: b.y, z: b.z });
    // an AI keeper has to time the same counter a person would
    if (dfn < 0) { const sk = m.skill(1 - s!.team), e = Math.abs(m.rng.gauss()) * (0.34 - at(k, 'gkReflex') * 0.12) * sk.error; s!.countered = e < T.counterWindow * (1.05 - q * 0.55); }
  }
  function keeperShuffle() { const tz = clamp(b.z * 0.28, -1.5, 1.5); k.mz = clamp((tz - k.z) * 2, -1, 1); k.mx = clamp((own - d * 1.0 - k.x) * 1.5, -1, 1); k.sprint = false; k.jockey = true; }
  function end() { m.mayhem = null; for (const p of m.players) if (!p.gk) p.act = noAct(); m.setPhase('play'); m.emit('mayhemend'); }
}
void HYPE;
