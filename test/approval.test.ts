import { test } from 'node:test';
import assert from 'node:assert/strict';
import { approvalProblems, ownersIn, measurable, scaleCheck, approve, accept, undoLast, version, current, parse, dayFile, readDayFile, dayFileName, savedLine, startWith, lossWarning } from '../src/app/approval.ts';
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
test('undo takes back a repair together with the change it repaired', () => {
  const l = owned(), bar = l.walls.find(w => w.kind === 'barricade')!.name!;
  let a = accept(approve(l, []), { id: 'm', kind: 'move', itemId: bar, dx: -1, dy: 0, label: 'moved' });
  a = accept(a, { id: 's', kind: 'addStall', stall: { x: 5, y: 5, w: 2, h: 1, name: 'tea' }, label: 'tea added' });
  a = accept(a, { id: 'r', kind: 'move', itemId: 'tea', dx: 2, dy: 0, label: 'slide tea' }, new Date(), 's');
  assert.equal(version(a), 4);
  const b = undoLast(a);
  assert.deepEqual(b.changes.map(c => c.change.id), ['m']);
  assert.equal(version(undoLast(b)), 1);
  assert.deepEqual(parse(JSON.parse(JSON.stringify(a)))!.changes[2].repairs, 's');
});
test('a day file carries the whole day and reads back the same', () => {
  const l = owned(), gate = l.walls.find(w => w.kind === 'gate')!.name!;
  const a = accept(approve(l, [{ item: 'Wall 1', drawn: 28, real: 28 }]), { id: 'g', kind: 'openGate', itemId: gate, label: `${gate} opened` });
  const d = JSON.parse(JSON.stringify(dayFile(a)));
  assert.equal(d.plan, 2); assert.equal(d.summary.length, 2); assert.match(d.summary[1], /opened/);
  assert.deepEqual(readDayFile(d), a);
  assert.equal(readDayFile(l), null, 'a layout file is not a day file');
  assert.equal(readDayFile({ ...d, app: 'other' }), null);
  assert.match(dayFileName(a, new Date(2026, 11, 26, 9, 5)), /^crushpoint-day-plan2-20261226-0905\.json$/);
});
test('the screen says when the newest plan is not in a day file yet', () => {
  const a = approve(owned(), []);
  assert.equal(savedLine(a, null).behind, true);
  assert.equal(savedLine(a, { plan: 1, at: new Date().toISOString(), approvedAt: a.at }).behind, false);
  const b = accept(a, { id: 'r', kind: 'rain', label: 'Rain' });
  assert.match(savedLine(b, { plan: 1, at: new Date().toISOString(), approvedAt: a.at }).text, /Plan 2 is not in a file yet/);
  assert.equal(savedLine(b, { plan: 2, at: '', approvedAt: 'another day' }).behind, true, 'a file from another approval does not count');
});
test('the Temple lane event opens approved, with every owner, ready for the desk', async () => {
  const { READY, openReady } = await import('../src/app/ready-events.ts');
  const a = openReady(READY.find(r => r.id === 'ready-temple')!);
  assert.deepEqual(approvalProblems(a.plan1), [], 'no missing names or owners');
  assert.equal(scaleCheck(a.measures).ok, true);
  assert.equal(version(a), 1); assert.equal(a.ready, 'ready-temple');
  assert.equal(parse(JSON.parse(JSON.stringify(a)))!.ready, 'ready-temple', 'kept after a reload');
});
test('a shared link opens as not approved, and the saved plan is set aside, not lost', () => {
  const saved = approve(owned(), []);
  assert.deepEqual(startWith(fest, saved), { approved: null, aside: saved });
  assert.deepEqual(startWith(fest, null), { approved: null, aside: null });
  assert.deepEqual(startWith(null, saved), { approved: saved, aside: null }, 'without a link the approved plan opens as before');
});
test('the question before deleting a plan says what is lost', () => {
  const l = owned(), bar = l.walls.find(w => w.kind === 'barricade')!.name!;
  const one = approve(l, []), two = accept(one, { id: 'm', kind: 'move', itemId: bar, dx: -1, dy: 0, label: 'moved' });
  assert.match(lossWarning(one, 'Opening another venue'), /^Opening another venue deletes your approved plan \(Plan 1\) from this browser/);
  assert.match(lossWarning(two, 'Opening another venue'), /\(Plan 2\) and its 1 accepted change from/);
});
test('both examples open approved, with made-up owners on every item', async () => {
  const { READY, openReady } = await import('../src/app/ready-events.ts');
  assert.deepEqual(READY.map(r => r.id), ['ready-temple', 'ready-fest']);
  for (const r of READY) { const a = openReady(r); assert.deepEqual(approvalProblems(a.plan1), [], r.id); }
});
test('the Temple lane steps: the barrier first, then the stall, each owner named, and no result given away', async () => {
  const { EXAMPLE, READY, openReady, stepAt } = await import('../src/app/ready-events.ts');
  const { blankForm, toChange } = await import('../src/app/desk-text.ts');
  assert.equal(EXAMPLE, 'Example: made-up venue, owners and measurements');
  const r = READY.find(q => q.id === 'ready-temple')!, plan = openReady(r);
  const [move, stall] = r.steps.map((s, i) => toChange({ ...blankForm(), ...s.form }, plan.plan1, `s${i}`));
  assert.ok(move.kind === 'move' && move.itemId === 'the shoe-stall barrier' && move.dx === 3 && move.dy === 0 && move.owner === 'Traffic police');
  assert.equal(plan.plan1.walls.find(w => w.name === 'the shoe-stall barrier')!.owner, 'Traffic police');
  assert.ok(stall.kind === 'addStall'); assert.deepEqual(stall.stall, { x: 28.5, y: 12, w: 1, h: 2, name: 'flower stall', owner: 'Meena' });
  const one = accept(plan, move), both = accept(one, stall);
  assert.equal(stepAt(r, plan), 0, 'step 2 waits for step 1');
  assert.equal(stepAt(r, accept(plan, stall)), 0);
  assert.equal(stepAt(r, one), 1);
  assert.equal(stepAt(r, both), 2);
  assert.equal(stepAt(r, undoLast(both)), 1, 'undoing a change brings its step back');
  for (const q of READY) {
    for (const s of q.steps) assert.doesNotThrow(() => current(accept(openReady(q), toChange({ ...blankForm(), ...s.form }, openReady(q).plan1, 'x'))));
    for (const t of [q.story, ...q.steps.map(s => s.text)]) assert.doesNotMatch(t, /clash|worse|no problem|%/i);
  }
});
