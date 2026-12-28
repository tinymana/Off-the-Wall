import { BALL, COURT, DIFFICULTY, HYPE, KICK, MOVE, RULES_DEFAULT, TACKLE, TOUCH, type Rules } from '../config/balance';
import { arenaSDF, bankPoint, launch, newBall, predict, rollSpeed, stepBall } from './ball';
import { clamp, heading, hyp, lerp, Rng, turnTo, angDiff } from './math';
import { emptyInput, emptyStats, type Act, type ActType, type Attr, type BallState, type Buffered, type HypeState, type MatchSetup, type MayhemState, type Phase, type PlayerState, type SimEvent, type TeamStats, type UserInput } from './types';
import { aiUpdate } from './ai';
import { keeperContact, keeperUpdate } from './keeper';
import { startTrick, trickMove, trickTick } from './tricks';
import { mayhemTick, startMayhem } from './mayhem';

export const DT = 1 / 60;
const S = { d: 0, nx: 0, nz: 0 };
export const at = (p: PlayerState, k: Attr) => p.a.attrs[k] / 99;
export const noAct = (): Act => ({ type: 'none', t: 0, dur: 0, contact: 0, cancel: 0, side: 1, aim: 0, h: 0, reach: 0, id: '' });

interface User { off?: boolean; team: 0 | 1; ctrl: number; lock: number; prev: UserInput; swT: number; assist: { pass: number; shot: number; autoSwitch: boolean } }

export class Match {
  setup: MatchSetup; rules: Rules; rng: Rng;
  players: PlayerState[] = []; ball: BallState = newBall();
  score: [number, number] = [0, 0]; clock = 0; half = 1; overtime = false;
  phase: Phase = 'intro'; phaseT = 0; tick = 0; time = 0;
  hype: [HypeState, HypeState]; tstats: [TeamStats, TeamStats];
  users: User[]; mayhem: MayhemState | null = null;
  events: SimEvent[] = []; kickTeam: 0 | 1 = 0; possTeam = -1; possT = 0; winner = -1;
  trickThisPoss = [false, false]; wallThisPoss = [false, false]; rush = [false, false]; pressAll = [false, false];
  goals: { team: number; by: number; assist: number; clock: number; kind: string; value: number; half: number }[] = [];
  seenTricks: Record<string, number> = {};
  brain = [0, 0]; stuckT = 0; paused = false; airGrace = 0;
  freeze = false; // training: opponents hold still

  constructor(setup: MatchSetup) {
    this.setup = setup; this.rules = { ...RULES_DEFAULT, ...setup.rules }; this.rng = new Rng(setup.seed);
    const nh = (): HypeState => ({ bank: 0, combo: 0, mult: 1, t: 0, seen: [], recent: {}, style: 0, bestCombo: 0, ready: false });
    this.hype = [nh(), nh()];
    const ts = (): TeamStats => ({ goals: 0, shots: 0, possession: 0, mayhem: 0, mayhemGoals: 0, longestCombo: 0 });
    this.tstats = [ts(), ts()];
    for (const team of [0, 1] as const) for (let s = 0; s <= this.rules.outfield; s++) {
      const a = setup.teams[team].players[s];
      this.players.push({ i: this.players.length, team, slot: s, gk: s === 0, out: false, a, x: 0, z: 0, y: 0, vy: 0, vx: 0, vz: 0, face: 0, stamina: 1, act: noAct(), mx: 0, mz: 0, sprint: false, close: false, jockey: false, touchT: 0, sinceTouch: 9, foot: 1, noTouch: 0, immune: 0, stun: 0, charge: 0, charging: false, buffer: null, trickIx: 0, tr: null, stick: false, diveReq: false, role: '', tx: 0, tz: 0, think: this.rng.next() * 0.3, tackleCd: 0, trickCd: 0, runT: 0, percVx: 0, percVz: 0, stats: emptyStats() });
    }
    this.users = setup.users.map((u, i) => ({ team: u.team, lock: u.lock ?? -1, ctrl: -1, prev: emptyInput(), swT: 0, assist: setup.assist?.[i] ?? { pass: 0.8, shot: 0.7, autoSwitch: true } }));
    this.kickTeam = this.rng.chance(0.5) ? 0 : 1;
    this.formation();
    this.users.forEach((u, i) => { u.ctrl = this.idx(u.team, u.lock > 0 ? u.lock : clamp(3 - i, 1, this.rules.outfield)); });
  }
  idx(team: number, slot: number) { return team * (this.rules.outfield + 1) + slot; }
  dir(team: number) { return team === 0 ? 1 : -1; } // team 0 always attacks +x
  goalX(team: number) { return this.dir(team) * COURT.halfL; }
  mates(p: PlayerState) { return this.players.filter((q) => q.team === p.team && q !== p && !q.out); }
  foes(p: PlayerState) { return this.players.filter((q) => q.team !== p.team && !q.out); }
  keeper(team: number) { return this.players[this.idx(team, 0)]; }
  skill(team: number) { return DIFFICULTY[clamp(this.setup.difficulty[team], 0, DIFFICULTY.length - 1)]; }
  isUser(p: PlayerState) { return this.users.some((u) => u.ctrl === p.i); }
  emit(type: string, o: Partial<SimEvent> = {}) { this.events.push({ type, ...o }); }
  distBall(p: PlayerState) { return hyp(this.ball.x - p.x, this.ball.z - p.z); }
  get carrier(): PlayerState | null { const b = this.ball, i = b.ctrl >= 0 ? b.ctrl : b.held; return i >= 0 ? this.players[i] : null; }

  formation() {
    const n = this.rules.outfield;
    const sets: Record<number, [number, number][]> = { 1: [[-3.5, 0]], 2: [[-3, -3], [-6, 3]], 3: [[-2.5, 0], [-6, -4.5], [-6, 4.5]], 4: [[-9.5, 0], [-5, -5.2], [-5, 5.2], [-2.6, 0.6]] };
    for (const p of this.players) {
      const d = this.dir(p.team), f = p.gk ? [-17.6, 0] : sets[n][p.slot - 1] ?? [-6, 0];
      p.x = f[0] * d; p.z = f[1] * d; p.y = p.vy = p.vx = p.vz = 0; p.face = heading(d, 0); p.act = noAct(); p.stun = p.noTouch = p.immune = 0; p.buffer = null; p.charging = false; p.charge = 0; p.sinceTouch = 9; p.mx = p.mz = 0; p.runT = 0;
      if (this.phase !== 'intro') p.stamina = Math.min(1, p.stamina + 0.25);
    }
    Object.assign(this.ball, newBall());
    const active = this.players.filter((p) => p.team === this.kickTeam && !p.gk && !p.out);
    const k = active.reduce((a, b) => (Math.abs(a.x) < Math.abs(b.x) ? a : b));
    k.x = -0.55 * this.dir(k.team); k.z = 0; this.ball.ctrl = k.i; this.ball.last = k.i;
    if (active.length > 1) { const m = active.filter((p) => p !== k).reduce((a, b) => (Math.abs(a.x) < Math.abs(b.x) ? a : b)); m.x = -3.4 * this.dir(k.team); }
    this.possTeam = this.kickTeam; this.trickThisPoss = [false, false]; this.wallThisPoss = [false, false]; this.airGrace = 0; this.stuckT = 0;
    this.users?.forEach((u) => { if (!u.off && u.team === this.kickTeam && u.lock < 0 && !this.users.some((o) => o !== u && o.ctrl === k.i)) u.ctrl = k.i; });
  }

  setPhase(p: Phase) { this.phase = p; this.phaseT = 0; this.emit('phase', { s: p }); }
  start() { this.setPhase('kickoff'); }

  step(inputs: UserInput[]) {
    this.events = []; this.tick++; this.time += DT; this.phaseT += DT;
    switch (this.phase) {
      case 'intro': break;
      case 'kickoff': if (this.phaseT > 0.9) { this.setPhase('play'); this.emit('whistle', { v: 1 }); } break;
      case 'play': this.play(inputs); break;
      case 'mayhem': mayhemTick(this, inputs); this.motion(); break;
      case 'goal':
        for (const p of this.players) { p.mx = p.mz = 0; if (p.act.type === 'celebrate') this.celebrateMove(p); }
        this.motion(); this.integrateBall();
        if (this.phaseT > 3.6) this.afterGoal();
        break;
      case 'half': if (this.phaseT > 2.5) { this.kickTeam = (1 - this.kickTeam) as 0 | 1; this.formation(); this.setPhase('kickoff'); } break;
      case 'end': for (const p of this.players) { p.mx = p.mz = 0; } this.motion(); break;
    }
    this.users.forEach((u, i) => { u.prev = { ...(inputs[i] ?? emptyInput()) }; });
  }
  skipGoal() { if (this.phase === 'goal') this.afterGoal(); }
  private afterGoal() {
    if (this.checkEnd()) return;
    for (const p of this.players) p.act = noAct();
    this.formation(); this.setPhase('kickoff');
  }
  private checkEnd() {
    const r = this.rules, [a, b] = this.score, lead = Math.abs(a - b), top = Math.max(a, b);
    let done = false;
    if (r.target && top >= r.target && lead >= r.winBy) done = true;
    if (this.overtime && a !== b) done = true;
    if (r.elimination) for (const t of [0, 1]) if (this.players.every((p) => p.team !== t || p.gk || p.out)) done = true;
    if (done) this.finish();
    return done;
  }
  finish() {
    const s = this.rules.freestyle ? this.hype.map((h) => h.style + h.combo * h.mult) : this.score;
    this.winner = s[0] === s[1] ? -1 : s[0] > s[1] ? 0 : 1;
    for (const h of this.hype) this.bankCombo(this.hype.indexOf(h), 1);
    for (const p of this.players) { p.act = noAct(); if (this.winner >= 0) this.setAct(p, p.team === this.winner ? 'celebrate' : 'sad', 99, { id: String(p.i % 5) }); }
    this.setPhase('end'); this.emit('whistle', { v: 3 });
  }

