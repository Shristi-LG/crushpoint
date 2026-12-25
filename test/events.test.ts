// Crowd events, run on the real engine. Rain is tested in test-change.test.ts and results.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../src/sim/sim.ts';
import { assess } from '../src/sim/risk.ts';
import { PARAMS } from '../src/sim/params.ts';
import { cleanLayout } from '../src/sim/check.ts';
import { candidates } from '../src/sim/fixes.ts';
import { repairs } from '../src/sim/repair.ts';
import { traps } from '../src/sim/test-change.ts';
import { applyChanges, ChangeError, type Change } from '../src/sim/changes.ts';
import { VENUES } from '../src/app/venues.ts';
import type { Layout, Rect } from '../src/sim/types.ts';
const temple = VENUES.find(v => v.id === 'temple')!.layout, after = (...c: Change[]) => applyChanges(temple, c).layout;
const event = (kind: 'fallenPerson' | 'collapse' | 'sittingCrowd', at: Rect): Change => ({ id: kind, kind, at, label: `the ${kind}` });
const fallen = event('fallenPerson', { x: 23.75, y: 12.65, w: 0.5, h: 0.7 }), collapse = event('collapse', { x: 30, y: 12, w: 3, h: 4.5 }), sitting = event('sittingCrowd', { x: 30, y: 12, w: 6, h: 4.5 }); // leaves 1.5 m of a 6 m lane
/** People outside a fence, coming in through one 4 m gate. */
const entry = (perMinute?: number, people = 60): Layout => ({ width: 30, height: 20, walls: [{ x1: 18, y1: 0, x2: 18, y2: 8 }, { x1: 18, y1: 12, x2: 18, y2: 20 }, { x1: 18, y1: 8, x2: 18, y2: 12, kind: 'gate', open: true, name: 'Gate 3', ...(perMinute ? { perMinute } : {}) }], exits: [{ x: 26, y: 0, w: 4, h: 20 }], spawns: [{ x: 4, y: 4, w: 11, h: 12, count: people }] });
const slowTo = (perMinute: number): Change => ({ id: 'g', kind: 'gateSpeed', itemId: 'Gate 3', perMinute, label: `Gate 3 slowed to ${perMinute} a minute` });
const inside = (s: Sim) => { let k = 0; for (let i = 0; i < s.n; i++) if (!s.alive[i] || s.x[i] > 18) k++; return k; };

for (const [name, change] of [['a fallen person', fallen], ['a collapse', collapse], ['a sitting crowd', sitting]] as const) test(`${name} in the lane: nobody walks through it, everyone still gets out, and it is more crowded`, () => {
  const l = after(change), s = new Sim(l, PARAMS, 1), at = (change as { at: Rect }).at; assert.ok(!traps(l));
  while (s.exited < s.n && s.time < 600) { s.step(); for (let i = 0; i < s.n; i++) if (s.alive[i]) assert.ok(!(s.x[i] > at.x && s.x[i] < at.x + at.w && s.y[i] > at.y && s.y[i] < at.y + at.h)); }
  assert.equal(s.exited, 450);
  assert.ok(assess(l, PARAMS, 1, false).exposure > assess(temple, PARAMS, 1, false).exposure * 1.15);
});
test('a sitting crowd that leaves plenty of room makes little difference', () => {
  const mean = (l: Layout) => [1, 2, 3].reduce((t, k) => t + assess(l, PARAMS, k, false).exposure / 3, 0), small = event('sittingCrowd', { x: 30, y: 12, w: 6, h: 2 });
  assert.ok(mean(after(small)) < mean(temple) * 1.15);
});
test('events are never offered as something to move, but can be cleared', () => {
  for (const c of [fallen, collapse, sitting]) {
    assert.deepEqual(repairs(temple, [c], [c.label]), []); assert.ok(!candidates(after(c)).some(f => f.label.includes(c.label)));
    assert.throws(() => after(c, { id: 'm', kind: 'move', itemId: c.label, dx: 1, dy: 0, label: 'move it' }), ChangeError);
    assert.equal(after(c, { id: 'r', kind: 'remove', itemId: c.label, label: 'cleared' }).stalls!.length, 0);
  }
});
test('a gate lets through the number of people it is set to, and no burst after a quiet spell', () => {
  const s = new Sim(entry(30), PARAMS, 1); let first = 0, last = 0;
  while (s.time < 90) { s.step(); const k = inside(s); if (!first && k) first = s.time; if (first && s.time <= first + 60) last = k; }
  assert.ok(Math.abs(last - 31) <= 1, `${last} in the first minute`);
  while (s.exited < s.n && s.time < 300) s.step(); assert.equal(s.exited, 60);
  assert.ok(Math.abs(s.time - (first + 118)) < 20, `took ${s.time} s`);
});
test('a slow gate builds a queue, a fast enough one changes nothing much, and waiting is not being trapped', () => {
  const free = assess(entry(undefined, 300), PARAMS, 1), slow = assess(entry(20, 300), PARAMS, 1), fast = assess(entry(1000, 300), PARAMS, 1);
  assert.ok(slow.exposure > free.exposure + 20 && slow.clearTime > 600); assert.equal(slow.left, 0); // 300 people at 20 a minute need 15 minutes
  assert.ok(Math.abs(fast.clearTime - free.clearTime) < 10);
});
test('gate speed can be set on an open gate only, and layouts without it score exactly as before', () => {
  assert.equal(applyChanges(entry(), [slowTo(20)]).layout.walls[2].perMinute, 20);
  for (const n of [0, -5, NaN, 1e9]) assert.throws(() => applyChanges(entry(), [slowTo(n)]), ChangeError);
  assert.throws(() => applyChanges(entry(), [{ id: 'l', kind: 'lockGate', itemId: 'Gate 3', label: 'lock' }, slowTo(20)]), ChangeError);
  assert.throws(() => after({ ...slowTo(20), itemId: 'the shoe-stall barrier' } as Change), ChangeError);
  assert.equal(assess(temple, PARAMS, 1001, false).exposure, assess({ ...temple, walls: temple.walls.map(w => ({ ...w, perMinute: 5 })) }, PARAMS, 1001, false).exposure); // shut gates and walls ignore it
});
test('gate speed and events survive saving, and hostile values are cleaned', () => {
  const l = { ...entry(20), stalls: [{ x: 5, y: 5, w: 3, h: 2, name: 'people sitting', event: 'sitting' as const }] }; assert.deepEqual(cleanLayout(JSON.parse(JSON.stringify(l))), l);
  const bad = cleanLayout({ ...entry(), walls: [{ x1: 1, y1: 1, x2: 5, y2: 1, kind: 'gate', open: true, perMinute: 1e9 }, { x1: 1, y1: 3, x2: 5, y2: 3, kind: 'gate', perMinute: 'x' }], stalls: [{ x: 1, y: 5, w: 1, h: 1, event: '<b>' }] })!;
  assert.equal(bad.walls[0].perMinute, 1000); assert.ok(!('perMinute' in bad.walls[1]) && !('event' in bad.stalls![0]));
});
