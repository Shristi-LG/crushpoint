import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../src/sim/sim.ts';
import { Field } from '../src/sim/field.ts';
import { PARAMS } from '../src/sim/params.ts';
import { assess, DensityMap } from '../src/sim/risk.ts';
import { candidates } from '../src/sim/fixes.ts';
import { festGate } from '../data/fest-gate.ts';
import type { Layout } from '../src/sim/types.ts';
import { runBottleneck } from '../scripts/bottleneck.ts';

const room = (gap: boolean): Layout => ({
  width: 12, height: 10,
  walls: [{ x1: 1, y1: 1, x2: 8, y2: 1 }, { x1: 1, y1: 9, x2: 8, y2: 9 }, { x1: 1, y1: 1, x2: 1, y2: 9 }, ...(gap ? [{ x1: 8, y1: 1, x2: 8, y2: 4 }, { x1: 8, y1: 6, x2: 8, y2: 9 }] : [{ x1: 8, y1: 1, x2: 8, y2: 9 }])],
  exits: [{ x: 10.5, y: 0, w: 1.5, h: 10 }], spawns: [{ x: 2, y: 2, w: 4, h: 6, count: 40 }],
});
test('route length in open space equals straight-line distance', () => {
  const f = new Field({ width: 20, height: 10, walls: [], exits: [{ x: 18, y: 0, w: 2, h: 10 }], spawns: [] }, 0.2, 0.1);
  assert.ok(Math.abs(f.dist[25 * f.nx + 10] - (18 - 2.1)) < 0.25);
});
test('everyone leaves through an open gap and is counted once', () => {
  const r = assess(room(true), PARAMS, 1); assert.equal(r.placed, 40); assert.equal(r.left, 0);
});
test('a sealed room leaks nobody and reports them as stranded', () => {
  const s = new Sim(room(false), PARAMS, 1); assert.equal(s.stranded, 40);
  for (let i = 0; i < 1200; i++) s.step();
  assert.equal(s.exited, 0); for (let i = 0; i < s.n; i++) assert.ok(s.x[i] > 1 && s.x[i] < 8 && s.y[i] > 1 && s.y[i] < 9);
});
test('nobody passes through the fence in a dense crowd', () => {
  const s = new Sim(festGate, PARAMS, 3), was = new Float64Array(s.n);
  for (let k = 0; k < 1500; k++) {
    for (let i = 0; i < s.n; i++) was[i] = s.x[i];
    s.step();
    for (let i = 0; i < s.n; i++) if (s.alive[i] && was[i] < 30 && s.x[i] >= 30) assert.ok(s.y[i] > 13 && s.y[i] < 17, `crossed at y=${s.y[i]}`);
  }
});
test('same seed gives the same result', () => {
  const go = () => { const s = new Sim(room(true), PARAMS, 7); for (let i = 0; i < 100; i++) s.step(); return [...s.x, ...s.y]; };
  assert.deepEqual(go(), go());
});
test('density map reads a known crowd correctly', () => {
  const s = new Sim({ width: 20, height: 20, walls: [], exits: [{ x: 19, y: 0, w: 1, h: 20 }], spawns: [{ x: 4, y: 4, w: 10, h: 10, count: 300 }] }, PARAMS, 1), m = new DensityMap(s);
  m.update(); let t = 0, n = 0; for (let x = 6; x < 12; x += 0.5) for (let y = 6; y < 12; y += 0.5) { t += m.at(x, y); n++; }
  assert.ok(Math.abs(t / n - 3) < 0.35, `${t / n}`);
});
test('halving the time step changes flow by under 10%', () => {
  const f = (dt: number) => [1, 2, 3, 4].reduce((t, s) => t + runBottleneck(PARAMS, 1.4, 4, 120, s, dt).flow / 4, 0), a = f(0.05), b = f(0.025);
  assert.ok(Math.abs(a - b) / b < 0.1, `${a} vs ${b}`);
});
test('fix candidates never alter fixed walls', () => {
  const fixed = festGate.walls.filter(w => !w.kind); for (const c of candidates(festGate)) for (const w of fixed) assert.ok(c.layout.walls.includes(w));
});
test('a crowd facing one of two nearby gates spreads to the other, and gets out sooner', () => {
  const wall = (x1: number, y1: number, x2: number, y2: number) => ({ x1, y1, x2, y2 });
  const l: Layout = { width: 34, height: 24, walls: [wall(2, 1, 26, 1), wall(2, 23, 26, 23), wall(2, 1, 2, 23), wall(26, 1, 26, 5), wall(26, 7, 26, 17), wall(26, 19, 26, 23)], exits: [{ x: 31, y: 0, w: 3, h: 24 }], spawns: [{ x: 12, y: 2, w: 12, h: 9, count: 300 }] };
  const go = (adapt: boolean) => {
    const s = new Sim(l, PARAMS, 4, { adapt }), side = new Map<number, boolean>();
    while (s.exited < s.n && s.time < 400) { s.step(); for (let i = 0; i < s.n; i++) if (s.x[i] > 26 && !side.has(i)) side.set(i, s.y[i] > 12); }
    assert.equal(s.exited, s.n); return { second: [...side.values()].filter(Boolean).length, time: s.time };
  };
  const a = go(false), b = go(true);
  assert.ok(a.second < 15, 'shortest way: ' + a.second); assert.ok(b.second > 75, 'spreading: ' + b.second); assert.ok(b.time < a.time * 0.8, `${b.time} vs ${a.time}`);
});
