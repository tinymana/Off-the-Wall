import type { WebSocket } from 'ws';
import { RULES_DEFAULT } from '../src/config/balance';
import { ALL_CREWS, ARENAS } from '../src/config/world';
import { teamOf } from '../src/career/roster';
import { encode } from '../src/net/codec';
import { SNAP, type Meta, type RoomInfo, type Seat } from '../src/net/protocol';
import { DT, Match } from '../src/sim/match';
import { emptyInput, type MatchSetup, type SimEvent, type UserInput } from '../src/sim/types';

export interface Client { ws: WebSocket; id: string; name: string; room: Room | null; alive: boolean; budget: number }
interface Held { seat: Seat; user: number; inp: UserInput; seq: number; queue: { seq: number; inp: UserInput }[]; gone: number }
/** One authoritative match room. Nothing here depends on who created it: the host can leave and play goes on. */
export class Room {
  code: string; priv: boolean; ranked: boolean; host = ''; clients = new Map<string, Client>(); seats: Held[] = []; state: 'lobby' | 'match' = 'lobby'; crews: [string, string] = ['stoop', 'harbor']; arena = 'foundry'; mins = 2; m: Match | null = null; timer: NodeJS.Timeout | null = null; last = 0; acc = 0; setup: MatchSetup | null = null; ev: SimEvent[] = []; buf: Float32Array | undefined; empty = 0; onEnd: (r: Room) => void; endT = 0;
  constructor(code: string, priv: boolean, ranked: boolean, onEnd: (r: Room) => void) { this.code = code; this.priv = priv; this.ranked = ranked; this.onEnd = onEnd; }
  info(): RoomInfo { return { code: this.code, host: this.host, state: this.state, ranked: this.ranked, priv: this.priv, seats: this.seats.map((s) => s.seat), crews: this.crews, arena: this.arena, mins: this.mins }; }
  send(c: Client, o: unknown) { if (c.ws.readyState === 1) c.ws.send(JSON.stringify(o)); }
  all(o: unknown) { const s = JSON.stringify(o); for (const c of this.clients.values()) if (c.ws.readyState === 1) c.ws.send(s); }
  sync() { this.all({ t: 'room', room: this.info() }); }
  join(c: Client): string | null {
    const back = this.seats.find((s) => s.seat.id === c.id); // reconnecting player gets their athlete back
    if (!back) { if (this.state === 'match') return 'That match has already started'; if (this.seats.length >= 10) return 'That room is full'; const n = [0, 1].map((t) => this.seats.filter((s) => s.seat.team === t).length), team = (n[0] <= n[1] ? 0 : 1) as 0 | 1; const slot = [3, 4, 2, 1, 0].find((k) => !this.seats.some((s) => s.seat.team === team && s.seat.slot === k))!; this.seats.push({ seat: { team, slot, name: c.name, id: c.id, on: true }, user: -1, inp: emptyInput(), seq: 0, queue: [], gone: 0 }); } else { back.seat.on = true; back.gone = 0; back.queue = []; }
    this.clients.set(c.id, c); c.room = this; if (!this.host || !this.clients.has(this.host)) this.host = c.id; this.sync(); if (back && this.state === 'match') this.send(c, this.startMsg(c)); return null;
  }
  leave(c: Client, quit: boolean) { this.clients.delete(c.id); if (c.room === this) c.room = null; const s = this.seats.find((q) => q.seat.id === c.id); if (s) { s.seat.on = false; s.inp = emptyInput(); s.gone = Date.now(); if (quit || this.state === 'lobby') this.drop(s); } if (this.host === c.id) this.host = this.clients.keys().next().value ?? ''; this.sync(); }
  /** AI takes over an abandoned athlete. */
  private drop(s: Held) { if (this.state === 'match' && this.m && s.user >= 0) { const u = this.m.users[s.user]; if (u) { u.ctrl = -1; u.lock = -1; u.off = true; } } this.seats = this.seats.filter((q) => q !== s); }
  seat(c: Client, team: number, slot: number) { if (this.state !== 'lobby' || ![0, 1].includes(team) || !(slot >= 0 && slot <= 4)) return; const s = this.seats.find((q) => q.seat.id === c.id); if (!s || this.seats.some((q) => q !== s && q.seat.team === team && q.seat.slot === slot)) return; s.seat.team = team as 0 | 1; s.seat.slot = slot; this.sync(); }
  options(c: Client, o: { crews?: unknown; arena?: unknown; mins?: unknown }) { if (this.state !== 'lobby' || c.id !== this.host || this.ranked) return; const ok = (x: unknown): x is string => ALL_CREWS.some((q) => q.crew.id === x); if (Array.isArray(o.crews) && ok(o.crews[0]) && ok(o.crews[1])) this.crews = [o.crews[0], o.crews[1]]; if (ARENAS.some((a) => a.id === o.arena)) this.arena = o.arena as string; if ([1, 2, 3].includes(o.mins as number)) this.mins = o.mins as number; this.sync(); }
  startMsg(c: Client) { const s = this.seats.find((q) => q.seat.id === c.id); return { t: 'start', setup: this.setup, arena: this.arena, user: s?.user ?? -1 }; }
  start() {
    if (this.state === 'match' || !this.seats.length) return; const teams: MatchSetup['teams'] = [teamOf(this.crews[0]), teamOf(this.crews[1])];
    if (this.ranked) for (const t of teams) for (const p of t.players) { const gk = p.archetype === 'THE WALL', avg = 78; for (const k in p.attrs) { const a = p.attrs as Record<string, number>; a[k] = Math.round(avg + (a[k] - avg) * 0.35); if (!gk && k.startsWith('gk')) a[k] = 40; } } // ranked evens the squads out
    this.seats.forEach((s, i) => { s.user = i; s.queue = []; s.seq = 0; }); const alone = (t: number) => this.seats.filter((s) => s.seat.team === t).length === 1;
    this.setup = { teams, rules: { ...RULES_DEFAULT, halfLength: this.mins * 60, ...(this.ranked ? { mayhemValue: 1, bonusScale: 0.6 } : {}) }, difficulty: [2, 2], seed: (Math.random() * 1e9) | 0, users: this.seats.map((s) => ({ team: s.seat.team, lock: alone(s.seat.team) && s.seat.slot > 0 ? undefined : s.seat.slot })) }; this.m = new Match(this.setup); this.m.start(); this.state = 'match'; this.ev = []; this.endT = 0; this.buf = undefined; for (const c of this.clients.values()) this.send(c, this.startMsg(c)); this.sync(); this.last = performance.now(); this.acc = 0; this.timer = setInterval(() => this.loop(), 1000 / 60);
  }
  input(c: Client, seq: number, inp: UserInput) { const s = this.seats.find((q) => q.seat.id === c.id); if (!s || seq <= (s.queue[s.queue.length - 1]?.seq ?? s.seq)) return; s.queue.push({ seq, inp }); if (s.queue.length > 12) s.queue.splice(0, s.queue.length - 12); }
  private loop() {
    const n = performance.now(); this.acc += Math.min(0.25, (n - this.last) / 1000); this.last = n; const m = this.m!; let k = 0;
    while (this.acc >= DT && k++ < 15) { this.acc -= DT; const ins: UserInput[] = m.users.map(() => emptyInput()); for (const s of this.seats) { // consume one input per tick; catch up gently if the queue grows
        const take = s.queue.length > 6 ? 2 : 1; for (let i = 0; i < take; i++) { const q = s.queue.shift(); if (q) { const keep = i > 0 && s.inp.trick && !q.inp.trick ? s.inp : null; s.inp = q.inp; if (keep) s.inp.trick = keep.trick; s.seq = q.seq; } else s.inp = { ...s.inp, trick: '' }; } if (s.user >= 0) ins[s.user] = s.inp; }
      m.step(ins); if (m.events.length) this.ev.push(...m.events); if (m.tick % SNAP === 0) this.snap(); }
    for (const s of [...this.seats]) if (!s.seat.on && Date.now() - s.gone > 30000) { this.drop(s); this.sync(); }
    if (!this.clients.size) { if (!this.empty) this.empty = Date.now(); if (Date.now() - this.empty > 32000) this.finish(); } else this.empty = 0; if (m.phase === 'end' && (this.endT += DT * Math.max(1, k)) > 4) this.finish();
  }
  private snap() { const m = this.m!; this.buf = encode(m, this.buf); const bin = Buffer.from(this.buf.buffer, 0, this.buf.byteLength), y = m.mayhem; for (const s of this.seats) { const c = this.clients.get(s.seat.id); if (!c || c.ws.readyState !== 1 || c.ws.bufferedAmount > 200000) continue; const u = m.users[s.user]; const meta: Meta = { score: m.score, clock: +m.clock.toFixed(2), half: m.half, ot: m.overtime, phase: m.phase, pt: +m.phaseT.toFixed(2), bank: [m.hype[0].bank, m.hype[1].bank], combo: [m.hype[0].combo, m.hype[1].combo], mult: [m.hype[0].mult, m.hype[1].mult], poss: m.possTeam, ctrl: u?.ctrl ?? -1, ack: s.seq, winner: m.winner, may: y ? { def: y.def, team: y.team, t: y.t, leg: y.leg, prompt: y.prompt, pressed: y.pressed, stage: y.stage, shotT: y.shotT, eta: y.eta, hitters: y.hitters } : null }; c.ws.send(JSON.stringify({ t: 's', k: m.tick, m: meta, e: this.ev })); c.ws.send(bin, { binary: true }); } this.ev = []; }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
  private finish() { this.stop(); this.onEnd(this); this.state = 'lobby'; const m = this.m; if (m) this.all({ t: 'end', score: m.score, winner: m.winner, stats: m.players.map((p) => p.stats), tstats: m.tstats, style: m.hype.map((h) => h.style), goals: m.goals }); this.seats = this.seats.filter((s) => s.seat.on); this.sync(); }
}