  // ------------------------------------------------------------------ play
  private play(inputs: UserInput[]) {
    this.tickClock(); if (this.phase !== 'play') return;
    this.switching(inputs);
    for (const p of this.players) { p.jockey = false; }
    this.rush = [false, false]; this.pressAll = [false, false];
    aiUpdate(this);
    this.users.forEach((u, i) => this.userControl(u, inputs[i] ?? emptyInput()));
    keeperUpdate(this);
    if ((this.phase as Phase) !== 'play') return;
    this.motion();
    this.possession();
    const g = this.integrateBall();
    if (!g) keeperContact(this);
    if (g) this.goal(g > 0 ? 0 : 1);
    this.hypeTick();
    this.unstick();
  }
  private tickClock() {
    this.clock += DT;
    if (this.possTeam >= 0) this.tstats[this.possTeam].possession += DT;
    const r = this.rules;
    if (r.target || r.elimination) return;
    if (this.overtime) return;
    if (this.clock >= r.halfLength) {
      // let a live shot finish
      if (this.ball.shot && this.ball.shot.t < 1.2 && this.clock < r.halfLength + 1.5) return;
      if (this.half < r.halves) { this.half++; this.clock = 0; this.bankCombo(0, 1); this.bankCombo(1, 1); this.setPhase('half'); this.emit('whistle', { v: 2 }); }
      else if (this.score[0] === this.score[1] && r.goldenGoal && !r.freestyle) { this.overtime = true; this.clock = 0; this.half++; this.kickTeam = this.rng.chance(0.5) ? 0 : 1; this.formation(); this.setPhase('kickoff'); this.emit('overtime'); }
      else this.finish();
    }
  }
  private unstick() {
    const b = this.ball;
    if (b.ctrl < 0 && b.held < 0 && hyp(b.vx, b.vy, b.vz) < 0.25) { this.stuckT += DT; if (this.stuckT > 6) { b.vx = -Math.sign(b.x || 1) * 5; b.vz = -Math.sign(b.z || 1) * 3; this.stuckT = 0; } } else this.stuckT = 0;
    if (!isFinite(b.x + b.y + b.z + b.vx + b.vy + b.vz) || Math.abs(b.x) > COURT.halfL + 3 || Math.abs(b.z) > COURT.halfW + 1) { Object.assign(b, newBall()); this.emit('ballreset'); }
  }

  // -------------------------------------------------------------- user input
  attacking(u: { team: number; ctrl: number }) {
    const b = this.ball, c = this.carrier;
    if (c) return c.team === u.team;
    if (b.target >= 0) return this.players[b.target].team === u.team;
    const me = this.players[u.ctrl]; if (!me) return false;
    if (b.last >= 0 && this.players[b.last].team === u.team && !b.shot) return true;
    const mine = this.distBall(me); let other = 99;
    for (const q of this.players) if (q.team !== u.team && !q.gk && !q.out) other = Math.min(other, this.distBall(q));
    return mine < other && mine < 5;
  }
  private switching(inputs: UserInput[]) {
    const b = this.ball, taken = (i: number, me: User) => this.users.some((o) => o !== me && o.ctrl === i);
    this.users.forEach((u, ix) => {
      const inp = inputs[ix] ?? emptyInput(); u.swT = Math.max(0, u.swT - DT); if (u.off) return;
      if (u.lock >= 0) { const l = this.idx(u.team, u.lock); if (!this.players[l].out) { u.ctrl = l; return; } }
      const cur = this.players[u.ctrl], c = this.carrier;
      if (c && c.team === u.team) {
        if (c.i !== u.ctrl && !taken(c.i, u)) {
          const other = this.users.filter((o) => o !== u && o.team === u.team && o.lock < 0);
          if (other.every((o) => this.distBall(this.players[o.ctrl]) >= this.distBall(cur) - 0.01)) u.ctrl = c.i;
        }
        return;
      }
      if (b.target >= 0 && this.players[b.target].team === u.team && b.sinceKick < 2) { if (!taken(b.target, u)) u.ctrl = b.target; return; }
      const defend = !this.attacking(u);
      const pick = (score: (p: PlayerState) => number) => {
        let best: PlayerState | null = null, bs = 1e9;
        for (const p of this.players) if (p.team === u.team && !p.gk && !p.out && p !== cur && !taken(p.i, u)) { const s = score(p); if (s < bs) { bs = s; best = p; } }
        return [best, bs] as const;
      };
      const d = this.dir(u.team);
      const def = (p: PlayerState) => this.distBall(p) + ((p.x - b.x) * d > 0.5 ? 3 : 0) + (p.stun > 0.2 ? 4 : 0);
      if (defend && inp.run && !u.prev.run) { const [p] = pick(def); if (p) { u.ctrl = p.i; u.swT = 1.1; this.emit('switch', { p: p.i }); } return; }
      const sw = hyp(inp.swx, inp.swz);
      if (defend && sw > 0.6 && hyp(u.prev.swx, u.prev.swz) <= 0.6) {
        const [p] = pick((q) => { const dx = q.x - cur.x, dz = q.z - cur.z, l = hyp(dx, dz) || 1; const c2 = (dx * inp.swx + dz * inp.swz) / l / sw; return c2 < 0.3 ? 99 : l * (2 - c2); });
        if (p) { u.ctrl = p.i; u.swT = 1.4; this.emit('switch', { p: p.i }); } return;
      }
      if (u.assist.autoSwitch && u.swT <= 0 && cur.act.type !== 'slide' && cur.act.type !== 'tackle') {
        const [p, s] = pick(def);
        if (cur.gk || cur.out || (p && s < def(cur) - (b.ctrl < 0 ? 1.6 : 2.6))) if (p) { u.ctrl = p.i; u.swT = 0.7; this.emit('switch', { p: p.i, v: 1 }); }
      }
    });
  }
  private userControl(u: User, inp: UserInput) {
    const p = this.players[u.ctrl], pv = u.prev, b = this.ball; if (!p || u.off) return;
    const l = hyp(inp.mx, inp.mz), k = l > 1 ? 1 / l : 1;
    p.mx = inp.mx * k; p.mz = inp.mz * k; p.sprint = inp.sprint && p.stamina > 0.02; p.close = inp.close; p.jockey = false; p.role = 'user';
    const atk = this.attacking(u), press = (key: 'pass' | 'shoot' | 'lob' | 'through' | 'run' | 'mayhem' | 'sig') => inp[key] && !pv[key];
    if (b.held === p.i) { if (press('pass') || press('through')) this.keeperThrow(p, 'roll'); else if (press('lob') || press('shoot')) this.keeperThrow(p, 'punt'); return; }
    if (press('mayhem')) { if (!startMayhem(this, u.team)) this.emit('denied', { team: u.team, s: 'mayhem' }); else return; }
    if (atk) {
      if (p.charging && press('pass')) { p.charging = false; p.charge = 0; startTrick(this, p, 'fakeshot', inp.mz === 0 && inp.mx === 0 ? 1 : this.stickSide(p, inp), inp.mod, inp.close); return; }
      if (inp.shoot && (!pv.shoot || p.charging)) { if (!p.charging) { p.charging = true; p.charge = 0; } p.charge = Math.min(1.15, p.charge + DT / KICK.chargeTime); }
      else if (p.charging) { p.charging = false; this.request(p, { kind: 'shot', charge: p.charge, ax: p.mx, az: p.mz, mod: inp.mod, close: inp.close, t: 1.1, perfect: p.charge >= KICK.perfectLo && p.charge <= KICK.perfectHi, user: true }); p.charge = 0; }
      const kind = press('pass') ? (inp.mod ? 'wallpass' : 'pass') : press('lob') ? 'lob' : press('through') ? 'through' : null;
      if (kind) this.request(p, { kind, charge: 0.5, ax: p.mx, az: p.mz, mod: inp.mod, close: inp.close, t: 0.9, perfect: false, user: true });
      if (inp.trick && !pv.trick) startTrick(this, p, inp.trick, inp.tside, inp.mod, inp.close);
      if (press('sig')) startTrick(this, p, 'id:' + p.a.signature, this.rng.chance(0.5) ? 1 : -1, true, false);
      if (press('run')) { const d = this.dir(u.team); const m = this.mates(p).filter((q) => !q.gk && !this.isUser(q)).sort((a, c) => (c.x - a.x) * d)[0]; if (m) { m.runT = 2.6; this.emit('callrun', { p: m.i }); } }
    } else {
      p.charging = false; p.charge = 0;
      if (p.gk) { if (press('shoot') || press('lob')) p.diveReq = true; return; }
      if (press('shoot')) this.tackle(p, false);
      if (press('lob')) this.tackle(p, true);
      if (inp.through) this.rush[u.team] = true;
      if (inp.mod) this.pressAll[u.team] = true;
      if (inp.close) p.jockey = true;
      if (inp.pass) { // contain: hold goal side of the carrier
        p.jockey = true; const c = this.carrier, gx = -this.goalX(u.team); const tx = c ? c.x : b.x, tz = c ? c.z : b.z;
        const dx = gx - tx, dz = -tz, dl = hyp(dx, dz) || 1, gx2 = tx + (dx / dl) * 1.45 - p.x, gz2 = tz + (dz / dl) * 1.45 - p.z, gl = hyp(gx2, gz2);
        if (l < 0.3 && gl > 0.15) { p.mx = clamp(gx2 * 1.4, -1, 1); p.mz = clamp(gz2 * 1.4, -1, 1); p.sprint = gl > 3; }
      }
    }
  }
  private stickSide(p: PlayerState, inp: UserInput) { return angDiff(p.face, heading(inp.mx, inp.mz)) < 0 ? 1 : -1; }

