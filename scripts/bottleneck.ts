import type { Layout, Params } from '../src/sim/types.ts';
import { Sim } from '../src/sim/sim.ts';
/** Rebuilds the 2006 experiment: 7 m wide room, 4 m long gap, measured exactly like the real recordings. */
export function runBottleneck(p: Params, width: number, length: number, n: number, seed: number, dt = 0.05) {
  const Y = 14, c = 5, a = c - width / 2, b = c + width / 2;
  const lay: Layout = {
    width: 10, height: Y + length + 3,
    walls: [[1.5, 0.5, 1.5, Y], [8.5, 0.5, 8.5, Y], [1.5, 0.5, 8.5, 0.5], [1.5, Y, a, Y], [b, Y, 8.5, Y], [a, Y, a, Y + length], [b, Y, b, Y + length]]
      .map(([x1, y1, x2, y2]) => ({ x1, y1, x2, y2 })),
    exits: [{ x: 0, y: Y + length + 1.5, w: 10, h: 1.5 }],
    spawns: [{ x: 1.75, y: Y - 4 - n / 3.3 / 7, w: 6.5, h: n / 3.3 / 7, count: n }],
  };
  const s = new Sim(lay, p, seed, { h: 0.1, dt }), t: number[] = [], seen = new Uint8Array(n), dens: number[] = [];
  while (t.length < n && s.time < 400) {
    s.step();
    let k = 0;
    for (let i = 0; i < s.n; i++) {
      if (!seen[i] && s.y[i] >= Y) { seen[i] = 1; t.push(s.time); }
      if (s.alive[i] && Math.abs(s.x[i] - c) < 0.75 && s.y[i] >= Y - 2.25 && s.y[i] < Y - 0.75) k++;
    }
    dens.push(k / 2.25);
  }
  const i0 = Math.floor(n * 0.2), i1 = Math.floor(n * 0.8);
  if (t.length <= i1) return { flow: 0, density: 0, done: false };
  const w = dens.slice(Math.round(t[i0] / s.dt), Math.round(t[i1] / s.dt));
  return { flow: (i1 - i0) / (t[i1] - t[i0]), density: w.reduce((q, z) => q + z, 0) / w.length, done: t.length === n };
}
