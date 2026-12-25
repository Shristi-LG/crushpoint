import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gapsAfter, gapText, narrowGaps } from '../src/app/narrow-gap.ts';
import { named, type Change } from '../src/sim/changes.ts';
import { VENUES } from '../src/app/venues.ts';
const fest = VENUES.find(v => v.id === 'fest')!.layout, BAR = 'the front barricade';
const stall: Change = { id: 's', kind: 'addStall', stall: { x: 29, y: 19.5, w: 1, h: 2, name: 'tea stall' }, label: 'Tea stall added' };
const bar = (dx: number, dy: number): Change => ({ id: `b${dx},${dy}`, kind: 'move', itemId: BAR, dx, dy, label: 'moved' });

test('College fest exit: narrow gaps between the barricade and the stall are found, wide ones are not', () => {
  for (const [dx, width] of [[0, '0.54'], [-0.5, '0.86']] as const) for (const [before, now] of [[[bar(dx, 1)], stall], [[stall], bar(dx, 1)]] as const) {
    const g = gapsAfter(fest, [...before], [now]).filter(q => [q.item, q.other].includes(BAR));
    assert.equal(g.length, 1); assert.deepEqual([g[0].item, g[0].other].sort(), ['tea stall', BAR].sort()); assert.equal(g[0].width.toFixed(2), width); assert.ok(gapText(g).startsWith(`${width} m between `));
  }
  assert.deepEqual(gapsAfter(fest, [bar(-1, 1)], [stall]), []); assert.deepEqual(gapsAfter(fest, [stall], [bar(-1, 1)]), []);
});
test('no item on the four example venues as drawn gets the message', () => {
  for (const v of VENUES) for (const i of named(v.layout)) assert.deepEqual(narrowGaps(v.layout, i.name!), [], `${v.name}: ${i.name}`);
});
test('touching is not a gap, exactly 1 m is not under 1 m, and an open gate is not in the way', () => {
  const s = (x: number, name: string) => ({ x, y: 5, w: 1, h: 1, name }), l = (x: number, open = false) => ({ width: 20, height: 20, exits: [], spawns: [], stalls: [s(5, 'one'), s(x, 'two')], walls: [{ x1: 4.5, y1: 0, x2: 4.5, y2: 20, kind: 'gate' as const, name: 'side gate', ...(open ? { open } : {}) }] });
  assert.deepEqual(narrowGaps(l(6, true), 'one'), []); assert.deepEqual(narrowGaps(l(7, true), 'one'), []);
  assert.deepEqual(narrowGaps(l(6.5, true), 'one').map(g => [g.other, g.width]), [['two', 0.5]]);
  assert.deepEqual(narrowGaps(l(9), 'one').map(g => g.other), ['side gate']); assert.deepEqual(narrowGaps(l(9, true), 'side gate'), []);
});
test('a repair is checked together with the change it repairs, and each pair is given once', () => {
  assert.deepEqual(gapsAfter(fest, [bar(0, 1)], [stall, { id: 'r', kind: 'move', itemId: BAR, dx: -1, dy: 0, label: 'repair' }]), []);
  assert.equal(gapsAfter(fest, [], [bar(0, 1), stall]).filter(g => [g.item, g.other].includes(BAR)).length, 1);
  assert.deepEqual(gapsAfter(fest, [], [{ id: 'x', kind: 'remove', itemId: BAR, label: 'removed' }, { id: 'rain', kind: 'rain', label: 'Rain' }]), []);
});
test('the message names both items and the width, and never calls anything safe', () => {
  assert.equal(gapText([]), '');
  assert.equal(gapText([{ item: 'tea stall', other: BAR, width: 0.5408 }]), '0.54 m between the tea stall and the front barricade. This gap is under 1 m. Our results are less reliable here.');
  const two = gapText([{ item: 'tea stall', other: BAR, width: 0.9999 }, { item: 'tea stall', other: 'a wall', width: 0.57 }]);
  assert.match(two, /^0\.99 m .* 0\.57 m between the tea stall and a wall\. These gaps are under 1 m\./); assert.doesNotMatch(two, /safe/i);
});
