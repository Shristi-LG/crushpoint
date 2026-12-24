import { test } from 'node:test';
import assert from 'node:assert/strict';
import { approvalProblems, ownersIn, measurable, scaleCheck, approve, accept, version, current, parse } from '../src/app/approval.ts';
import { VENUES } from '../src/app/venues.ts';
const fest = structuredClone(VENUES[0].layout);
const owned = () => { const l = structuredClone(fest); for (const w of l.walls) if (w.kind) w.owner = 'Ravi'; return l; };
test('approval is blocked until every barricade and gate has an owner', () => {
  assert.ok(approvalProblems(fest).some(p => /no owner/.test(p)));
  assert.deepEqual(approvalProblems(owned()), []);
});
test('stalls count too, and share warnings list each owner once', () => {
  const l = owned(); l.stalls = [{ x: 5, y: 5, w: 2, h: 1, name: 'tea stall' }];
  assert.ok(approvalProblems(l).some(p => /tea stall/.test(p)));
  l.stalls[0].owner = 'Asha';
  assert.deepEqual(ownersIn(l).sort(), ['Asha', 'Ravi']);
  assert.ok(measurable(l).some(m => m.item === 'tea stall, long side' && m.drawn === 2));
});
test('the scale check needs two items and catches a wrong-sized map', () => {
  const [a, b] = measurable(fest);
  assert.equal(scaleCheck([{ ...a, real: a.drawn }]).ok, false);
  assert.equal(scaleCheck([{ ...a, real: a.drawn * 1.05 }, { ...b, real: b.drawn }]).ok, true);
  const bad = scaleCheck([{ ...a, real: a.drawn * 1.5 }, { ...b, real: b.drawn }]);
  assert.equal(bad.ok, false); assert.match(bad.message, /wrong size/);
});
test('Plan 1 stays frozen and accepted changes count up the version', () => {
  const l = owned(), gate = l.walls.find(w => w.kind === 'gate')!;
  const a = accept(approve(l, []), { id: 'c1', kind: 'openGate', itemId: gate.name!, label: 'Open the gate' });
  assert.equal(version(a), 2);
  assert.equal(current(a).walls.find(w => w.name === gate.name)!.open, true);
  assert.equal(a.plan1.walls.find(w => w.name === gate.name)!.open, undefined, 'Plan 1 never changes');
});
test('saved approvals are checked when read back', () => {
  const a = approve(owned(), [{ item: 'x', drawn: 4, real: 4 }]);
  assert.deepEqual(parse(JSON.parse(JSON.stringify(a))), a);
  for (const j of [null, {}, { at: 'x', plan1: 5, changes: [], measures: [] }]) assert.equal(parse(j), null);
  assert.equal(parse({ ...a, changes: [{ change: { id: 'z', kind: 'remove', itemId: 'nothing here', label: '' }, at: '' }] }), null, 'a change that no longer applies');
});
