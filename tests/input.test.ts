import { describe, expect, it } from 'vitest';
import { Gesture } from '../src/input/input';
/** Facing +x: forward is +x, the player's right is +z. */
const play = (pts: [number, number][], hold = 3) => { const g = new Gesture(); let out: { g: string; side: number } | null = null; for (const [x, z] of [...pts, [0, 0] as [number, number]]) for (let i = 0; i < (x || z ? hold : 8); i++) out = g.feed(x, z, Math.PI / 2, 1 / 60) ?? out; return out; };
const F: [number, number] = [1, 0], B: [number, number] = [-1, 0], R: [number, number] = [0, 1], L: [number, number] = [0, -1], O: [number, number] = [0, 0];
describe('right-stick gestures', () => {
  it('reads flicks relative to facing', () => { expect(play([F])!.g).toBe('F'); expect(play([B])!.g).toBe('B'); expect(play([R])).toEqual({ g: 'S', side: 1 }); expect(play([L])).toEqual({ g: 'S', side: -1 }); });
  it('reads sequences', () => { expect(play([B, F])!.g).toBe('BF'); expect(play([R, L])).toEqual({ g: 'SO', side: 1 }); expect(play([R, F, L])!.g).toBe('SO'); expect(play([F, B])!.g).toBe('FB'); });
  it('reads a full circle', () => { expect(play([R, F, L, B])!.g).toBe('C'); });
  it('reads a double tap', () => { const g = new Gesture(); let o: { g: string } | null = null; for (const [p, n] of [[R, 3], [O, 2], [R, 3], [O, 8]] as [[number, number], number][]) for (let i = 0; i < n; i++) o = g.feed(p[0], p[1], Math.PI / 2, 1 / 60) ?? o; expect(o!.g).toBe('SS'); });
});
