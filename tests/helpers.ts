import { houseTeam, teamOf } from '../src/career/roster';
import { Match } from '../src/sim/match';
import { emptyInput, type UserInput } from '../src/sim/types';
import type { Rules } from '../src/config/balance';
/** A court with only the named players on it, ball at the feet of `ball`. */
export function court(keep: number[], o: { rules?: Partial<Rules>; users?: { team: 0 | 1; lock?: number }[]; ball?: number; seed?: number } = {}) {
  const m = new Match({ teams: [houseTeam(80), teamOf('vice')], rules: { halfLength: 9999, ...o.rules }, difficulty: [2, 2], seed: o.seed ?? 11, users: o.users ?? [] }); m.start(); m.phase = 'play';
  for (const p of m.players) { p.out = !keep.includes(p.i); p.x = p.z = 0; p.vx = p.vz = 0; p.stamina = 1; } if (o.ball !== undefined) { const p = m.players[o.ball]; Object.assign(m.ball, { ctrl: o.ball, last: o.ball, x: p.x + 0.5, z: p.z }); m.possTeam = p.team; } return m;
}
export const inp = (o: Partial<UserInput> = {}): UserInput => ({ ...emptyInput(), ...o });
export function run(m: Match, n: number, i: UserInput[] = [], stop?: (m: Match) => boolean) { const ev = []; for (let k = 0; k < n; k++) { m.step(i); ev.push(...m.events); if (stop?.(m)) break; } return ev; }
