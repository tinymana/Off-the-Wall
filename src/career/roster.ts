import { ALL_CREWS, ARENAS, NICKS, type ArenaDef, type CrewDef } from '../config/world';
import { STARTER_TRICKS, TRICKS } from '../config/tricks';
import { ATTRS, type Athlete, type Attr, type Attrs, type TeamSetup } from '../sim/types';
import { clamp, Rng } from '../sim/math';
import type { Playstyle } from '../config/balance';

export interface Look {
  sex: 'm' | 'f'; skin: number; face: number; hair: string; hairColor: string; beard: number; brow: number;
  height: number; build: number; shoulders: number; legs: number; tattoo: number;
  headband: string; hat: string; earring: boolean; wrist: string; sleeve: string;
  top: 'tank' | 'jersey' | 'hoodie'; bottom: 'shorts' | 'joggers'; socks: string; shoe: string; shoeAccent: string;
}
export interface Player extends Athlete {
  look: Look; hometown: string; age: number; height: number; body: string; personality: string; role: string;
  potential: number; celebration: number; crew: string; morale: number; chem: number; xp: number; sp: number; level: number; custom?: boolean; goals?: number; apps?: number;
}

export const SKINS = ['#ffe0c4', '#f3c79f', '#dfa677', '#c68649', '#a9682f', '#8a4f25', '#6b3a1c', '#4b2916'];
export const HAIRS = ['bald', 'buzz', 'fade', 'flattop', 'short', 'slick', 'spiky', 'curly', 'afro', 'dreads', 'braids', 'ponytail', 'puff', 'bun', 'long', 'mohawk', 'undercut'];
export const HAIR_COLORS = ['#261a15', '#3d271d', '#5c3a22', '#8f5a2c', '#c98d3f', '#ecd079', '#a83a1e', '#d8d8d8', '#ff2f92', '#17c9d9', '#8dff3a', '#7a3cff'];
export const PERSONALITIES = ['Loudmouth', 'Ice Cold', 'Class Clown', 'Grinder', 'Perfectionist', 'Hothead', 'Mentor', 'Lone Wolf', 'Hype Machine', 'Old Soul'];