  // ------------------------------------------------------------- kick requests
  busy(p: PlayerState) { const a = p.act; return p.stun > 0 || (a.type !== 'none' && a.t < a.cancel); }
  hasBall(p: PlayerState) { return this.ball.ctrl === p.i; }
  request(p: PlayerState, q: Buffered) { p.buffer = q; this.tryBuffer(p); }
  /** Turn a buffered request into a kick as soon as the body and ball allow it. */
  tryBuffer(p: PlayerState) {
    const q = p.buffer, b = this.ball; if (!q || b.held >= 0) return;
    if (this.busy(p)) return;
    const d = this.distBall(p);
    if (b.ctrl === p.i && b.y < 0.75) { if (d < 1.45) this.startKick(p, q, 0); return; }
    if (b.ctrl >= 0 && b.ctrl !== p.i) { if (this.players[b.ctrl].team !== p.team) p.buffer = null; return; }
    if (p.noTouch > 0) return;
    // first-time contact: find the moment the ball is playable
    const path = predict(b, 0.42, 1 / 30);
    let best = -1, bd = 1.0;
    for (let i = 0; i < path.length; i++) { const s = path[i], px = p.x + p.vx * s.t * 0.7, pz = p.z + p.vz * s.t * 0.7, dd = hyp(s.x - px, s.z - pz); if (s.y < 2.55 && dd < bd) { bd = dd; best = i; } }
    if (d < 0.75 && b.y < 2.3 && best < 0) best = 0;
    if (best >= 0) this.startKick(p, q, path[best].t, path[best]);
  }
  private startKick(p: PlayerState, q: Buffered, when: number, spot?: { x: number; y: number; z: number }) {
    const b = this.ball, h = spot ? spot.y : b.y, d = this.dir(p.team), gx = this.goalX(p.team);
    let type: ActType = q.kind === 'shot' ? 'shot' : q.kind === 'lob' ? 'lob' : 'pass';
    const goalAng = heading(gx - p.x, -p.z), away = Math.abs(angDiff(p.face, goalAng));
    const aimAng = q.ax || q.az ? heading(q.ax, q.az) : p.face;
    let dur = 0.34, wind = q.kind === 'shot' ? KICK.shotWind : KICK.passWind;
    if (q.kind === 'shot') {
      const air = at(p, 'aerial');
      if (h > 0.95 && (away > 1.75 || q.mod || (h > 1.55 && air > 0.72 && h < 2.4))) { type = 'bicycle'; wind = 0.26; dur = 0.95; }
      else if (h > 1.25) { type = hyp(p.vx, p.vz) > 5.5 && h < 1.6 ? 'divehead' : 'header'; wind = 0.16; dur = type === 'divehead' ? 0.95 : 0.5; }
      else if (h > 0.42) { type = away > 2.2 ? 'scorpion' : 'volley'; wind = 0.15; dur = type === 'scorpion' ? 0.8 : 0.5; }
      else if (away > 2.0 && b.ctrl === p.i) { type = 'backheel'; wind = 0.08; }
      else if (q.mod && q.close) { type = 'rabona'; wind = 0.15; dur = 0.46; }
      else if (q.charge < 0.16) { type = 'toe'; wind = 0.05; dur = 0.3; }
      else dur = 0.42;
    } else if (h > 1.2) { type = 'header'; wind = 0.12; dur = 0.42; }
    else if (h < 0.6 && Math.abs(angDiff(p.face, aimAng)) > 2.1 && q.kind === 'pass') type = 'backheel';
    wind = Math.max(wind, when);
    // which side of the body is the ball on
    const rx = -Math.cos(p.face), rz = Math.sin(p.face), side = ((spot?.x ?? b.x) - p.x) * rx + ((spot?.z ?? b.z) - p.z) * rz;
    this.setAct(p, type, wind + dur - KICK.shotWind + 0.08, { contact: wind, cancel: wind + (type === 'bicycle' || type === 'divehead' ? 0.55 : type === 'scorpion' ? 0.42 : KICK.recover * 0.75), side: Math.abs(side) > 0.12 ? Math.sign(side) : p.a.foot, h, aim: q.kind === 'shot' && type !== 'backheel' ? goalAng : aimAng });
    p.buffer = q; q.t = wind + 0.1;
    if (type === 'bicycle' || type === 'header' || type === 'divehead' || type === 'scorpion') { p.vy = Math.sqrt(2 * BALL.gravity * clamp(h - (type === 'bicycle' ? 1.0 : 1.55), 0.05, 0.9)); }
    if (spot) { // step into the ball
      const t = Math.max(wind, 0.08), back = type === 'bicycle' ? 0 : 0.42, ox = Math.sin(p.act.aim) * back, oz = Math.cos(p.act.aim) * back;
      const wx = (spot.x - ox - p.x) / t, wz = (spot.z - oz - p.z) / t, wl = hyp(wx, wz), mk = Math.min(1, 8.2 / (wl || 1)); p.vx = wx * mk; p.vz = wz * mk;
    }
    void d;
  }
  private contact(p: PlayerState) {
    const q = p.buffer, b = this.ball; p.buffer = null; if (!q || b.held >= 0) return;
    if (b.ctrl >= 0 && b.ctrl !== p.i) return;
    const reach = p.act.type === 'bicycle' || p.act.type === 'divehead' ? 1.7 : 1.35;
    if (this.distBall(p) > reach || b.y > 3) { this.emit('whiff', { p: p.i }); return; }
    if (q.kind === 'shot') this.shoot(p, q); else this.pass(p, q);
  }
  private launchBall(p: PlayerState, vx: number, vy: number, vz: number, wx = 0, wy = 0, wz = 0) {
    const b = this.ball; this.touchBy(p);
    b.ctrl = -1; b.vx = vx; b.vy = vy; b.vz = vz; b.wx = wx; b.wy = wy; b.wz = wz; b.sinceKick = 0; b.wallHits = 0; b.target = -1; b.shot = null; p.noTouch = 0.32; p.sinceTouch = 0; this.airGrace = 0;
  }
  touchBy(p: PlayerState) { const b = this.ball; if (b.last !== p.i) { if (b.last >= 0) { const o = this.players[b.last]; b.prevMate = o.team === p.team ? o.i : -1; } b.last = p.i; } p.stats.touches++; }

  pressure(p: PlayerState) { let m = 9; for (const q of this.players) if (q.team !== p.team && !q.out && q.stun <= 0) m = Math.min(m, hyp(q.x - p.x, q.z - p.z)); return clamp(1 - (m - 0.7) / 1.8, 0, 1); }

