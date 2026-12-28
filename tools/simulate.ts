// Headless AI v AI matches. Prints balance numbers and flags broken behaviour.
import { Match } from '../src/sim/match';
import { teamOf } from '../src/career/roster';
import { COURT } from '../src/config/balance';
const N = +(process.argv[2] ?? 20), A = process.argv[3] ?? 'lockdown', B = process.argv[4] ?? 'vice', D = +(process.argv[5] ?? 2);
const ev: Record<string, number> = {}; let goals = 0, shots = 0, onT = 0, saves = 0, pass = 0, ok = 0, tack = 0, inter = 0, tricks = 0, ank = 0, wallp = 0, may = 0, mayG = 0, esc = 0, maxPoss = 0, crowd = 0, crowdN = 0, stuck = 0, loose = 0, ticks = 0, wins = [0, 0, 0], ot = 0; const kinds: Record<string, number> = {}, poss = [0, 0]; const tr: Record<string, number> = {}; const t0 = Date.now();
for (let s = 0; s < N; s++) {
  const m = new Match({ teams: [teamOf(A), teamOf(B)], rules: {}, difficulty: [D, D], seed: 1000 + s * 77, users: [] }); m.start(); let run = 0, lt = -1; const last = m.players.map((p) => ({ x: p.x, z: p.z, t: 0 }));
  for (let i = 0; i < 60 * 900 && m.phase !== 'end'; i++) {
    m.step([]); ticks++; for (const e of m.events) { ev[e.type] = (ev[e.type] ?? 0) + 1; if (e.type === 'trick' && e.n) tr[e.s!] = (tr[e.s!] ?? 0) + 1; if (e.type === 'goal') kinds[e.s!] = (kinds[e.s!] ?? 0) + 1; }
    if (m.phase !== 'play') continue; const b = m.ball; if (Math.abs(b.x) > COURT.halfL + 1.5 || Math.abs(b.z) > COURT.halfW || b.y < 0) esc++;
    if (b.ctrl < 0 && b.held < 0) loose++; if (m.possTeam === lt) run++; else { run = 0; lt = m.possTeam; } maxPoss = Math.max(maxPoss, run / 60);
    if (i % 30 === 0) { crowdN++; if (m.players.filter((p) => !p.gk && m.distBall(p) < 2.2).length >= 5) crowd++; }
    m.players.forEach((p, k) => { if (p.gk) return; if (Math.hypot(p.x - last[k].x, p.z - last[k].z) > 0.7) last[k] = { x: p.x, z: p.z, t: i }; else if (i - last[k].t > 60 * 12) { stuck++; last[k].t = i; } });
  }
  goals += m.score[0] + m.score[1]; wins[m.winner < 0 ? 2 : m.winner]++; if (m.overtime) ot++; poss[0] += m.tstats[0].possession; poss[1] += m.tstats[1].possession;
  for (const p of m.players) { const q = p.stats; shots += q.shots; onT += q.onTarget; saves += q.saves; pass += q.passes; ok += q.passOk; tack += q.tackles; inter += q.intercepts; tricks += q.tricks; ank += q.ankles; wallp += q.wallPasses; } for (const t of m.tstats) { may += t.mayhem; mayG += t.mayhemGoals; }
}
const f = (v: number) => (v / N).toFixed(1);
console.log(`${N} matches ${A} v ${B} d${D}  ${((Date.now() - t0) / N).toFixed(0)}ms/match  wins ${wins}  OT ${ot}  poss ${f(poss[0])}/${f(poss[1])}`);
console.log(`per match: goals ${f(goals)} shots ${f(shots)} onTarget ${f(onT)} saves ${f(saves)} passes ${f(pass)} (${((ok / pass) * 100) | 0}%) wallpasses ${f(wallp)} tackles ${f(tack)} intercepts ${f(inter)} tricks ${f(tricks)} ankles ${f(ank)} mayhem ${f(may)} (${f(mayG)} goals)`);
console.log(`loose ${((loose / ticks) * 100) | 0}%  longest possession ${maxPoss.toFixed(0)}s  crowding ${((crowd / crowdN) * 100).toFixed(1)}%  stuck ${stuck}  escaped ${esc}`);
console.log('goal kinds', kinds, '\ntricks', tr); if (process.argv[6]) console.log(ev);
