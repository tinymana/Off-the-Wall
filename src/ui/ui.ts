import type { App } from '../main';
import type { Runner } from '../game/runner';
export class UI { app: App; el = document.getElementById('ui')!; constructor(a: App) { this.app = a; }
  clear() { this.el.innerHTML = ''; } title() { this.clear(); } pauseMenu(_r: Runner) { /**/ } dialog(_w?: string, _l?: string) { /**/ } toast(_t: string) { /**/ } }
