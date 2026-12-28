// Dynasty: run one crew for as many seasons as you like in a living four-division league.
// Pure functions over a save object. No browser needed, so whole decades can be tested.
import { NICKS, ALL_CREWS, ARENAS, arenaById, type ArenaDef, type CrewDef } from '../config/world';
import { DIVS, DYN, FACILITY_COST, FOCUS, LEGACY, ROOKIE_NICKS, TIERS, type Facility } from '../config/dynasty';
import type { Playstyle } from '../config/balance';
import { ATTRS, type Attr, type TeamSetup } from '../sim/types';
import { clamp, Rng } from '../sim/math';
import type { Match } from '../sim/match';
import type { CrewInfo } from './career';
import { ARCH_OUT, build, crewPlayers, gkColor, hairFor, overall, TRICK_POOL, type Player } from './roster';

export const DYN_V = 1;
export interface Line { apps: number; goals: number; assists: number; saves: number; rate: number }
export interface DPlayer extends Player { salary: number; years: number; out: number; st: Line; tot: Line; seasons: number; mvps: number; crowns: number; guess: number; rookie?: boolean; was?: number }
export interface DCrew { id: string; name: string; short: string; colors: [string, string, string]; style: Playstyle; mayhem: string; arena: string; level: number; players: DPlayer[] }
export interface Row { w: number; d: number; l: number; gf: number; ga: number }
export interface Tie { a: string; b: string; sa?: number; sb?: number }
export interface Bracket { semis: Tie[]; final: Tie | null; champ?: string }
export type Phase = 'season' | 'semi' | 'final' | 'review' | 'contracts' | 'draft' | 'market';
export interface SeasonLine { s: number; div: number; w: number; d: number; l: number; gf: number; ga: number; pos: number; res: 'CHAMPIONS' | 'FINAL' | 'SEMIS' | 'MISSED'; move: number; star: string; crown: string }
export interface Legend { nick: string; name: string; number: number; seasons: number; apps: number; goals: number; saves: number; crowns: number; gk: boolean; left: number }
export interface Review { line: SeasonLine; money: [string, number][]; awards: [string, string][]; goalMet: boolean; legacy: number; tier: string; tierUp: boolean; changes: { id: string; nick: string; from: number; to: number; age: number }[]; retired: string[]; moves: string[]; dynasty: boolean }
export interface Dynasty {
  dv: number; slot: number; created: number; updated: number; seed: number; nextId: number; me: string; info: CrewInfo; season: number; week: number; phase: Phase;
  crews: Record<string, DCrew>; divs: string[][]; outside: string[]; sched: [string, string][][][]; table: Record<string, Row>; brackets: Bracket[];
  lineup: string[]; cash: number; fame: number; focus: string; build: Record<Facility['id'], number>; hard: number; goal: { text: string; pos: number; pay: number };
  agents: DPlayer[]; draft: { order: string[]; at: number; pool: DPlayer[]; log: string[] } | null; review: Review | null;
  h2h: Record<string, { w: number; l: number; heat: number }>; history: SeasonLine[]; legends: Legend[]; legacy: number; crowns: number[]; club: Record<string, { nick: string; apps: number; goals: number }>; records: Record<string, string>; best: Record<string, number>; news: string[];
}
export interface Box { mine: number; theirs: number; lines: Record<string, Line>; forfeit?: boolean }
export interface Report { won: boolean; draw: boolean; mine: number; theirs: number; money: [string, number][]; notes: string[] }

const line = (): Line => ({ apps: 0, goals: 0, assists: 0, saves: 0, rate: 0 });
const row = (): Row => ({ w: 0, d: 0, l: 0, gf: 0, ga: 0 });
const rng = (d: Dynasty) => new Rng((d.seed = (d.seed * 48271 + 11) % 2147483647));
export const isGk = (p: Player) => p.archetype === 'THE WALL';
export const ovr = (p: Player) => overall(p.attrs, isGk(p));
export const mine = (d: Dynasty) => d.crews[d.me];
export const myDiv = (d: Dynasty) => d.divs.findIndex((x) => x.includes(d.me));
export const points = (r: Row) => r.w * 3 + r.d;
/** Win-loss, with draws only when there are any. */
export const record = (r: { w: number; d: number; l: number }) => `${r.w}-${r.l}${r.d ? `-${r.d}` : ''}`;
export const rate = (l: Line) => (l.apps ? l.rate / l.apps : 0);
export const tierOf = (n: number) => [...TIERS].reverse().find(([v]) => n >= v)![1];
export const nextTier = (n: number) => TIERS.find(([v]) => v > n) ?? null;