  private shoot(p: PlayerState, q: Buffered) {
    const b = this.ball, act = p.act.type, sx = this.dir(p.team), gx = this.goalX(p.team), sk = this.isUser(p) ? 1 : this.skill(p.team).error;
    const u = this.users.find((v) => v.ctrl === p.i), assist = u ? u.assist.shot : 0.8;
    const style = act === 'shot' ? (q.close && !q.mod ? 'chip' : q.mod ? 'finesse' : q.charge > 0.92 ? 'power' : 'driven') : act;
    const dGoal = hyp(gx - b.x, b.z), goalAng = heading(gx - b.x, -b.z);
    const stick = hyp(q.ax, q.az) > 0.3, stickAng = stick ? heading(q.ax, q.az) : goalAng, off = Math.abs(angDiff(goalAng, stickAng));
    let ty: number, tz: number, tx = gx, bank: ReturnType<typeof bankPoint> = null;
    const lim = COURT.goalHalfW;
    if (stick) { const raw = q.user ? q.az * lim * 1.12 : q.az; tz = lerp(raw, clamp(raw, -lim + 0.38, lim - 0.38), q.user ? assist : 1); }
    else { const k = this.keeper(1 - p.team); tz = (k.z > b.z * 0.1 ? -1 : 1) * lim * 0.62; }
    // wall-assisted shot: modifier with the stick pointed at a side wall
    if (q.mod && stick && off > 0.7 && Math.abs(q.az) > 0.45 && q.user) bank = bankPoint(b.x, b.z, gx - sx * 0.1, q.az > 0 ? -0.4 : 0.4, q.az > 0 ? 'S' : 'N');
    if (q.kind === 'shot' && q.target === 99) bank = bankPoint(b.x, b.z, gx - sx * 0.1, tz, q.az > 0 ? 'S' : 'N');
    let sp = lerp(KICK.shotMin, KICK.shotMax, clamp(q.charge, 0, 1)) + at(p, 'power') * KICK.shotAttr * (0.4 + 0.6 * q.charge);
    ty = 0.3 + q.charge * q.charge * 1.75;
    let mult = 1;
    if (style === 'finesse') { sp *= 0.8; ty = 0.7 + q.charge * 1.15; mult = 0.72; }
    if (style === 'chip') { sp = clamp(dGoal * 1.05, 8.5, 17); ty = COURT.goalH - 0.75; }
    if (style === 'toe') { sp = 20 + at(p, 'power') * 5; ty = 0.25; mult = 0.9; }
    if (style === 'backheel') { sp *= 0.72; ty = 0.3; mult = 1.35; }
    if (style === 'rabona') { sp *= 0.86; ty = 1; mult = 1.25; }
    if (style === 'volley') { sp *= 1.1; mult = 1.25 - at(p, 'volley') * 0.35; }
    if (style === 'bicycle' || style === 'scorpion') { sp *= 1.06; ty = 0.5 + q.charge * 1.1; mult = 1.45 - at(p, 'volley') * 0.35 - at(p, 'aerial') * 0.3; }
    if (style === 'header' || style === 'divehead') { sp = 15 + at(p, 'heading') * 9; ty = 0.5 + q.charge; mult = 1.35 - at(p, 'heading') * 0.5; }
    if (q.perfect) { sp *= 1.09; mult *= 0.35; } else if (q.charge > 1) { ty += 1.1 * (q.charge - 0.9) * 6; mult *= 1.3; }
    const press = this.pressure(p), turn = Math.abs(angDiff(p.face, bank ? heading(bank.x - b.x, bank.z - b.z) : goalAng));
    const skill = style === 'finesse' ? (at(p, 'finishing') + at(p, 'curve')) / 2 : at(p, 'finishing');
    const err = KICK.shotErr * mult * sk * (1.28 - skill) * (1 + press * (1.05 - at(p, 'composure')) * 1.4) * (1 + (act === 'shot' || act === 'toe' ? clamp(turn - 0.5, 0, 1.6) * 0.8 : 0)) * (p.stamina < 0.2 ? 1.25 : 1) * (p.act.side !== p.a.foot && act === 'shot' ? 1.15 : 1);
    const ex = this.rng.gauss() * err, ey = this.rng.gauss() * err;
    if (bank) { tx = bank.x; tz = bank.z; }
    const dist = hyp(tx - b.x, tz - b.z), T = Math.max(0.12, (bank ? bank.len * 1.04 : dist) / sp), tb = dist / sp;
    const v = launch(b.x, b.y, b.z, tx, bank ? b.y : ty, tz, tb);
    if (bank) { v.vy = (ty - b.y) / T + 0.5 * BALL.gravity * T; }
    let ang = heading(v.vx, v.vz), wy = 0; const hs = hyp(v.vx, v.vz);
    if (style === 'finesse' || (style === 'rabona')) {
      const curl = -Math.sign(tz - b.z * 0.2 || 1) * sx * KICK.finesseSpin * (0.5 + at(p, 'curve') * 0.6); wy = curl;
      ang -= Math.atan((0.5 * BALL.magnus * curl * hs * T) / hs) * 0.92; // start outside, bend back in
    }
    ang += ex; let vy = v.vy + ey * hs * 0.75; if (b.y < 0.3) vy = Math.max(vy, 0.2);
    const vx = Math.sin(ang) * hs, vz = Math.cos(ang) * hs;
    const kind = bank ? 'wall' : style;
    const back = style === 'chip' ? -45 : style === 'driven' || style === 'power' ? 25 : 0; // chip backspin, driven topspin
    this.launchBall(p, vx, vy, vz, (Math.cos(ang) * back), wy, -Math.sin(ang) * back);
    b.shot = { by: p.i, team: p.team, kind, t: 0, from: dGoal, perfect: q.perfect, wall: !!bank, onTarget: false, judged: false };
    p.stats.shots++; this.tstats[p.team].shots++;
    if (q.t > 0 && b.ctrl < 0 && ['volley', 'bicycle', 'scorpion'].includes(style) && q.perfect) this.addHype(p, 'volley', 'volley');
    this.emit('kick', { p: p.i, v: hyp(hs, vy), s: 'shot:' + kind, x: b.x, y: b.y, z: b.z, n: q.perfect ? 1 : 0 });
  }

  /** Best teammate for a pass in a direction. */
  passTarget(p: PlayerState, ax: number, az: number, kind: string, assist: number) {
    const ang = ax || az ? heading(ax, az) : p.face; let best: PlayerState | null = null, bs = 1e9; const cone = lerp(0.45, 1.05, assist);
    for (const m of this.mates(p)) {
      if (m.stun > 0.4) continue;
      const dx = m.x + m.vx * 0.3 - p.x, dz = m.z + m.vz * 0.3 - p.z, d = hyp(dx, dz), da = Math.abs(angDiff(ang, heading(dx, dz)));
      if (da > cone * (d < 4 ? 1.3 : 1) || d < 1) continue;
      if (m.gk && da > 0.4) continue;
      const s = da * 9 + d * 0.22 + (kind === 'lob' ? -d * 0.1 : 0) + (m.gk ? 6 : 0);
      if (s < bs) { bs = s; best = m; }
    }
    return best;
  }
  pass(p: PlayerState, q: Buffered) {
    const b = this.ball, u = this.users.find((v) => v.ctrl === p.i), assist = u ? u.assist.pass : 1, first = p.act.contact > KICK.passWind + 0.02 || b.ctrl !== p.i;
    const ang0 = q.ax || q.az ? heading(q.ax, q.az) : p.act.type === 'backheel' ? p.face + Math.PI : p.face, dirx = Math.sin(ang0), dirz = Math.cos(ang0);
    let m = q.target !== undefined && q.target >= 0 && q.target < 90 ? this.players[q.target] : this.passTarget(p, dirx, dirz, q.kind, assist);
    const sk = u ? 1 : this.skill(p.team).error, press = this.pressure(p);
    const err = KICK.passErr * sk * (1.3 - at(p, 'passing')) * (1 + press * 0.8) * (first ? 1.35 - at(p, 'control') * 0.4 : 1);
    // bank off a wall
    arenaSDF(b.x, b.z, S); const towards = -(dirx * S.nx + dirz * S.nz);
    const wantWall = q.kind === 'wallpass' || (q.kind === 'pass' && !m && towards > 0.55 && S.d < 5.5);
    if (wantWall) {
      const bk = this.bankTo(p, ang0, q.target !== undefined ? m : null);
      if (bk) {
        const sp = clamp(rollSpeed(bk.len, 7.5) * 1.12, 10, 24), a = heading(bk.x - b.x, bk.z - b.z) + this.rng.gauss() * err * (1.2 - at(p, 'wall') * 0.6);
        this.launchBall(p, Math.sin(a) * sp, 0.4, Math.cos(a) * sp); b.target = bk.who; if (bk.who === p.i) p.noTouch = Math.min(0.45, (bk.len / sp) * 0.6);
        p.stats.passes++; b.walls = 0; this.emit('kick', { p: p.i, v: sp, s: 'pass:wall', x: b.x, y: b.y, z: b.z }); return;
      }
    }
    let tx: number, tz: number, T: number; const kind = q.kind;
    if (m) {
      const d0 = hyp(m.x - b.x, m.z - b.z); let sp = kind === 'lob' ? 11 : rollSpeed(d0, KICK.passEndSpeed); T = d0 / (sp * 0.92);
      if (kind === 'lob') T = clamp(0.5 + d0 * 0.045, 0.6, 1.35);
      const lead = kind === 'through' ? 1 : 0.85;
      tx = m.x + m.vx * T * lead; tz = m.z + m.vz * T * lead;
      if (kind === 'through') { const f = this.dir(p.team), ru = heading(this.goalX(p.team) - m.x, -m.z * 0.5), ex = clamp(d0 * 0.32, 2.2, 5); tx = m.x + Math.sin(ru) * ex + m.vx * 0.25; tz = m.z + Math.cos(ru) * ex + m.vz * 0.25; m.runT = 1.6; void f; }
      tx = clamp(tx, -COURT.halfL + 1, COURT.halfL - 1); tz = clamp(tz, -COURT.halfW + 0.8, COURT.halfW - 0.8);
    } else { const far = kind === 'lob' ? 11 : 9; tx = b.x + dirx * far; tz = b.z + dirz * far; T = 0.8; }
    const d = hyp(tx - b.x, tz - b.z), a = heading(tx - b.x, tz - b.z) + this.rng.gauss() * err;
    if (kind === 'lob') {
      const v = launch(b.x, b.y, b.z, tx, 1.0, tz, T), h = hyp(v.vx, v.vz) * (1 + this.rng.gauss() * err);
      this.launchBall(p, Math.sin(a) * h, v.vy, Math.cos(a) * h, -Math.cos(a) * 22, 0, Math.sin(a) * 22);
    } else {
      const sp = clamp(rollSpeed(d, kind === 'through' ? 5.6 : KICK.passEndSpeed), 8, 24) * (1 + this.rng.gauss() * err * 0.7);
      this.launchBall(p, Math.sin(a) * sp, p.act.type === 'header' ? 0.8 : 0.25, Math.cos(a) * sp);
    }
    b.target = m ? m.i : -1; p.stats.passes++; b.walls = 0;
    this.emit('kick', { p: p.i, q: m?.i ?? -1, v: hyp(b.vx, b.vz), s: 'pass:' + kind + (first ? ':first' : ''), x: b.x, y: b.y, z: b.z });
  }
  /** Rebound pass solver: to a teammate if one lines up with the aim, otherwise back to yourself. */
  bankTo(p: PlayerState, ang: number, only: PlayerState | null) {
    const b = this.ball; let best: { x: number; z: number; len: number; who: number } | null = null, bs = only ? 9 : 0.5;
    for (const m of only ? [only] : [...this.mates(p).filter((q) => !q.gk), p]) for (const w of ['N', 'S', 'E', 'W'] as const) {
      const self = m === p; let t = 0.75, tx = m.x + m.vx * t, tz = m.z + m.vz * t;
      if (self) { const sp = Math.max(5.5, hyp(p.vx, p.vz)), f = hyp(p.vx, p.vz) > 1 ? heading(p.vx, p.vz) : ang; t = 0.7; const along = w === 'N' || w === 'S'; tx = p.x + (along ? Math.sign(Math.sin(f) || this.dir(p.team)) * sp * t : 0); tz = p.z + (along ? 0 : Math.sign(Math.cos(f) || 1) * sp * t); if (along) tz = lerp(p.z, 0, 0.12); }
      tx = clamp(tx, -COURT.halfL + 1, COURT.halfL - 1); tz = clamp(tz, -COURT.halfW + 0.7, COURT.halfW - 0.7);
      const k = bankPoint(b.x, b.z, tx, tz, w); if (!k || k.len > 26) continue;
      const da = Math.abs(angDiff(ang, heading(k.x - b.x, k.z - b.z))) + (self ? 0.12 : 0) + k.len * 0.006; if (da < bs) { bs = da; best = { ...k, who: m.i }; }
    }
    return best;
  }

