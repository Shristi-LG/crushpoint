import type { Layout, Params } from './types.ts';
import { Sim } from './sim.ts';

/** People per m2 from which we count someone as being in a dangerously dense crowd. */
export const DENSE = 4;
const G = 0.5, R = 1; // 0.5 m cells, averaged over a 1.5 m window, as in our validation

export class DensityMap {
  nx: number; ny: number; d: Float32Array; private c: Float32Array; private area: Float32Array; private sim: Sim;
  constructor(sim: Sim) {
    this.sim = sim;
    const nx = this.nx = Math.ceil(sim.lay.width / G), ny = this.ny = Math.ceil(sim.lay.height / G), f = sim.field;
    this.d = new Float32Array(nx * ny); this.c = new Float32Array(nx * ny);
    const open = new Float32Array(nx * ny), tot = new Float32Array(nx * ny);
    for (let j = 0; j < f.ny; j++) for (let i = 0; i < f.nx; i++) {
      const k = Math.min(ny - 1, Math.floor((j + 0.5) * f.h / G)) * nx + Math.min(nx - 1, Math.floor((i + 0.5) * f.h / G));
      tot[k]++; if (!(f.dist[j * f.nx + i] === Infinity && !f.blocked[j * f.nx + i])) open[k]++;
    }
    // Space nobody can stand in (outside a fence) must not dilute the density.
    for (let k = 0; k < open.length; k++) open[k] = tot[k] ? open[k] / tot[k] * G * G : 0;
    this.area = this.blur(open, new Float32Array(nx * ny));
  }
  private blur(a: Float32Array, o: Float32Array) {
    const { nx, ny } = this;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      let s = 0;
      for (let q = Math.max(0, j - R); q <= Math.min(ny - 1, j + R); q++) for (let p = Math.max(0, i - R); p <= Math.min(nx - 1, i + R); p++) s += a[q * nx + p];
      o[j * nx + i] = s;
    }
    return o;
  }
  update() {
    const { sim, nx, ny, c } = this;
    c.fill(0);
    for (let i = 0; i < sim.n; i++) if (sim.alive[i]) c[this.index(sim.x[i], sim.y[i])]++;
    this.blur(c, this.d);
    for (let k = 0; k < nx * ny; k++) this.d[k] /= Math.max(1, this.area[k]);
  }
  index(x: number, y: number) {
    return Math.max(0, Math.min(this.ny - 1, Math.floor(y / G))) * this.nx + Math.max(0, Math.min(this.nx - 1, Math.floor(x / G)));
  }
  at(x: number, y: number) { return this.d[this.index(x, y)]; }
}

/** A queue at a slow gate needs longer than the usual 10 minutes: people still waiting are not trapped. */
export const SLOW_TIME = 1800;
export interface Risk {
  /** person-minutes spent in a crowd at or above DENSE */
  exposure: number;
  peak: number; clearTime: number; left: number; placed: number; requested: number;
}
export function assess(lay: Layout, p: Params, seed: number, adapt = true, maxTime = lay.walls.some(w => w.open && w.perMinute) ? SLOW_TIME : 600): Risk {
  const s = new Sim(lay, p, seed, { adapt }), m = new DensityMap(s), every = 10;
  let exposure = 0, peak = 0, t95 = maxTime;
  for (let k = 0; s.exited < s.n && s.time < maxTime; k++) {
    s.step();
    if (t95 === maxTime && s.exited >= 0.95 * s.n) t95 = s.time;
    if (k % every) continue;
    m.update();
    for (let i = 0; i < s.n; i++) if (s.alive[i]) { const d = m.at(s.x[i], s.y[i]); if (d >= DENSE) exposure += every * s.dt / 60; if (d > peak) peak = d; }
  }
  return { exposure, peak, clearTime: t95, left: s.n - s.exited, placed: s.n, requested: s.requested };
}
