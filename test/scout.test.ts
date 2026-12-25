import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boxProblem, pickSpots, touchesWall, pairOk, applyMods, type Spot, type Mod } from '../scripts/scout-lib.ts';
import type { Layout } from '../src/sim/types.ts';

const L: Layout = { width: 20, height: 20, walls: [{ x1: 0, y1: 5, x2: 20, y2: 5 }, { x1: 10, y1: 0, x2: 10, y2: 5 }], exits: [{ x: 18, y: 18, w: 2, h: 2 }], spawns: [{ x: 0, y: 15, w: 5, h: 5, count: 10 }] };

test('a stall may touch a wall, an exit or the crowd area, even with rounding errors, but not cross them', () => {
  for (const b of [{ x1: 2, x2: 3, y1: 3, y2: 5 }, { x1: 2, x2: 3, y1: 3 + 1e-12, y2: 5 + 1e-12 }, { x1: 2, x2: 3, y1: 3 - 1e-12, y2: 5 - 1e-12 },
    { x1: 9, x2: 10, y1: 3, y2: 5 }, { x1: 16 + 1e-12, x2: 18 + 1e-12, y1: 18, y2: 19 }, { x1: 5 - 1e-12, x2: 6, y1: 15, y2: 17 }]) assert.equal(boxProblem(L, b), null, JSON.stringify(b));
  assert.match(boxProblem(L, { x1: 2, x2: 3, y1: 4, y2: 6 })!, /wall/);
  assert.match(boxProblem(L, { x1: 9.5, x2: 10.5, y1: 4.5, y2: 5.5 })!, /wall/);
  assert.match(boxProblem(L, { x1: 16.5, x2: 18.5, y1: 18, y2: 19 })!, /exit/);
  assert.match(boxProblem(L, { x1: 4.5, x2: 5.5, y1: 15, y2: 17 })!, /crowd/);
});

test('spots against a wall are recognised', () => {
  assert.equal(touchesWall(L, { x1: 2, x2: 3, y1: 3, y2: 5 }), true);
  assert.equal(touchesWall(L, { x1: 2, x2: 3, y1: 2, y2: 4 }), false);
});

const spot = (x1: number, pass: number, fine = true, atWall = false): Spot => ({ box: { x1, x2: x1 + 1, y1: 0, y2: 2 }, pass, atWall, fine });
test('a spot that is bad alone never blocks the good spots next to it', () => {
  // the first Temple lane test missed our clash this way: the busiest spot was bad alone but still took the space
  const got = pickSpots([spot(0, 0.9, false), spot(0.5, 0.8), spot(1, 0.8), spot(5, 0.7)], 10, 3);
  assert.deepEqual(got.map(s => s.box.x1), [0.5, 5]);
});
test('half the spots are against a wall, busiest first, ties by position, spaced apart', () => {
  const spots = [spot(0, 0.9), spot(1, 0.9), spot(2, 0.9), spot(10, 0.5, true, true), spot(12, 0.4, true, true), spot(14, 0.3, true, true)];
  assert.deepEqual(pickSpots(spots, 4, 1).map(s => s.box.x1), [10, 12, 0, 1]);
  // when one group runs short, the other fills in
  assert.deepEqual(pickSpots(spots.slice(0, 3), 4, 1).map(s => s.box.x1), [0, 1, 2]);
  assert.deepEqual(pickSpots(spots, 10, 1.5).map(s => s.box.x1), [10, 12, 14, 0, 2]);
});

test('two changes to the same item are never paired, and overlapping stalls are not paired', () => {
  const st = (x1: number): Mod => ({ item: `stall:${x1}`, kind: 'stall', label: 's', point: [x1, 1], box: { x1, x2: x1 + 1, y1: 0, y2: 2 } });
  const mv = (dx: number): Mod => ({ item: 'wall:1', kind: 'move', label: 'm', point: [0, 0], wall: 1, dx, dy: 0 });
  assert.equal(pairOk(L, mv(1), mv(2)), false);
  assert.equal(pairOk(L, st(2), st(2.5)), false);
  assert.equal(pairOk(L, st(2), st(3)), true); // touching
  const lay = applyMods(L, [st(2), st(3)]);
  assert.deepEqual(lay.stalls!.map(s => s.x), [2, 3]); // in the order given
});