  keeperThrow(p: PlayerState, how: 'roll' | 'throw' | 'punt', target = -1) {
    if (this.ball.held !== p.i || this.busy(p) || p.act.type === how) return;
    this.setAct(p, how, how === 'punt' ? 0.6 : 0.5, { contact: how === 'punt' ? 0.3 : 0.22, cancel: 0.42 });
    p.buffer = { kind: how === 'punt' ? 'lob' : 'pass', charge: 0.5, ax: p.mx, az: p.mz, mod: false, close: false, t: 1, perfect: false, target: target >= 0 ? target : undefined, user: false };
  }
  private keeperRelease(p: PlayerState) {
    const b = this.ball, q = p.buffer!; p.buffer = null; if (b.held !== p.i) return; b.held = -1; b.ctrl = p.i;
    b.x = p.x + Math.sin(p.face) * 0.6; b.z = p.z + Math.cos(p.face) * 0.6; b.y = p.act.type === 'throw' ? 1.5 : 0.35;
    if (!q.ax && !q.az && q.target === undefined) { q.ax = this.dir(p.team); q.az = 0; const m = this.mates(p).sort((a, c) => this.openness(c) - this.openness(a))[0]; if (m) q.target = m.i; }
    this.pass(p, q);
  }
  openness(p: PlayerState) { let m = 12; for (const q of this.foes(p)) m = Math.min(m, hyp(q.x - p.x, q.z - p.z)); return m; }

  // ------------------------------------------------------------------ actions
  setAct(p: PlayerState, type: ActType, dur: number, o: Partial<Act> = {}) { p.act = { ...noAct(), type, dur, cancel: dur, ...o }; }
  tackle(p: PlayerState, slide: boolean) {
    if (this.busy(p) || p.tackleCd > 0 || p.gk) return;
    const b = this.ball, d = this.distBall(p), aim = heading(b.x + b.vx * 0.1 - p.x, b.z + b.vz * 0.1 - p.z);
    if (d < (slide ? 5 : 3) && Math.abs(angDiff(p.face, aim)) < 1.7) p.face = aim; else if (p.mx || p.mz) p.face = heading(p.mx, p.mz);
    const T = TACKLE;
    this.setAct(p, slide ? 'slide' : 'tackle', slide ? T.slideDur : T.standDur + T.standMiss, { cancel: slide ? T.slideDur * 0.92 : T.standDur + T.standMiss, side: p.a.foot, aim: p.face });
    const sp = slide ? T.slideSpeed * (0.9 + at(p, 'tackling') * 0.15) : Math.min(T.standLunge, Math.max(2.5, d * 6)); p.vx = Math.sin(p.face) * sp; p.vz = Math.cos(p.face) * sp;
    p.tackleCd = slide ? 1.3 : 0.75; this.emit(slide ? 'slide' : 'lunge', { p: p.i });
  }
  private tackleTick(p: PlayerState) {
    const a = p.act, slide = a.type === 'slide', T = TACKLE, b = this.ball;
    if (a.t < (slide ? T.slideOn : T.standOn) || a.t > (slide ? T.slideOff : T.standOff) || a.id === 'hit') return;
    const fx = p.x + Math.sin(p.face) * (slide ? 0.75 : 0.5), fz = p.z + Math.cos(p.face) * (slide ? 0.75 : 0.5);
    const reach = (slide ? T.slideReach : T.standReach) + at(p, 'tackling') * 0.16, c = b.ctrl >= 0 ? this.players[b.ctrl] : null;
    if (b.held < 0 && b.y < 0.75 && hyp(b.x - fx, b.z - fz) < reach && p.noTouch <= 0) {
      if (c && c.team === p.team) return;
      if (c && c.immune > 0) return; // the trick system decides this duel
      // shielding: a body between tackler and ball blocks a standing tackle
      if (c && c.close && !slide) { const dp = hyp(c.x - p.x, c.z - p.z), db = hyp(b.x - p.x, b.z - p.z); if (dp < db - 0.05 && at(c, 'strength') + 0.12 > at(p, 'strength') * 0.9) return; }
      a.id = 'hit'; const f = p.face + this.rng.gauss() * 0.25;
      this.touchBy(p); b.shot = null; b.target = -1; b.sinceKick = 0; this.airGrace = 0;
      if (slide) { const s = 9 + this.rng.next() * 4; b.ctrl = -1; b.vx = Math.sin(f) * s; b.vz = Math.cos(f) * s; b.vy = 1.5; p.noTouch = 0.35; }
      else { b.ctrl = p.i; b.vx = p.vx * 0.5 + Math.sin(f) * 2.6; b.vz = p.vz * 0.5 + Math.cos(f) * 2.6; b.vy = 0; p.touchT = 0.12; a.cancel = a.t + 0.06; a.dur = a.t + 0.16; }
      if (c) { c.noTouch = 0.45; c.buffer = null; c.charging = false; if (slide) this.react(c, 'trip', 0.75); else this.react(c, 'stumble', 0.34); p.stats.tackles++; this.addHype(p, 'tackle', 'tackle'); this.lostBall(c.team); }
      this.emit('tackle', { p: p.i, q: c?.i ?? -1, s: slide ? 'slide' : 'stand', x: b.x, y: 0.3, z: b.z, v: 1 });
    } else if (slide) for (const q of this.foes(p)) if (q.stun <= 0 && q.immune <= 0 && !q.gk && hyp(q.x - fx, q.z - fz) < 0.5 && b.ctrl === q.i && a.t > 0.12) { a.id = 'hit'; this.react(q, 'trip', 0.7); b.ctrl = -1; this.emit('tackle', { p: p.i, q: q.i, s: 'body', x: q.x, y: 0.3, z: q.z }); }
  }
  react(q: PlayerState, type: ActType, dur: number, side = 1) { if (q.stun > dur) return; q.stun = dur; q.buffer = null; q.charging = false; this.setAct(q, type, dur, { side, cancel: dur }); if (this.ball.ctrl === q.i) this.ball.ctrl = -1; }

  private celebrateMove(p: PlayerState) {
    const c = this.goals[this.goals.length - 1], s = this.players[c.by]; if (!s) return;
    if (p === s) { if (p.act.t < 1.1) { const a = heading(this.dir(p.team) * 14 - p.x, (p.z > 0 ? 6 : -6) - p.z); p.mx = Math.sin(a); p.mz = Math.cos(a); p.act.type = 'none'; p.act.type = 'celebrate'; } }
    else if (p.act.t < 2.2) { const dx = s.x - p.x, dz = s.z - p.z, l = hyp(dx, dz); if (l > 1.8) { p.mx = dx / l; p.mz = dz / l; } }
  }

