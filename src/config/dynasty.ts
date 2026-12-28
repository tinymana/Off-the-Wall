// Dynasty balance: divisions, money, growth and names. Everything tunable lives here.
import type { Attr } from '../sim/types';

export interface DivDef { name: string; short: string; win: number; loss: number; prize: number; fame: number; final: string }
/** Index 0 is the top. Both finalists of a division go up, the bottom two go down. */
export const DIVS: DivDef[] = [
  { name: 'THE CROWN LEAGUE', short: 'CROWN', win: 4600, loss: 2300, prize: 30000, fame: 84, final: 'thunderdome' },
  { name: 'THE CIRCUIT', short: 'CIRCUIT', win: 2500, loss: 1250, prize: 12000, fame: 62, final: 'highroller' },
  { name: 'THE CITY', short: 'CITY', win: 1200, loss: 600, prize: 5000, fame: 41, final: 'borough' },
  { name: 'THE BLOCKS', short: 'BLOCKS', win: 600, loss: 320, prize: 2000, fame: 20, final: 'foundry' },
];
export const DYN = {
  crews: 8, weeks: 7, maxRoster: 9, startCash: 1500, startLevel: 60,
  /** Per match. Stars past 85 get expensive fast, so a champion crew has to choose who it keeps. */
  salary: (ovr: number) => Math.max(10, Math.round((16 * Math.pow(1.065, ovr - 50) * Math.pow(1.08, Math.max(0, ovr - 85))) / 5) * 5),
  feeWeeks: 5, cutWeeks: 3, awayShare: 0.7, playoffShare: 1.5, rivalShare: 1.25, rivalHeat: 6,
  /** The best player who will listen to a crew with this much fame. */
  reach: (fame: number) => Math.round(54 + fame * 0.5),
  goalsBase: 2.6, goalsPerOvr: 0.055, knock: 0.028, trainChance: 0.24,
  draftRounds: 2, prospects: 20, agents: 14,
};
export interface Facility { id: 'gym' | 'scouts' | 'stands' | 'medical'; name: string; blurb: string }
export const FACILITIES: Facility[] = [
  { id: 'gym', name: 'TRAINING FLOOR', blurb: 'Players improve faster, every week and every summer.' },
  { id: 'scouts', name: 'SCOUT NETWORK', blurb: 'Better rookies, more free agents and truer potential ratings.' },
  { id: 'stands', name: 'THE STANDS', blurb: '15% more money from every match per level.' },
  { id: 'medical', name: 'RECOVERY ROOM', blurb: 'Knocks heal sooner and veterans hold on longer.' },
];
export const FACILITY_COST = [900, 2800, 7500, 19000, 42000];
export const FOCUS: { id: string; name: string; keys: Attr[] }[] = [
  { id: 'finishing', name: 'FINISHING', keys: ['finishing', 'power', 'curve', 'volley', 'composure'] },
  { id: 'passing', name: 'PASSING', keys: ['passing', 'vision', 'control', 'wall'] },
  { id: 'pace', name: 'PACE', keys: ['speed', 'accel', 'agility', 'stamina'] },
  { id: 'defense', name: 'DEFENSE', keys: ['tackling', 'interception', 'awareness', 'strength'] },
  { id: 'freestyle', name: 'FREESTYLE', keys: ['freestyle', 'dribbling', 'balance', 'aerial'] },
];
export const LEGACY = { crown: 100, title: 30, promotion: 20, playoffs: 6, mvp: 12, legend: 10 };
export const TIERS: [number, string][] = [[0, 'NOBODIES'], [30, 'LOCAL HEROES'], [90, 'CONTENDERS'], [220, 'POWERHOUSE'], [450, 'DYNASTY'], [900, 'IMMORTALS']];
export const ROOKIE_NICKS = ['Pixel', 'Tofu', 'Static Kid', 'Napkin', 'Mango', 'Lowkey', 'Sprocket', 'Dizzy', 'Hopscotch', 'Gravel', 'Moth', 'Tangerine', 'Skip', 'Velcro', 'Pogo', 'Noodle', 'Quarter', 'Sundial', 'Marbles', 'Hiccup', 'Doorbell', 'Pickle', 'Cricket', 'Scooter', 'Bluejay', 'Tinfoil', 'Yo-Yo', 'Splinter', 'Bagel', 'Comet', 'Knuckles', 'Fidget', 'Paprika', 'Ladder', 'Sidewalk', 'Gizmo', 'Mudflap', 'Lantern', 'Wasabi', 'Ditto', 'Ripple', 'Crayon', 'Bandage', 'Sixpence', 'Hazard', 'Button', 'Cobweb', 'Tripwire', 'Papercut', 'Honeycomb', 'Anchor', 'Sawdust', 'Encore', 'Bottlecap', 'Zipper', 'Thimble', 'Rooftop', 'Ginger', 'Mosaic', 'Detour', 'Switch', 'Pebble', 'Foghorn', 'Lullaby', 'Nickel', 'Drizzle', 'Afterthought', 'Bumper', 'Cartwheel', 'Curbside', 'Dynamo', 'Fable', 'Gumball', 'Hotplate', 'Inkblot', 'Jukebox', 'Kazoo', 'Loophole', 'Matchbox', 'Nightlight', 'Overtime', 'Pinwheel', 'Quicksand', 'Riddle', 'Snare', 'Tailspin', 'Umbra', 'Vertigo', 'Whisper', 'Yardstick', 'Blueprint', 'Chalk', 'Dropkick', 'Elbows', 'Firefly', 'Grapevine', 'Haymaker', 'Icebox', 'Jackpot', 'Keepsake'];
