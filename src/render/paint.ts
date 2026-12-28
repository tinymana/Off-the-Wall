// Canvas-painted textures: comic faces, shirt prints, graffiti, court markings.
import * as THREE from 'three';
import type { Look } from '../career/roster';
import { Rng, clamp } from '../sim/math';

export function canvas(w: number, h: number) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!] as const; }
export function tex(c: HTMLCanvasElement, o: { repeat?: boolean; aniso?: number; mip?: boolean } = {}) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = o.aniso ?? 4; if (o.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; if (o.mip === false) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; } return t; }
const mixc = (a: string, b: string, k: number) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString();
const INK = '#14101a';

/** Four expressions in a 2x2 atlas. Face space: x +-0.1 m, y 1.575..1.835 m. */
export function drawFace(l: Look, skin: string) {
  const S = 256, [c, g] = canvas(S * 2, S * 2); const X = (x: number) => (0.5 + x / 0.2) * S, Y = (y: number) => (1 - (y - 1.575) / 0.26) * S, U = S / 0.2, V = S / 0.26; const r = new Rng(l.face * 97 + l.skin * 13 + l.brow * 7 + 3);
  const fem = l.sex === 'f', lip = mixc(skin, fem ? '#c23a52' : '#8a3a35', fem ? 0.5 : 0.35), hair = l.hairColor === '#d8d8d8' ? '#8f8f8f' : mixc(l.hairColor, '#0c0a0c', 0.35), eyeW = 0.0148 + (l.face % 3) * 0.0011 + (fem ? 0.0015 : 0), iris = ['#3a2212', '#4a2c16', '#23160e', '#3f6b4a', '#3a2212', '#2f5f86', '#5a3a1c', '#1d120c'][l.face % 8];
  for (let e = 0; e < 4; e++) {
    g.save(); g.translate((e % 2) * S, e < 2 ? 0 : S); g.beginPath(); g.rect(0, 0, S, S); g.clip(); g.lineCap = g.lineJoin = 'round';
    // cheek planes and nose shadow, inked like the key art
    g.globalAlpha = 0.5; g.strokeStyle = mixc(skin, '#1a0c12', 0.7); g.lineWidth = 2.2; for (const s of [1, -1]) { for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(X(s * (0.05 + k * 0.004)), Y(1.668 - k * 0.007)); g.lineTo(X(s * (0.036 + k * 0.004)), Y(1.655 - k * 0.008)); g.stroke(); } } g.globalAlpha = 1;
    g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.moveTo(X(0.0135), Y(1.677)); g.quadraticCurveTo(X(0.012), Y(1.671), X(0.004), Y(1.6715)); g.moveTo(X(-0.0135), Y(1.677)); g.quadraticCurveTo(X(-0.012), Y(1.671), X(-0.004), Y(1.6715)); g.stroke();
    // eyes
    const sq = e === 0 ? 0.72 : e === 1 ? 1 : e === 2 ? 0.26 : 0.1, ey = 1.7012;
    for (const s of [1, -1]) {
      const cx = X(s * 0.0325), cy = Y(ey), w = eyeW * U, h = 0.0098 * V * sq; g.fillStyle = mixc(skin, '#241018', 0.34); g.beginPath(); g.ellipse(cx, cy - 1, w * 1.22, 0.0128 * V, 0, 0, 7); g.fill();
      if (sq > 0.3) { g.fillStyle = '#fbf7ee'; g.beginPath(); g.moveTo(cx - w, cy + 2); g.quadraticCurveTo(cx - w * 0.1 * s, cy - h * 1.7, cx + w, cy + (s > 0 ? -1 : 1)); g.quadraticCurveTo(cx, cy + h * 1.15, cx - w, cy + 2); g.fill(); g.save(); g.clip(); g.fillStyle = iris; g.beginPath(); g.arc(cx, cy - 1, 0.0067 * U, 0, 7); g.fill(); g.fillStyle = '#08060a'; g.beginPath(); g.arc(cx, cy - 1, 0.0036 * U, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(cx + 3, cy - 5, 2.4, 0, 7); g.fill(); g.restore(); }
      g.strokeStyle = INK; g.lineWidth = fem ? 6 : 4.6; g.beginPath(); if (sq > 0.3) { g.moveTo(cx - w * 1.04, cy + 2); g.quadraticCurveTo(cx - w * 0.1 * s, cy - h * 1.75, cx + w * 1.04, cy); } else { g.moveTo(cx - w, cy + (e === 2 ? 4 : 0)); g.quadraticCurveTo(cx, cy + (e === 2 ? -10 : 5), cx + w, cy + (e === 2 ? 4 : 0)); } g.stroke(); if (fem && sq > 0.3) { g.lineWidth = 3.4; g.beginPath(); g.moveTo(cx + s * w, cy); g.lineTo(cx + s * w * 1.35, cy - 7); g.stroke(); }
      // brows carry the attitude
      const tilt = [3, 7, -4, 10][e] + (l.brow - 1.5) * 1.6, by = Y(1.7235 + (e === 1 ? 0.002 : 0) - (e === 3 ? 0.003 : 0)), bw = fem ? 5.5 : 8 + l.brow * 0.8; g.strokeStyle = hair; g.lineWidth = bw; g.beginPath(); g.moveTo(X(s * 0.0125), by + tilt); g.quadraticCurveTo(X(s * 0.032), by - 9, X(s * 0.053), by + 2); g.stroke();
    }
    // mouth
    const my = Y(1.6455), mw = (fem ? 0.021 : 0.024) * U;
    if (e === 0 || e === 3) { g.fillStyle = lip; g.beginPath(); g.ellipse(X(0), my + 1, mw * 0.82, 7, 0, 0, 7); g.fill(); g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); if (e === 0) { g.moveTo(X(0) - mw, my + 1); g.quadraticCurveTo(X(0), my + 3, X(0) + mw * 0.98, my - 3); } else { g.moveTo(X(0) - mw, my + 5); g.lineTo(X(0) - mw * 0.4, my - 3); g.lineTo(X(0) + mw * 0.3, my + 4); g.lineTo(X(0) + mw, my - 2); } g.stroke(); if (e === 3) { g.fillStyle = '#fbf7ee'; g.fillRect(X(0) - mw * 0.7, my - 3, mw * 1.4, 6); } }
    else { const h = e === 1 ? 34 : 24; g.fillStyle = lip; g.beginPath(); g.ellipse(X(0), my + h * 0.28, mw * 1.16, h * 0.78, 0, 0, 7); g.fill(); g.fillStyle = '#2a0b14'; g.beginPath(); if (e === 1) g.ellipse(X(0), my + h * 0.28, mw * 0.98, h * 0.62, 0, 0, 7); else { g.moveTo(X(0) - mw * 1.1, my - 6); g.quadraticCurveTo(X(0), my + 2, X(0) + mw * 1.1, my - 6); g.quadraticCurveTo(X(0), my + 36, X(0) - mw * 1.1, my - 6); } g.fill(); g.save(); g.clip(); g.fillStyle = '#fbf7ee'; g.fillRect(X(0) - mw, my - 22, mw * 2, e === 1 ? 15 + 0 : 31); g.fillStyle = '#c8434f'; g.beginPath(); g.ellipse(X(0), my + h * 0.85, mw * 0.6, 9, 0, 0, 7); g.fill(); g.restore(); g.strokeStyle = INK; g.lineWidth = 3.5; g.stroke(); }
    // facial hair
    if (l.beard) { g.strokeStyle = g.fillStyle = hair; const yy = e === 1 ? 14 : e === 2 ? 8 : 0; if (l.beard >= 2) { g.lineWidth = 6; g.beginPath(); g.moveTo(X(-0.022), my - 7); g.quadraticCurveTo(X(0), my - 17, X(0.022), my - 7); g.stroke(); } if (l.beard !== 2) { g.beginPath(); g.ellipse(X(0), Y(1.614) + yy, 0.0125 * U, 13, 0, 0, 7); g.fill(); } if (l.beard === 3) { g.lineWidth = 5; g.beginPath(); g.moveTo(X(-0.024), my - 6); g.quadraticCurveTo(X(-0.027), Y(1.62) + yy, X(-0.01), Y(1.607) + yy); g.moveTo(X(0.024), my - 6); g.quadraticCurveTo(X(0.027), Y(1.62) + yy, X(0.01), Y(1.607) + yy); g.stroke(); } if (l.beard === 4) { g.globalAlpha = 0.88; g.lineWidth = 27; g.beginPath(); g.moveTo(X(-0.071), Y(1.69)); g.quadraticCurveTo(X(-0.062), Y(1.615), X(-0.018), Y(1.6)); g.lineTo(X(0.018), Y(1.6)); g.quadraticCurveTo(X(0.062), Y(1.615), X(0.071), Y(1.69)); g.stroke(); g.globalAlpha = 1; } }
    g.restore(); void r;
  }
  return tex(c, { aniso: 8 });
}