// ------------------------------------------------------------------ people
function enlist(p: Player, r: Rng, years?: number): DPlayer {
  const o = ovr(p);
  return { ...structuredClone(p), salary: DYN.salary(o), years: years ?? 1 + Math.floor(r.next() * 3), out: 0, st: line(), tot: line(), seasons: 0, mvps: 0, crowns: 0, guess: p.potential };
}
function freshNick(d: Dynasty, r: Rng) {
  const used = new Set([...Object.values(d.crews).flatMap((c) => c.players), ...d.agents, ...(d.draft?.pool ?? [])].map((p) => p.nick)); d.legends.forEach((l) => used.add(l.nick));
  const pool = [...ROOKIE_NICKS, ...NICKS], from = Math.floor(r.next() * pool.length);
  for (const tail of ['', ' Jr.', ' II', ' III', ' IV']) for (let i = 0; i < pool.length; i++) { const n = pool[(from + i) % pool.length] + tail; if (!used.has(n)) return n; }
  return 'No. ' + d.nextId;
}
function spawn(d: Dynasty, r: Rng, level: number, o: { gk?: boolean; age?: number; pot?: number; arena?: ArenaDef } = {}): DPlayer {
  const ar = o.arena ?? r.pick(ARENAS), sex = r.chance(0.34) ? 'f' : ('m' as const), arch = o.gk ? 'THE WALL' : r.pick(ARCH_OUT), lv = Math.round(clamp(level, 40, 97));
  const p = build(`d${d.nextId++}`, r.pick(ar.first[sex === 'f' ? 1 : 0]), freshNick(d, r), r.pick(ar.last), sex, arch, hairFor(sex, r), o.gk ? 1 : 2 + Math.floor(r.next() * 97), r.pick(TRICK_POOL[lv > 78 ? 2 : 1]), lv, ar, ar.crews[0], r);
  p.age = o.age ?? 18 + Math.floor(r.next() * 12); p.potential = Math.round(clamp(o.pot ?? ovr(p) + Math.max(0, 29 - p.age) * (0.5 + r.next() * 0.9), ovr(p), 99));
  return enlist(p, r);
}
/** Move a player's overall by about `by` points. Young players grow where they are strong; old legs go first. */
export function shift(p: DPlayer, by: number, r: Rng) {
  if (!by) return; const from = ovr(p), goal = clamp(from + by, 30, 99), gk = isGk(p), up = by > 0;
  const legs: Attr[] = gk ? ['gkReflex', 'agility', 'gkHandling'] : ['speed', 'accel', 'agility', 'stamina', 'aerial', 'strength', 'dribbling', 'balance'], head: Attr[] = ['vision', 'composure', 'awareness', 'passing'];
  const all = ATTRS.filter((k) => gk || !k.startsWith('gk')), best = [...all].sort((a, b) => p.attrs[b] - p.attrs[a]).slice(0, 12);
  for (let i = 0; i < 900 && (up ? ovr(p) < goal : ovr(p) > goal); i++) { const k = up ? r.pick(r.chance(0.6) ? best : all) : r.pick(r.chance(0.75) ? legs : all); if (!up && head.includes(k)) continue; p.attrs[k] = clamp(p.attrs[k] + (up ? 1 : -1), 20, 99); }
}
/** One summer: the young climb toward their potential, the old fade. */
function summer(p: DPlayer, r: Rng, gym = 0, medical = 0, mentor = false) {
  const gap = Math.max(0, p.potential - ovr(p)), played = clamp(p.st.apps / 7, 0, 1), luck = 0.55 + r.next() * 0.9;
  const pull = p.age <= 20 ? 0.3 : p.age <= 24 ? 0.26 : p.age <= 28 ? 0.14 : 0; let by = gap * pull * luck * (0.75 + played * 0.4) * (1 + gym * 0.1) * (['Grinder', 'Perfectionist'].includes(p.personality) ? 1.2 : 1) * (mentor && p.age <= 21 ? 1.15 : 1);
  if (p.age >= 31) by -= (p.age - 30) * 0.8 * luck * (1 - medical * 0.1);
  p.age++; shift(p, Math.round(by), r); p.potential = Math.max(ovr(p), p.age > 30 ? ovr(p) : p.potential); p.guess = p.potential;
}
const quits = (p: DPlayer, r: Rng) => p.age >= 40 || (p.age >= 34 && r.chance(0.2 + (p.age - 34) * 0.18));

// ------------------------------------------------------------------- crews
export function fiveOf(ps: DPlayer[]): DPlayer[] { const s = [...ps].sort((a, b) => +(a.out > 0) - +(b.out > 0) || ovr(b) - ovr(a)), g = s.find(isGk); const out = s.filter((p) => !isGk(p)).slice(0, 4); return g ? [g, ...out] : out; }
/** My five on the night: anyone nursing a knock sits out if there is cover. */
export function myFive(d: Dynasty): DPlayer[] {
  const ps = mine(d).players, L = d.lineup.map((id) => ps.find((p) => p.id === id)).filter((p): p is DPlayer => !!p);
  return L.map((p) => { if (!p.out) return p; const sub = ps.filter((q) => !q.out && !d.lineup.includes(q.id) && isGk(q) === isGk(p) && !(q as DPlayer & { _in?: 1 })._in).sort((a, b) => ovr(b) - ovr(a))[0]; if (sub) (sub as DPlayer & { _in?: 1 })._in = 1; return sub ?? p; }).map((p) => { delete (p as DPlayer & { _in?: 1 })._in; return p; });
}
export const five = (d: Dynasty, id: string) => (id === d.me ? myFive(d) : fiveOf(d.crews[id].players));
export const crewOvr = (d: Dynasty, id: string) => { const f = five(d, id); return Math.round(f.reduce((s, p) => s + ovr(p), 0) / Math.max(1, f.length)); };
export function setup(d: Dynasty, id: string): TeamSetup {
  const c = d.crews[id], my = id === d.me, players = five(d, id).map((p) => { const m = my ? ((p.morale - 65) / 35) * 1.6 : 0, hurt = p.out ? -5 : 0; return { ...p, attrs: Object.fromEntries(ATTRS.map((k) => [k, clamp(Math.round(p.attrs[k] + m + hurt), 1, 99)])) as DPlayer['attrs'] }; });
  return { name: c.name, short: c.short, style: c.style, mayhem: c.mayhem, players, colors: { primary: c.colors[0], secondary: c.colors[1], accent: c.colors[2], gk: gkColor(c.colors[0]) }, crest: my ? 'mine' : id };
}
export const payroll = (d: Dynasty) => mine(d).players.reduce((s, p) => s + p.salary, 0);
function tidyLineup(d: Dynasty) {
  const ps = mine(d).players, ok = d.lineup.filter((id) => ps.some((p) => p.id === id)), want: string[] = []; const gk = ps.find((p) => p.id === d.lineup[0] && isGk(p)) ?? [...ps].filter(isGk).sort((a, b) => ovr(b) - ovr(a))[0]; if (gk) want.push(gk.id);
  for (const id of ok) if (want.length < 5 && !want.includes(id) && !isGk(ps.find((p) => p.id === id)!)) want.push(id);
  for (const p of [...ps].sort((a, b) => ovr(b) - ovr(a))) if (want.length < 5 && !want.includes(p.id) && !isGk(p)) want.push(p.id); d.lineup = want;
}
export function pickBest(d: Dynasty) { d.lineup = fiveOf(mine(d).players).map((p) => p.id); }
export function swap(d: Dynasty, slot: number, id: string): boolean { const p = mine(d).players.find((q) => q.id === id); if (!p || (slot === 0) !== isGk(p) || slot >= d.lineup.length) return false; const at = d.lineup.indexOf(id); if (at >= 0) d.lineup[at] = d.lineup[slot]; d.lineup[slot] = id; return true; }

