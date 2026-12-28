import * as THREE from 'three';
import { COURT, HYPE } from '../config/balance';
import { mayhemDef } from '../sim/mayhem';
import { trickById } from '../config/tricks';
import type { ArenaDef } from '../config/world';
import { Decoder, encode } from '../net/codec';
import type { NetClient } from '../net/client';
import { DT, Match } from '../sim/match';
import { emptyInput, type MatchSetup, type SimEvent } from '../sim/types';
import { clamp, hyp } from '../sim/math';
import type { ViewFrame } from '../render/stage';
import type { Device } from '../input/input';
import { glyph } from '../input/input';
import { Hud } from '../ui/hud';
import { TouchPad } from '../ui/touch';
import type { App } from '../main';
import type { Drill } from './training';

export interface MatchCfg { setup: MatchSetup; arena: ArenaDef; devices: Device[]; intro?: { who: string; line: string }[]; net?: NetClient; drill?: Drill; demo?: boolean; onEnd: (m: Match, quit: boolean) => void }
const ANKLE: Record<string, string[]> = { fall: ['BROKEN!', 'SIT DOWN!'], spinout: ['WHERE’D HE GO?', 'TOO SLOW!'], wrongfoot: ['TOO SLOW!', 'WRONG WAY!'], wallsplat: ['OFF THE WALL!'] };
const SPECTACULAR = ['bicycle', 'scorpion', 'volley', 'divehead', 'wall', 'mayhem', 'rabona', 'backheel', 'finesse', 'chip'];

/** Runs one match: fixed-step simulation, interpolated drawing, sound, HUD, cinematics and replays. */
export class Runner {
  app: App; cfg: MatchCfg; m: Match; hud: Hud; touch: TouchPad | null = null; acc = 0; last = 0; paused = false; over = false; prev: { x: number; y: number; z: number; f: number }[] = []; pb = { x: 0, y: 0, z: 0 }; raf = 0; buf: { t: number; f: Float32Array; ev: SimEvent[] }[] = []; replay: null | { a: number; b: number; t: number; dec: Decoder; frames: Runner['buf']; ei: number; label: string; rec?: MediaRecorder } = null; dec = new Decoder(); lastWord = 0; wordSeed = 0; introT = 0; stage: App['stage']; slow = 1; warned = false; lastGoal: SimEvent | null = null; didReplay = false; netFrame: ViewFrame | null = null; ghostT = 0; quake = 0; best: Runner['buf'] | null = null; bestV = 0; fps = 60; endT = 0; stepsT = 0; ended = false; introLine = -1;
  constructor(app: App, cfg: MatchCfg) {
    this.app = app; this.cfg = cfg; this.stage = app.stage; this.m = cfg.net ? cfg.net.match! : new Match(cfg.setup); const st = this.stage; st.opts = { ...app.set.camera, motion: app.set.motion }; st.load(cfg.arena, cfg.setup.teams, app.logo, this.m.rules.outfield); st.dark = 0; st.darkT = 0;
    const he = document.getElementById('hud')!; he.innerHTML = ''; he.classList.toggle('hide', !!cfg.demo); this.hud = new Hud(he, cfg.setup.teams); this.hud.reduce = app.set.motion; app.voice.caption = (t) => { if (app.set.captions && !cfg.demo) this.hud.caption(t); }; app.voice.on = !cfg.demo;
    const te = document.getElementById('touch')!; te.innerHTML = ''; if (!cfg.demo) { const b = document.createElement('button'); b.className = 'pausebtn'; b.textContent = 'II'; b.setAttribute('aria-label', 'Pause'); b.onclick = () => this.pause(); te.append(b); if (cfg.devices.some((d) => d.kind === 'touch')) { const d = document.createElement('div'); te.append(d); d.style.cssText = 'position:absolute;inset:0'; te.prepend(d); this.touch = new TouchPad(d, app.input.touch); } }
    app.input.pressed.clear(); this.snapPrev(); this.introT = cfg.intro ? 1.2 + cfg.intro.length * 2.7 : cfg.demo || cfg.net || cfg.drill ? 0 : 2.6; if (this.introT > 0) this.playIntro(); else if (!cfg.net) this.m.start(); app.sound.play({ warehouse: 'warehouse', gym: 'gym', club: 'club', rooftop: 'rooftop', cage: 'cage', station: 'station', docks: 'docks', garage: 'garage', bunker: 'bunker', casino: 'casino', dome: 'dome' }[cfg.arena.look.theme]); if (cfg.demo) app.sound.play('menu');
    this.last = performance.now(); this.raf = requestAnimationFrame(this.loop);
  }
  get users() { return this.m.users; }
  private playIntro() {
    const st = this.stage, h = this.hud, A = this.cfg.arena, c = this.cfg.intro; h.letterbox(true); h.banner(A.name, A.city, 2.2); const T = this.introT; this.app.sound.crowd(0.8, true, 0); st.arena.crowd.target = 0.8;
    st.shoot(T, (t) => { const u = t / T; if (!c || t < 1.2) { const k = Math.min(1, t / (c ? 1.2 : T)); return { p: new THREE.Vector3(-15 + k * 13, 7.5 - k * 3, 13 - k * 2), l: new THREE.Vector3(-3 + k * 4, 2.2 - k, -4), fov: 46 }; } const i = Math.min(c.length - 1, Math.floor((t - 1.2) / 2.7)), q = (t - 1.2) % 2.7, side = i % 2 ? 0 : 1, p = this.m.players[this.m.idx(side, 1)], s = side ? -1 : 1; void u; return { p: new THREE.Vector3(p.x + s * (3.1 + q * 0.12), 1.75, p.z + 1.5 - q * 0.25), l: new THREE.Vector3(p.x, 1.45, p.z), fov: 34 }; });
  }
  pause(force?: boolean) { if (this.over || this.cfg.demo) return; const on = force ?? !this.paused; if (on === this.paused) return; this.paused = on; this.app.sound.underwater(on); this.touch?.reset(); if (on) this.app.ui.pauseMenu(this); else { this.app.ui.clear(); this.last = performance.now(); } }
  skip() { if (this.replay) this.endReplay(); else if (this.introT > 0) { this.introT = 0.001; } else if (this.m.phase === 'goal' && !this.cfg.net) { this.m.skipGoal(); this.stage.cine = null; this.hud.letterbox(false); this.app.sound.setIntensity(0.3); } }
  destroy() { this.over = true; cancelAnimationFrame(this.raf); this.app.sound.underwater(false); this.app.sound.crowd(0, false, 0); document.getElementById('hud')!.innerHTML = ''; document.getElementById('touch')!.innerHTML = ''; this.cfg.net?.leave(); this.stage.cine = null; }

