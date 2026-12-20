import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packMap, merge, watchSpots, describe } from '../src/sim/plan.ts';
import { assess } from '../src/sim/risk.ts';
import { PARAMS } from '../src/sim/params.ts';
import { festGate } from '../data/fest-gate.ts';
const runs = [21, 22].map(s => packMap(festGate, PARAMS, s)), m = merge(runs), spots = watchSpots(festGate, m);
test('packed minutes agree with the fix finder score', () => {
  const a = runs[0].minutes.reduce((s, v) => s + v, 0), b = assess(festGate, PARAMS, 21).exposure;
  assert.ok(Math.abs(a - b) / b < 0.01, `${a} vs ${b}`);
});
test('watch spots are by the blocked gate, inside the fence, and apart', () => {
  assert.ok(spots.length >= 2 && spots.length <= 3);
  for (const s of spots) { assert.ok(s.x > 18 && s.x < 30 && s.y > 4 && s.y < 26, `${s.x},${s.y}`); assert.ok(s.from < s.to); }
  for (const a of spots) for (const b of spots) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 5);
});
test('a quiet venue needs no watch spots', () => {
  const quiet = { ...festGate, spawns: [{ ...festGate.spawns[0], count: 20 }] };
  assert.equal(watchSpots(quiet, packMap(quiet, PARAMS, 1)).length, 0);
});
test('places are described by the nearest named thing', () => {
  assert.equal(describe(festGate, 28, 15), 'Beside the front barricade, middle');
  assert.equal(describe(festGate, 28, 12), 'Beside the front barricade, top end');
  assert.equal(describe(festGate, 24.8, 15), 'About 4 m left of the front barricade on the map');
  assert.equal(describe(festGate, 4, 26), 'See the map');
});