/** Each archetype's strengths, as offsets from the player's level. */
export const ARCHETYPES: Record<string, { blurb: string; role: string; mod: Partial<Record<Attr, number>> }> = {
  'THE MAGICIAN': { blurb: 'Elite freestyle and close control.', role: 'Supporting attacker', mod: { freestyle: 14, dribbling: 13, control: 11, agility: 8, balance: 5, strength: -14, tackling: -16, heading: -12, power: -5, awareness: -8 } },
  'THE SNIPER': { blurb: 'Exceptional accuracy and long-range shooting.', role: 'Forward runner', mod: { finishing: 13, power: 13, curve: 10, composure: 8, volley: 5, tackling: -16, interception: -12, stamina: -5, freestyle: -4, awareness: -8 } },
  'THE TANK': { blurb: 'Physical strength and defensive dominance.', role: 'Defensive anchor', mod: { strength: 18, tackling: 13, balance: 13, awareness: 9, heading: 8, power: 5, agility: -13, freestyle: -17, accel: -8, dribbling: -10, curve: -10 } },
  'THE GHOST': { blurb: 'Explosive speed and acceleration.', role: 'Wide outlet', mod: { speed: 16, accel: 16, agility: 9, stamina: 7, strength: -14, heading: -12, power: -6, tackling: -5, balance: -5 } },
  'THE ARCHITECT': { blurb: 'Creative passing and vision.', role: 'Supporting attacker', mod: { passing: 15, vision: 16, composure: 9, control: 7, curve: 6, speed: -9, strength: -8, heading: -8, tackling: -5 } },
  'THE ACROBAT': { blurb: 'Aerial ability and spectacular finishes.', role: 'Forward runner', mod: { aerial: 18, volley: 15, heading: 11, agility: 9, finishing: 5, passing: -8, tackling: -12, strength: -6, awareness: -8 } },
  'THE BANDIT': { blurb: 'Interceptions and aggressive tackling.', role: 'Primary defender', mod: { interception: 16, tackling: 14, awareness: 9, accel: 7, stamina: 7, finishing: -13, curve: -12, volley: -10, power: -5 } },
  'THE BANKER': { blurb: 'Wall passes and rebound mastery.', role: 'Wide outlet', mod: { wall: 20, passing: 9, vision: 7, control: 7, curve: 5, strength: -10, heading: -8, aerial: -4, tackling: -5 } },
  'THE WALL': { blurb: 'Elite goalkeeper.', role: 'Goalkeeper', mod: { gkReflex: 6, gkHandling: 4, gkPosition: 5, agility: 2, strength: 4, awareness: 4, composure: 3, dribbling: -24, finishing: -28, freestyle: -26, curve: -25, volley: -25, speed: -10 } },
  'THE SHOWMAN': { blurb: 'Generates extra Hype through creative play.', role: 'Wide outlet', mod: { freestyle: 15, aerial: 8, dribbling: 8, balance: 6, agility: 6, tackling: -15, awareness: -13, interception: -12, composure: -3 } },
};
const GK: Attr[] = ['gkReflex', 'gkHandling', 'gkPosition'];
const W: Partial<Record<Attr, number>> = { speed: 1.2, accel: 1.1, agility: 1, strength: 0.6, stamina: 0.7, balance: 0.6, dribbling: 1.2, control: 1.2, freestyle: 1, passing: 1.2, vision: 0.8, power: 0.9, finishing: 1.2, curve: 0.5, volley: 0.5, heading: 0.3, tackling: 0.9, interception: 0.8, awareness: 0.9, composure: 0.7, wall: 0.7, aerial: 0.5 };
export function overall(a: Attrs, gk: boolean) {
  if (gk) return Math.round((a.gkReflex * 3 + a.gkHandling * 2.4 + a.gkPosition * 2.4 + a.agility * 0.7 + a.composure * 0.5 + a.passing * 0.4) / 9.4);
  // weighted towards what the player is best at, so specialists rate properly
  const v = (Object.keys(W) as Attr[]).map((k) => ({ v: a[k], w: W[k]! })).sort((x, y) => y.v - x.v); let s = 0, w = 0; v.forEach((e, i) => { const k = e.w * (i < 9 ? 1.6 : i < 16 ? 1 : 0.45); s += e.v * k; w += k; }); return Math.round(s / w);
}
export function makeAttrs(level: number, arch: string, r: Rng): Attrs {
  const m = ARCHETYPES[arch]?.mod ?? {}, gk = arch === 'THE WALL', a = {} as Attrs;
  for (const k of ATTRS) a[k] = clamp(Math.round(level - 3 + (m[k] ?? 0) + r.gauss() * 5 - (!gk && GK.includes(k) ? 38 : 0)), 12, 99);
  for (let i = 0; i < 6; i++) { const d = level - overall(a, gk); if (Math.abs(d) < 1) break; for (const k of ATTRS) if (gk || !GK.includes(k)) a[k] = clamp(a[k] + d, 12, 99); }
  return a;
}
const HOODS: Record<string, number[]> = { foundry: [1, 2, 3, 4, 5, 6], borough: [1, 2, 3, 4, 5, 6, 7], afterhours: [1, 2, 3, 4, 5], sotano: [2, 3, 3, 4], rooftop: [1, 3, 4, 5, 6, 7], platform: [0, 1, 3, 5, 6, 7], docks: [0, 0, 1, 2, 3], bunker: [0, 1, 1, 2, 3], neon: [0, 1, 1, 2], highroller: [0, 1, 2, 4, 6], thunderdome: [0, 2, 4, 5, 7] };
export const hairFor = (sex: 'm' | 'f', r: Rng) => r.pick(sex === 'f' ? ['ponytail', 'braids', 'puff', 'bun', 'long', 'short', 'undercut', 'curly'] : ['buzz', 'fade', 'flattop', 'short', 'slick', 'spiky', 'curly', 'afro', 'dreads', 'mohawk', 'bald', 'undercut']);
export function makeLook(sex: 'm' | 'f', arch: string, skin: number, hair: string, r: Rng, accent: string, shoe: string): Look {
  const big = arch === 'THE TANK' ? 0.85 : arch === 'THE WALL' ? 0.65 : arch === 'THE GHOST' || arch === 'THE MAGICIAN' ? 0.25 : 0.45, bald = hair === 'beardo';
  return { sex, skin, face: Math.floor(r.next() * 8), hair: bald ? 'slick' : hair, hairColor: r.chance(0.14) ? r.pick(HAIR_COLORS.slice(4)) : r.pick(HAIR_COLORS.slice(0, skin > 3 ? 2 : 4)), beard: sex === 'm' ? (bald ? 4 : Math.floor(r.next() * 5)) : 0, brow: Math.floor(r.next() * 4),
    height: Math.round((sex === 'm' ? 178 : 168) + (big - 0.4) * 22 + r.gauss() * 5), build: clamp(big + r.gauss() * 0.12, 0, 1), shoulders: clamp(0.5 + (big - 0.45) * 0.7 + r.gauss() * 0.12, 0, 1), legs: clamp(0.5 + r.gauss() * 0.18, 0, 1), tattoo: r.chance(0.35) ? 1 + Math.floor(r.next() * 4) : 0,
    headband: r.chance(0.2) && !['bald', 'buzz', 'mohawk'].includes(hair) ? accent : '', hat: '', earring: r.chance(sex === 'f' ? 0.7 : 0.3), wrist: r.chance(0.5) ? r.pick(['#141414', '#f2f2f2', accent]) : '', sleeve: r.chance(0.18) ? r.pick(['#141414', '#f2f2f2']) : '',
    top: arch === 'THE WALL' ? 'jersey' : r.chance(0.55) ? 'tank' : 'jersey', bottom: r.chance(0.88) ? 'shorts' : 'joggers', socks: r.pick(['#f4f1ea', '#f4f1ea', '#1a1a1e', accent]), shoe, shoeAccent: accent };
}
export const ARCH_OUT = Object.keys(ARCHETYPES).filter((a) => a !== 'THE WALL');
const SHOES: [string, string][] = [['#ff2f92', '#ffee00'], ['#17c9d9', '#ffffff'], ['#ffee00', '#17171b'], ['#f4f1ea', '#e02a2a'], ['#17171b', '#8dff3a'], ['#ff7a00', '#17171b'], ['#7a3cff', '#ffee00']];
export const TRICK_POOL = [TRICKS.filter((t) => t.tier === 0).map((t) => t.id), TRICKS.filter((t) => t.tier === 1).map((t) => t.id), TRICKS.filter((t) => t.tier === 2).map((t) => t.id)];
function tricksFor(level: number, freestyle: number, sig: string, r: Rng) { const s = new Set([...STARTER_TRICKS, sig]); for (const t of TRICK_POOL[0]) s.add(t); for (const t of TRICK_POOL[1]) if (r.chance((freestyle - 35) / 55)) s.add(t); for (const t of TRICK_POOL[2]) if (r.chance((freestyle - 62) / 45)) s.add(t); void level; return [...s]; }