// ------------------------------------------------------------------- start
const asCrew = (def: CrewDef, arena: ArenaDef, r: Rng): DCrew => ({ id: def.id, name: def.name, short: def.short, colors: def.colors, style: def.style, mayhem: def.mayhem, arena: arena.id, level: def.ovr, players: crewPlayers(def.id).map((p) => enlist(p, r)) });
/** Found a new crew (`take` empty) or take over one of the 33. */
export function newDynasty(slot: number, info: CrewInfo, o: { take?: string; star?: Player; hard?: number; seed?: number } = {}): Dynasty {
  const d = { dv: DYN_V, slot, created: Date.now(), updated: Date.now(), seed: ((o.seed ?? Date.now()) % 2147483000) + 1, nextId: 1, me: o.take ?? 'mine', info, season: 1, week: 0, phase: 'season', crews: {}, divs: [], outside: [], sched: [], table: {}, brackets: [], lineup: [], cash: DYN.startCash, fame: 20, focus: 'passing', build: { gym: 0, scouts: 0, stands: 0, medical: 0 }, hard: o.hard ?? 0, goal: { text: '', pos: 4, pay: 0 }, agents: [], draft: null, review: null, h2h: {}, history: [], legends: [], legacy: 0, crowns: [], club: {}, records: {}, best: {}, news: [] } as Dynasty;
  const r = rng(d); for (const { crew, arena } of ALL_CREWS) d.crews[crew.id] = asCrew(crew, arena, r);
  if (!o.take) {
    const home = arenaById(info.home), c: DCrew = (d.crews.mine = { id: 'mine', name: info.name, short: info.short, colors: info.colors, style: info.style, mayhem: info.mayhem, arena: info.home, level: DYN.startLevel, players: [] });
    const star = o.star; c.players.push(spawn(d, r, DYN.startLevel, { gk: true, arena: home, age: 22 })); for (let i = 0; i < 5; i++) c.players.push(spawn(d, r, DYN.startLevel + [2, 1, 0, -2, -4][i], { arena: home, age: [24, 21, 19, 27, 18][i] }));
    if (star) { const p = enlist({ ...structuredClone(star), id: 'star', morale: 80, potential: 96, crew: 'mine' }, r, 4); shift(p, Math.max(0, DYN.startLevel + 1 - ovr(p)), r); if (isGk(p)) c.players[0] = p; else c.players[1] = p; }
  }
  const order = Object.values(d.crews).sort((a, b) => b.level - a.level).map((c) => c.id);
  // One or two crews start outside the league and fight their way in.
  d.outside = ['mercado', 'poolside', 'harbor'].filter((id) => id !== d.me).slice(0, order.length - 32); const inn = order.filter((id) => !d.outside.includes(id)); if (!o.take) { inn.splice(inn.indexOf('mine'), 1); inn.push('mine'); }
  d.divs = DIVS.map((_, i) => inn.slice(i * DYN.crews, (i + 1) * DYN.crews)); const dv = DIVS[myDiv(d)]; d.fame = dv.fame; d.cash = Math.round((DYN.startCash * dv.win) / 600); makeAgents(d, r); pickBest(d); kickoff(d, r); return d;
}
function robin(ids: string[], r: Rng): [string, string][][] {
  const t = [...ids]; for (let i = t.length - 1; i > 0; i--) { const j = Math.floor(r.next() * (i + 1)); [t[i], t[j]] = [t[j], t[i]]; } const out: [string, string][][] = [];
  for (let w = 0; w < t.length - 1; w++) { const rd: [string, string][] = []; for (let i = 0; i < t.length / 2; i++) { const a = t[i], b = t[t.length - 1 - i]; rd.push((w + i) % 2 ? [b, a] : [a, b]); } out.push(rd); t.splice(1, 0, t.pop()!); } return out;
}
function kickoff(d: Dynasty, r: Rng) {
  d.phase = 'season'; d.week = 0; d.sched = d.divs.map((x) => robin(x, r)); d.table = {}; for (const id of d.divs.flat()) d.table[id] = row(); d.brackets = []; d.draft = null; tidyLineup(d); mine(d).level = crewOvr(d, d.me);
  for (const c of Object.values(d.crews)) for (const p of c.players) p.st = line(); const i = myDiv(d), rank = 1 + d.divs[i].filter((id) => id !== d.me && crewOvr(d, id) > crewOvr(d, d.me)).length, dv = DIVS[i];
  d.goal = rank <= 2 ? { text: 'Reach the final', pos: 2, pay: dv.win * 3 } : rank <= 5 ? { text: 'Make the playoffs (top 4)', pos: 4, pay: dv.win * 3 } : { text: i === 3 ? 'Finish in the top 6' : 'Stay up (top 6)', pos: 6, pay: dv.win * 3 };
  d.news = [`Season ${d.season} starts in ${dv.name}. The street says you finish ${ord(rank)}.`];
}
export const ord = (n: number) => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');

