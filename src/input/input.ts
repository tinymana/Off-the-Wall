import { emptyInput, type UserInput } from '../sim/types';
import { angDiff, heading, hyp } from '../sim/math';

export type Action = 'up' | 'down' | 'left' | 'right' | 'pass' | 'shoot' | 'lob' | 'through' | 'sprint' | 'close' | 'run' | 'mod' | 'mayhem' | 'sig' | 'tUp' | 'tDown' | 'tLeft' | 'tRight' | 'pause';
export const ACTION_LABEL: Record<Action, string> = { up: 'Move up', down: 'Move down', left: 'Move left', right: 'Move right', pass: 'Pass / Contain', shoot: 'Shoot / Tackle', lob: 'Lob / Slide', through: 'Through ball / Keeper rush', sprint: 'Sprint', close: 'Close control / Jockey', run: 'Call run / Switch', mod: 'Trick modifier / Team press', mayhem: 'Mayhem', sig: 'Signature trick', tUp: 'Trick up', tDown: 'Trick down', tLeft: 'Trick left', tRight: 'Trick right', pause: 'Pause' };
export const DEFAULT_KEYS: Record<Action, string> = { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', pass: 'KeyJ', shoot: 'KeyK', lob: 'KeyL', through: 'KeyI', sprint: 'ShiftLeft', close: 'Space', run: 'KeyQ', mod: 'KeyE', mayhem: 'KeyF', sig: 'KeyR', tUp: 'ArrowUp', tDown: 'ArrowDown', tLeft: 'ArrowLeft', tRight: 'ArrowRight', pause: 'Escape' };
export type Device = { kind: 'keys' } | { kind: 'touch' } | { kind: 'pad'; index: number };

/** Turns right-stick movement into gesture strings relative to where the player faces. */
export class Gesture {
  seq: string[] = []; last = ''; idle = 0; face = 0; centered = true; side = 1; out = ''; hold = 0; locked = false; // after a full circle, wait for the stick to come home
  feed(x: number, z: number, face: number, dt: number): { g: string; side: number } | null {
    const m = hyp(x, z); this.hold = m > 0.55 ? this.hold + dt : 0;
    if (this.locked) { if (m < 0.35) { this.locked = false; this.centered = true; } return null; }
    if (m > 0.55) {
      if (!this.seq.length) { this.face = face; this.side = 1; } const a = angDiff(this.face, heading(x, z)), q = Math.abs(a) < 0.72 ? 'F' : Math.abs(a) > 2.42 ? 'B' : a < 0 ? 'R' : 'L';
      if (q !== this.last || this.centered) { this.seq.push(q); this.last = q; } this.centered = false; this.idle = 0; if (new Set(this.seq).size >= 4 || this.seq.length >= 5) { this.locked = true; return this.fire(); } return null;
    }
    if (m < 0.35) { this.centered = true; if (this.seq.length) { this.idle += dt; if (this.idle > 0.085) return this.fire(); } } return null;
  }
  private fire() {
    const s = this.seq; this.seq = []; this.last = ''; this.idle = 0; if (!s.length) return null; if (new Set(s).size >= 4) { return { g: 'C', side: s[0] === 'L' || s[1] === 'L' ? -1 : 1 }; }
    const first = s.find((c) => c === 'L' || c === 'R'), side = first === 'L' ? -1 : 1; let t = s.map((c) => (c === 'F' || c === 'B' ? c : c === first ? 'S' : 'O')); if (t.join('') === 'SFO' || t.join('') === 'SBO') t = ['S', 'O']; let g = t.join(''); if (g.length > 3) g = g.slice(0, 3); if (g === 'SF' || g === 'SB' || g === 'SFS') g = 'S'; if (g === 'BSB') g = 'BS'; if (g === 'FSF' || g === 'FSO') g = 'FS'; if (g === 'BSO') g = 'BS'; return { g, side };
  }
}

export interface InputSettings { deadzone: number; sensitivity: number; vibration: boolean; keys: Record<Action, string> }
export interface TouchState { mx: number; mz: number; sprint: boolean; close: boolean; pass: boolean; shoot: boolean; lob: boolean; through: boolean; run: boolean; mod: boolean; mayhem: boolean; tx: number; tz: number; auto: boolean; pause: boolean }
export const touchState = (): TouchState => ({ mx: 0, mz: 0, sprint: false, close: false, pass: false, shoot: false, lob: false, through: false, run: false, mod: false, mayhem: false, tx: 0, tz: 0, auto: false, pause: false });

export class Input {
  down = new Set<string>(); pressed = new Set<string>(); touch = touchState(); set: InputSettings; gest: Gesture[] = [0, 1, 2, 3].map(() => new Gesture()); lastKind: 'keys' | 'pad' | 'touch' = 'ontouchstart' in window ? 'touch' : 'keys'; padKind: 'xbox' | 'ps' = 'xbox'; onAny: (() => void) | null = null; capture: ((code: string) => void) | null = null; prevPad: boolean[][] = [];
  constructor(s: InputSettings) {
    this.set = s; addEventListener('keydown', (e) => { if (this.capture) { e.preventDefault(); const c = this.capture; this.capture = null; c(e.code); return; } if ((e.target as HTMLElement)?.tagName === 'INPUT') return; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault(); if (!e.repeat) { this.down.add(e.code); this.pressed.add(e.code); this.lastKind = 'keys'; this.onAny?.(); } });
    addEventListener('keyup', (e) => this.down.delete(e.code)); addEventListener('blur', () => { this.down.clear(); }); addEventListener('touchstart', () => { this.lastKind = 'touch'; this.pressed.add('Touch'); }, { passive: true }); addEventListener('mousedown', () => this.pressed.add('Touch'));
  }
  pads() { return [...(navigator.getGamepads?.() ?? [])].filter((p): p is Gamepad => !!p && p.connected); }
  private ax(v: number) { const d = this.set.deadzone, a = Math.abs(v); return a < d ? 0 : Math.sign(v) * Math.min(1, ((a - d) / (1 - d)) * this.set.sensitivity); }
  /** Sample one player's controls. `face` is their athlete's heading, for gestures. */
  read(dev: Device, slot: number, face: number, attacking: boolean, dt: number): UserInput {
    const o = emptyInput(), k = this.set.keys, d = (a: Action) => this.down.has(k[a]); let gx = 0, gz = 0;
    if (dev.kind === 'keys') { o.mx = (d('right') ? 1 : 0) - (d('left') ? 1 : 0); o.mz = (d('down') ? 1 : 0) - (d('up') ? 1 : 0); const l = hyp(o.mx, o.mz); if (l > 1) { o.mx /= l; o.mz /= l; } o.pass = d('pass'); o.shoot = d('shoot'); o.lob = d('lob'); o.through = d('through'); o.sprint = d('sprint'); o.close = d('close'); o.run = d('run'); o.mod = d('mod'); o.mayhem = d('mayhem'); o.sig = d('sig'); gx = (d('tRight') ? 1 : 0) - (d('tLeft') ? 1 : 0); gz = (d('tDown') ? 1 : 0) - (d('tUp') ? 1 : 0); }
    else if (dev.kind === 'pad') { const p = this.pads().find((q) => q.index === dev.index); if (!p) return o; const b = (i: number) => !!p.buttons[i]?.pressed || (p.buttons[i]?.value ?? 0) > 0.35; this.padKind = /054c|playstation|dualshock|dualsense|wireless controller/i.test(p.id) ? 'ps' : 'xbox'; o.mx = this.ax(p.axes[0] ?? 0); o.mz = this.ax(p.axes[1] ?? 0); if (b(12)) o.mz = -1; if (b(13)) o.mz = 1; if (b(14)) o.mx = -1; if (b(15)) o.mx = 1; o.pass = b(0); o.shoot = b(1); o.lob = b(2); o.through = b(3); const both = b(4) && b(5); o.mayhem = both; o.run = b(4) && !both; o.mod = b(5) && !both; o.close = b(6); o.sprint = b(7); o.sig = b(11); gx = this.ax(p.axes[2] ?? 0); gz = this.ax(p.axes[3] ?? 0); if (hyp(o.mx, o.mz) > 0.2 || o.pass || o.shoot) this.lastKind = 'pad'; }
    else { const t = this.touch; Object.assign(o, { mx: t.mx, mz: t.mz, sprint: t.sprint, close: t.close, pass: t.pass, shoot: t.shoot, lob: t.lob, through: t.through, run: t.run, mod: t.mod, mayhem: t.mayhem }); gx = t.tx; gz = t.tz; if (t.auto) { o.trick = 'auto'; o.tside = Math.random() < 0.5 ? 1 : -1; t.auto = false; } }
    if (attacking) { const g = this.gest[slot].feed(gx, gz, face, dt); if (g) { o.trick = g.g; o.tside = g.side; } } else { o.swx = gx; o.swz = gz; this.gest[slot].seq = []; } return o;
  }
  rumble(slot: Device | undefined, strong: number, weak: number, ms: number) { if (!this.set.vibration || !slot) return; if (slot.kind === 'pad') { const p = this.pads().find((q) => q.index === slot.index) as (Gamepad & { vibrationActuator?: { playEffect: (t: string, o: object) => Promise<unknown> } }) | undefined; p?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak })?.catch?.(() => 0); } else if (slot.kind === 'touch') navigator.vibrate?.(Math.min(60, ms * strong)); }
  /** Menu navigation from any device: returns one-shot commands. */
  menu(): string[] { const out: string[] = [], P = this.pressed; for (const [c, a] of [['ArrowUp', 'up'], ['ArrowDown', 'down'], ['ArrowLeft', 'left'], ['ArrowRight', 'right'], ['KeyW', 'up'], ['KeyS', 'down'], ['KeyA', 'left'], ['KeyD', 'right'], ['Enter', 'ok'], ['Space', 'ok'], ['Escape', 'back'], ['Backspace', 'back']]) if (P.has(c)) out.push(a); P.clear();
    this.pads().forEach((p, i) => { const s = [p.buttons[12]?.pressed || p.axes[1] < -0.6, p.buttons[13]?.pressed || p.axes[1] > 0.6, p.buttons[14]?.pressed || p.axes[0] < -0.6, p.buttons[15]?.pressed || p.axes[0] > 0.6, p.buttons[0]?.pressed, p.buttons[1]?.pressed, p.buttons[9]?.pressed, p.buttons[4]?.pressed, p.buttons[5]?.pressed].map(Boolean), q = (this.prevPad[i] ??= []); ['up', 'down', 'left', 'right', 'ok', 'back', 'start', 'prev', 'next'].forEach((a, j) => { if (s[j] && !q[j]) { out.push(a); this.lastKind = 'pad'; this.onAny?.(); } }); this.prevPad[i] = s; }); return out; }
}
export const keyName = (c: string) => c.replace(/^Key|^Digit/, '').replace('Arrow', '').replace('ShiftLeft', 'L Shift').replace('Escape', 'Esc');
/** Button prompts that match what the player is holding. */
export function glyph(a: 'pass' | 'shoot' | 'lob' | 'through' | 'sprint' | 'close' | 'run' | 'mod' | 'mayhem' | 'sig' | 'trick', inp: Input) {
  if (inp.lastKind === 'pad') { const x = inp.padKind === 'ps'; return ({ pass: x ? '✕' : 'A', shoot: x ? '○' : 'B', lob: x ? '□' : 'X', through: x ? '△' : 'Y', sprint: x ? 'R2' : 'RT', close: x ? 'L2' : 'LT', run: x ? 'L1' : 'LB', mod: x ? 'R1' : 'RB', mayhem: x ? 'L1+R1' : 'LB+RB', sig: 'R3', trick: 'RS' } as const)[a]; }
  if (inp.lastKind === 'touch') return ({ pass: 'PASS', shoot: 'SHOOT', lob: 'LOB', through: 'THRU', sprint: 'push stick out', close: 'nudge stick', run: 'RUN', mod: 'hold TRICK', mayhem: 'MAYHEM', sig: 'TRICK', trick: 'swipe TRICK' } as const)[a]; if (a === 'trick') return 'Arrows'; return keyName(inp.set.keys[a]);
}