  // ------------------------------------------------------------------ motion
  motion() {
    const lv = this.rules.abilities ? this.hype.map((h) => (h.bank >= HYPE.levels[0] ? HYPE.heatedAccel : 1)) : [1, 1];
    for (const p of this.players) {
      if (p.out) continue;
      p.noTouch = Math.max(0, p.noTouch - DT); p.immune = Math.max(0, p.immune - DT); p.stun = Math.max(0, p.stun - DT); p.tackleCd = Math.max(0, p.tackleCd - DT); p.trickCd = Math.max(0, p.trickCd - DT); p.runT = Math.max(0, p.runT - DT); p.sinceTouch += DT;
      if (p.buffer) { p.buffer.t -= DT; if (p.buffer.t <= 0 && !(p.act.contact > 0 && p.act.t < p.act.contact)) p.buffer = null; }
      const a = p.act;
      if (a.type !== 'none') {
        const before = a.t; a.t += DT;
        if (a.contact > 0 && before < a.contact && a.t >= a.contact) { if (a.type === 'roll' || a.type === 'throw' || a.type === 'punt') this.keeperRelease(p); else if (a.type !== 'trick' && p.buffer) this.contact(p); }
        if (a.type === 'trick') trickTick(this, p);
        if (a.type === 'tackle' || a.type === 'slide') this.tackleTick(p);
        if (p.act === a && a.t >= a.dur) p.act = noAct();
      }
      if (p.buffer && this.phase === 'play' && (p.act.contact <= 0 || p.act.t > p.act.contact)) this.tryBuffer(p);
      this.moveOne(p, lv[p.team]);
    }
    // bodies do not overlap
    for (let i = 0; i < this.players.length; i++) for (let j = i + 1; j < this.players.length; j++) {
      const p = this.players[i], q = this.players[j]; if (p.out || q.out || p.y > 0.6 || q.y > 0.6) continue;
      const dx = q.x - p.x, dz = q.z - p.z, d = hyp(dx, dz), m = MOVE.radius * 2 - 0.08; if (d >= m || d < 1e-5) continue;
      if (p.team !== q.team && (p.immune > 0 || q.immune > 0)) continue;
      const wp = at(p, 'strength') + 0.6, wq = at(q, 'strength') + 0.6, k = (m - d) / d, sp = wq / (wp + wq); p.x -= dx * k * sp; p.z -= dz * k * sp; q.x += dx * k * (1 - sp); q.z += dz * k * (1 - sp);
    }
    for (const p of this.players) { arenaSDF(p.x, p.z, S); const m = 0.34; if (S.d < m) { p.x += S.nx * (m - S.d); p.z += S.nz * (m - S.d); const vn = p.vx * S.nx + p.vz * S.nz; if (vn < 0) { p.vx -= vn * S.nx; p.vz -= vn * S.nz; if (vn < -4.5 && (p.act.type === 'wrongfoot' || p.act.type === 'stumble')) { this.react(p, 'wallsplat', 0.9); this.emit('ankle', { q: p.i, s: 'wallsplat', x: p.x, y: 1.4, z: p.z }); } } } }
  }
  topSpeed(p: PlayerState) { const f = p.stamina < 0.25 ? 0.86 + p.stamina * 0.56 : 1; return (p.sprint ? MOVE.sprint + (at(p, 'speed') - 0.5) * 2 * MOVE.sprintAttr * 0.75 + MOVE.sprintAttr * 0.25 : MOVE.jog + (at(p, 'speed') - 0.5) * MOVE.jogAttr) * f; }
  private moveOne(p: PlayerState, boost: number) {
    const a = p.act, b = this.ball, mag = Math.min(1, hyp(p.mx, p.mz));
    if (p.y > 0 || p.vy > 0) { p.vy -= BALL.gravity * DT; p.y += p.vy * DT; if (p.y <= 0) { p.y = 0; p.vy = 0; } }
    let sp = this.topSpeed(p) * mag, acc = (MOVE.accel + at(p, 'accel') * MOVE.accelAttr) * boost, turn = MOVE.turn + at(p, 'agility') * MOVE.turnAttr, tx: number, tz: number;
    const has = b.ctrl === p.i, closing = p.close && has;
    if (has) sp *= MOVE.ballFactor + at(p, 'dribbling') * 0.04; if (has && this.distBall(p) > 1.15) sp *= 1.07; if (closing) sp *= MOVE.closeFactor; if (p.jockey && !p.sprint) sp *= MOVE.jockeyFactor + at(p, 'agility') * 0.1; if (p.charging) sp *= 0.82;
    const md = mag > 0.05 ? heading(p.mx, p.mz) : p.face; tx = Math.sin(md) * sp; tz = Math.cos(md) * sp;
    // follow your own touch: run onto a ball that is in flight or has run long
    const gap = has ? this.distBall(p) : 0; if (has && gap > 1.05 && a.type === 'none') { const t = clamp(gap / 9, 0.05, 0.35), hx = b.x + b.vx * t - p.x, hz = b.z + b.vz * t - p.z, hl = hyp(hx, hz) || 1, k = hyp(b.vx, b.vz) < 2 || gap > 1.6 ? 1 : clamp((gap - 1.05) * (this.airGrace > 0 ? 1.6 : 0.8), 0, 0.85), v = Math.max(sp, 6.5); tx = lerp(tx, (hx / hl) * v, k); tz = lerp(tz, (hz / hl) * v, k); }
    let faceTo = mag > 0.05 ? md : p.face;
    if (mag <= 0.05 && gap <= 1.05) { tx = tz = 0; acc = MOVE.brake; if (!has && !p.stun && a.type === 'none') faceTo = heading(b.x - p.x, b.z - p.z); }
    if (p.jockey && !has) faceTo = heading(b.x - p.x, b.z - p.z);
    switch (a.type) {
      case 'none': case 'celebrate': break;
      case 'hold': tx *= 0.5; tz *= 0.5; break;
      case 'trick': trickMove(this, p); return;
      case 'tackle': case 'slide': { const dec = a.type === 'slide' ? (a.t < 0.32 ? 5 : 17) : 19; const v = hyp(p.vx, p.vz), k = Math.max(0, v - dec * DT) / (v || 1); p.vx *= k; p.vz *= k; this.drift(p); return; }
      case 'pass': case 'lob': case 'toe': case 'shot': case 'rabona': case 'backheel': if (a.t < a.contact + 0.12) { acc *= 0.35; tx *= 0.7; tz *= 0.7; faceTo = a.type === 'backheel' ? p.face : a.aim; turn = 20; } break;
      case 'volley': case 'header': case 'bicycle': case 'scorpion': case 'divehead': { if (a.t < a.contact) { faceTo = a.type === 'bicycle' ? a.aim + Math.PI : a.type === 'scorpion' ? a.aim + Math.PI : a.aim; p.face = turnTo(p.face, faceTo, 22 * DT); this.drift(p); return; } acc = a.type === 'volley' || a.type === 'header' ? acc * 0.4 : 9; tx *= 0.4; tz *= 0.4; faceTo = p.face; break; }
      case 'dive': case 'save': { const k = a.type === 'dive' && a.t < 0.42 ? 0.995 : 0.86; p.vx *= k; p.vz *= k; this.drift(p); return; }
      default: { const k = a.type === 'spinout' || a.type === 'wrongfoot' ? 0.965 : 0.93; p.vx *= k; p.vz *= k; this.drift(p); return; }
    }
    const dx = tx - p.vx, dz = tz - p.vz, dl = hyp(dx, dz), m = acc * DT; if (dl <= m) { p.vx = tx; p.vz = tz; } else { p.vx += (dx / dl) * m; p.vz += (dz / dl) * m; }
    p.face = turnTo(p.face, faceTo, turn * DT);
    if (p.sprint && mag > 0.5 && a.type === 'none') p.stamina = Math.max(0, p.stamina - (MOVE.sprintDrain - at(p, 'stamina') * MOVE.sprintDrainAttr) * DT); else p.stamina = Math.min(1, p.stamina + (MOVE.recover + at(p, 'stamina') * 0.05) * (mag > 0.5 ? 0.6 : 1.3) * DT);
    this.drift(p);
  }
  /** Client-side prediction of one athlete's movement, using the same rules as the server. */
  predictMove(p: PlayerState, inp: UserInput) { const l = hyp(inp.mx, inp.mz), k = l > 1 ? 1 / l : 1; p.mx = inp.mx * k; p.mz = inp.mz * k; p.sprint = inp.sprint && p.stamina > 0.02; p.close = inp.close; this.moveOne(p, 1); arenaSDF(p.x, p.z, S); if (S.d < 0.34) { p.x += S.nx * (0.34 - S.d); p.z += S.nz * (0.34 - S.d); } }
  private drift(p: PlayerState) { p.x += p.vx * DT; p.z += p.vz * DT; }

  // --------------------------------------------------------------- possession
  gain(p: PlayerState, how: string) {
    const b = this.ball, prevTeam = this.possTeam, lastP = b.last >= 0 ? this.players[b.last] : null, tgt = b.target;
    if (lastP && lastP.team !== p.team) { if (tgt >= 0 && this.players[tgt].team !== p.team && how === 'trap') { p.stats.intercepts++; this.lostBall(lastP.team); this.addHype(p, 'intercept', 'intercept'); this.emit('intercept', { p: p.i, x: p.x, y: 1, z: p.z }); } b.prevMate = -1; }
    if (lastP && lastP.team === p.team && lastP !== p && b.sinceKick < 4) { lastP.stats.passOk++; this.emit('passok', { p: p.i, q: lastP.i }); if (b.walls > 0) { lastP.stats.wallPasses++; this.addHype(lastP, 'wallpass', 'wallpass'); this.wallThisPoss[p.team] = true; this.emit('wallpass', { p: lastP.i, q: p.i, x: p.x, y: 1.6, z: p.z }); } else this.addHype(lastP, 'pass', 'pass' + (this.hype[p.team].seen.length % 3)); }
    if (lastP === p && b.walls > 0 && b.target === p.i) { p.stats.wallPasses++; this.addHype(p, 'wallpass', 'selfwall'); this.wallThisPoss[p.team] = true; this.emit('wallpass', { p: p.i, q: p.i, x: p.x, y: 1.6, z: p.z }); }
    this.touchBy(p); b.ctrl = p.i; b.target = -1; b.shot = null; b.walls = 0; this.airGrace = 0; p.think = Math.max(p.think, this.skill(p.team).decide * 0.9 + 0.12); (p as { mem?: number }).mem = undefined;
    if (prevTeam !== p.team) { if (prevTeam >= 0) this.lostBall(prevTeam); this.trickThisPoss[p.team] = false; this.wallThisPoss[p.team] = false; this.possTeam = p.team; this.emit('possession', { team: p.team, p: p.i }); }
  }
  lostBall(team: number) { this.bankCombo(team, 0.5); }