  private snapPrev() { this.prev = this.m.players.map((p) => ({ x: p.x, y: p.y, z: p.z, f: p.face })); const b = this.m.ball; this.pb = { x: b.x, y: b.y, z: b.z }; }
  private view(k: number): ViewFrame { const m = this.m, b = m.ball, q = this.pb, L = (a: number, c: number) => a + (c - a) * k; const jump = hyp(b.x - q.x, b.z - q.z) > 4; return { ball: { ...b, x: jump ? b.x : L(q.x, b.x), y: jump ? b.y : L(q.y, b.y), z: jump ? b.z : L(q.z, b.z) }, players: m.players.map((p, i) => { const o = this.prev[i], far = hyp(p.x - o.x, p.z - o.z) > 2; return { i, team: p.team, x: far ? p.x : L(o.x, p.x), y: L(o.y, p.y), z: far ? p.z : L(o.z, p.z), vx: p.vx, vz: p.vz, face: o.f + Math.atan2(Math.sin(p.face - o.f), Math.cos(p.face - o.f)) * k, act: p.act, foot: p.foot, touchT: p.touchT, sinceTouch: p.sinceTouch, jockey: p.jockey, close: p.close, sprint: p.sprint, gk: p.gk, charging: p.charging, charge: p.charge, stamina: p.stamina, stun: p.stun, out: p.out }; }) }; }