export function build(id: string, first: string, nick: string, last: string, sex: 'm' | 'f', arch: string, hair: string, num: number, sig: string, level: number, ar: ArenaDef, crew: CrewDef, r: Rng): Player {
  const attrs = makeAttrs(level, arch, r), skin = r.pick(HOODS[ar.id]), shoe = r.pick(SHOES), look = makeLook(sex, arch, skin, hair, r, crew.colors[2] === '#ffffff' ? crew.colors[0] : crew.colors[2], shoe[0]); look.shoeAccent = shoe[1];
  const age = 17 + Math.floor(r.next() * 17);
  return { id, name: `${first} ${last}`, nick, number: num, attrs, foot: r.chance(0.24) ? -1 : 1, archetype: arch, signature: sig, tricks: tricksFor(level, attrs.freestyle, sig, r), look, hometown: ar.city === 'THE UNDERGROUND' ? 'Unknown' : title(ar.city), age, height: look.height, body: look.build > 0.7 ? 'Powerful' : look.build < 0.32 ? 'Lean' : 'Athletic', personality: r.pick(PERSONALITIES), role: ARCHETYPES[arch].role, potential: clamp(level + Math.round((34 - age) * 0.7 + r.next() * 6), level, 99), celebration: Math.floor(r.next() * 5), crew: crew.id, morale: 70, chem: 50, xp: 0, sp: 0, level: 1 };
}
export const title = (s: string) => s.toLowerCase().replace(/(^|\s)\S/g, (x) => x.toUpperCase());