  private possession() {
    const b = this.ball; b.sinceKick += DT; if (b.shot) b.shot.t += DT; this.airGrace = Math.max(0, this.airGrace - DT);
    if (b.held >= 0) { const g = this.players[b.held], hh = g.act.type === 'roll' ? 0.5 : 1.12; b.x = g.x + Math.sin(g.face) * 0.36; b.z = g.z + Math.cos(g.face) * 0.36; b.y = lerp(b.y, hh + g.y, 0.4); b.vx = g.vx; b.vz = g.vz; b.vy = 0; return; }
    if (b.ctrl >= 0) {
      const p = this.players[b.ctrl], d = this.distBall(p);
      if (p.act.type === 'trick') { if (d > 3.6) b.ctrl = -1; return; }
      if (p.stun > 0 || d > (this.airGrace > 0 ? 3.8 : TOUCH.loseDist) || (b.y > 1.5 && this.airGrace <= 0)) { b.ctrl = -1; b.sinceKick = 9; this.emit('heavy', { p: p.i }); }
      else { this.pokes(p); if (b.ctrl === p.i) this.dribble(p, d); }
    }
    if (b.ctrl < 0 && b.held < 0) this.loose();
  }
  private pokes(c: PlayerState) {
    const b = this.ball; if (c.immune > 0 || c.sinceTouch < 0.1 || b.y > 0.8) return;
    const dc = this.distBall(c); if (dc < 0.5) return;
    for (const q of this.players) {
      if (q.team === c.team || q.out || q.stun > 0 || q.noTouch > 0 || (q.act.type !== 'none' && q.act.type !== 'jump')) continue;
      const d = this.distBall(q), face = Math.abs(angDiff(q.face, heading(b.x - q.x, b.z - q.z)));
      if (d < TOUCH.pokeR + at(q, 'tackling') * 0.12 + (q.jockey ? 0.08 : 0) - (c.close ? 0.14 : 0) && d < dc - 0.02 && face < 1.2) {
        this.touchBy(q); b.ctrl = -1; b.target = -1; b.sinceKick = 1; const f = q.face + this.rng.gauss() * 0.3, s = 3.2 + this.rng.next() * 1.5; b.vx = q.vx * 0.5 + Math.sin(f) * s; b.vz = q.vz * 0.5 + Math.cos(f) * s; c.noTouch = 0.4; q.stats.tackles++; this.lostBall(c.team);
        this.emit('tackle', { p: q.i, q: c.i, s: 'poke', x: b.x, y: 0.2, z: b.z, v: 0.5 }); return;
      }
    }
  }
  /** Dribbling is a chain of real touches. Between them the ball rolls on its own. */
  private dribble(p: PlayerState, d: number) {
    const b = this.ball; p.touchT -= DT;
    if (p.act.contact > 0 && p.act.t < p.act.contact) { // stepping into a kick: keep it kickable
      const tx = p.x + Math.sin(p.face) * 0.5, tz = p.z + Math.cos(p.face) * 0.5; b.vx = lerp(b.vx, p.vx + (tx - b.x) * 9, 0.35); b.vz = lerp(b.vz, p.vz + (tz - b.z) * 9, 0.35); return;
    }
    if (b.y > 0.7 || p.noTouch > 0) return;
    const mag = Math.min(1, hyp(p.mx, p.mz)), v = hyp(p.vx, p.vz), want = mag > 0.05 ? heading(p.mx, p.mz) : p.face;
    const ballDir = heading(b.vx - 0, b.vz), turning = mag > 0.05 && hyp(b.vx, b.vz) > 1 ? Math.abs(angDiff(ballDir, want)) : 0;
    const early = (turning > 0.32 && p.sinceTouch > 0.1 && d < TOUCH.reach) || (mag <= 0.05 && hyp(b.vx, b.vz) > 1.2 && p.sinceTouch > 0.12);
    if ((p.touchT > 0 && !early) || d > TOUCH.reach) return;
    if (mag <= 0.05 && v < 0.6 && hyp(b.vx, b.vz) < 0.7 && d < 0.75) { b.vx *= 0.8; b.vz *= 0.8; return; } // foot on the ball
    const run = p.sprint && mag > 0.6, sf = clamp(v / 7.5, 0, 1), dr = at(p, 'dribbling');
    const T = p.close ? TOUCH.closeT : run ? lerp(TOUCH.jogT, TOUCH.sprintT, sf) * (1.12 - dr * 0.22) : mag > 0.05 ? TOUCH.jogT : 0.18;
    const top = this.topSpeed(p) * mag * (MOVE.ballFactor + dr * 0.04) * (p.close ? MOVE.closeFactor : 1), ease = clamp(1 - Math.abs(angDiff(heading(p.vx, p.vz), want)) / 3, 0.3, 1);
    const ex = lerp(p.vx, Math.sin(want) * top, 0.72 * ease + 0.1), ez = lerp(p.vz, Math.cos(want) * top, 0.72 * ease + 0.1);
    const lead = p.close ? TOUCH.closeLead : run ? lerp(TOUCH.jogLead, TOUCH.sprintLead, sf) * (1.14 - dr * 0.28) : TOUCH.jogLead;
    p.foot = -p.foot; const sd = 0.13 * p.foot;
    let ox = Math.sin(want) * lead - Math.cos(want) * sd, oz = Math.cos(want) * lead + Math.sin(want) * sd;
    if (p.close) { let nq: PlayerState | null = null, nd = 2.4; for (const q of this.players) if (q.team !== p.team && !q.out) { const k = hyp(q.x - p.x, q.z - p.z); if (k < nd) { nd = k; nq = q; } } if (nq) { const a = heading(p.x - nq.x, p.z - nq.z); ox = lerp(ox, Math.sin(a) * lead, 0.7); oz = lerp(oz, Math.cos(a) * lead, 0.7); } } // keep the body between
    const err = TOUCH.error * (1.12 - dr) * (0.25 + sf * (run ? 1 : 0.45)) * (1 + this.pressure(p) * (1.1 - at(p, 'composure'))) * (p.stamina < 0.2 ? 1.5 : 1) * (turning > 1.2 ? 1.5 : 1);
    ox += this.rng.gauss() * err; oz += this.rng.gauss() * err;
    let tx = p.x + ex * T + ox, tz = p.z + ez * T + oz; arenaSDF(tx, tz, S); if (S.d < 0.24) { tx += S.nx * (0.24 - S.d); tz += S.nz * (0.24 - S.d); }
    b.vx = (tx - b.x) / T; b.vz = (tz - b.z) / T; const s = hyp(b.vx, b.vz), add = 0.5 * BALL.rollDecel * T; if (s > 0.1) { const k = (s + add) / s; b.vx *= k; b.vz *= k; }
    b.vy = 0; b.wx = b.vz / BALL.r; b.wz = -b.vx / BALL.r; b.wy = 0;
    p.touchT = T; p.sinceTouch = 0; p.stats.touches++; this.emit('touch', { p: p.i, v: s });
  }
  private loose() {
    const b = this.ball, sp = hyp(b.vx, b.vy, b.vz); let best: PlayerState | null = null, bd = 9;
    for (const p of this.players) {
      if (p.out || p.noTouch > 0) continue;
      if (p.gk && b.shot && b.shot.team !== p.team) continue; // keeper module handles shots
      const d = this.distBall(p), tgt = b.target === p.i, reachY = p.y + 1.55;
      const kicking = p.act.contact > 0 && p.act.t < p.act.contact; if (kicking) continue;
      if (p.stun > 0 || (p.act.type !== 'none' && p.act.t < p.act.cancel)) { if (d < 0.32 && b.y < 1.2 && sp > 3 && p.act.type !== 'trick') this.deflect(p, 0.3); continue; }
      if (b.sinceKick < 1.6 && b.last >= 0 && this.players[b.last].team !== p.team && sp > 4 && (b.sinceKick < 0.09 || (p.x - b.x) * b.vx + (p.z - b.z) * b.vz < 0)) continue; // it has already gone past
      const cut = b.target >= 0 && !tgt && this.players[b.target].team !== p.team && b.sinceKick < 1.6;
      const R = cut ? TOUCH.cutR + at(p, 'interception') * 0.3 : (tgt ? 1.1 : TOUCH.trapR) * (0.86 + at(p, 'control') * 0.2); if (d < R && b.y < reachY && d < bd) { bd = d; best = p; }
    }
    if (!best) return; const p = best, rel = hyp(b.vx - p.vx, b.vy, b.vz - p.vz), tgt = b.target === p.i, mine = b.last >= 0 && this.players[b.last].team === p.team;
    if (p.buffer && b.sinceKick > 0.1 && (mine || b.y < 1)) { this.tryBuffer(p); if (p.act.contact > 0) return; }
    const skill = tgt || mine ? at(p, 'control') : at(p, 'control') * 0.4 + at(p, 'interception') * 0.6, lim = TOUCH.trapSpeed + skill * TOUCH.trapSpeedAttr + (tgt ? 7 : 0) - (b.shot ? 5 : 0);
    if (b.shot && b.shot.team === p.team && b.shot.t < 0.7 && rel > 9) return; // do not kill your own team's shot
    if (rel > lim || (b.shot && b.shot.team !== p.team && bd > 0.55)) { if (bd < 0.52) { this.deflect(p, 0.42); if (b.shot) this.emit('block', { p: p.i, x: b.x, y: b.y, z: b.z }); } return; }
    // first touch
    const chest = b.y > 0.85, was = b.y; this.gain(p, 'trap');
    const want = hyp(p.mx, p.mz) > 0.1 ? heading(p.mx, p.mz) : p.face, q = clamp(rel / 30, 0, 1) * (1.15 - at(p, 'control')) * (chest ? 1.25 : 1);
    const vx = p.vx + Math.sin(want) * (0.9 + q * 3.5) + this.rng.gauss() * q * 5, vz = p.vz + Math.cos(want) * (0.9 + q * 3.5) + this.rng.gauss() * q * 5;
    b.vx = lerp(vx, b.vx, 0.06); b.vz = lerp(vz, b.vz, 0.06); b.vy = chest ? -0.5 : 0; b.wx = b.wy = b.wz = 0; p.touchT = 0.12; p.sinceTouch = 0; if (chest) this.airGrace = 0.6;
    if (p.act.type === 'none' && rel > 6) this.setAct(p, chest ? 'chest' : 'trap', 0.2, { cancel: 0, h: was, side: p.foot });
    this.emit('trap', { p: p.i, v: rel, s: chest ? 'chest' : 'foot', x: b.x, y: b.y, z: b.z });
  }
  deflect(p: PlayerState, e: number) {
    const b = this.ball; let nx = b.x - p.x, nz = b.z - p.z; const l = hyp(nx, nz) || 1; nx /= l; nz /= l; const vn = (b.vx - p.vx) * nx + (b.vz - p.vz) * nz; if (vn > 0) return;
    b.vx -= (1 + e) * vn * nx; b.vz -= (1 + e) * vn * nz; b.vx = b.vx * 0.7 + this.rng.gauss() * 1.5; b.vz = b.vz * 0.7 + this.rng.gauss() * 1.5; b.vy = Math.abs(b.vy) * 0.4 + this.rng.next() * 2.4;
    if (b.shot && b.shot.team !== p.team) b.shot = null; b.target = -1; p.noTouch = 0.12; this.emit('deflect', { p: p.i, v: -vn, x: b.x, y: b.y, z: b.z });
  }
  step2() { return stepBall(this.ball, DT, this.events); }
  private integrateBall() { const b = this.ball; if (b.held >= 0) return 0; const c = b.ctrl >= 0 ? this.players[b.ctrl] : null; if (c && c.stick) return 0; return stepBall(b, DT, this.events); }

