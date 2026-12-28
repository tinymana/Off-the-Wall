import { describe, expect, it } from 'vitest'; import fs from 'node:fs';
import { ARENA_CALLS, CLIPS } from '../src/audio/announcer'; import { JUKEBOX } from '../src/audio/audio'; import { onset, type AudioIndex } from '../src/audio/bank'; import { ALL_CREWS, ARENAS } from '../src/config/world';
const dir = 'public/audio/', idx = JSON.parse(fs.readFileSync(dir + 'index.json', 'utf8')) as AudioIndex, has = (f: string) => fs.existsSync(`${dir}${f}.mp3`);
const src = ['src/ui/ui.ts', 'src/ui/dynasty.ts', 'src/audio/audio.ts', 'src/game/runner.ts'].map((f) => fs.readFileSync(f, 'utf8')).join('\n');
describe('recorded audio', () => {
  it('has every file the index lists, and nothing it does not', () => {
    for (const k of Object.keys(idx.music)) expect(has('music/' + k), k).toBe(true); for (const k of Object.keys(idx.vo)) expect(has('vo/' + k), k).toBe(true); const sfx = Object.entries(idx.sfx).flatMap(([k, n]) => (typeof n === 'number' ? Array.from({ length: n }, (_, i) => `${k}-${i}`) : [k])); for (const k of sfx) expect(has('sfx/' + k), k).toBe(true);
    expect(fs.readdirSync(dir + 'vo').length).toBe(Object.keys(idx.vo).length); expect(fs.readdirSync(dir + 'sfx').length).toBe(sfx.length); expect(fs.readdirSync(dir + 'music').length).toBe(Object.keys(idx.music).length);
  });
  it('has a recording for every line the announcer can say', () => { for (const c of CLIPS) expect(idx.vo[c], c).toBeGreaterThan(0.3); });
  it('introduces every arena and crew, and voices every boss', () => { for (const a of ARENAS) { expect(ARENA_CALLS[a.id], a.id).toBeTruthy(); expect(idx.vo['at-' + a.id], a.id).toBeGreaterThan(1); } for (const { crew } of ALL_CREWS) { expect(idx.vo['crew-' + crew.id], crew.id).toBeGreaterThan(0.5); if (crew.lines) for (const k of ['intro-0', 'intro-1', 'rival-0', 'rival-1', 'win-0', 'lose-0']) expect(idx.vo[`${crew.id}-${k}`], crew.id + k).toBeGreaterThan(0.2); } });
  it('has every call-out the menus and Dynasty ask for', () => { for (const [, c] of src.matchAll(/'(dyn-[a-z]+|menu-title)'/g)) expect(idx.vo[c], c).toBeGreaterThan(0.3); for (const k of ['play', 'career', 'dynasty', 'world', 'lab', 'cup', 'local', 'online', 'create', 'crew', 'boards']) expect(idx.vo['menu-' + k], k).toBeGreaterThan(0.3); });
  it('gives every arena a looping track and the jukebox songs that end', () => { const map = src.match(/app\.sound\.play\((\{ warehouse.*?\})\[/)![1]; for (const a of ARENAS) { const id = map.match(new RegExp(`${a.look.theme}: '(\\w+)'`))![1], t = idx.music[id]; expect(t.b! - t.a!, id).toBeGreaterThan(40); expect(t.d, id).toBeGreaterThan(t.b! + 0.05); } for (const j of JUKEBOX) expect(idx.music[j].b).toBeUndefined(); });
  it('finds where a sound starts however much silence the decoder adds', () => { const d = new Float32Array(4410); d.fill(0.8, 2205); expect(onset(d, 44100)).toBeCloseTo(0.049, 3); d.fill(0.8); expect(onset(d, 44100)).toBe(0); });
});