// ----------------------------------------------------------------- matches
export const standings = (d: Dynasty, i: number) => [...d.divs[i]].sort((a, b) => { const x = d.table[a], y = d.table[b]; return points(y) - points(x) || y.gf - y.ga - (x.gf - x.ga) || y.gf - x.gf || (a < b ? -1 : 1); });
export const position = (d: Dynasty) => standings(d, myDiv(d)).indexOf(d.me) + 1;
export interface Fixture { opp: string; home: boolean; stage: string; arena: string; rival: boolean }
export function rivalId(d: Dynasty) { const e = Object.entries(d.h2h).sort((a, b) => b[1].heat - a[1].heat)[0]; return e && e[1].heat >= DYN.rivalHeat ? e[0] : null; }
export function fixture(d: Dynasty): Fixture | null {
  const i = myDiv(d), mk = (a: string, b: string, stage: string, arena?: string): Fixture => { const opp = a === d.me ? b : a; return { opp, home: a === d.me, stage, arena: arena ?? d.crews[a].arena, rival: rivalId(d) === opp }; };
  if (d.phase === 'season') { const t = d.sched[i][d.week].find((p) => p.includes(d.me))!; return mk(t[0], t[1], `MATCH ${d.week + 1} OF ${DYN.weeks}`); }
  if (d.phase === 'semi') { const t = d.brackets[i].semis.find((x) => x.a === d.me || x.b === d.me); return t ? mk(t.a, t.b, 'SEMI FINAL') : null; }
  if (d.phase === 'final') { const t = d.brackets[i].final!; return t.a === d.me || t.b === d.me ? mk(t.a, t.b, i ? 'DIVISION FINAL' : 'THE CROWN FINAL', DIVS[i].final) : null; } return null;
}
const poisson = (l: number, r: Rng) => { let k = 0, p = r.next(); const e = Math.exp(-l); while (p > e && k < 14) { k++; p *= r.next(); } return k; };
/** A simulated result. Strength decides it most nights, not every night. Level games go to a golden goal. */
export function simulate(d: Dynasty, a: string, b: string, r: Rng): { sa: number; sb: number; lines: Record<string, Line> } {
  const gap = crewOvr(d, a) + 0.7 - crewOvr(d, b), la = DYN.goalsBase * Math.exp(DYN.goalsPerOvr * gap), lb = DYN.goalsBase * Math.exp(-DYN.goalsPerOvr * gap); let sa = poisson(la, r), sb = poisson(lb, r); if (sa === sb) { if (r.chance(la / (la + lb))) sa++; else sb++; }
  const lines: Record<string, Line> = {}; const side = (id: string, gf: number, ga: number) => {
    const f = five(d, id), pick = (w: (p: DPlayer) => number, not = '') => { const c = f.filter((p) => !isGk(p) && p.id !== not), t = c.reduce((s, p) => s + w(p), 0); let v = r.next() * t; for (const p of c) { v -= w(p); if (v <= 0) return p; } return c[0]; }; for (const p of f) lines[p.id] = { ...line(), apps: 1 };
    for (let i = 0; i < gf; i++) { const s = pick((p) => Math.pow((p.attrs.finishing + p.attrs.power * 0.5 + p.attrs.dribbling * 0.5) / 60, 5)); lines[s.id].goals++; if (r.chance(0.68)) lines[pick((p) => Math.pow((p.attrs.passing + p.attrs.vision) / 60, 4), s.id).id].assists++; }
    if (isGk(f[0])) lines[f[0].id].saves = poisson(5.5, r); for (const p of f) { const l = lines[p.id]; l.rate = clamp((isGk(p) ? 6 + l.saves * 0.3 - ga * 0.25 : 5.9 + l.goals * 0.8 + l.assists * 0.5) + (gf > ga ? 0.3 : 0) + r.gauss() * 0.5, 3, 10); }
  }; side(a, sa, sb); side(b, sb, sa); return { sa, sb, lines };
}
/** Read a finished match. `team` 0 is always my crew. */
export function boxOf(m: Match, forfeit = false): Box { const lines: Box['lines'] = {}; for (const p of m.players) lines[p.a.id] = { apps: 1, goals: p.stats.goals, assists: p.stats.assists, saves: p.stats.saves, rate: m.rating(p) }; return { mine: forfeit ? 0 : m.score[0], theirs: forfeit ? Math.max(3, m.score[1]) : m.score[1], lines, forfeit }; }
const addLines = (d: Dynasty, ids: string[], L: Record<string, Line>) => { for (const id of ids) for (const p of d.crews[id].players) { const l = L[p.id]; if (l) for (const t of [p.st, p.tot]) { t.apps += l.apps; t.goals += l.goals; t.assists += l.assists; t.saves += l.saves; t.rate += l.rate; } } };