  loop = (now: number) => {
    if (this.over) return; this.raf = requestAnimationFrame(this.loop); const raw = (now - this.last) / 1000; this.last = now; if (raw <= 0) return; const dt = Math.min(raw, 0.1); this.fps += (1 / Math.max(raw, 0.001) - this.fps) * 0.05; this.tick(dt); if (!document.hidden) this.stage.adapt(Math.min(60, raw * 1000));
  };
  /** One display frame. Split out so tests can step it by hand. */
  tick(dt: number, draw = true) {
    const { app, stage: st, hud } = this, inp = app.input, m = this.m; if (!this.cfg.demo) { const wantPause = inp.pads().some((p) => p.buttons[9]?.pressed), esc = inp.pressed.has(inp.set.keys.pause) || inp.pressed.has('Escape'); if (!this.paused && (esc || (wantPause && !this.warnPad))) { inp.pressed.clear(); this.warnPad = wantPause; this.pause(true); } this.warnPad = wantPause; }
    if (this.paused) { if (draw) st.render(0); return; }
    app.voice.update(dt); if (this.replay) { this.tickReplay(dt); if (draw) st.render(dt); return; }
    if (!this.cfg.demo && (this.introT > 0 || m.phase === 'goal')) { const any = [...inp.pressed].some((k) => k !== inp.set.keys.pause) || inp.pads().some((p) => p.buttons[0]?.pressed && !this.padSkip); this.padSkip = inp.pads().some((p) => p.buttons[0]?.pressed); if (any && (this.introT > 0 || m.phaseT > 0.7)) this.skip(); } inp.pressed.clear();
    if (this.introT > 0) { this.introT -= dt; const c = this.cfg.intro; if (c) { const i = Math.floor((1.2 + c.length * 2.7 - this.introT - 1.2) / 2.7); if (i >= 0 && i < c.length && i !== this.introLine) { this.introLine = i; this.app.ui.dialog(c[i].who, c[i].line); } } if (this.introT <= 0) { this.app.ui.dialog(); st.cine = null; hud.letterbox(false); hud.$.ban.classList.add('hide'); m.start(); app.voice.call('kickoff', 1); } }
    if (st.hitstop > 0 && !this.cfg.net && !app.set.motion) { st.hitstop -= dt; if (draw) st.render(0); return; }
    this.acc += dt * this.slow; let n = 0; const all: SimEvent[] = [];
    while (this.acc >= DT && n++ < 6) { this.acc -= DT; this.snapPrev(); const ins = this.users.map((u, i) => (this.cfg.devices[i] ? inp.read(this.cfg.devices[i], i, m.players[u.ctrl]?.face ?? 0, m.attacking(u), DT) : emptyInput())); if (this.cfg.demo) ins.length = 0; if (this.cfg.net) this.cfg.net.step(ins[0]); else { this.cfg.drill?.before(m, DT); m.step(ins); this.cfg.drill?.after(m, DT, ins[0]); } const ev = this.cfg.net ? this.cfg.net.takeEvents() : m.events; if (ev.length) { all.push(...ev); } if (!this.cfg.net) { this.buf.push({ t: m.time, f: encode(m, this.buf.length > 480 ? this.buf.shift()!.f : undefined), ev: ev.length ? ev.slice() : [] }); } if (ev.length) this.events(ev); if (this.over) return; }
    if (n >= 6) this.acc = 0; const f = this.cfg.net ? this.cfg.net.view(this.acc / DT) : this.view(this.acc / DT); if (all.length) st.onEvents(all, f);
    this.effects(f, dt); const ctl = this.cfg.demo ? [] : this.users.map((u, i) => ({ i: u.ctrl, user: i })), lv = [0, 1].map((t) => (m.rules.abilities ? m.hypeLevel(t) : 0)); st.update(f, dt, { controlled: ctl, attack: m.possTeam, levels: lv }); const E = st.arena.crowd.energy; app.sound.crowd(this.cfg.demo ? 0.25 : E, true, dt); app.sound.setIntensity(clamp(Math.max(lv[0], lv[1]) * 0.28 + (m.overtime ? 0.4 : 0) + E * 0.3, 0, 1));
    if (!this.cfg.demo) { const u0 = this.users[0]; hud.update(m, f, st, u0 && this.users.length === 1 ? { i: u0.ctrl, team: u0.team } : null, dt, this.cfg.drill?.clock?.()); this.cfg.drill?.draw(st, hud); if (this.touch && u0) this.touch.label(m.attacking(u0), m.rules.abilities && m.hypeLevel(u0.team) >= 3 && m.phase === 'play', m.ball.held === u0.ctrl); }
    if (draw) st.render(dt); if (m.phase === 'end') { this.endT += dt; if (this.endT > (this.cfg.demo ? 1 : 3.6) && !this.ended) { this.ended = true; this.cfg.onEnd(m, false); } }
  }
  warnPad = false; padSkip = false;

