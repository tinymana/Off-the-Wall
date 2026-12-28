import './ui/style.css';
import { Announcer, CLIPS } from './audio/announcer';
import { Sound } from './audio/audio';
import { ARENAS } from './config/world';
import { houseTeam, teamOf } from './career/roster';
import { Runner, type MatchCfg } from './game/runner';
import { Input, type Device } from './input/input';
import { loadCharacters } from './render/character';
import { Stage } from './render/stage';
import { loadSettings, saveSettings, type Settings } from './settings';
import { UI } from './ui/ui';

export class App {
  set: Settings = loadSettings(); input = new Input(this.set.input); sound = new Sound(this.set.vol); voice = new Announcer(this.sound); stage!: Stage; ui!: UI; run: Runner | null = null; logo: HTMLImageElement | null = null; art: Record<string, string> = { title: './art/title.webp', victory: './art/victory.webp', faceoff: './art/faceoff.webp', tokyo: './art/tokyo.webp', logo: './art/logo.webp' };
  async boot() {
    const load = document.getElementById('load'); const say = (t: string) => { if (load) load.textContent = t; };
    try {
      this.logo = await new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = this.art.logo; }); await Promise.race([Promise.all([document.fonts.load('40px Bangers'), document.fonts.load("700 20px 'Barlow Condensed'")]).catch(() => 0) /* a missing font must never stop the game */, new Promise((r) => setTimeout(r, 3000))]);
      say('LACING UP'); await loadCharacters('./models/characters.glb'); this.stage = new Stage(document.getElementById('gl') as HTMLCanvasElement, this.set.quality);
    } catch (e) { say('This browser could not start 3D graphics (WebGL2 is needed). ' + (e as Error).message); throw e; }
    addEventListener('resize', () => this.stage.resize()); addEventListener('orientationchange', () => setTimeout(() => this.stage.resize(), 250)); document.addEventListener('contextmenu', (e) => e.preventDefault()); document.addEventListener('gesturestart', (e) => e.preventDefault()); const un = () => { this.sound.unlock(); void this.sound.loadClips('./audio/vo/', this.clipList); }; for (const k of ['pointerup', 'touchend', 'keydown', 'click']) addEventListener(k, un, { passive: true }); this.input.onAny = un; fetch('./audio/vo/index.json').then((r) => (r.ok ? r.json() : [])).then((l: string[]) => { this.clipList = l.filter((c) => CLIPS.includes(c)); }).catch(() => 0);
    this.applyText(); this.ui = new UI(this); const q = new URLSearchParams(location.search); if (q.has('match')) this.start({ setup: { teams: [houseTeam(), teamOf(q.get('match') || 'eastlot')], rules: {}, difficulty: [2, +(q.get('d') ?? 1)], seed: +(q.get('seed') ?? 7), users: q.has('ai') ? [] : [{ team: 0 }] }, arena: ARENAS.find((a) => a.id === q.get('arena')) ?? ARENAS[0], devices: [this.device()], onEnd: () => this.ui.title() }); else this.ui.title(); (window as never as { otw: App }).otw = this;
  }
  clipList: string[] = [];
  device(): Device { const p = this.input.pads()[0]; return this.input.lastKind === 'pad' && p ? { kind: 'pad', index: p.index } : this.input.lastKind === 'touch' ? { kind: 'touch' } : { kind: 'keys' }; }
  start(cfg: MatchCfg) { this.run?.destroy(); this.ui.clear(); this.run = new Runner(this, cfg); return this.run; }
  stop() { this.run?.destroy(); this.run = null; }
  applyText() { document.documentElement.style.fontSize = ''; document.body.style.setProperty('--u', `calc(clamp(12px, 2.35vmin + 4px, 22px) * ${this.set.textScale})`); }
  save() { saveSettings(this.set); this.sound.applyVolumes(); }
}
new App().boot();
