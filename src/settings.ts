import type { CamMode } from './render/stage';
import { DEFAULT_KEYS, type InputSettings } from './input/input';
import type { Volumes } from './audio/audio';
export interface Settings {
  quality: number; camera: { mode: CamMode; distance: number; height: number; shake: number }; motion: boolean; captions: boolean; replays: boolean; cinematics: boolean;
  vol: Volumes; input: InputSettings; passAssist: number; shotAssist: number; autoSwitch: boolean; difficulty: number; half: number; colorblind: boolean; textScale: number; serverUrl: string;
}
const phone = typeof matchMedia !== 'undefined' && matchMedia('(pointer:coarse)').matches;
export const defaults = (): Settings => ({ quality: phone ? 1 : 2, camera: { mode: 'broadcast', distance: phone ? 0.92 : 1, height: 1, shake: 1 }, motion: typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion:reduce)').matches, captions: true, replays: true, cinematics: true, vol: { master: 0.9, music: 0.6, sfx: 0.9, crowd: 0.7, voice: 0.9 }, input: { deadzone: 0.16, sensitivity: 1.1, vibration: true, keys: { ...DEFAULT_KEYS } }, passAssist: 0.8, shotAssist: 0.7, autoSwitch: true, difficulty: 1, half: 180, colorblind: false, textScale: 1, serverUrl: '' });
export function loadSettings(): Settings { const d = defaults(); try { const s = JSON.parse(localStorage.getItem('otw-settings') ?? '{}'); return { ...d, ...s, camera: { ...d.camera, ...s.camera }, vol: { ...d.vol, ...s.vol }, input: { ...d.input, ...s.input, keys: { ...d.input.keys, ...s.input?.keys } } }; } catch { return d; } }
export function saveSettings(s: Settings) { try { localStorage.setItem('otw-settings', JSON.stringify(s)); } catch { /* private mode */ } }