export const FONT = "'Bangers','Arial Black',Impact,sans-serif";
/** Shirt print. Chest and back share a planar projection, so numbers go on both sides. */
export function drawPrint(num: number, name: string, color: string, crest?: string) {
  const [c, g] = canvas(256, 256); g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; if (num > 0) { g.font = `118px ${FONT}`; g.save(); g.translate(128, 128); g.scale(num > 9 ? 0.86 : 1, 1); g.fillText(String(num), 0, 0); g.restore(); } void name; void crest; return tex(c, { aniso: 8 });
}

// ------------------------------------------------------------------- graffiti
const jag = (g: CanvasRenderingContext2D, r: Rng, x: number, y: number, w: number, h: number, a: number, col: string) => { // dry brush swipe
  g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = col; const n = 16; for (let i = 0; i < n; i++) { const yy = (i / n - 0.5) * h, l = w * (0.55 + r.next() * 0.5), ox = (r.next() - 0.5) * w * 0.25; g.globalAlpha = 0.85 + r.next() * 0.15; g.beginPath(); g.moveTo(-l / 2 + ox, yy); g.lineTo(l / 2 + ox - r.next() * 20, yy - 2); g.lineTo(l / 2 + ox + r.next() * 30, yy + h / n); g.lineTo(-l / 2 + ox + r.next() * 24, yy + h / n + 1); g.fill(); } g.restore(); };
