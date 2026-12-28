// OFF THE WALL online server. Runs the same simulation as the game and is the only authority on results.
//   PORT=8787 npm run server
import { WebSocketServer } from 'ws';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
import { NET_V, unpackInput } from '../src/net/protocol';
import { Room, type Client } from './room';

const PORT = +(process.env.PORT ?? 8787), ORIGINS = (process.env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean), DATA = process.env.DATA_DIR ?? path.join(process.cwd(), 'server', 'data');
interface Rank { name: string; elo: number; w: number; l: number; d: number }
const season = () => new Date().toISOString().slice(0, 7), file = () => path.join(DATA, `ranks-${season()}.json`); let ranks: Record<string, Rank> = {}, loaded = '';
function book() { if (loaded !== season()) { loaded = season(); try { ranks = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { ranks = {}; } } return ranks; }
function saveBook() { try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(file() + '.tmp', JSON.stringify(ranks)); fs.renameSync(file() + '.tmp', file()); } catch (e) { console.error('ranks not saved', (e as Error).message); } }
const top = () => Object.values(book()).sort((a, b) => b.elo - a.elo).slice(0, 25);
/** Public id: the client keeps its secret token, others only ever see the hash. */
const pub = (tok: string) => crypto.createHash('sha256').update(tok).digest('hex').slice(0, 16);

export const rooms = new Map<string, Room>(); const clients = new Map<string, Client>();
const code = () => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; let c = ''; do { c = Array.from({ length: 4 }, () => A[crypto.randomInt(A.length)]).join(''); } while (rooms.has(c)); return c; };
function ended(r: Room) { const m = r.m; if (!r.ranked || !m || m.phase !== 'end') return; const b = book(), side = (t: number) => r.seats.filter((s) => s.seat.team === t), A = side(0), B = side(1); if (!A.length || !B.length) return; const e = (l: typeof A) => l.reduce((a, s) => a + (b[s.seat.id]?.elo ?? 1000), 0) / l.length, ea = e(A), eb = e(B), exp = 1 / (1 + 10 ** ((eb - ea) / 400)), res = m.winner < 0 ? 0.5 : m.winner === 0 ? 1 : 0, d = Math.round(32 * (res - exp)); for (const [l, k, rs] of [[A, 1, res], [B, -1, 1 - res]] as const) for (const s of l) { const p = (b[s.seat.id] ??= { name: s.seat.name, elo: 1000, w: 0, l: 0, d: 0 }); p.name = s.seat.name; p.elo += d * k; if (rs === 1) p.w++; else if (rs === 0) p.l++; else p.d++; } saveBook(); }
const make = (priv: boolean, ranked: boolean) => { const r = new Room(code(), priv, ranked, ended); if (ranked) r.mins = 2; rooms.set(r.code, r); return r; };

const srv = http.createServer((q, s) => { s.setHeader('Access-Control-Allow-Origin', '*'); if (q.url === '/health') { s.setHeader('Content-Type', 'application/json'); s.end(JSON.stringify({ ok: true, v: NET_V, players: clients.size, rooms: rooms.size })); } else { s.statusCode = 404; s.end(); } });
const wss = new WebSocketServer({ server: srv, maxPayload: 4096, verifyClient: (i: { origin: string }) => !ORIGINS.length || ORIGINS.includes(i.origin) });
wss.on('connection', (ws) => {
  let c: Client | null = null; const bad = (m: string) => ws.send(JSON.stringify({ t: 'err', m })); const kill = setTimeout(() => { if (!c) ws.close(); }, 5000);
  ws.on('message', (raw, bin) => {
    if (bin) return; let o: Record<string, unknown>; try { o = JSON.parse(String(raw)); } catch { return; } if (!o || typeof o !== 'object') return;
    if (!c) { if (o.t !== 'hello' || typeof o.token !== 'string' || o.token.length < 16 || o.token.length > 64) return; if (o.v !== NET_V) { bad('Game and server versions differ. Refresh the page.'); ws.close(); return; } const id = pub(o.token), old = clients.get(id); if (old) { old.room?.leave(old, false); clients.delete(id); old.ws.close(4001, 'Signed in elsewhere'); } c = { ws, id, name: String(o.name ?? 'Player').replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 14) || 'Player', room: null, alive: true, budget: 240 }; clients.set(id, c); clearTimeout(kill); ws.send(JSON.stringify({ t: 'hi', id, elo: book()[id]?.elo ?? 1000, online: clients.size })); for (const r of rooms.values()) if (r.state === 'match' && r.seats.some((s) => s.seat.id === id)) { r.join(c); break; } return; }
    if (c.budget-- <= 0) return; const enter = (r: Room | undefined) => { if (!r) { bad('No room with that code'); return; } if (c!.room) c!.room.leave(c!, true); const e = r.join(c!); if (e) bad(e); };
    switch (o.t) {
      case 'i': { const u = unpackInput(o.d); if (u) c.room?.input(c, u.seq, u.inp); break; }
      case 'create': enter(make(true, false)); break; case 'join': enter(rooms.get(String(o.code ?? '').toUpperCase())); break;
      case 'quick': { const rk = !!o.ranked, r = [...rooms.values()].find((q) => !q.priv && q.ranked === rk && q.state === 'lobby' && q.seats.length < (rk ? 2 : 10) && q.clients.size > 0) ?? make(false, rk); enter(r); if (rk && r.seats.length === 2 && r.state === 'lobby') { const keys = ['stoop', 'favela', 'gacha', 'tulip', 'canal', 'mercado']; r.crews = [keys[crypto.randomInt(3)], keys[3 + crypto.randomInt(3)]]; r.sync(); setTimeout(() => { if (r.state === 'lobby' && r.seats.filter((s) => s.seat.on).length === 2) r.start(); }, 2500); } break; }
      case 'seat': c.room?.seat(c, Number(o.team), Number(o.slot)); break; case 'opts': c.room?.options(c, o); break;
      case 'start': if (c.room && c.room.host === c.id && !c.room.ranked) c.room.start(); break; case 'leave': c.room?.leave(c, true); break; case 'ranks': ws.send(JSON.stringify({ t: 'ranks', season: season(), top: top() })); break; case 'ping': ws.send(JSON.stringify({ t: 'pong', at: o.at })); break;
    }
  });
  ws.on('pong', () => { if (c) c.alive = true; }); ws.on('error', () => 0); ws.on('close', () => { if (c && clients.get(c.id) === c) { clients.delete(c.id); c.room?.leave(c, false); } });
});
setInterval(() => { for (const c of clients.values()) c.budget = Math.min(240, c.budget + 140); }, 1000);
setInterval(() => { for (const c of clients.values()) { if (!c.alive) { c.ws.terminate(); continue; } c.alive = false; c.ws.ping(); } for (const [k, r] of rooms) if (!r.clients.size && r.state === 'lobby') rooms.delete(k); }, 10000);
srv.listen(PORT, () => console.log(`OFF THE WALL server on :${(srv.address() as { port: number }).port}`));
export { srv };
