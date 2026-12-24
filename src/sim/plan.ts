import type { Layout, Params } from './types.ts';
import { Sim } from './sim.ts';
import { DensityMap, DENSE } from './risk.ts';
import { closestOnWall } from './field.ts';
import { solid } from './stalls.ts';

const G = 0.5, NEAR = 2, APART = 5;
/** Where and when people are packed tight in one run. Cells are 0.5 m wide. */
export interface PackMap { nx: number; ny: number; minutes: Float32Array; first: Float32Array; last: Float32Array; people: number; clearTime: number; left: number }
export interface Spot { x: number; y: number; minutes: number; from: number; to: number; where: string }

export function packMap(lay: Layout, p: Params, seed: number, maxTime = 600): PackMap {
  const s = new Sim(lay, p, seed), m = new DensityMap(s), size = m.nx * m.ny, every = 10;
  const out: PackMap = { nx: m.nx, ny: m.ny, minutes: new Float32Array(size), first: new Float32Array(size).fill(Infinity), last: new Float32Array(size), people: s.n, clearTime: maxTime, left: 0 };
  for (let k = 0; s.exited < s.n && s.time < maxTime; k++) {
    s.step();
    if (out.clearTime === maxTime && s.exited >= 0.95 * s.n) out.clearTime = s.time;
    if (k % every) continue;
    m.update();
    for (let i = 0; i < s.n; i++) if (s.alive[i]) {
      const c = m.index(s.x[i], s.y[i]);
      if (m.d[c] < DENSE) continue;
      out.minutes[c] += every * s.dt / 60; out.first[c] = Math.min(out.first[c], s.time); out.last[c] = s.time;
    }
  }
  out.left = s.n - s.exited;
  return out;
}
/** Average of several random crowds, so one unlucky run does not decide where volunteers stand. */
export function merge(runs: PackMap[]): PackMap {
  const a = runs[0], n = a.minutes.length, o: PackMap = { ...a, minutes: new Float32Array(n), first: new Float32Array(n).fill(Infinity), last: new Float32Array(n), clearTime: runs.reduce((s, r) => s + r.clearTime, 0) / runs.length, left: Math.max(...runs.map(r => r.left)) };
  for (const r of runs) for (let k = 0; k < n; k++) { o.minutes[k] += r.minutes[k] / runs.length; o.first[k] = Math.min(o.first[k], r.first[k]); o.last[k] = Math.max(o.last[k], r.last[k]); }
  return o;
}
export function describe(lay: Layout, x: number, y: number): string {
  let best = '', d = 10, side = '', end = '';
  for (const w of solid(lay)) if (w.name) {
    const [a, b] = closestOnWall(w, x, y), q = Math.hypot(x - a, y - b);
    if (q < d) { d = q; best = w.name; side = Math.abs(x - a) > Math.abs(y - b) ? (x < a ? 'left of' : 'right of') : (y < b ? 'above' : 'below');
      const up = Math.abs(w.y2 - w.y1) > Math.abs(w.x2 - w.x1), lo = up ? Math.min(w.y1, w.y2) : Math.min(w.x1, w.x2), len = Math.max(Math.abs(w.x2 - w.x1), Math.abs(w.y2 - w.y1)), t = ((up ? b : a) - lo) / (len || 1);
      end = t < 1 / 3 ? (up ? ', top end' : ', left end') : t > 2 / 3 ? (up ? ', bottom end' : ', right end') : ', middle'; }
  }
  return !best ? 'See the map' : d < 1.5 ? `Beside ${best}${end}` : `About ${Math.round(d)} m ${side} ${best} on the map`;
}
/** The worst few places, kept apart so each one is worth its own volunteer. */
export function watchSpots(lay: Layout, m: PackMap, max = 3): Spot[] {
  const score = new Float32Array(m.minutes.length), r = NEAR / G, spots: Spot[] = [];
  const around = (k: number, fn: (q: number) => void) => {
    const i = k % m.nx, j = (k - i) / m.nx;
    for (let b = Math.max(0, j - r); b <= Math.min(m.ny - 1, j + r); b++) for (let a = Math.max(0, i - r); a <= Math.min(m.nx - 1, i + r); a++) if ((a - i) ** 2 + (b - j) ** 2 <= r * r) fn(b * m.nx + a);
  };
  for (let k = 0; k < score.length; k++) if (m.minutes[k] > 0) around(k, q => { score[k] += m.minutes[q]; });
  while (spots.length < max) {
    let best = -1;
    for (let k = 0; k < score.length; k++) {
      const x = (k % m.nx + 0.5) * G, y = (Math.floor(k / m.nx) + 0.5) * G;
      if (score[k] > (best < 0 ? 0 : score[best]) && spots.every(s => Math.hypot(s.x - x, s.y - y) >= APART)) best = k;
    }
    if (best < 0 || score[best] < Math.max(1, (spots[0]?.minutes ?? 0) * 0.1)) break;
    const x = (best % m.nx + 0.5) * G, y = (Math.floor(best / m.nx) + 0.5) * G; let from = Infinity, to = 0;
    around(best, q => { from = Math.min(from, m.first[q]); to = Math.max(to, m.last[q]); });
    spots.push({ x, y, minutes: score[best], from, to, where: describe(lay, x, y) });
  }
  return spots;
}
