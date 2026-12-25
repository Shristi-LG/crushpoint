import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keepClear, namedItems, overlap, placeLabels, plainName } from '../src/app/map-labels.ts';
import { accept, current, ownedItems, type Approved } from '../src/app/approval.ts';
import { blankForm, toChange } from '../src/app/desk-text.ts';
import { READY, openReady } from '../src/app/ready-events.ts';
import { merge, packMap, watchSpots } from '../src/sim/plan.ts';
import { PARAMS } from '../src/sim/params.ts';
import type { Layout } from '../src/sim/types.ts';
function checkMap(l: Layout, spots: { x: number; y: number }[], what: string) {
  const names = placeLabels(l, spots), clear = keepClear(l, spots);
  assert.equal(names.length, namedItems(l).length, `${what}: every name is on the map`);
  // The same words as the owners table (gates add ": open" or ": shut").
  for (const i of ownedItems(l)) assert.ok(names.some(n => n.text.replace(/: (open|shut)$/, '') === plainName(i)), `${what}: ${i.name}`);
  names.forEach((n, k) => {
    assert.ok(n.x >= 0 && n.y >= 0 && n.x + n.w <= l.width && n.y + n.h <= l.height, `${what}: ${n.text} is off the map`);
    for (const c of clear) assert.equal(overlap(n, c), 0, `${what}: ${n.text} covers something`);
    for (const m of names.slice(k + 1)) assert.equal(overlap(n, m), 0, `${what}: ${n.text} covers ${m.text}`);
  });
}
test('both examples, before and after the changes: every barrier is named on the printed map, and no name covers anything', () => {
  for (const r of READY) {
    let a: Approved = openReady(r);
    for (let k = 0; k <= r.steps.length; k++) {
      const l = current(a), spots = watchSpots(l, merge([21, 22, 23].map(seed => packMap(l, PARAMS, seed)))); // the crowds the sheet uses
      assert.ok(spots.length, `${r.id}: no numbered spots, so this checks too little`);
      checkMap(l, spots, `${r.id}, ${k} changes`);
      if (r.steps[k]) a = accept(a, toChange({ ...blankForm(), ...r.steps[k].form }, l, `s${k}`));
    }
  }
});
test('names stay apart on a crowded corner', () => {
  const l: Layout = { width: 40, height: 30, exits: [{ x: 37, y: 0, w: 3, h: 30 }], spawns: [], stalls: [{ x: 21, y: 14, w: 1, h: 2, name: 'tea stall' }, { x: 23, y: 14, w: 1, h: 2, name: 'snack stall' }],
    walls: [0, 1, 2, 3].map(i => ({ x1: 18, y1: 10 + i * 2, x2: 20, y2: 10 + i * 2, kind: 'barricade' as const, name: `the long queue barrier ${i + 1}` })) };
  checkMap(l, [{ x: 19, y: 13 }, { x: 24, y: 12 }, { x: 16, y: 16 }], 'crowded');
});