  /** Continuous effects: footfalls, Mayhem staging, late-game tension. */
  private effects(f: ViewFrame, dt: number) {
    const m = this.m, st = this.stage, s = this.app.sound, mh = m.mayhem; const u = this.users[0];
    this.stepsT -= dt; if (this.stepsT <= 0 && u && m.phase === 'play') { const p = f.players[u.ctrl], v = hyp(p.vx, p.vz); if (v > 1.5) { this.stepsT = 0.62 / (0.8 + 0.27 * Math.pow(v, 0.8)); s.footstep(v / 9); const a = st.anims[u.ctrl]; if (Math.abs(a?.roll ?? 0) > 0.26 && Math.random() < 0.6) s.squeak(); } else this.stepsT = 0.1; }
    if (m.phase === 'play' && !m.rules.target && !m.overtime && m.half === m.rules.halves && m.rules.halfLength - m.clock < 20 && !this.warned && !this.cfg.demo) { this.warned = true; this.app.voice.call('close', 1); st.arena.crowd.target = 0.9; }
    this.quake = Math.max(0, this.quake - dt * 0.4); const q = st.arena.floorMat.uniforms.uQuake.value as THREE.Vector4; if (this.quake > 0) { q.z += dt * 34; q.w = Math.min(1, this.quake * 2.5); } else q.w = 0;
    if (mh) { const def = mayhemDef(mh.def); st.dark = mh.stage === 'intro' ? 0.45 : def.dark ? 0.93 : 0.12; const tint = st.teams[mh.team].colors.primary; if (def.dark) st.chars.forEach((c) => { c.u.uGlowA.value = 1; }); this.ghostT -= dt; if (this.ghostT <= 0 && mh.stage !== 'intro') { this.ghostT = def.ghosts ? 0.09 : 0.2; if (def.ghosts || def.finish !== 'curve') st.ghost(mh.hitters[def.ghosts ? 0 : def.legs[mh.leg]?.who ?? 2], tint); }
      const atk = m.users.findIndex((x) => x.team === mh.team), dfn = m.users.findIndex((x) => x.team !== mh.team), b = f.ball; if (atk >= 0 && mh.stage === 'legs') this.hud.rings(st, b.x, b.y, b.z, mh.pressed ? -1 : mh.prompt, mh.leg === 0 && !mh.pressed ? `HIT ${glyph('shoot', this.app.input)} ON THE RING` : ''); else if (dfn >= 0 && atk < 0 && mh.stage === 'shot' && !mh.pressed) this.hud.rings(st, m.goalX(mh.team), 1.2, 0, Math.max(0, mh.eta - mh.shotT), ''); else if (dfn >= 0 && atk < 0 && mh.stage === 'legs') { this.hud.rings(st, 0, 0, 0, -1, ''); const p = this.hud.$.prompt; p.classList.remove('hide'); p.textContent = `COUNTER: ${glyph('shoot', this.app.input)} AS IT REACHES THE GOAL`; } else this.hud.rings(st, 0, 0, 0, -1, '');
    } else if (st.dark > 0) { st.dark = 0; this.hud.rings(st, 0, 0, 0, -1, ''); this.hud.lines(false); }
  }
  private word(p: SimEvent, list: string[], col?: string, size = 1.15) { if (this.m.time - this.lastWord < 1.1) return; this.lastWord = this.m.time; this.stage.fx.word(list[this.wordSeed++ % list.length], p.x ?? 0, (p.y ?? 1.6) + 1, p.z ?? 0, col, size); }

