// Autopilot dynasties. Prints how careers, money and the league drift over many seasons.
// npx tsx tools/dynasty.ts [seasons] [seeds] [bonus OVR for matches you play yourself]
import * as D from '../src/career/dynasty';
import { DIVS, FACILITIES, FACILITY_COST } from '../src/config/dynasty';
import type { CrewInfo } from '../src/career/career';
const N = +(process.argv[2] ?? 20), S = +(process.argv[3] ?? 3), skill = +(process.argv[4] ?? 0);
const info: CrewInfo = { name: 'Test FC', short: 'TST', colors: ['#ffee00', '#111111', '#ff2f92'], crest: { shape: 0, icon: '★', ring: true }, home: 'foundry', style: 'balanced', mayhem: 'earthquake' };
/** A sensible owner: keeps good players, drafts potential, signs upgrades, builds when rich. */
export function season(d: D.Dynasty, edge = skill) {
  while (d.phase === 'season' || d.phase === 'semi' || d.phase === 'final') { let box: D.Box | undefined; const fx = D.fixture(d); if (fx && edge) { const g = D.crewOvr(d, d.me) - D.crewOvr(d, fx.opp) + edge, w = Math.random() < 1 / (1 + Math.exp(-g / 4)); box = { mine: w ? 4 : 2, theirs: w ? 2 : 4, lines: Object.fromEntries([...D.five(d, d.me), ...D.five(d, fx.opp)].map((p, i) => [p.id, { apps: 1, goals: i === 1 ? 2 : 0, assists: 0, saves: 0, rate: 6.5 }])) }; } D.advance(d, box); }
  D.toContracts(d); for (const p of D.expiring(d)) if (D.ovr(p) > D.crewOvr(d, d.me) - 12 || p.potential > D.ovr(p) + 8) D.resign(d, p.id, 2); D.toDraft(d);
  while (D.myPick(d)) { const b = [...d.draft!.pool].sort((x, y) => y.guess - x.guess)[0]; if (D.mine(d).players.length >= 9) { const w = [...D.mine(d).players].filter((p) => !D.isGk(p)).sort((x, y) => x.potential - y.potential)[0]; if (w.potential < b.guess) D.letGo(d, w.id); } if (!D.draftPick(d, b.id)) D.draftPick(d, null); }
  D.toMarket(d); for (const p of [...d.agents]) { const five = D.fiveOf(D.mine(d).players), worst = five.filter((q) => D.isGk(q) === D.isGk(p)).sort((a, b) => D.ovr(a) - D.ovr(b))[0]; if ((!worst || D.ovr(p) > D.ovr(worst) + 2) && D.payroll(d) + p.salary < DIVS[D.myDiv(d)].loss * 0.95) { if (D.mine(d).players.length >= 9) D.letGo(d, [...D.mine(d).players].sort((a, b) => a.potential - b.potential)[0].id); D.sign(d, p.id, 2); } }
  for (const f of FACILITIES) if (d.cash > (FACILITY_COST[d.build[f.id]] ?? 1e9) * 1.6) D.upgrade(d, f.id); D.startSeason(d); D.pickBest(d);
}
if (process.argv[1]?.includes('dynasty')) for (let s = 0; s < S; s++) {
  const t0 = Date.now(), d = D.newDynasty(0, info, { seed: 100 + s * 37 }); for (let i = 0; i < N; i++) { const ln = () => d.history[d.history.length - 1]; season(d); const l = ln(); if (S < 4) console.log(`S${l.s} D${l.div + 1} ${l.w}-${l.l} pos${l.pos} ${l.res.padEnd(9)} ovr ${D.crewOvr(d, d.me)} roster ${D.mine(d).players.length} $${d.cash} wages ${D.payroll(d)} fame ${Math.round(d.fame)} build ${Object.values(d.build).join('')} | div ovr ${d.divs.map((x) => Math.round(x.reduce((q, id) => q + D.crewOvr(d, id), 0) / 8)).join(' ')}`); }
  console.log(`seed ${s}: crowns ${d.crowns.length}, legacy ${d.legacy} ${D.tierOf(d.legacy)}, legends ${d.legends.length}, save ${(JSON.stringify(d).length / 1024).toFixed(0)}KB, ${((Date.now() - t0) / N).toFixed(0)}ms a season`);
}
