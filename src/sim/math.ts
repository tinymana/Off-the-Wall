export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const hyp = Math.hypot;
export const TAU = Math.PI * 2;
export const wrap = (a: number) => { a = (a + Math.PI) % TAU; return a < 0 ? a + Math.PI : a - Math.PI; };
export const heading = (x: number, z: number) => Math.atan2(x, z);
export const angDiff = (a: number, b: number) => wrap(b - a);
export const turnTo = (a: number, b: number, max: number) => { const d = wrap(b - a); return wrap(a + clamp(d, -max, max)); };
export const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
/** Deterministic RNG so a match replays identically from its seed and inputs. */
export class Rng {
  s: number;
  constructor(seed: number) { this.s = seed >>> 0 || 1; }
  next() { let t = (this.s = (this.s + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  gauss() { return (this.next() + this.next() + this.next() + this.next() - 2) * 0.87; }
  pick<T>(a: readonly T[]): T { return a[Math.floor(this.next() * a.length)]; }
  chance(p: number) { return this.next() < p; }
}
