import type { UserInput } from '../sim/types';
export const NET_V = 1, TICK = 60, SNAP = 2, DELAY = 6; // snapshots every 2 ticks, remote players shown 6 ticks behind
export interface Seat { team: 0 | 1; slot: number; name: string; id: string; on: boolean }
export interface RoomInfo { code: string; host: string; state: 'lobby' | 'match'; ranked: boolean; priv: boolean; seats: Seat[]; crews: [string, string]; arena: string; mins: number }
export interface Meta { score: [number, number]; clock: number; half: number; ot: boolean; phase: string; pt: number; bank: [number, number]; combo: [number, number]; mult: [number, number]; poss: number; ctrl: number; ack: number; winner: number; may: { def: string; team: 0 | 1; t: number; leg: number; prompt: number; pressed: boolean; stage: 'intro' | 'legs' | 'shot'; shotT: number; eta: number; hitters: number[] } | null }
const KEYS = ['sprint', 'close', 'mod', 'pass', 'shoot', 'lob', 'through', 'run', 'mayhem', 'sig'] as const;
const r = (v: number) => Math.round(v * 100);
/** [seq, buttons, moveX, moveZ, switchX, switchZ, gesture, side] */
export type WireInput = [number, number, number, number, number, number, string, number];
export const packInput = (seq: number, i: UserInput): WireInput => [seq, KEYS.reduce((a, k, n) => a | (i[k] ? 1 << n : 0), 0), r(i.mx), r(i.mz), r(i.swx), r(i.swz), i.trick, i.tside];
const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? Math.max(-1, Math.min(1, v / 100)) : 0);
export function unpackInput(w: unknown): { seq: number; inp: UserInput } | null { if (!Array.isArray(w) || w.length < 8 || typeof w[0] !== 'number' || typeof w[1] !== 'number') return null; const o = { mx: num(w[2]), mz: num(w[3]), swx: num(w[4]), swz: num(w[5]), trick: typeof w[6] === 'string' && /^([FBSOC]{1,3}|auto)$/.test(w[6]) ? w[6] : '', tside: w[7] === -1 ? -1 : 1 } as UserInput; KEYS.forEach((k, n) => { o[k] = !!(w[1] & (1 << n)); }); return { seq: w[0], inp: o }; }
