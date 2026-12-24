import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sides, overlaps } from '../src/sim/stalls.ts';
import { cleanLayout, resize } from '../src/sim/check.ts';
import { candidates } from '../src/sim/fixes.ts';
import { assess } from '../src/sim/risk.ts';
import { Sim } from '../src/sim/sim.ts';
import { PARAMS } from '../src/sim/params.ts';
import { VENUES } from '../src/app/venues.ts';
import type { Layout } from '../src/sim/types.ts';
const temple = VENUES.find(v => v.id === 'temple')!.layout, stall = (x: number) => ({ x, y: 12, w: 1, h: 2, name: 'the new stall' });
const lane = (barrier: number, x?: number): Layout => ({ ...temple, walls: temple.walls.map(w => w.name === 'the shoe-stall barrier' ? { ...w, x1: w.x1 + barrier, x2: w.x2 + barrier } : w), ...(x === undefined ? {} : { stalls: [stall(x)] }) });
test('sides are always bottom, top, left, right', () => {
  assert.deepEqual(sides({ x: 1, y: 2, w: 3, h: 4 }), [{ x1: 1, y1: 6, x2: 4, y2: 6 }, { x1: 1, y1: 2, x2: 4, y2: 2 }, { x1: 1, y1: 2, x2: 1, y2: 6 }, { x1: 4, y1: 2, x2: 4, y2: 6 }]);
});
test('stalls survive saving and sharing, and hostile ones are clamped', () => {
  const l = lane(0, 27.5); assert.deepEqual(cleanLayout(JSON.parse(JSON.stringify(l))), l);
  assert.ok(!('stalls' in cleanLayout({ ...temple, stalls: 'x' })!));
  const s = cleanLayout({ ...temple, stalls: [{ x: 1e9, y: -4, w: 1e9, h: 'a', name: 5 }] })!.stalls![0];
  assert.deepEqual(s, { x: 45.5, y: 0, w: 0.5, h: 0.5 });
  assert.equal(resize({ width: 40, height: 30, walls: [], exits: [], spawns: [], stalls: [{ x: 20, y: 3, w: 2, h: 1 }] }, 10, 10).width, 22);
});
test('nobody starts inside a stall or walks through one', () => {
  const l: Layout = { width: 24, height: 16, walls: [], exits: [{ x: 21, y: 0, w: 3, h: 16 }], spawns: [{ x: 1, y: 1, w: 12, h: 14, count: 350 }], stalls: [{ x: 5, y: 5, w: 3, h: 3 }, { x: 14, y: 5, w: 1, h: 6 }] };
  const s = new Sim(l, PARAMS, 1); assert.equal(s.n, 350); assert.equal(s.stranded, 0);
  while (s.exited < s.n && s.time < 300) { for (let i = 0; i < s.n; i++) if (s.alive[i]) for (const b of l.stalls!) assert.ok(!(s.x[i] > b.x && s.x[i] < b.x + b.w && s.y[i] > b.y && s.y[i] < b.y + b.h)); s.step(); }
  assert.equal(s.exited, 350);
});
test('stalls touch but never overlap, and fixes respect that', () => {
  const box = { x: 5, y: 5, w: 2, h: 2 }, wall = (x1: number, y1: number, x2: number, y2: number) => ({ x1, y1, x2, y2 });
  assert.ok(!overlaps(box, [wall(5, 0, 5, 9), wall(0, 7, 9, 7)], [{ x: 7, y: 5, w: 1, h: 1 }]));
  assert.ok(overlaps(box, [wall(0, 0, 12, 12)], [])); assert.ok(overlaps(box, [wall(5.5, 5.5, 6, 6)], [])); assert.ok(overlaps(box, [], [{ x: 6, y: 6, w: 4, h: 4 }]));
  assert.ok(!overlaps(box, [wall(0, 8, 8, 16)], []));
  const c = candidates(lane(0, 27.5)).map(f => f.label).filter(t => t.includes('new stall'));
  assert.ok(c.includes('Move the new stall 2 m right') && c.includes('Remove the new stall')); assert.ok(!c.includes('Move the new stall 1 m up'), 'would stand on the lane wall');
});
test('temple lane: two changes clash, and sliding the stall 2.5 m clears it in both habits', () => {
  const score = (l: Layout, adapt: boolean) => [1001, 1002, 1003].reduce((t, s) => t + assess(l, PARAMS, s, adapt).exposure / 3, 0);
  for (const adapt of [true, false]) {
    const base = score(lane(0), adapt), worse = (l: Layout) => score(l, adapt) / base - 1;
    assert.ok(worse(lane(2)) < 0.15); assert.ok(worse(lane(0, 27.5)) < 0.3); assert.ok(worse(lane(2, 27.5)) > 0.6); assert.ok(worse(lane(2, 30)) < 0.15);
  }
});