/** Play the next round everywhere. Pass a box for my played match, or nothing to simulate it. */
export function advance(d: Dynasty, box?: Box): Report | null {
  const r = rng(d), fx = fixture(d); let rep: Report | null = null;
  const settle = (a: string, b: string): Tie => {
    if (fx && (a === d.me || b === d.me)) {
      let bx = box; if (!bx) { const s = simulate(d, d.me, fx.opp, r); bx = { mine: s.sa, theirs: s.sb, lines: s.lines }; } if (bx.mine === bx.theirs && d.phase !== 'season') bx = { ...bx, theirs: bx.theirs + 1 }; addLines(d, [d.me, fx.opp], bx.lines); rep = after(d, fx, bx, r); return a === d.me ? { a, b, sa: bx.mine, sb: bx.theirs } : { a, b, sa: bx.theirs, sb: bx.mine };
    }
    const s = simulate(d, a, b, r); addLines(d, [a, b], s.lines); return { a, b, sa: s.sa, sb: s.sb };
  };
  if (d.phase === 'season') {
    d.divs.forEach((_, i) => d.sched[i][d.week].forEach(([a, b]) => { const t = settle(a, b), x = d.table[a], y = d.table[b]; x.gf += t.sa!; x.ga += t.sb!; y.gf += t.sb!; y.ga += t.sa!; if (t.sa! > t.sb!) { x.w++; y.l++; } else if (t.sa! < t.sb!) { y.w++; x.l++; } else { x.d++; y.d++; } })); d.week++; healAll(d);
    if (d.week >= DYN.weeks) { d.phase = 'semi'; d.brackets = d.divs.map((_, i) => { const s = standings(d, i); return { semis: [{ a: s[0], b: s[3] }, { a: s[1], b: s[2] }], final: null }; }); const p = position(d); d.news.unshift(p <= 4 ? `PLAYOFFS! You finished ${ord(p)}. Win the semi and you go up.`.replace(' Win the semi and you go up.', myDiv(d) ? ' Win the semi and you go up.' : ' Two wins from the crown.') : `You finished ${ord(p)}. No playoffs this time.`); }
  } else if (d.phase === 'semi') { d.brackets.forEach((b) => { b.semis = b.semis.map((t) => settle(t.a, t.b)); const w = b.semis.map((t) => (t.sa! > t.sb! ? t.a : t.b)); b.final = { a: w[0], b: w[1] }; }); healAll(d); d.phase = 'final'; }
  else if (d.phase === 'final') { d.brackets.forEach((b) => { b.final = settle(b.final!.a, b.final!.b); b.champ = b.final.sa! > b.final.sb! ? b.final.a : b.final.b; }); closeSeason(d, r); }
  d.updated = Date.now(); d.news.length = Math.min(d.news.length, 14); return rep;
}
const healAll = (d: Dynasty) => { for (const c of Object.values(d.crews)) for (const p of c.players) if (p.out > 0) p.out--; };
function after(d: Dynasty, fx: Fixture, bx: Box, r: Rng): Report {
  const i = myDiv(d), dv = DIVS[i], won = bx.mine > bx.theirs, draw = bx.mine === bx.theirs, money: Report['money'] = [], notes: string[] = [], opp = d.crews[fx.opp]; const playoff = d.phase !== 'season';
  const gate = Math.round((won ? dv.win : draw ? (dv.win + dv.loss) / 2 : dv.loss) * (playoff ? DYN.playoffShare : fx.home ? 1 : DYN.awayShare) * (fx.rival ? DYN.rivalShare : 1) * (1 + d.build.stands * 0.15)); if (bx.forfeit) money.push(['Walked off early', 0]); else money.push([won ? 'Winning purse' : 'Appearance fee', gate]); money.push(['Wages', -payroll(d)]); for (const [, v] of money) d.cash += v;
  d.fame = clamp(d.fame + (won ? 0.8 : draw ? 0.1 : -0.5) + (dv.fame - d.fame) * 0.03, 5, 100); const h = (d.h2h[fx.opp] ??= { w: 0, l: 0, heat: 0 }), was = rivalId(d); if (won) h.w++; else if (!draw) h.l++; h.heat += 1 + (Math.abs(bx.mine - bx.theirs) <= 1 ? 1 : 0) + (playoff ? 2 : 0); if (rivalId(d) === fx.opp && was !== fx.opp) notes.push(`${opp.name} are now your RIVAL. Bigger crowds, bigger purses.`);
  const on = new Set(Object.keys(bx.lines)); for (const p of mine(d).players) {
    const l = bx.lines[p.id]; p.morale = clamp(p.morale + (on.has(p.id) ? (won ? 4 : draw ? 0 : -3) + (l?.goals ? 1 : 0) : p.out ? 0 : -2) + (d.cash < 0 ? -3 : 0), 10, 100);
    if (l) { const c = (d.club[p.id] ??= { nick: p.nick, apps: 0, goals: 0 }); c.nick = p.nick; c.apps++; c.goals += l.goals; if (l.goals >= 3) notes.push(`${p.nick} hits ${l.goals === 3 ? 'a hat trick' : l.goals + ' goals'}.`); if (r.chance(DYN.knock * (p.age > 30 ? 1.6 : 1) * (p.out ? 2 : 1))) { p.out = 1 + Math.max(1, Math.round(1 + r.next() * 2.4 - d.build.medical * 0.4)); notes.push(`${p.nick} picks up a knock. Out for ${p.out - 1} match${p.out > 2 ? 'es' : ''}.`); } }
    const f = FOCUS.find((q) => q.id === d.focus)!, keys = isGk(p) ? (['gkReflex', 'gkHandling', 'gkPosition'] as Attr[]) : f.keys; if (ovr(p) < p.potential && r.chance(DYN.trainChance * (1 + d.build.gym * 0.15) * (p.age <= 23 ? 1.5 : p.age <= 28 ? 1 : 0.4))) { const k = r.pick(keys); if (p.attrs[k] < 99) { p.attrs[k] = Math.min(99, p.attrs[k] + 2); notes.push(`Training: ${p.nick} +2 ${NAMES[k] ?? k}.`); } }
  }
  const rec = (k: string, v: number, t: string) => { if (v > (d.best[k] ?? 0)) { d.best[k] = v; d.records[k] = t; } }; if (won) rec('Biggest win', bx.mine - bx.theirs, `${bx.mine}-${bx.theirs} v ${opp.name}, S${d.season}`); for (const p of mine(d).players) { const l = bx.lines[p.id]; if (l?.goals) rec('Most goals in a match', l.goals, `${p.nick}, ${l.goals} v ${opp.name}, S${d.season}`); }
  d.news.unshift(`${won ? 'WON' : draw ? 'DREW' : 'LOST'} ${bx.mine}-${bx.theirs} ${fx.home ? 'v' : 'at'} ${opp.name}.`, ...notes); return { won, draw, mine: bx.mine, theirs: bx.theirs, money, notes };
}
const NAMES: Partial<Record<Attr, string>> = { accel: 'acceleration', control: 'ball control', power: 'shot power', awareness: 'defensive awareness', wall: 'wall control', gkReflex: 'reflexes', gkHandling: 'handling', gkPosition: 'positioning' };

