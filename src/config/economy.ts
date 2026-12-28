// Career pacing, prices and rewards.
export const ECON = {
  startCash: 500, lossShare: 0.25, repeatShare: 0.35, repeatRep: 0.15,
  goalBonus: 12, cleanSheet: 60, styleCash: 0.004,
  signingBase: 120, seasonMatches: 12, maxRoster: 12,
  xp: { win: 120, loss: 60, goal: 25, assist: 20, trick: 5, nutmeg: 12, tackle: 5, save: 14, potm: 50 },
  levelXp: (lvl: number) => 90 + lvl * 32, spPerLevel: 3,
  attrCost: (v: number) => (v < 70 ? 1 : v < 82 ? 2 : v < 91 ? 3 : 4),
  trickCost: [2, 5, 9],
};
export interface Gear { id: string; name: string; slot: 'shoes' | 'extra'; price: number; rep: number; boost: Partial<Record<string, number>>; colors?: [string, string]; blurb: string }
export const GEAR: Gear[] = [
  { id: 'hotpinks', name: 'Hot Pinks', slot: 'shoes', price: 0, rep: 0, boost: {}, colors: ['#ff2f92', '#ffee00'], blurb: 'The originals.' },
  { id: 'gumsoles', name: 'Gum Sole 77s', slot: 'shoes', price: 350, rep: 100, boost: { agility: 2, balance: 2 }, colors: ['#f4f1ea', '#c98d3f'], blurb: 'Grip for days.' },
  { id: 'voltkicks', name: 'Volt Runners', slot: 'shoes', price: 900, rep: 600, boost: { speed: 3, accel: 3 }, colors: ['#8dff3a', '#17171b'], blurb: 'Leave a smell of ozone.' },
  { id: 'hammers', name: 'Hammer Lows', slot: 'shoes', price: 1600, rep: 1600, boost: { power: 4, finishing: 2 }, colors: ['#ff7a00', '#17171b'], blurb: 'For people who dislike goal nets.' },
  { id: 'bankshots', name: 'Bankshots', slot: 'shoes', price: 2600, rep: 3000, boost: { wall: 6, passing: 2 }, colors: ['#17c9d9', '#ffffff'], blurb: 'Every wall owes you one.' },
  { id: 'phantoms', name: 'Phantom Slips', slot: 'shoes', price: 4800, rep: 5200, boost: { freestyle: 4, dribbling: 4, control: 2 }, colors: ['#7a3cff', '#ffee00'], blurb: 'Defenders report seeing nothing.' },
  { id: 'crowns', name: 'Crown Golds', slot: 'shoes', price: 12000, rep: 9000, boost: { speed: 3, finishing: 3, freestyle: 3, composure: 3 }, colors: ['#d4af37', '#ffffff'], blurb: 'You have to be allowed to wear these.' },
  { id: 'tape', name: 'Lucky Tape', slot: 'extra', price: 200, rep: 0, boost: { composure: 3 }, blurb: 'Same roll since day one.' },
  { id: 'ankleguard', name: 'Ankle Insurance', slot: 'extra', price: 750, rep: 500, boost: { balance: 4, awareness: 2 }, blurb: 'Reads the fine print so your legs do not have to.' },
  { id: 'lungs', name: 'Altitude Mask', slot: 'extra', price: 1500, rep: 1500, boost: { stamina: 7 }, blurb: 'Breathing, but harder.' },
];
export const UPGRADES = [
  { id: 'lights', name: 'Real Floodlights', price: 800, rep: 200, perk: '+10% match cash', cash: 0.1 },
  { id: 'stands', name: 'Bigger Stands', price: 2200, rep: 900, perk: '+15% match cash', cash: 0.15 },
  { id: 'gym', name: 'Back-Room Gym', price: 3000, rep: 1400, perk: '+20% XP for everyone', xp: 0.2 },
  { id: 'sound', name: 'Sound System', price: 4200, rep: 2600, perk: '+15% reputation', rep2: 0.15 },
  { id: 'vip', name: 'VIP Mezzanine', price: 9000, rep: 5200, perk: '+25% match cash', cash: 0.25 },
];
export const SPONSORS = [
  { id: 'taqueria', name: 'Tía Lencha’s Tacos', rep: 120, goal: 'Win 3 of your next 5', need: 3, of: 5, stat: 'win', pay: 450 },
  { id: 'fizz', name: 'Kaboom Cola', rep: 700, goal: 'Break 6 ankles in 5 matches', need: 6, of: 5, stat: 'ankles', pay: 900 },
  { id: 'cabs', name: 'Moonlight Cab Co.', rep: 1500, goal: 'Complete 20 wall passes in 5 matches', need: 20, of: 5, stat: 'wallPasses', pay: 1500 },
  { id: 'volt', name: 'Volt Energy', rep: 3000, goal: 'Score 18 goals in 5 matches', need: 18, of: 5, stat: 'goals', pay: 2800 },
  { id: 'neonbank', name: 'Neon Savings & Loan', rep: 5500, goal: 'Win 5 straight', need: 5, of: 5, stat: 'win', pay: 6000 },
] as const;
export const CUPS = [
  { id: 'street', name: 'STREET CUP', rep: 150, fee: 100, prize: 1200, reward: 180, crews: ['eastlot', 'harbor', 'stoop', 'ltrain', 'wrecking', 'poolside', 'neonfl'] },
  { id: 'coast', name: 'COAST TO COAST', rep: 1400, fee: 400, prize: 4000, reward: 420, crews: ['lockdown', 'vice', 'mercado', 'luchas', 'favela', 'samba', 'fantasmas'] },
  { id: 'world', name: 'WORLD UNDERGROUND CUP', rep: 4000, fee: 1200, prize: 12000, reward: 900, crews: ['royalty', 'underground', 'outlaws', 'kiez', 'ringbahn', 'gacha', 'blackoutb'] },
  { id: 'legends', name: 'LEGENDS TOURNAMENT', rep: 7000, fee: 3000, prize: 30000, reward: 1800, crews: ['voltage', 'rollers', 'outlaws', 'blackoutb', 'royalty', 'underground', 'untouchables'] },
];