  private events(ev: SimEvent[]) {
    const { app, hud, m, stage: st } = this, s = app.sound, v = app.voice, demo = this.cfg.demo; if (demo) return; const mine = (t?: number) => m.users.some((u) => u.team === t), pl = (i?: number) => (i !== undefined && i >= 0 ? m.players[i] : null), rum = (p: number | undefined, a: number, b: number, ms: number) => { const u = m.users.findIndex((q) => q.ctrl === p); if (u >= 0) app.input.rumble(this.cfg.devices[u], a, b, ms); };
    for (const e of ev) switch (e.type) {
      case 'touch': s.kick(e.v ?? 3, 'touch'); break;
      case 'kick': { const shot = e.s?.startsWith('shot') || e.s === 'mayhem'; s.kick(e.v ?? 10, shot ? 'shot' : 'pass'); if (shot) { rum(e.p, 0.7, 0.4, 130); if (e.n) this.word(e, ['PERFECT!'], '#8dff3a', 0.9); if (e.v! > 27 && m.players[e.p!].team !== undefined) s.gasp(); } else rum(e.p, 0.12, 0.2, 50); break; }
      case 'wall': s.wall(e.v ?? 8); break; case 'post': s.post(e.v ?? 10); s.gasp(); v.call('post', 1); this.word(e, ['CLANG!'], '#ffffff', 1); break; case 'net': s.net(e.v ?? 10); break; case 'bounce': if (e.v! > 3) s.kick(e.v! * 0.6, 'touch'); break;
      case 'lunge': s.squeak(); break; case 'slide': s.slide(); break; case 'tackle': s.tackle(e.s !== 'poke'); rum(e.p, 0.5, 0.3, 90); rum(e.q, 0.7, 0.3, 120); if (e.s === 'stand') v.call('tackle', 0, 0.12); break;
      case 'save': s.glove(e.v ?? 15); if (e.n) { s.cheer(0.5); v.call('bigsave', 1, 0.75); this.word(e, ['DENIED!', 'NOPE!', 'NOT TODAY!'], '#17cfe0'); } else v.call('save', 0, 0.35); break; case 'parry': case 'block': s.glove(12); break; case 'keepergrab': s.glove(8); break;
      case 'trickstart': s.trick(trickById(e.s!)?.tier ?? 0); break;
      case 'trick': { const d = trickById(e.s!), t = pl(e.p)!; if (mine(t.team)) hud.combo(d.name, e.v ?? 0, m.hype[t.team].mult); if (e.n && d.tier === 2 && !this.cfg.net) { s.cheer(0.35); } break; }
      case 'ankle': { s.gasp(); s.cheer(0.4); v.call('ankle', 1, 0.6); this.word(e, ANKLE[e.s!] ?? ['TOO SLOW!'], e.s === 'fall' ? '#ff2f92' : '#ffee00', e.s === 'fall' ? 1.4 : 1.1); if (mine(pl(e.p)?.team)) hud.combo('ANKLE BREAKER', HYPE.points.ankle, m.hype[pl(e.p)!.team].mult); if (this.app.set.cinematics && e.s === 'fall' && !this.cfg.net && m.users.length === 1 && m.phase === 'play') this.slowmo(0.35, 0.55); break; }
      case 'nutmeg': s.gasp(); v.call('nutmeg', 1, 0.8); this.word(e, ['NUTMEG!'], '#ff2f92', 1.4); break;
      case 'wallpass': if (mine(pl(e.p)?.team)) { hud.combo('WALL PASS', HYPE.points.wallpass, m.hype[pl(e.p)!.team].mult); v.call('wallpass', 0, 0.12); } break;
      case 'intercept': if (mine(pl(e.p)?.team)) hud.combo('INTERCEPTION', HYPE.points.intercept, m.hype[pl(e.p)!.team].mult); break;
      case 'level': s.hype(e.v!); if (mine(e.team)) { hud.banner(HYPE.names[e.v!], e.v === 3 ? `${glyph('mayhem', app.input)} WHEN YOU WANT IT` : '', 1.1, e.v === 3 ? 'var(--pink)' : undefined); } v.call(['', 'heated', 'onfire', 'ready'][e.v!], 1, e.v === 3 ? 1 : 0.5); break;
      case 'mayhem': { const d = mayhemDef(e.s!); s.mayhem(); s.crowd(1, true, 0); hud.banner(d.name, d.tag, 0.95, 'var(--pink)'); hud.lines(true); hud.flash(0.5); v.call('mayhem', 2); this.mayhemCam(e.team as 0 | 1, d.cam); if (d.quake) this.quake = 0; break; }
      case 'grade': s.tick(e.n!); this.word(e, [['MISSED', 'GOOD', 'PERFECT!'][e.n!]], ['#a8a2b8', '#ffee00', '#8dff3a'][e.n!], 0.8); this.lastWord = 0; break;
      case 'mayhemshot': s.boom(); s.kick(40, 'shot'); hud.flash(0.9); rum(e.p, 1, 1, 350); if (e.s === 'earthquake') { this.quake = 1.4; (st.arena.floorMat.uniforms.uQuake.value as THREE.Vector4).set(e.x!, e.z!, 0.5, 1); st.shake = 1.1; } if (e.s === 'blackout') st.dark = 0.9; break;
      case 'counter': s.boom(); s.cheer(1); hud.banner('COUNTERED!', pl(e.p)!.a.nick.toUpperCase(), 1.3, 'var(--cy)'); v.call('counter', 2); break; case 'counterpress': s.tick(e.n ? 2 : 0); break;
      case 'mayhemend': st.cine = null; hud.lines(false); hud.letterbox(false); break;
      case 'goal': this.onGoal(e); break;
      case 'nogoal': hud.banner('NO GOAL', e.s, 1.5, 'var(--pink)'); s.gasp(); break;
      case 'possession': if (Math.random() < 0.15) s.squeak(); break;
      case 'whistle': s.whistle(e.v ?? 1); break;
      case 'phase': if (e.s === 'half') { hud.banner('HALFTIME', m.score.join(' - '), 2.4); v.call('half', 2); } if (e.s === 'kickoff') { st.cine = null; hud.letterbox(false); hud.lines(false); this.didReplay = false; } if (e.s === 'end') { const w = m.winner; s.horn(); s.cheer(1); hud.banner(w < 0 ? 'DRAW' : mine(w) ? 'YOU WIN' : m.users.length ? 'YOU LOSE' : 'FULL TIME', m.score.join(' - '), 3.5, w >= 0 && !mine(w) && m.users.length ? 'var(--pink)' : undefined); v.call('win', 2); if (w >= 0) st.party(w); const p = m.players.filter((q) => q.team === Math.max(0, w))[1]; if (p) st.shoot(9, (t) => ({ p: new THREE.Vector3(p.x + Math.cos(0.9 + t * 0.16) * 6.4, 2 + t * 0.15, p.z + Math.sin(0.9 + t * 0.16) * 6.4), l: new THREE.Vector3(p.x, 1.1, p.z), fov: 40 })); } break;
      case 'overtime': hud.banner('GOLDEN GOAL', 'NEXT ONE WINS', 2); v.call('overtime', 2); break;
      case 'eliminated': { const p = pl(e.p)!; hud.caption(`${p.a.nick} is OUT!`); break; }
      case 'denied': if (mine(e.team)) s.ui('no'); break;
    }
    this.cfg.drill?.events?.(ev);
  }
  private slowmo(k: number, d: number) { this.slow = k; setTimeout(() => { this.slow = 1; }, d * 1000); }
  private mayhemCam(team: 0 | 1, kind: 'low' | 'side' | 'high') { if (this.app.set.motion || !this.app.set.cinematics) return; this.hud.letterbox(true); const m = this.m, d = m.dir(team), L = new THREE.Vector3(m.ball.x, 1, m.ball.z), P = new THREE.Vector3(m.ball.x - d * 8, 3, m.ball.z + 3); this.stage.shoot(9, (t) => { const b = this.stage.ballM.position, k = 0.09; const want = t < 0.75 ? new THREE.Vector3(b.x + d * 2.6, 1.0, b.z + 2.8) : kind === 'low' ? new THREE.Vector3(clamp(b.x - d * 9, -16, 16), 2.3, b.z * 0.35 + 1.2) : kind === 'side' ? new THREE.Vector3(b.x - d * 5, 4.4, 9.2) : new THREE.Vector3(clamp(b.x - d * 9.5, -15, 15), 8.2, 2); if (t < 0.05) P.copy(want); P.lerp(want, k); L.lerp(t < 0.75 ? new THREE.Vector3(b.x, 1.25, b.z) : new THREE.Vector3(b.x * 0.55 + m.goalX(team) * 0.45, 1.1 + b.y * 0.25, b.z * 0.6), 0.14); return { p: P.clone(), l: L.clone(), fov: t < 0.75 ? 42 : 50 }; }); }
  private onGoal(e: SimEvent) {
    const { app, hud, m, stage: st } = this, s = app.sound, p = e.p !== undefined && e.p >= 0 ? m.players[e.p] : null, A = e.q !== undefined && e.q >= 0 ? m.players[e.q] : null, us = m.users.some((u) => u.team === e.team); this.lastGoal = e; s.horn(); s.cheer(1); hud.flash(0.8); hud.lines(true); setTimeout(() => hud.lines(false), 500); const c = st.teams[e.team!].colors.primary; const dark = c === '#0d0d10' || c === '#1d1d22' || c === '#1c1c3a'; hud.banner(e.s === 'own' ? 'OWN GOAL' : e.s === 'mayhem' ? 'MAYHEM x' + m.rules.mayhemValue : us || !m.users.length ? 'GOAL!' : 'GOAL', p ? `${p.a.nick.toUpperCase()}${A ? '  -  ASSIST ' + A.a.nick.toUpperCase() : ''}` : '', 1.9, dark ? undefined : c); app.voice.call(e.s === 'own' ? 'own' : e.s === 'mayhem' ? 'mayhemgoal' : e.s === 'bicycle' || e.s === 'scorpion' ? 'bicyclegoal' : e.s === 'wall' ? 'wallgoal' : (e.n ?? 0) > 13 ? 'longgoal' : (e.n ?? 9) < 4 && Math.random() < 0.6 ? 'tapin' : 'goal', 3);
    m.users.forEach((_, i) => app.input.rumble(this.cfg.devices[i], 0.9, 0.9, 420));
    if (p && !app.set.motion && app.set.cinematics && e.s !== 'own') setTimeout(() => { if (this.over || m.phase !== 'goal' || this.replay) return; st.shoot(4, (t) => { const q = st.chars[p.i].group.position, a = 1.1 * m.dir(p.team) + t * 0.22; return { p: new THREE.Vector3(q.x + Math.sin(a) * 4.6, 1.5, q.z + Math.cos(a) * 4.6), l: new THREE.Vector3(q.x, 1.12, q.z), fov: 38 }; }); hud.letterbox(true); }, 650);
    const val = (e.s === 'mayhem' ? 5 : 0) + (SPECTACULAR.includes(e.s ?? '') ? 3 : 0) + ((e.n ?? 0) > 12 ? 2 : 0) + m.hype[e.team!].bestCombo / 2500; if (!this.cfg.net) { const cut = this.buf.slice(-260).map((q) => ({ t: q.t, f: q.f.slice(), ev: q.ev })); if (val >= this.bestV) { this.best = cut; this.bestV = val; } if (app.set.replays && !this.cfg.drill && (val >= 2 || m.score[0] + m.score[1] <= 2)) setTimeout(() => { if (!this.over && m.phase === 'goal' && !this.didReplay) { this.didReplay = true; this.startReplay(cut, `${p?.a.nick.toUpperCase() ?? ''}  ${(e.n ?? 0).toFixed(0)}M ${(e.s ?? '').toUpperCase()}`); } }, 2150); }
  }