// -------------------------------------------------------------- season's end
export function leaders(d: Dynasty, i: number, k: 'goals' | 'assists' | 'saves', n = 5) { return d.divs[i].flatMap((id) => d.crews[id].players.map((p) => ({ p, crew: id }))).filter((e) => e.p.st[k] > 0).sort((a, b) => b.p.st[k] - a.p.st[k] || b.p.st.rate - a.p.st.rate).slice(0, n); }
export function mvpOf(d: Dynasty, i: number) { return d.divs[i].flatMap((id) => d.crews[id].players.map((p) => ({ p, crew: id, v: rate(p.st) * 2 + points(d.table[id]) * 0.12 + (p.st.goals + p.st.assists * 0.6) * 0.12 }))).filter((e) => e.p.st.apps >= 5).sort((a, b) => b.v - a.v)[0]; }
function closeSeason(d: Dynasty, r: Rng) {
  const i = myDiv(d), dv = DIVS[i], br = d.brackets[i], t = d.table[d.me], pos = position(d), champ = br.champ === d.me, inFinal = br.final!.a === d.me || br.final!.b === d.me, inSemi = pos <= 4, me = mine(d), gone = pos > 6 && i < 3, up = inFinal && i > 0; const res: SeasonLine['res'] = champ ? 'CHAMPIONS' : inFinal ? 'FINAL' : inSemi ? 'SEMIS' : 'MISSED'; let pts = 0; const awards: Review['awards'] = [], money: Review['money'] = [];
  const mv = mvpOf(d, i), gb = leaders(d, i, 'goals', 1)[0], sv = leaders(d, i, 'saves', 1)[0]; if (mv) { awards.push(['League MVP', `${mv.p.nick}, ${d.crews[mv.crew].name}`]); mv.p.mvps++; if (mv.crew === d.me) pts += LEGACY.mvp; } if (gb) awards.push(['Golden Boot', `${gb.p.nick}, ${gb.p.st.goals} goals`]); if (sv) awards.push(['Golden Glove', `${sv.p.nick}, ${sv.p.st.saves} saves`]); const star = [...me.players].sort((a, b) => b.st.rate - a.st.rate)[0]; if (star) awards.push(['Your player of the season', `${star.nick}, ${rate(star.st).toFixed(1)} average`]);
  if (champ) { pts += i === 0 ? LEGACY.crown : LEGACY.title; money.push([i === 0 ? 'THE CROWN' : dv.name + ' title', dv.prize]); me.players.forEach((p) => p.crowns++); if (i === 0) d.crowns.push(d.season); } else if (inFinal) money.push(['Beaten finalists', Math.round(dv.prize * 0.4)]); if (up) pts += LEGACY.promotion; if (inSemi) pts += LEGACY.playoffs;
  const reached = champ || inFinal ? 2 : pos <= 4 ? Math.max(3, pos) : pos, goalMet = reached <= d.goal.pos; if (goalMet) money.push(['Season goal: ' + d.goal.text, d.goal.pay]); d.fame = clamp(d.fame + (goalMet ? 2 : -4) + (champ ? 6 : 0) + (up ? 7 : 0) - (gone ? 6 : 0), 5, 100); if (up) d.fame = Math.max(d.fame, DIVS[i - 1].fame - 4); // going up makes better players listen
  for (const [, v] of money) d.cash += v;
  const ln: SeasonLine = { s: d.season, div: i, w: t.w, d: t.d, l: t.l, gf: t.gf, ga: t.ga, pos, res, move: up ? 1 : gone ? -1 : 0, star: star?.nick ?? '', crown: d.crews[d.brackets[0].champ!].name }; d.history.push(ln); if (d.season === 1 || t.w > (d.best['Best season'] ?? -1)) { d.best['Best season'] = t.w; d.records['Best season'] = `${t.w} wins of ${DYN.weeks}, S${d.season}`; }
  const top = [...me.players].sort((a, b) => b.st.goals - a.st.goals)[0]; if (top && top.st.goals > (d.best['Most goals in a season'] ?? 0)) { d.best['Most goals in a season'] = top.st.goals; d.records['Most goals in a season'] = `${top.nick}, ${top.st.goals}, S${d.season}`; }
  const recent = d.crowns.filter((s) => s > d.season - 5).length, dynasty = champ && i === 0 && recent >= 3 && !d.records['The Dynasty']; if (dynasty) { d.records['The Dynasty'] = `3 crowns in 5 seasons, S${d.season}`; pts += 100; } const before = tierOf(d.legacy); d.legacy += pts;
  d.review = { line: ln, money, awards, goalMet, legacy: pts, tier: tierOf(d.legacy), tierUp: before !== tierOf(d.legacy), changes: [], retired: [], moves: [], dynasty }; d.phase = 'review'; void r;
}
/** Leave the season review: promotion, ageing, retirements and expiring deals. */
export function toContracts(d: Dynasty) {
  const r = rng(d), rv = d.review!, old = d.divs, tables = old.map((_, i) => standings(d, i)), fin = d.brackets.map((b) => [b.final!.a, b.final!.b]);
  const next = old.map((x) => [...x]); const move = (id: string, a: number, b: number) => { next[a].splice(next[a].indexOf(id), 1); next[b].push(id); const c = d.crews[id]; if (id !== d.me) c.level = clamp(c.level + (b < a ? 3 : -2), 50, 97); rv.moves.push(`${c.name} ${b < a ? 'go up to' : 'drop to'} ${DIVS[b].name}`); };
  for (let i = 0; i < 3; i++) { const down = tables[i].slice(-2), upp = fin[i + 1]; for (const id of down) move(id, i, i + 1); for (const id of upp) move(id, i + 1, i); }
  const last = [...tables[3]].reverse().find((id) => id !== d.me && next[3].includes(id))!; if (d.outside.length) { const inn = d.outside.shift()!; next[3].splice(next[3].indexOf(last), 1, inn); d.outside.push(last); d.crews[inn].level = clamp(d.crews[inn].level, 58, 72); rv.moves.push(`${d.crews[inn].name} force their way in. ${d.crews[last].name} are out`); } d.divs = next;
  for (const c of Object.values(d.crews)) {
    const my = c.id === d.me, mentor = c.players.some((p) => p.personality === 'Mentor' && p.age > 27), keep: DPlayer[] = []; if (!my) c.level = clamp(c.level + r.gauss() * 1.6, 54, 97);
    for (const p of c.players) {
      const from = ovr(p); p.was = from; p.seasons++; p.out = 0; p.rookie = false; if (quits(p, r)) { if (my) { rv.retired.push(p.nick); retire(d, p); } else if (p.mvps && p.tot.goals > 40) rv.moves.push(`${p.nick} of ${c.name} retires with ${p.tot.goals} goals`); continue; }
      summer(p, r, my ? d.build.gym : 1, my ? d.build.medical : 1, mentor); p.years--; if (my) { rv.changes.push({ id: p.id, nick: p.nick, from, to: ovr(p), age: p.age }); p.morale = clamp(Math.round(p.morale * 0.7 + 21), 10, 100); keep.push(p); } else if (p.years <= 0 && r.chance(0.3)) { d.agents.push(p); } else { if (p.years <= 0) { p.years = 2 + Math.floor(r.next() * 2); p.salary = DYN.salary(ovr(p)); } keep.push(p); }
    } c.players = keep;
  }
  rv.changes.sort((a, b) => b.to - b.from - (a.to - a.from)); d.phase = 'contracts'; d.updated = Date.now();
}
function retire(d: Dynasty, p: DPlayer) { const c = d.club[p.id]; if (!c || (c.apps < 21 && !p.mvps && !p.custom)) return; d.legends.unshift({ nick: p.nick, name: p.name, number: p.number, seasons: p.seasons, apps: c.apps, goals: c.goals, saves: p.tot.saves, crowns: p.crowns, gk: isGk(p), left: d.season }); d.legends.length = Math.min(d.legends.length, 40); d.legacy += LEGACY.legend; }