  // -------------------------------------------------------------------- goals
  goal(team: 0 | 1) {
    const b = this.ball, r = this.rules, own = b.last >= 0 && this.players[b.last].team !== team && !(b.shot && b.shot.team === team), by = b.shot && b.shot.team === team ? b.shot.by : b.last, sh = b.shot;
    if ((r.wallGoals && !this.wallThisPoss[team] && !(sh && (sh.wall || b.wallHits > 0)) && !sh?.mayhem) || (r.trickGoals && !this.trickThisPoss[team] && !sh?.mayhem)) { this.emit('nogoal', { team, s: r.wallGoals ? 'NEEDS A WALL!' : 'NEEDS A TRICK!' }); const g = this.keeper(1 - team); Object.assign(b, newBall()); b.x = g.x; b.z = g.z; b.held = g.i; b.last = g.i; this.setAct(g, 'hold', 9, { cancel: 0 }); this.possTeam = g.team; return; }
    const value = sh?.mayhem ? r.mayhemValue : 1; this.score[team] += value; const p = by >= 0 ? this.players[by] : null; let assist = -1;
    if (sh?.mayhem) this.tstats[team].mayhemGoals++;
    if (p && !own) { p.stats.goals++; p.stats.onTarget++; if (b.prevMate >= 0 && b.prevMate !== p.i && this.players[b.prevMate].team === team) { assist = b.prevMate; this.players[assist].stats.assists++; }
      const k = sh?.kind ?? 'driven'; this.addHype(p, k === 'bicycle' || k === 'scorpion' ? 'bicyclegoal' : ['volley', 'header', 'divehead'].includes(k) ? 'aerialgoal' : sh && sh.from > 12 ? 'longgoal' : 'goal', 'goal'); }
    this.tstats[team].goals++; this.bankCombo(team, 1); this.bankCombo(1 - team, 0.5);
    this.goals.push({ team, by, assist, clock: this.clock, kind: own ? 'own' : sh?.mayhem ? 'mayhem' : sh?.kind ?? 'tap', value, half: this.half });
    this.kickTeam = (1 - team) as 0 | 1;
    if (r.elimination) { const v = this.players.filter((q) => q.team !== team && !q.gk && !q.out); if (v.length) { const o = v[v.length - 1]; o.out = true; this.emit('eliminated', { p: o.i }); this.users.forEach((u) => { if (u.ctrl === o.i) { const n = this.players.find((q) => q.team === u.team && !q.gk && !q.out && !this.isUser(q)); if (n) u.ctrl = n.i; } }); } }
    for (const q of this.players) { q.buffer = null; q.charging = false; q.charge = 0; q.stun = 0; this.setAct(q, q.team === team ? 'celebrate' : 'sad', 9, { id: String(p && q === p ? q.i % 5 : 5 + (q.i % 3)) }); }
    this.mayhem = null; b.ctrl = -1; this.setPhase('goal'); this.emit('goal', { team, p: by, q: assist, v: value, s: own ? 'own' : sh?.mayhem ? 'mayhem' : sh?.kind ?? 'tap', x: b.x, y: b.y, z: b.z, n: sh?.from ?? 0 });
  }

  // --------------------------------------------------------------------- hype
  addHype(p: PlayerState, key: string, uid: string, scale = 1) {
    const h = this.hype[p.team], rc = (h.recent[uid] ??= { n: 0, t: 0 }); let pts = (HYPE.points[key] ?? 0) * scale * this.rules.bonusScale;
    if (key.startsWith('trick') || key === 'nutmeg') { pts = (this.trickStyle ?? pts) * scale * this.rules.bonusScale; pts *= Math.pow(HYPE.spamDecay, rc.n); rc.n++; rc.t = HYPE.spamForget; }
    if (p.a.archetype === 'THE SHOWMAN') pts *= 1.25;
    if (!h.seen.includes(uid)) { h.seen.push(uid); if (h.combo > 0) h.mult = Math.min(HYPE.maxMult, h.mult + 1); }
    h.combo += pts; h.t = HYPE.comboTimeout; p.stats.style += Math.round(pts * h.mult); this.emit('hype', { team: p.team, p: p.i, v: Math.round(pts), s: key, n: h.mult });
  }
  trickStyle: number | null = null;
  bankCombo(team: number, keep: number) {
    const h = this.hype[team]; if (h.combo <= 0) { h.mult = 1; h.seen = []; return; }
    const total = Math.round(h.combo * h.mult); h.style += total; h.bestCombo = Math.max(h.bestCombo, total); this.tstats[team].longestCombo = Math.max(this.tstats[team].longestCombo, h.seen.length);
    const before = this.hypeLevel(team); if (this.rules.abilities) h.bank = Math.min(HYPE.max, h.bank + total * keep * 0.3);
    h.combo = 0; h.mult = 1; h.seen = []; h.t = 0; this.emit('bank', { team, v: total }); const now = this.hypeLevel(team); if (now > before) this.emit('level', { team, v: now });
  }
  hypeLevel(team: number) { const b = this.hype[team].bank; return b >= HYPE.levels[2] ? 3 : b >= HYPE.levels[1] ? 2 : b >= HYPE.levels[0] ? 1 : 0; }
  private hypeTick() { for (const t of [0, 1]) { const h = this.hype[t]; if (h.combo > 0) { h.t -= DT; if (h.t <= 0) this.bankCombo(t, 1); } for (const k in h.recent) { const r = h.recent[k]; r.t -= DT; if (r.t <= 0) r.n = 0; } } }

  rating(p: PlayerState) { const s = p.stats, con = p.team === 0 ? this.score[1] : this.score[0]; return clamp(p.gk ? 6 + s.saves * 0.35 - con * 0.25 + s.passOk * 0.02 : 5.8 + s.goals * 0.9 + s.assists * 0.55 + s.onTarget * 0.08 + s.tackles * 0.14 + s.intercepts * 0.14 + s.tricks * 0.12 + s.ankles * 0.2 + s.passOk * 0.03 - (s.passes - s.passOk) * 0.03, 3, 10); }
}