export const brush = jag;
export function drawBoards(cols: string[], base: string, seed: number, words: string[]) {
  const W = 2048, H = 256, [c, g] = canvas(W, H), r = new Rng(seed); g.fillStyle = base; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 700; i++) { g.fillStyle = r.chance(0.5) ? 'rgba(0,0,0,.1)' : 'rgba(255,255,255,.07)'; g.fillRect(r.next() * W, r.next() * H, 3 + r.next() * 40, 1 + r.next() * 3); }
  for (let k = 0; k < 15; k++) { const x = (k / 15) * W + r.next() * 80, col = cols[k % cols.length]; for (let j = 0; j < 3; j++) jag(g, r, x + j * 22, 128 + (r.next() - 0.5) * 60, 180 + r.next() * 120, 42 + r.next() * 40, -0.95 + r.next() * 0.3, col); for (let d = 0; d < 26; d++) { g.fillStyle = col; g.beginPath(); g.arc(x + (r.next() - 0.3) * 190, r.next() * H, 1 + r.next() * 6, 0, 7); g.fill(); } }
  g.globalAlpha = 1; g.textBaseline = 'middle'; words.forEach((w, i) => { g.save(); g.translate(((i + 0.5) / words.length) * W, 130); g.rotate(-0.05); g.font = `132px ${FONT}`; g.textAlign = 'center'; const k = Math.min(1, ((W / words.length) * 0.84) / g.measureText(w).width); g.scale(k, Math.min(1, k * 1.25)); g.lineJoin = 'round'; g.strokeStyle = '#0c0a10'; g.lineWidth = 26; g.strokeText(w, 0, 0); g.fillStyle = cols[(i + 1) % cols.length]; g.fillText(w, 0, 0); g.restore(); });
  g.fillStyle = 'rgba(8,6,14,.9)'; for (let x = 0; x < W; x += 256) g.fillRect(x - 3, 0, 6, H); g.fillRect(0, 0, W, 9); g.fillStyle = cols[0]; g.fillRect(0, H - 26, W, 20); g.fillStyle = '#0c0a10'; g.fillRect(0, H - 32, W, 6); for (let x = 0; x < W; x += 36) { g.globalAlpha = 0.5; g.beginPath(); g.moveTo(x, H - 26); g.lineTo(x + 14, H - 26); g.lineTo(x - 2, H - 6); g.lineTo(x - 16, H - 6); g.fill(); } g.globalAlpha = 1;
  return tex(c, { repeat: true, aniso: 8 });
}
export function drawChain(col = 'rgba(190,200,215,.9)') { const [c, g] = canvas(64, 64); g.strokeStyle = 'rgba(8,8,14,.95)'; g.lineWidth = 7; const p = () => { g.beginPath(); g.moveTo(0, 32); g.lineTo(32, 0); g.lineTo(64, 32); g.lineTo(32, 64); g.closePath(); g.stroke(); }; p(); g.strokeStyle = col; g.lineWidth = 3; p(); return tex(c, { repeat: true, aniso: 8 }); }
export function drawNet() { const [c, g] = canvas(64, 64); g.strokeStyle = 'rgba(10,10,16,.75)'; g.lineWidth = 9; g.strokeRect(0, 0, 64, 64); g.strokeStyle = '#f4f2ea'; g.lineWidth = 5; g.strokeRect(0, 0, 64, 64); return tex(c, { repeat: true, aniso: 8 }); }
export function drawGlass(seed: number) { const [c, g] = canvas(512, 512), r = new Rng(seed); g.fillStyle = 'rgba(150,180,210,.10)'; g.fillRect(0, 0, 512, 512); g.lineCap = 'round'; for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(225,235,250,${0.08 + r.next() * 0.28})`; g.lineWidth = 0.6 + r.next() * 1.6; const x = r.next() * 512, y = r.next() * 512, a = r.range(-1.2, 1.2), l = 20 + r.next() * 130; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); } g.fillStyle = '#23252f'; g.fillRect(0, 0, 9, 512); g.fillStyle = '#7d8496'; g.fillRect(2, 0, 3, 512); return tex(c, { repeat: true, aniso: 4 }); }
export { clamp };
