import { describe, expect, it } from 'vitest';
import { BALL, COURT } from '../src/config/balance';
import { bankPoint, launch, newBall, stepBall } from '../src/sim/ball';
const L = COURT.halfL, dt = 1 / 60, fly = (b: ReturnType<typeof newBall>, n: number) => { let g = 0; for (let i = 0; i < n && !g; i++) g = stepBall(b, dt, null); return g; };
describe('goal detection', () => {
  it('scores only when the whole ball is over the line inside the frame', () => { const b = newBall(); b.x = L - 1; b.vx = 15; expect(fly(b, 30)).toBe(1); expect(b.x - BALL.r).toBeGreaterThan(L); });
  it('does not score for a ball resting on the line', () => { const b = newBall(); b.x = L + BALL.r * 0.9; expect(fly(b, 5)).toBe(0); });
  it('scores at the other end for the other team', () => { const b = newBall(); b.x = -L + 1; b.vx = -15; expect(fly(b, 30)).toBe(-1); });
  it('does not score wide or over', () => { const w = newBall(); Object.assign(w, { x: L - 3, z: COURT.goalHalfW + 0.8, vx: 25 }); expect(fly(w, 60)).toBe(0); const o = newBall(); Object.assign(o, { x: L - 3, y: COURT.goalH + 0.9, vx: 25, vy: 1 }); expect(fly(o, 20)).toBe(0); });
  it('rebounds off the post and the crossbar', () => { const p = newBall(); Object.assign(p, { x: L - 2, z: COURT.goalHalfW + 0.07, vx: 20 }); expect(fly(p, 20)).toBe(0); expect(p.vx).toBeLessThan(0); const c = newBall(); Object.assign(c, { x: L - 1, y: COURT.goalH + 0.07, vx: 24, vy: 0.3 }); expect(fly(c, 5)).toBe(0); expect(c.vx).toBeLessThan(0); });
});
describe('wall rebounds', () => {
  it('always returns the same angle for the same shot', () => { const go = () => { const b = newBall(); b.vx = 9; b.vz = 14; fly(b, 90); return [b.x, b.z]; }; expect(go()).toEqual(go()); });
  it('solves bank passes that arrive on target', () => { for (const [tx, tz] of [[6, 2], [9, -3], [3, 5]]) { const b = newBall(); b.x = -2; b.z = 1; const k = bankPoint(b.x, b.z, tx, tz, 'S')!; const d = Math.hypot(k.x - b.x, k.z - b.z); b.vx = ((k.x - b.x) / d) * 18; b.vz = ((k.z - b.z) / d) * 18; let near = 99; for (let i = 0; i < 200; i++) { stepBall(b, dt, null); if (b.wallHits) near = Math.min(near, Math.hypot(b.x - tx, b.z - tz)); } expect(near).toBeLessThan(0.45); } });
  it('never tunnels, at any speed or angle', () => { for (let i = 0; i < 400; i++) { const b = newBall(), a = i * 2.399; Object.assign(b, { x: Math.sin(i) * 12, z: Math.cos(i * 3) * 7, y: 0.2 + (i % 5) * 0.8, vx: Math.cos(a) * 44, vz: Math.sin(a) * 44, vy: (i % 7) - 3, wy: (i % 9) * 20 - 80 }); for (let k = 0; k < 120; k++) { stepBall(b, dt, null); expect(Math.abs(b.z)).toBeLessThanOrEqual(COURT.halfW); expect(Math.abs(b.x)).toBeLessThanOrEqual(L + COURT.goalDepth + 0.01); expect(b.y).toBeGreaterThanOrEqual(BALL.r - 1e-6); } } });
});
describe('spin', () => {
  it('curves with sidespin, dips with topspin, floats with backspin', () => { const f = (w: Partial<ReturnType<typeof newBall>>) => { const b = newBall(); Object.assign(b, { x: -10, y: 1.5, vx: 20, vy: 3 }, w); fly(b, 30); return b; }; const n = f({}); expect(Math.abs(f({ wy: 60 }).z - n.z)).toBeGreaterThan(0.4); expect(f({ wz: -50 }).y).toBeLessThan(n.y); expect(f({ wz: 50 }).y).toBeGreaterThan(n.y); });
  it('launch reaches its target', () => { const b = newBall(), v = launch(0, BALL.r, 0, 8, 1, 3, 0.7); Object.assign(b, v); fly(b, 42); expect(Math.hypot(b.x - 8, b.z - 3)).toBeLessThan(0.7); });
});
