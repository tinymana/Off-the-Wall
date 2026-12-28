import type { Playstyle, Rules } from '../config/balance';

export const ATTRS = ['speed', 'accel', 'agility', 'strength', 'stamina', 'balance', 'dribbling', 'control', 'freestyle', 'passing', 'vision', 'power', 'finishing', 'curve', 'volley', 'heading', 'tackling', 'interception', 'awareness', 'composure', 'wall', 'aerial', 'gkReflex', 'gkHandling', 'gkPosition'] as const;
export type Attr = (typeof ATTRS)[number];
export type Attrs = Record<Attr, number>;

/** What the simulation needs to know about an athlete. Presentation data lives with the roster. */
export interface Athlete {
  id: string;
  name: string;
  nick: string;
  number: number;
  attrs: Attrs;
  foot: 1 | -1; // 1 right, -1 left
  archetype: string;
  signature: string; // trick id
  tricks?: string[]; // undefined = knows everything
  look?: unknown;
  height?: number;
}
export interface TeamSetup {
  name: string;
  short: string;
  style: Playstyle;
  mayhem: string;
  players: Athlete[]; // [0] is the goalkeeper
  colors: { primary: string; secondary: string; accent: string; gk: string };
  crest?: string;
}
export interface MatchSetup {
  teams: [TeamSetup, TeamSetup];
  rules: Partial<Rules>;
  difficulty: [number, number]; // AI brain per team
  seed: number;
  users: { team: 0 | 1; lock?: number }[];
  assist?: { pass: number; shot: number; autoSwitch: boolean }[];
}

/** One user's controller state in world space, sampled each tick. */
export interface UserInput {
  mx: number; mz: number; // movement / aim, world axes, length 0..1
  sprint: boolean; close: boolean; mod: boolean;
  pass: boolean; shoot: boolean; lob: boolean; through: boolean; // held state
  run: boolean; // LB
  mayhem: boolean; sig: boolean;
  trick: string; // '' or a gesture such as 'SO'
  tside: number; // which side the gesture went, 1 right / -1 left
  swx: number; swz: number; // manual switch direction while defending
}
export const emptyInput = (): UserInput => ({ mx: 0, mz: 0, sprint: false, close: false, mod: false, pass: false, shoot: false, lob: false, through: false, run: false, mayhem: false, sig: false, trick: '', tside: 1, swx: 0, swz: 0 });

export type ActType =
  | 'none' | 'pass' | 'shot' | 'lob' | 'volley' | 'header' | 'divehead' | 'bicycle' | 'scorpion' | 'backheel' | 'rabona' | 'toe'
  | 'trick' | 'tackle' | 'slide' | 'stumble' | 'wrongfoot' | 'spinout' | 'fall' | 'nutmegged' | 'wallsplat' | 'trip'
  | 'trap' | 'chest' | 'dive' | 'save' | 'hold' | 'throw' | 'roll' | 'punt' | 'getup' | 'celebrate' | 'sad' | 'jump' | 'mayhem';

export interface Act {
  type: ActType;
  t: number;
  dur: number;
  contact: number; // time the foot/hand meets the ball
  cancel: number;
  side: number; // +1 right, -1 left
  aim: number; // heading of the action
  h: number; // ball height at contact / dive target height
  reach: number; // dive lateral distance
  id: string; // trick id etc
}
export interface PlayerState {
  i: number; team: 0 | 1; slot: number; gk: boolean; out: boolean;
  a: Athlete;
  x: number; z: number; y: number; vy: number;
  vx: number; vz: number;
  face: number;
  stamina: number;
  act: Act;
  // command for this tick (from a user or the AI)
  mx: number; mz: number; sprint: boolean; close: boolean; jockey: boolean;
  touchT: number; sinceTouch: number; foot: number;
  noTouch: number; // cannot interact with the ball
  immune: number; // trick protection
  stun: number;
  charge: number; charging: boolean;
  buffer: Buffered | null;
  trickIx: number; // next ball touch in the current trick
  tr: TrickRun | null; diveReq: boolean; stick: boolean; // stick: ball is resting on the body
  role: string; tx: number; tz: number; // AI target
  think: number; tackleCd: number; trickCd: number; runT: number;
  percVx: number; percVz: number; // lagged view of the carrier
  stats: PlayerStats;
}
export interface TrickRun { face0: number; speed0: number; side: number; exit: number; judged: number[]; beaten: number; from: [number, number, number]; done: boolean }
export interface Buffered { kind: 'shot' | 'pass' | 'lob' | 'through' | 'wallpass'; charge: number; ax: number; az: number; mod: boolean; close: boolean; t: number; perfect: boolean; target?: number; user: boolean }
export interface PlayerStats { goals: number; assists: number; shots: number; onTarget: number; saves: number; tackles: number; intercepts: number; tricks: number; nutmegs: number; wallPasses: number; passes: number; passOk: number; ankles: number; style: number; touches: number }
export const emptyStats = (): PlayerStats => ({ goals: 0, assists: 0, shots: 0, onTarget: 0, saves: 0, tackles: 0, intercepts: 0, tricks: 0, nutmegs: 0, wallPasses: 0, passes: 0, passOk: 0, ankles: 0, style: 0, touches: 0 });

export interface BallState {
  x: number; y: number; z: number; vx: number; vy: number; vz: number; wx: number; wy: number; wz: number;
  ctrl: number; // index of the player dribbling, -1 loose
  held: number; // goalkeeper holding it, -1 none
  last: number; prevMate: number; // last toucher, and the teammate before them
  target: number; // intended receiver of the current pass
  shot: ShotInfo | null;
  sinceKick: number; wallHits: number; walls: number;
}
export interface ShotInfo { by: number; team: 0 | 1; kind: string; t: number; from: number; perfect: boolean; wall: boolean; onTarget: boolean; judged: boolean; mayhem?: number }

export type Phase = 'intro' | 'kickoff' | 'play' | 'goal' | 'half' | 'mayhem' | 'end';
export interface HypeState { bank: number; combo: number; mult: number; t: number; seen: string[]; recent: Record<string, { n: number; t: number }>; style: number; bestCombo: number; ready: boolean }
export interface TeamStats { goals: number; shots: number; possession: number; mayhem: number; mayhemGoals: number; longestCombo: number }

export interface MayhemState { def: string; team: 0 | 1; t: number; leg: number; legT: number; from: [number, number, number]; hitters: number[]; quality: number; hits: number; prompt: number; pressed: boolean; stage: 'intro' | 'legs' | 'shot'; shotT: number; eta: number; counter: number; countered: boolean; spots: [number, number][]; lastGrade: number }

export interface SimEvent { type: string; p?: number; q?: number; team?: number; v?: number; s?: string; x?: number; y?: number; z?: number; n?: number }
export type { Rules };
