import { test } from 'node:test';
import assert from 'node:assert/strict';
import { report, isClose, type Done } from '../scripts/desk-check-lib.ts';
import { makeCases } from '../scripts/desk-check-cases.ts';
import { applyChanges } from '../src/sim/changes.ts';
import { VENUES } from '../src/app/venues.ts';

const d = (id: number, truth: Done['truth'], app: Done['app'], truthPct: number | null = null): Done => ({ id, venue: 'temple', truth, app, truthPct });

test('missed clashes are counted out of real clashes, not out of all cases', () => {
  const r = report([d(1, 'clash', 'noProblem'), d(2, 'clash', 'clash'), d(3, 'clash', 'borderline'), d(4, 'noProblem', 'noProblem'), d(5, 'noProblem', 'clash'), d(6, 'borderline', 'noProblem'), d(7, 'noProblem', 'borderline')]);
  assert.deepEqual(r.missedClashes, { count: 1, outOfRealClashes: 3, pct: 1 / 3 * 100 });
  assert.equal(r.clashesCalledBorderline, 1);
  assert.deepEqual(r.otherProblemsMissed, { count: 1, outOfRealBorderline: 1 });
  assert.deepEqual(r.falseAlarms, { calledBorderline: 1, calledClash: 1, outOfRealNoProblem: 3 });
  assert.equal(r.table.clash.noProblem, 1); assert.equal(r.table.noProblem.clash, 1);
  assert.equal(r.smallSample, true); // fewer than 30 real clashes
});
test('close cases are within 3 points of the 15% or 30% line', () => {
  assert.equal(isClose(12), true); assert.equal(isClose(18), true); assert.equal(isClose(27), true); assert.equal(isClose(33), true);
  assert.equal(isClose(11.9), false); assert.equal(isClose(22), false); assert.equal(isClose(null), false);
  assert.deepEqual(report([d(1, 'clash', 'borderline', 31), d(2, 'clash', 'clash', 31), d(3, 'clash', 'clash', 80)]).closeCases, { count: 2, appDifferent: 1 });
});
test('the same seed always gives the same valid cases, with different items in each case', () => {
  const temple = VENUES.find(v => v.id === 'temple')!.layout, spots = [{ x: 28.5, y: 12, w: 1, h: 2 }, { x: 35, y: 16, w: 2, h: 1 }, { x: 10, y: 3, w: 1, h: 2 }];
  const venues = [{ id: 'temple', layout: temple, spots }];
  const a = makeCases(7, 25, venues), b = makeCases(7, 25, venues);
  assert.deepEqual(a, b); assert.notDeepEqual(makeCases(8, 25, venues), a);
  for (const c of a) {
    const all = [...c.before, c.change];
    assert.ok(all.length >= 1 && all.length <= 3);
    const items = all.map(q => q.kind === 'addStall' ? q.stall.name : 'itemId' in q ? q.itemId : q.id);
    assert.equal(new Set(items).size, items.length);
    assert.doesNotThrow(() => applyChanges(temple, all));
  }
  assert.ok(new Set(a.map(c => c.before.length)).size > 1);
});