// --------------------------------------------------------------- contracts
export const expiring = (d: Dynasty) => mine(d).players.filter((p) => p.years <= 0);
/** Happy players sign for the going rate. Unhappy ones want more, and the miserable want out. */
export const ask = (p: DPlayer) => (p.morale < 30 ? null : Math.round((DYN.salary(ovr(p)) * (1 + clamp((60 - p.morale) / 100, -0.1, 0.35))) / 5) * 5);
export function resign(d: Dynasty, id: string, years: number): boolean { const p = mine(d).players.find((q) => q.id === id), a = p && ask(p); if (!p || a == null) return false; p.salary = a; p.years = years; p.morale = clamp(p.morale + 8, 10, 100); return true; }
/** Mid-season a crew must keep a keeper and four others. */
export const canCut = (d: Dynasty, p: DPlayer) => !['season', 'semi', 'final'].includes(d.phase) || mine(d).players.filter((q) => isGk(q) === isGk(p)).length > (isGk(p) ? 1 : 4);
export function letGo(d: Dynasty, id: string): boolean { const c = mine(d), p = c.players.find((q) => q.id === id); if (!p || !canCut(d, p)) return false; if (p.years > 0) d.cash -= p.salary * DYN.cutWeeks; c.players = c.players.filter((q) => q.id !== id); d.lineup = d.lineup.filter((q) => q !== id); d.agents.unshift({ ...p, years: 0 }); tidyLineup(d); return true; }
export function toDraft(d: Dynasty) {
  for (const p of expiring(d)) letGo(d, p.id); const r = rng(d), i = myDiv(d), avg = d.divs[i].reduce((s, id) => s + d.crews[id].level, 0) / DYN.crews, sc = d.build.scouts; const pool: DPlayer[] = []; d.draft = { order: [], at: 0, pool, log: [] };
  for (let k = 0; k < DYN.prospects; k++) { const pot = clamp(avg + 3 + sc * 0.8 + r.gauss() * 6, 58, 99), p = spawn(d, r, Math.min(pot - 3, avg - 14 + r.gauss() * 4 + sc * 0.5), { gk: k % 7 === 3, age: 16 + Math.floor(r.next() * 4), pot }); p.rookie = true; p.years = 3; p.salary = Math.max(10, Math.round((DYN.salary(ovr(p)) * 0.8) / 5) * 5); p.guess = Math.round(clamp(p.potential + r.gauss() * Math.max(0.6, 5.5 - sc), ovr(p), 99)); pool.push(p); }
  // Last season's strugglers pick first. New arrivals to the division pick last.
  const ln = d.review!.line, worst = [...d.divs[i]].sort((a, b) => strength(d, a, ln) - strength(d, b, ln)); for (let k = 0; k < DYN.draftRounds; k++) d.draft.order.push(...worst); pool.sort((a, b) => b.guess + ovr(b) * 0.6 - (a.guess + ovr(a) * 0.6)); d.phase = 'draft'; runDraft(d);
}
const strength = (d: Dynasty, id: string, _l: SeasonLine) => crewOvr(d, id);
function runDraft(d: Dynasty) { const D = d.draft!, r = rng(d); while (D.at < D.order.length && D.order[D.at] !== d.me) { const c = d.crews[D.order[D.at]], needGk = !c.players.some((p) => isGk(p) && p.age < 33); const b = [...D.pool].sort((x, y) => val(y) - val(x)); function val(p: DPlayer) { return p.guess + ovr(p) * 0.6 + (isGk(p) ? (needGk ? 14 : -25) : 0); } const p = b[r.chance(0.75) ? 0 : 1] ?? b[0]; takePick(d, c.id, p); } }
function takePick(d: Dynasty, crew: string, p: DPlayer) { const D = d.draft!; D.pool.splice(D.pool.indexOf(p), 1); D.log.unshift(`${D.at + 1}. ${d.crews[crew].name}: ${p.nick} (${ovr(p)})`); D.at++; p.crew = crew; d.crews[crew].players.push(p); }
export const myPick = (d: Dynasty) => !!d.draft && d.draft.at < d.draft.order.length && d.draft.order[d.draft.at] === d.me;
export function draftPick(d: Dynasty, id: string | null): boolean { const D = d.draft; if (!D || !myPick(d)) return false; if (id === null) { D.log.unshift(`${D.at + 1}. You pass`); D.at++; } else { const p = D.pool.find((q) => q.id === id); if (!p || mine(d).players.length >= DYN.maxRoster) return false; takePick(d, d.me, p); } runDraft(d); return true; }
export function toMarket(d: Dynasty) { while (myPick(d)) draftPick(d, null); d.agents.push(...d.draft!.pool.slice(0, 4).map((p) => ({ ...p, rookie: false }))); d.draft = null; makeAgents(d, rng(d)); d.phase = 'market'; }

