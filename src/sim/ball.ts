import { BALL, COURT } from '../config/balance';
import { clamp, hyp } from './math';
import type { BallState, SimEvent } from './types';

const { halfL: L, halfW: W, corner: R, goalHalfW: GW, goalH: GH, goalDepth: GD, postR: PR } = COURT;
const r = BALL.r;

export const newBall = (): BallState => ({ x: 0, y: r, z: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, ctrl: -1, held: -1, last: -1, prevMate: -1, target: -1, shot: null, sinceKick: 9, wallHits: 0, walls: 0 });

/** Distance to the boards (positive inside) and the inward normal, for a rounded rink. */
export function arenaSDF(x: number, z: number, out: { d: number; nx: number; nz: number }) {
  const ax = Math.abs(x), az = Math.abs(z), sx = x < 0 ? -1 : 1, sz = z < 0 ? -1 : 1;
  const qx = ax - (L - R), qz = az - (W - R);
  if (qx > 0 && qz > 0) {
    const l = hyp(qx, qz) || 1e-6;
    out.d = R - l; out.nx = (-qx / l) * sx; out.nz = (-qz / l) * sz;
  } else if (L - ax < W - az) { out.d = L - ax; out.nx = -sx; out.nz = 0; }
  else { out.d = W - az; out.nx = 0; out.nz = -sz; }
  return out;
}
const N = { d: 0, nx: 0, nz: 0 };

/** Impulse contact with spin. Returns impact speed. */
function bounce(b: BallState, nx: number, ny: number, nz: number, e: number, mu: number) {
  const vn = b.vx * nx + b.vy * ny + b.vz * nz;
  if (vn >= 0) return 0;
  const j = -(1 + e) * vn;
  // velocity of the contact patch: v + w x (-r n)
  const cx = -r * nx, cy = -r * ny, cz = -r * nz;
  let ux = b.vx + (b.wy * cz - b.wz * cy), uy = b.vy + (b.wz * cx - b.wx * cz), uz = b.vz + (b.wx * cy - b.wy * cx);
  const un = ux * nx + uy * ny + uz * nz;
  ux -= un * nx; uy -= un * ny; uz -= un * nz;
  const ul = hyp(ux, uy, uz);
  b.vx += j * nx; b.vy += j * ny; b.vz += j * nz;
  if (ul > 1e-4 && mu > 0) {
    const f = Math.min(mu * j, 0.4 * ul) / ul; // 0.4 = full grip for a hollow sphere
    const fx = -ux * f, fy = -uy * f, fz = -uz * f;
    b.vx += fx; b.vy += fy; b.vz += fz;
    const k = 1.5 / (r * r); // 1 / (2/3 r^2)
    b.wx += (cy * fz - cz * fy) * k; b.wy += (cz * fx - cx * fz) * k; b.wz += (cx * fy - cy * fx) * k;
  }
  return -vn;
}

/** Free flight and collisions for one tick. Goal scored returns 1 (at +x end) or -1. */
export function stepBall(b: BallState, dt: number, ev: SimEvent[] | null): number {
  const n = BALL.substeps, h = dt / n;
  let goal = 0;
  for (let i = 0; i < n; i++) { const g = sub(b, h, ev); if (g) goal = g; }
  return goal;
}