const cache = new Map<string, Player[]>();
let nickAt = 0;
function buildAll() {
  for (const { crew, arena } of ALL_CREWS) {
    const r = new Rng([...crew.id].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7)); const out: Player[] = [];
    if (crew.squad) crew.squad.forEach((s, i) => { const [f, n, l, sx, ar, hair, num, sig] = s.split('|'); out.push(build(`${crew.id}-${i}`, f, n, l, sx as 'm' | 'f', ar, hair, +num, sig, crew.ovr + (i === 1 ? 2 : 0), arena, crew, r)); });
    else for (let i = 0; i < 5; i++) { const sex = r.chance(0.32) ? 'f' : 'm' as const; const arch = i === 0 ? 'THE WALL' : r.pick(ARCH_OUT); const f = r.pick(arena.first[sex === 'f' ? 1 : 0]), l = r.pick(arena.last); out.push(build(`${crew.id}-${i}`, f, NICKS[nickAt++ % NICKS.length], l, sex, arch, hairFor(sex, r), i === 0 ? 1 : 2 + Math.floor(r.next() * 97), r.pick(crew.ovr > 78 ? TRICK_POOL[2] : TRICK_POOL[1]), crew.ovr + Math.round(r.gauss() * 2), arena, crew, r)); }
    cache.set(crew.id, out);
  }
}
buildAll();
export const crewPlayers = (id: string) => cache.get(id)!;
export const allPlayers = (): Player[] => [...cache.values()].flat();
export const playerById = (id: string) => allPlayers().find((p) => p.id === id);
export const crewDef = (id: string) => ALL_CREWS.find((e) => e.crew.id === id)!;
/** Rematches: beaten crews come back sharper. */
export function teamOf(id: string, boost = 0): TeamSetup {
  const { crew } = crewDef(id); const players = crewPlayers(id).map((p) => (boost ? { ...p, attrs: Object.fromEntries(ATTRS.map((k) => [k, clamp(p.attrs[k] + boost, 1, 99)])) as Attrs } : p));
  return { name: crew.name, short: crew.short, style: crew.style, mayhem: crew.mayhem, players, colors: { primary: crew.colors[0], secondary: crew.colors[1], accent: crew.colors[2], gk: gkColor(crew.colors[0]) }, crest: crew.id };
}
export const gkColor = (c: string) => { const n = parseInt(c.slice(1), 16), l = ((n >> 16) * 3 + ((n >> 8) & 255) * 6 + (n & 255)) / 10; return l > 150 ? '#4a4f5c' : '#b9bec9'; };
export const teamOvr = (t: { players: Athlete[] }) => Math.round(t.players.slice(0, 5).reduce((s, p, i) => s + overall(p.attrs, i === 0), 0) / Math.min(5, t.players.length));

/** The house team used in Play Now, modelled on the key art. */
export function houseTeam(level = 76): TeamSetup {
  const r = new Rng(77), A = ARENAS[0], c: CrewDef = { id: 'offwall', name: 'Off The Wall', short: 'OTW', style: 'balanced', mayhem: 'sky_high', ovr: level, colors: ['#ffee00', '#1b1b20', '#ff2f92'] };
  const mk = (i: number, f: string, n: string, l: string, sx: 'm' | 'f', ar: string, hair: string, num: number, sig: string, skin: number, o: Partial<Look>) => { const p = build(`offwall-${i}`, f, n, l, sx, ar, hair, num, sig, level, A, c, r); Object.assign(p.look, { skin, shoe: '#ff2f92', shoeAccent: '#ffee00', top: i ? 'tank' : 'jersey', bottom: 'shorts', socks: '#f4f1ea', headband: '', sleeve: '', tattoo: 0, hairColor: '#3a241a', ...o }); return p; };
  const players = [
    mk(0, 'Marco', 'Mitts', 'Bellini', 'm', 'THE WALL', 'curly', 1, 'drag_back', 1, { hairColor: '#4a2d1c', beard: 2, shoe: '#17171b', shoeAccent: '#8dff3a' }),
    mk(1, 'Jaylen', 'Ricochet', 'Cole', 'm', 'THE ACROBAT', 'dreads', 10, 'flick_bicycle', 5, { beard: 1, wrist: '#141414', build: 0.6, shoulders: 0.7 }),
    mk(2, 'Terrence', 'Halo', 'Banks', 'm', 'THE SHOWMAN', 'afro', 7, 'around_world', 5, { headband: '#ffee00', beard: 3, earring: true }),
    mk(3, 'Kenji', 'Bleach', 'Park', 'm', 'THE GHOST', 'spiky', 11, 'elastico', 1, { hairColor: '#ecd079', earring: true }),
    mk(4, 'Rosie', 'Hoops', 'Valdez', 'f', 'THE MAGICIAN', 'puff', 8, 'rainbow', 3, { earring: true, wrist: '#f2f2f2' }),
    mk(5, 'Dante', 'Sleeve', 'Ruiz', 'm', 'THE BANKER', 'curly', 6, 'wall_dribble', 3, { tattoo: 2, beard: 1, wrist: '#141414' })];
  return { name: c.name, short: c.short, style: c.style, mayhem: c.mayhem, players, colors: { primary: '#ffee00', secondary: '#1b1b20', accent: '#ff2f92', gk: '#5b606c' }, crest: 'offwall' };
}
export { STARTER_TRICKS };
