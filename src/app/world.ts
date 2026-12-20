import type { Layout } from '../sim/types.ts';
import { Sim } from '../sim/sim.ts';
import { DensityMap, DENSE } from '../sim/risk.ts';
import { PARAMS } from '../sim/params.ts';
/** One running crowd plus the numbers shown beside it. */
export class World {
  sim: Sim; map: DensityMap; packed = 0; exposure = 0; peak = 0; private k = 0; layout: Layout; label: string;
  constructor(layout: Layout, label = '', seed = 21) { this.layout = layout; this.label = label; this.sim = new Sim(layout, PARAMS, seed); this.map = new DensityMap(this.sim); this.measure(0); }
  get done() { return this.sim.exited >= this.sim.n - this.sim.stranded || this.sim.time >= 600; }
  private measure(minutes: number) {
    const { sim, map } = this; map.update(); this.packed = 0; this.peak = 0;
    for (let i = 0; i < sim.n; i++) if (sim.alive[i]) { const d = map.at(sim.x[i], sim.y[i]); if (d >= DENSE) this.packed++; if (d > this.peak) this.peak = d; }
    this.exposure += this.packed * minutes;
  }
  step() { if (this.done) return; this.sim.step(); if (++this.k % 10 === 0) this.measure(10 * this.sim.dt / 60); }
}
