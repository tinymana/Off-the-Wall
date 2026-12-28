// Every tunable number for the match simulation lives here.
// Units: metres, seconds, radians. X runs goal to goal, Z runs wall to wall, Y is up.

export const COURT = {
  halfL: 19,
  halfW: 10,
  corner: 4.2,
  goalHalfW: 2.1,
  goalH: 2.3,
  goalDepth: 1.35,
  postR: 0.07,
  ceiling: 9,
};

export const BALL = {
  r: 0.17,
  gravity: 15.5, // heavier than life: keeps the ball in play and readable
  drag: 0.0085,
  magnus: 0.0062,
  rollDecel: 1.7,
  spinDecay: 0.35,
  floorE: 0.6,
  floorMu: 0.32,
  wallE: 0.84, // constant on purpose: bank shots must be learnable
  wallT: 0.98,
  postE: 0.78,
  netE: 0.12,
  substeps: 5,
  maxSpeed: 44,
};

export const MOVE = {
  jog: 5.1,
  jogAttr: 0.8,
  sprint: 7.0,
  sprintAttr: 1.9,
  closeFactor: 0.62,
  jockeyFactor: 0.72,
  ballFactor: 0.94,
  accel: 25,
  accelAttr: 15,
  brake: 34,
  turn: 11,
  turnAttr: 7,
  radius: 0.36,
  sprintDrain: 0.085,
  sprintDrainAttr: 0.05,
  recover: 0.075,
};

export const TOUCH = {
  reach: 1.28,
  loseDist: 2.45,
  closeT: 0.15,
  jogT: 0.24,
  sprintT: 0.44,
  closeLead: 0.42,
  jogLead: 0.52,
  sprintLead: 0.98,
  error: 0.24,
  trapR: 0.82,
  trapSpeed: 15,
  trapSpeedAttr: 17,
  pokeR: 0.36,
  cutR: 0.36, // opponents must really step into a passing lane
};

export const KICK = {
  passWind: 0.07,
  shotWind: 0.11,
  recover: 0.2,
  chargeTime: 0.72,
  perfectLo: 0.7,
  perfectHi: 0.86,
  shotMin: 17,
  shotMax: 29,
  shotAttr: 7,
  shotErr: 0.15,
  passErr: 0.07,
  passEndSpeed: 9.5,
  finesseSpin: 62,
};

export const TACKLE = {
  standDur: 0.42,
  standOn: 0.05,
  standOff: 0.25,
  standLunge: 6.2,
  standReach: 0.62,
  standMiss: 0.28,
  slideDur: 0.95,
  slideOn: 0.06,
  slideOff: 0.55,
  slideSpeed: 10.2,
  slideReach: 0.8,
};

export const KEEPER = {
  react: 0.27,
  reactAttr: 0.15,
  diveSpeed: 5.3,
  diveAttr: 1.9,
  reach: 0.46,
  reachAttr: 0.14,
  armSpan: 0.95,
  catchSpeed: 13,
  catchAttr: 13,
  boxX: 5.4,
  boxZ: 4.6,
  holdAI: 0.9,
  holdMax: 4,
};

export const HYPE = {
  max: 10000,
  levels: [2800, 6200, 10000],
  names: ['', 'HEATED', 'ON FIRE', 'MAYHEM'],
  heatedAccel: 1.07,
  maxMult: 10,
  comboTimeout: 6,
  points: {
    trick0: 100, trick1: 250, trick2: 450, nutmeg: 500, wallpass: 150, firsttouch: 80, pass: 40,
    ankle: 750, tackle: 150, intercept: 150, save: 250, bigsave: 750, volley: 300,
    goal: 600, longgoal: 900, aerialgoal: 1000, bicyclegoal: 1500, counter: 1500,
  } as Record<string, number>,
  spamDecay: 0.5, // each repeat of the same trick is worth half as much
  spamForget: 22, // seconds until a trick is fresh again
};

export const RULES_DEFAULT = {
  halfLength: 180,
  halves: 2,
  goldenGoal: true,
  target: 0, // first to N, 0 = timed
  winBy: 1,
  outfield: 4,
  abilities: true, // hype + mayhem
  mayhemValue: 2,
  trickGoals: false, // goals only count in a possession with a successful trick
  wallGoals: false, // WALL WARS
  elimination: false,
  freestyle: false, // highest style score wins
  bonusScale: 1, // competitive ruleset lowers this
};
export type Rules = typeof RULES_DEFAULT;

/** Difficulty changes brains, never physics. */
export const DIFFICULTY = [
  { name: 'ROOKIE', react: 0.42, decide: 0.55, error: 1.7, press: 0.35, vision: 0.35, trick: 0.15, wall: 0.1, tackle: 0.35 },
  { name: 'STREET', react: 0.3, decide: 0.4, error: 1.3, press: 0.55, vision: 0.55, trick: 0.3, wall: 0.22, tackle: 0.55 },
  { name: 'BALLER', react: 0.21, decide: 0.29, error: 1.05, press: 0.72, vision: 0.75, trick: 0.45, wall: 0.35, tackle: 0.72 },
  { name: 'LEGEND', react: 0.14, decide: 0.21, error: 0.9, press: 0.86, vision: 0.9, trick: 0.55, wall: 0.45, tackle: 0.86 },
  { name: 'UNTOUCHABLE', react: 0.09, decide: 0.15, error: 0.8, press: 1, vision: 1, trick: 0.65, wall: 0.55, tackle: 0.96 },
];
export type Skill = (typeof DIFFICULTY)[number];

export type Playstyle = 'press' | 'counter' | 'freestyle' | 'physical' | 'longshot' | 'wall' | 'balanced' | 'aerial';
export const PLAYSTYLES: Record<Playstyle, { name: string; line: number; press: number; shoot: number; trick: number; wall: number; lob: number; tackle: number; width: number; pass: number }> = {
  press: { name: 'Aggressive Press', line: 3, press: 2, shoot: 1, trick: 1, wall: 1, lob: 1, tackle: 1.3, width: 1, pass: 1 },
  counter: { name: 'Counterattack', line: -3, press: 1, shoot: 1.1, trick: 0.9, wall: 1, lob: 1.3, tackle: 1, width: 1, pass: 1.15 },
  freestyle: { name: 'Freestyle Possession', line: 0, press: 1, shoot: 0.85, trick: 2.2, wall: 1.1, lob: 1, tackle: 0.8, width: 1.1, pass: 1.1 },
  physical: { name: 'Physical Defense', line: -1.5, press: 1.3, shoot: 1, trick: 0.5, wall: 0.8, lob: 1, tackle: 1.7, width: 0.85, pass: 1 },
  longshot: { name: 'Long-Range Shooting', line: 0, press: 1, shoot: 1.55, trick: 0.8, wall: 0.9, lob: 0.9, tackle: 1, width: 1, pass: 0.95 },
  wall: { name: 'Wall Specialists', line: 0, press: 1, shoot: 1, trick: 1, wall: 3, lob: 0.9, tackle: 1, width: 1.2, pass: 1 },
  balanced: { name: 'Balanced', line: 0, press: 1, shoot: 1, trick: 1, wall: 1, lob: 1, tackle: 1, width: 1, pass: 1 },
  aerial: { name: 'Aerial Attack', line: 0, press: 1, shoot: 1, trick: 1, wall: 1, lob: 2.6, tackle: 1, width: 1.15, pass: 0.9 },
};
