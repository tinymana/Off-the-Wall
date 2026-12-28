// Finds, downloads and decodes the recorded audio. Everything is optional: with no index the game falls back to its synth.
export interface Track { title: string; d: number; a?: number; b?: number }
export interface AudioIndex { vo: Record<string, number>; sfx: Record<string, number | { a: number; b: number }>; music: Record<string, Track> }
export interface Clip { buf: AudioBuffer; at: number }
/** First moment that is not silence. MP3 decoders add a different amount of padding on each phone, which would make kicks feel late. */
export function onset(d: Float32Array, rate: number): number { let pk = 0; for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i])); const n = Math.min(d.length, Math.floor(rate * 0.15)); for (let i = 0; i < n; i++) if (Math.abs(d[i]) > pk * 0.03) return Math.max(0, i / rate - 0.001); return 0; }
export class Bank {
  idx: AudioIndex | null = null; private got = new Map<string, Clip>(); private busy = new Map<string, Promise<Clip | null>>(); private opening: Promise<void> | null = null; base: string;
  constructor(base: string) { this.base = base; }
  open() { return (this.opening ??= fetch(this.base + 'index.json').then((r) => (r.ok ? r.json() : null)).then((j) => { this.idx = j?.music ? j : null; }).catch(() => { this.idx = null; })); }
  get(p: string) { return this.got.get(p) ?? null; }
  load(c: BaseAudioContext, p: string): Promise<Clip | null> {
    const g = this.got.get(p); if (g) { this.got.delete(p); this.got.set(p, g); return Promise.resolve(g); } let b = this.busy.get(p); if (b) return b;
    b = (async () => { try { const r = await fetch(`${this.base}${p}.mp3`); if (!r.ok) return null; const buf = await c.decodeAudioData(await r.arrayBuffer()), k: Clip = { buf, at: p.startsWith('music') ? 0 : onset(buf.getChannelData(0), buf.sampleRate) }; this.got.set(p, k); this.trim('music/', 2); this.trim('vo/', 130); return k; } catch { return null; } finally { this.busy.delete(p); } })(); this.busy.set(p, b); return b;
  }
  /** Decoded audio is large, so only the most recent files of each kind are kept. */
  private trim(kind: string, n: number) { const k = [...this.got.keys()].filter((q) => q.startsWith(kind)); for (const q of k.slice(0, Math.max(0, k.length - n))) this.got.delete(q); }
  async warm(c: BaseAudioContext, list: string[]) { const q = list.filter((p) => !this.got.has(p)); await Promise.all([0, 1, 2, 3].map(async () => { for (let p = q.shift(); p; p = q.shift()) await this.load(c, p); })); }
}
