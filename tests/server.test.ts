import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net'; import os from 'node:os'; import path from 'node:path'; import fs from 'node:fs';
import { Online } from '../src/net/client';
import { emptyInput } from '../src/sim/types';
let url = ''; let srv: typeof import('../server/index').srv; const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'otw-'));
const wait = async (f: () => unknown, ms = 6000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 10)); } }; const tok = (c: string) => c.repeat(32);
const dial = async (n: string, t: string) => { const o = new Online(url, n); o.connect(tok(t)); await wait(() => o.state === 'open'); return o; };
beforeAll(async () => { process.env.PORT = '0'; process.env.DATA_DIR = dir; ({ srv } = await import('../server/index')); await wait(() => srv.listening); url = `ws://127.0.0.1:${(srv.address() as AddressInfo).port}`; });
afterAll(() => { srv.close(); srv.closeAllConnections?.(); });
/** Drive a client at 60 Hz like the game loop does. */
const drive = async (o: Online, sec: number, f: (i: number) => object = () => ({})) => { const n = sec * 60; let i = 0, last = performance.now(), acc = 0; while (i < n) { await new Promise((r) => setTimeout(r, 4)); const t = performance.now(); acc += (t - last) / 1000; last = t; while (acc > 1 / 60 && i < n) { acc -= 1 / 60; o.step({ ...emptyInput(), ...f(i++) }); o.takeEvents(); if (o.match) o.view(0); } } };
describe('online server', () => {
  it('runs a private room for two people with prediction, reconnection and AI cover', async () => {
    const a = await dial('Ana', 'a'), b = await dial('Ben', 'b'); a.send({ t: 'create' }); await wait(() => a.room); b.send({ t: 'join', code: a.room!.code }); await wait(() => b.room?.seats.length === 2); expect(new Set(b.room!.seats.map((s) => s.team)).size).toBe(2);
    b.send({ t: 'start' }); await new Promise((r) => setTimeout(r, 80)); expect(a.match).toBeNull(); // only the host can start
    a.send({ t: 'start' }); await wait(() => a.match && b.match && a.frames.length > 5 && b.frames.length > 5); expect(a.match!.players.length).toBe(10); expect(a.ctrl).not.toBe(b.ctrl);
    await wait(() => a.meta?.phase === 'play'); let shift = 0; const me = a.ctrl, x0 = a.match!.players[me].z; await Promise.all([drive(a, 1.6, () => ({ mz: -1 })), drive(b, 1.6)]); shift = Math.abs(a.match!.players[a.ctrl].z - x0); expect(a.ctrl === me ? shift : 9).toBeGreaterThan(1.5); expect(a.meta!.ack).toBeGreaterThan(30); expect(a.lastErr).toBeLessThan(1.2);
    // both screens describe the same match
    await drive(a, 0.2); expect(Math.abs(a.meta!.clock - b.meta!.clock)).toBeLessThan(0.5); expect(a.meta!.score).toEqual(b.meta!.score);
    // Ben drops and comes back to the same seat
    const seat = a.room!.seats.find((s) => s.name === 'Ben')!; b.close(); await wait(() => a.room!.seats.find((s) => s.name === 'Ben')?.on === false); const b2 = await dial('Ben', 'b'); await wait(() => b2.match && b2.frames.length > 3); expect(a.room!.seats.find((s) => s.name === 'Ben')).toMatchObject({ team: seat.team, slot: seat.slot, on: true });
    // the host leaves for good; the match carries on
    a.leave(); const c0 = b2.meta!.clock; await drive(b2, 1); expect(b2.meta!.clock).toBeGreaterThan(c0); expect(b2.room!.host).toBe(b2.id); a.close(); b2.leave(); b2.close();
  });
  it('rejects bad codes and ignores nonsense', async () => { const a = await dial('Eve', 'e'); let err = ''; a.on = (e, d) => { if (e === 'err') err = String(d); }; a.send({ t: 'join', code: 'ZZZZ' }); await wait(() => err); a.ws!.send('{{{'); a.send({ t: 'i', d: ['x', {}, null] }); a.send({ t: 'opts', crews: ['<x>', 1] }); a.send({ t: 'create' }); await wait(() => a.room); expect(a.state).toBe('open'); a.close(); });
  it('pairs ranked players and quick matches', async () => { const a = await dial('R1', 'r'), b = await dial('R2', 's'); a.send({ t: 'quick', ranked: true }); await wait(() => a.room?.ranked); b.send({ t: 'quick', ranked: true }); await wait(() => b.room?.code === a.room?.code); await wait(() => a.match && b.match, 8000); expect(a.match!.rules.mayhemValue).toBe(1); a.close(); b.close(); });
});
