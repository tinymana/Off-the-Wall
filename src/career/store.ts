// IndexedDB persistence with a rolling backup per slot, so an interrupted write never loses a career.
import { migrate, type Save } from './career';
import type { Player } from './roster';
import { check, type Dynasty } from './dynasty';
const DB = 'off-the-wall', STORE = 'kv'; let dbp: Promise<IDBDatabase> | null = null; const mem = new Map<string, unknown>();
function db() { return (dbp ??= new Promise((ok, bad) => { if (!('indexedDB' in globalThis)) return bad(new Error('no idb')); const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); })); }
export async function get<T>(k: string): Promise<T | undefined> { try { const d = await db(); return await new Promise((ok, bad) => { const r = d.transaction(STORE).objectStore(STORE).get(k); r.onsuccess = () => ok(r.result as T); r.onerror = () => bad(r.error); }); } catch { return mem.get(k) as T; } }
export async function put(k: string, v: unknown) { mem.set(k, v); try { const d = await db(); await new Promise<void>((ok, bad) => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(v, k); t.oncomplete = () => ok(); t.onerror = () => bad(t.error); }); } catch { /* kept in memory */ } }
export async function del(k: string) { mem.delete(k); try { const d = await db(); await new Promise<void>((ok) => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).delete(k); t.oncomplete = () => ok(); t.onerror = () => ok(); }); } catch { /* nothing stored */ } }
const sum = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
interface Wrapped { v: number; sum: string; json: string }
export const pack = (s: Save): Wrapped => { const json = JSON.stringify(s); return { v: s.v, sum: sum(json), json }; };
export const unpack = (w: Wrapped | undefined): Save => { if (!w?.json || sum(w.json) !== w.sum) throw new Error('Save is damaged'); return migrate(JSON.parse(w.json)); };
export async function saveCareer(s: Save) { const k = 'slot' + s.slot, old = await get<Wrapped>(k); if (old && sum(old.json ?? '') === old.sum) await put(k + '-bak', old); s.updated = Date.now(); await put(k, pack(s)); }
export async function loadCareer(slot: number): Promise<{ save: Save | null; recovered: boolean; broken: boolean }> { const a = await get<Wrapped>('slot' + slot); if (!a) return { save: null, recovered: false, broken: false }; try { return { save: unpack(a), recovered: false, broken: false }; } catch { try { return { save: unpack(await get<Wrapped>(`slot${slot}-bak`)), recovered: true, broken: false }; } catch { return { save: null, recovered: false, broken: true }; } } }
export async function wipeCareer(slot: number) { await del('slot' + slot); await del(`slot${slot}-bak`); }
export const exportCareer = (s: Save) => JSON.stringify({ game: 'OFF THE WALL', ...pack(s) });
export const importCareer = (t: string): Save => { const o = JSON.parse(t); if (o.game !== 'OFF THE WALL') throw new Error('That file is not an OFF THE WALL save'); return unpack(o); };
// Dynasties use the same checksum and backup scheme under their own keys.
const packD = (d: Dynasty): Wrapped => { const json = JSON.stringify(d); return { v: d.dv, sum: sum(json), json }; };
const unpackD = (w: Wrapped | undefined): Dynasty => { if (!w?.json || sum(w.json) !== w.sum) throw new Error('Save is damaged'); return check(JSON.parse(w.json)); };
export async function saveDynasty(d: Dynasty) { const k = 'dyn' + d.slot, old = await get<Wrapped>(k), next = packD(d); if (old && sum(old.json ?? '') === old.sum) await put(k + '-bak', old); await put(k, next); }
export async function loadDynasty(slot: number): Promise<{ save: Dynasty | null; recovered: boolean; broken: boolean }> { const a = await get<Wrapped>('dyn' + slot); if (!a) return { save: null, recovered: false, broken: false }; try { return { save: unpackD(a), recovered: false, broken: false }; } catch { try { return { save: unpackD(await get<Wrapped>(`dyn${slot}-bak`)), recovered: true, broken: false }; } catch { return { save: null, recovered: false, broken: true }; } } }
export async function wipeDynasty(slot: number) { await del('dyn' + slot); await del(`dyn${slot}-bak`); }
export const exportDynasty = (d: Dynasty) => JSON.stringify({ game: 'OFF THE WALL DYNASTY', ...packD(d) });
export const importDynasty = (t: string): Dynasty => { const o = JSON.parse(t); if (o.game !== 'OFF THE WALL DYNASTY') throw new Error('That file is not a dynasty save'); return unpackD(o); };
export const customs = async () => (await get<Player[]>('customs')) ?? [];
export const saveCustoms = (p: Player[]) => put('customs', p);
export interface LocalBoard { mode: string; name: string; score: number; at: number }
export const boards = async () => (await get<LocalBoard[]>('boards')) ?? [];
export async function addBoard(b: LocalBoard) { const l = await boards(); l.push(b); l.sort((x, y) => y.score - x.score); const keep = new Map<string, number>(); await put('boards', l.filter((e) => { const n = (keep.get(e.mode) ?? 0) + 1; keep.set(e.mode, n); return n <= 10; })); }