// ------------------------------------------------------------- free agents
function makeAgents(d: Dynasty, r: Rng) { const i = myDiv(d), avg = d.divs[i].reduce((s, id) => s + d.crews[id].level, 0) / DYN.crews; d.agents = d.agents.filter((p) => p.age < 37 && Math.abs(ovr(p) - avg) < 16).slice(0, 12); const n = DYN.agents + d.build.scouts * 2; for (let k = d.agents.length; k < n; k++) d.agents.push(spawn(d, r, avg - 2 + r.gauss() * 5, { gk: k % 5 === 0, age: 19 + Math.floor(r.next() * 14) })); for (const p of d.agents) { p.years = 0; p.salary = DYN.salary(ovr(p)); } if (!d.agents.some(isGk)) d.agents.push(spawn(d, r, avg - 4, { gk: true })); d.agents.sort((a, b) => ovr(b) - ovr(a)); }
export const fee = (p: DPlayer) => DYN.salary(ovr(p)) * DYN.feeWeeks;
export function refusal(d: Dynasty, p: DPlayer): string | null { if (mine(d).players.length >= DYN.maxRoster) return `Roster full (${DYN.maxRoster})`; if (ovr(p) > DYN.reach(d.fame)) return 'Wants a more famous crew'; if (d.cash < fee(p)) return 'Not enough cash'; return null; }
export function sign(d: Dynasty, id: string, years: number): boolean { const p = d.agents.find((q) => q.id === id); if (!p || !deadlineOk(d) || refusal(d, p)) return false; d.cash -= fee(p); d.agents = d.agents.filter((q) => q !== p); p.years = years; p.salary = DYN.salary(ovr(p)); p.morale = 72; p.crew = d.me; p.out = 0; mine(d).players.push(p); tidyLineup(d); return true; }
export function upgrade(d: Dynasty, id: Facility['id']): boolean { const l = d.build[id], c = FACILITY_COST[l]; if (c === undefined || d.cash < c) return false; d.cash -= c; d.build[id]++; return true; }

/** Everyone else fills their gaps, then a new season begins. */
export function startSeason(d: Dynasty) {
  const r = rng(d); for (const c of Object.values(d.crews)) {
    if (c.id === d.me) continue; const L = c.level; const fill = (gk: boolean, n: number) => { while (c.players.filter((p) => isGk(p) === gk).length < n) { const fa = d.agents.find((p) => isGk(p) === gk && Math.abs(ovr(p) - L) <= 4 && r.chance(0.5)); if (fa) { d.agents.splice(d.agents.indexOf(fa), 1); fa.years = 2; fa.crew = c.id; c.players.push(fa); } else { const p = spawn(d, r, L + r.gauss() * 2.5, { gk, age: 18 + Math.floor(r.next() * 9), arena: arenaById(c.arena) }); p.crew = c.id; c.players.push(p); } } }; fill(true, 1); fill(false, 4);
    const best = fiveOf(c.players), rest = c.players.filter((p) => !best.includes(p)).sort((a, b) => b.potential - a.potential); c.players = [...best, ...rest.slice(0, 1)];
    // Crews hold their level over the years, so the league neither collapses nor runs away.
    const off = L - best.reduce((s, p) => s + ovr(p), 0) / best.length; if (Math.abs(off) > 2) for (const p of best) { shift(p, Math.round(off * 0.7), r); p.potential = Math.max(p.potential, ovr(p)); }
  }
  const my = mine(d); const walk = (gk: boolean, n: number) => { while (my.players.filter((p) => isGk(p) === gk).length < n) { const p = spawn(d, r, Math.max(50, crewLevel(d) - 12), { gk, age: 20 }); p.years = 1; p.crew = d.me; my.players.push(p); } }; walk(true, 1); walk(false, 4); d.season++; d.review = null; kickoff(d, r); d.updated = Date.now();
}
const crewLevel = (d: Dynasty) => d.divs[myDiv(d)].reduce((s, id) => s + d.crews[id].level, 0) / DYN.crews;
export const deadlineOk = (d: Dynasty) => d.phase === 'season' || d.phase === 'market';

/** Check a stored dynasty before using it. */
export function check(raw: unknown): Dynasty { const d = raw as Dynasty; if (!d || typeof d !== 'object' || !d.crews || !d.crews[d.me] || !Array.isArray(d.divs) || !d.info) throw new Error('Not a dynasty save'); if (d.dv > DYN_V) throw new Error('This save is from a newer version of the game'); if (d.phase === 'season' || d.phase === 'market') tidyLineup(d); return d; }