  // ------------------------------------------------------------------ replay
  startReplay(frames: Runner['buf'], label: string, record = false) {
    if (frames.length < 40) return; const h = this.hud; this.replay = { a: 0, b: frames.length - 1, t: 0, dec: new Decoder(), frames, ei: 0, label }; h.letterbox(true); h.$.ban.classList.add('hide'); this.stage.cine = null; const old = document.getElementById('rpl'); old?.remove(); const d = document.createElement('div'); d.id = 'rpl'; d.innerHTML = `<div style="position:absolute;left:calc(20px + var(--sl));top:11%;font:400 2em Bangers;color:var(--yel);-webkit-text-stroke:.16em var(--ink);paint-order:stroke fill">REPLAY <span style="color:var(--paper);font-size:.7em">${label}</span></div><button class="skip btn sm">SKIP</button>`; h.el.append(d); (d.querySelector('button') as HTMLElement).onclick = () => this.endReplay(); d.style.pointerEvents = 'auto';
    if (record) { try { const s = this.stage.r.domElement.captureStream(30), mt = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((q) => MediaRecorder.isTypeSupported(q)); const r = new MediaRecorder(s, { mimeType: mt, videoBitsPerSecond: 8e6 }), ch: Blob[] = []; r.ondataavailable = (e) => ch.push(e.data); r.onstop = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(ch, { type: mt })); a.download = 'off-the-wall-highlight.' + (mt?.includes('mp4') ? 'mp4' : 'webm'); a.click(); this.app.ui.toast('HIGHLIGHT SAVED'); }; r.start(); this.replay.rec = r; } catch { this.app.ui.toast('CLIPS NOT SUPPORTED IN THIS BROWSER'); } }
  }
  private tickReplay(dt: number) {
    const R = this.replay!, st = this.stage, inp = this.app.input; if (inp.pressed.size || inp.pads().some((p) => p.buttons[0]?.pressed && !this.padSkip)) { inp.pressed.clear(); this.endReplay(); return; } this.padSkip = inp.pads().some((p) => p.buttons[0]?.pressed); const n = R.b; const goalAt = R.frames.findIndex((q) => q.ev.some((e) => e.type === 'goal')), g = goalAt < 0 ? n : goalAt, near = Math.abs(R.t - g + 24) < 34; const rate = near ? 0.28 : 0.72; R.t += dt * 60 * rate; if (R.t >= n) { this.endReplay(); return; } const i = Math.floor(R.t), f = R.dec.decode(R.frames[i].f, R.frames[Math.min(n, i + 1)].f, R.t - i); while (R.ei <= i) { const ev = R.frames[R.ei++].ev.filter((e) => ['kick', 'wall', 'net', 'post', 'mayhemshot', 'save', 'tackle'].includes(e.type)); if (ev.length) { st.onEvents(ev, f); for (const e of ev) { if (e.type === 'kick') this.app.sound.kick((e.v ?? 10) * 0.8, 'shot'); if (e.type === 'wall') this.app.sound.wall(e.v ?? 8); if (e.type === 'net') this.app.sound.net(e.v ?? 8); } } } st.hitstop = 0;
    const sgn = Math.sign(this.lastGoal?.x ?? 1) || 1, b = f.ball, half = R.t < g * 0.55; const c = st.cam; const p = half ? new THREE.Vector3(b.x - sgn * 5.5, 1.7, clamp(b.z + 4.5, -9, 9.6)) : new THREE.Vector3(sgn * (COURT.halfL + 0.9) - sgn * 1.2, 1.15, b.z > 0 ? -3.6 : 3.6); st.shake = 0; const prev = st.opts; st.cine = { t: 0, dur: 1, f: () => { const cur = new THREE.Vector3(); if (half) cur.copy(c.position).lerp(p, R.t < 2 ? 1 : 0.06); else cur.copy(p); return { p: cur, l: new THREE.Vector3(b.x, b.y * 0.7 + 0.4, b.z), fov: half ? 44 : 58 }; } }; st.update(f, dt * rate, { controlled: [], attack: -1, levels: [0, 0] }); st.opts = prev; this.app.sound.crowd(0.6, true, dt);
  }
  endReplay() { const R = this.replay; if (!R) return; if (R.rec && R.rec.state !== 'inactive') R.rec.stop(); this.replay = null; document.getElementById('rpl')?.remove(); this.stage.cine = null; this.hud.letterbox(false); this.app.input.pressed.clear(); this.last = performance.now(); if (this.m.phase === 'goal') this.m.skipGoal(); this.stage.anims.forEach((a) => { a.init = false; a.lastAct = null; }); }
}