function sub(b: BallState, h: number, ev: SimEvent[] | null): number {
  const sp = hyp(b.vx, b.vy, b.vz);
  if (sp > BALL.maxSpeed) { const k = BALL.maxSpeed / sp; b.vx *= k; b.vy *= k; b.vz *= k; }
  const grounded = b.y <= r + 0.004 && Math.abs(b.vy) < 0.5;
  const dr = BALL.drag * sp, m = grounded ? 0 : BALL.magnus;
  const mx = (b.wy * b.vz - b.wz * b.vy) * m, my = (b.wz * b.vx - b.wx * b.vz) * m, mz = (b.wx * b.vy - b.wy * b.vx) * m;
  b.vx += (mx - dr * b.vx) * h; b.vy += (my - dr * b.vy - (grounded ? 0 : BALL.gravity)) * h; b.vz += (mz - dr * b.vz) * h;
  // side spin still bends a rolling ball a little
  if (grounded) { b.vx += b.wy * b.vz * BALL.magnus * 0.5 * h; b.vz -= b.wy * b.vx * BALL.magnus * 0.5 * h; }
  b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
  const sd = 1 - BALL.spinDecay * h; b.wx *= sd; b.wy *= sd; b.wz *= sd;

  // floor
  if (b.y < r) {
    b.y = r;
    if (b.vy < -0.9) {
      const imp = bounce(b, 0, 1, 0, BALL.floorE, BALL.floorMu);
      if (imp > 1.4) ev?.push({ type: 'bounce', v: imp, x: b.x, y: 0, z: b.z });
    } else if (b.vy < 0) b.vy = 0;
  }
  if (b.y <= r + 0.004 && Math.abs(b.vy) < 0.5) {
    b.y = r; b.vy = 0;
    // sliding friction towards a true roll, then rolling resistance
    const ux = b.vx + b.wz * r, uz = b.vz - b.wx * r, ul = hyp(ux, uz);
    if (ul > 0.02) {
      const f = Math.min(BALL.floorMu * BALL.gravity * h, 0.4 * ul) / ul;
      b.vx -= ux * f; b.vz -= uz * f;
      b.wz -= (ux * f * 1.5) / r; b.wx += (uz * f * 1.5) / r;
    }
    const v = hyp(b.vx, b.vz);
    if (v > 0) { const k = Math.max(0, v - BALL.rollDecel * h) / v; b.vx *= k; b.vz *= k; b.wx *= k; b.wz *= k; }
    b.wy *= 1 - 0.8 * h;
  }
  if (b.y > COURT.ceiling) { b.y = COURT.ceiling; bounce(b, 0, -1, 0, 0.3, 0); }

  const ax = Math.abs(b.x), sx = b.x < 0 ? -1 : 1;
  // posts and bar
  if (ax > L - 0.6 && ax < L + 0.6 && b.y < GH + 0.6 && Math.abs(b.z) < GW + 0.6) {
    const post = r + PR;
    for (const pz of [GW + PR, -GW - PR]) {
      const dx = b.x - sx * L, dz = b.z - pz, d = hyp(dx, dz);
      if (d < post && b.y < GH + PR) hitPost(b, dx / (d || 1), 0, dz / (d || 1), post - d, ev);
    }
    const dx = b.x - sx * L, dy = b.y - (GH + PR), d = hyp(dx, dy);
    if (d < post && Math.abs(b.z) < GW + PR) hitPost(b, dx / (d || 1), dy / (d || 1), 0, post - d, ev);
  }
  // inside a goal
  if (ax > L - r && Math.abs(b.z) < GW + 0.02 && b.y < GH + 0.02) {
    if (ax > L) {
      const lim = GW - r;
      if (Math.abs(b.z) > lim) { b.z = clamp(b.z, -lim, lim); net(b, 0, 0, -Math.sign(b.z), ev); }
      if (b.y > GH - r) { b.y = GH - r; net(b, 0, -1, 0, ev); }
      if (ax > L + GD - r) { b.x = sx * (L + GD - r); net(b, -sx, 0, 0, ev); }
    }
    return ax - r > L ? sx : 0;
  }
  // boards, glass and cage
  arenaSDF(b.x, b.z, N);
  if (N.d < r) {
    b.x += N.nx * (r - N.d); b.z += N.nz * (r - N.d);
    const vn = b.vx * N.nx + b.vz * N.nz;
    if (vn < 0) {
      const tx = b.vx - vn * N.nx, tz = b.vz - vn * N.nz;
      b.vx = tx * BALL.wallT - vn * BALL.wallE * N.nx; b.vz = tz * BALL.wallT - vn * BALL.wallE * N.nz;
      if (b.y < r + 0.06) { b.wx = b.vz / r; b.wz = -b.vx / r; } else { b.wx *= 0.4; b.wz *= 0.4; } b.wy *= -0.35; // a rolling ball keeps rolling, so ground banks hold their angle
      if (vn < -1.2) { b.wallHits++; b.walls++; ev?.push({ type: 'wall', v: -vn, x: b.x, y: b.y, z: b.z }); }
    }
  }
  return 0;
}
function hitPost(b: BallState, nx: number, ny: number, nz: number, pen: number, ev: SimEvent[] | null) {
  b.x += nx * pen; b.y += ny * pen; b.z += nz * pen;
  const imp = bounce(b, nx, ny, nz, BALL.postE, 0.05);
  if (imp > 2) ev?.push({ type: 'post', v: imp, x: b.x, y: b.y, z: b.z });
}
function net(b: BallState, nx: number, ny: number, nz: number, ev: SimEvent[] | null) {
  const imp = bounce(b, nx, ny, nz, BALL.netE, 0.3);
  b.vx *= 0.7; b.vz *= 0.7;
  if (imp > 2) ev?.push({ type: 'net', v: imp, x: b.x, y: b.y, z: b.z });
}

/** Launch velocity (no spin) to travel between two points in time t under gravity. */
export function launch(fx: number, fy: number, fz: number, tx: number, ty: number, tz: number, t: number) {
  const g = BALL.gravity;
  return { vx: (tx - fx) / t, vy: (ty - fy) / t + 0.5 * g * t, vz: (tz - fz) / t };
}
/** Speed needed to roll d metres and still be moving at vEnd. */
export const rollSpeed = (d: number, vEnd: number) => Math.sqrt(vEnd * vEnd + 2 * BALL.rollDecel * d) * (1 + d * BALL.drag * 0.5);

/** Where a ball aimed at a wall must hit so it ends up at the target, given the wall's bounce. */
export function bankPoint(fx: number, fz: number, tx: number, tz: number, wall: 'N' | 'S' | 'E' | 'W') {
  const k = BALL.wallT / BALL.wallE;
  if (wall === 'N' || wall === 'S') {
    const w = (W - r) * (wall === 'N' ? -1 : 1), d1 = Math.abs(w - fz), d2 = Math.abs(w - tz) * k;
    const x = fx + ((tx - fx) * d1) / (d1 + d2);
    return Math.abs(x) < L - R + 0.3 ? { x, z: w, len: hyp(x - fx, w - fz) + hyp(tx - x, tz - w) } : null;
  }
  const w = (L - r) * (wall === 'W' ? -1 : 1), d1 = Math.abs(w - fx), d2 = Math.abs(w - tx) * k;
  const z = fz + ((tz - fz) * d1) / (d1 + d2);
  return Math.abs(z) < W - R + 0.3 && Math.abs(z) > GW + 0.4 ? { x: w, z, len: hyp(w - fx, z - fz) + hyp(tx - w, tz - z) } : null;
}
/** Simulate a copy of the ball forward. Used for reading rebounds and landing spots, never for keepers. */
export function predict(b: BallState, time: number, step = 1 / 60): { x: number; y: number; z: number; t: number }[] {
  const c = { ...b }, out = [];
  for (let t = 0; t < time; t += step) { sub(c, step / 2, null); sub(c, step / 2, null); out.push({ x: c.x, y: c.y, z: c.z, t: t + step }); }
  return out;
}
