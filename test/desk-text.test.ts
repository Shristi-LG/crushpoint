import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankForm, headline, habitLine, itemsFor, placeAt, talkTo, toChange } from '../src/app/desk-text.ts';
import { applyChanges } from '../src/sim/changes.ts';
import { ChangeError, judge, HABITS, type Habit, type Runs } from '../src/sim/changes.ts';
import { fakeDesk } from '../src/app/fake-desk.ts';
import { VENUES } from '../src/app/venues.ts';
const fest = structuredClone(VENUES[0].layout);
for (const w of fest.walls) if (w.kind) w.owner = 'Meena';
const runs = (v: number): Record<Habit, Runs> => Object.fromEntries(HABITS.map(h => [h, { score: Array(4).fill(v), stuck: Array(4).fill(0) }])) as Record<Habit, Runs>;

test('the form only offers items a change can be made to', () => {
  const bar = fest.walls.find(w => w.kind === 'barricade')!.name!, gate = fest.walls.find(w => w.kind === 'gate')!.name!;
  assert.deepEqual(itemsFor('move', fest), [bar]);
  assert.deepEqual(itemsFor('openGate', fest), [gate]);
  assert.deepEqual(itemsFor('lockGate', fest), [], 'no gate stands open yet');
});
test('a move becomes dx/dy with a plain label', () => {
  const bar = fest.walls.find(w => w.kind === 'barricade')!.name!;
  const c = toChange({ ...blankForm(), kind: 'move', item: bar, dist: 2, dir: 'left' }, fest, 'x');
  assert.deepEqual(c, { id: 'x', kind: 'move', itemId: bar, dx: -2, dy: 0, label: `${bar} moved 2 m left` });
  const up = toChange({ ...blankForm(), kind: 'move', item: bar, dist: 1.5, dir: 'up', owner: ' Ravi ' }, fest, 'y');
  assert.equal(up.kind === 'move' && up.dy, -1.5); assert.equal(up.owner, 'Ravi');
});
test('missing details give words for the screen, not a crash', () => {
  assert.throws(() => toChange({ ...blankForm(), kind: 'move' }, fest), ChangeError);
  assert.throws(() => toChange({ ...blankForm(), kind: 'addStall', name: 'tea' }, fest), /where the stall is/);
  assert.equal(toChange({ ...blankForm(), kind: 'rain' }, fest).label, 'Rain');
});
test('results are worded against Plan 1 and never call anything safe', () => {
  const bad = judge(runs(100), runs(190), [{ itemId: 'the front barricade', owner: 'Meena', label: '' }, { itemId: 'tea stall', label: '' }]);
  assert.equal(bad.verdict, 'clash'); assert.equal(headline(bad), '90% worse than Plan 1');
  assert.deepEqual(talkTo(bad), ['Meena (front barricade)', 'tea stall']);
  const same = judge(runs(100), runs(102));
  assert.equal(headline(same), 'Little change from Plan 1');
  const none = judge(runs(0), runs(12));
  assert.match(habitLine(none.worst), /Plan 1 had none/);
  for (const r of [bad, same, none]) for (const t of [headline(r), ...r.habits.map(habitLine)]) assert.doesNotMatch(t, /safe/i);
});
test('the desk accepts what the form builds, and a ChangeError comes back for impossible ones', async () => {
  const d = fakeDesk(1), gate = fest.walls.find(w => w.kind === 'gate')!.name!;
  const r = await d.testChange(fest, [], toChange({ ...blankForm(), kind: 'lockGate', item: gate }, fest));
  assert.equal(r.fake, true);
  await assert.rejects(d.testChange(fest, [], toChange({ ...blankForm(), kind: 'move', item: 'nothing', dist: 1 }, fest)), ChangeError);
});
test('a click places a 1 x 2 m stall on the half-metre grid, and the demo spot is reachable', () => {
  const temple = structuredClone(VENUES.find(v => v.id === 'temple')!.layout), f = blankForm();
  assert.deepEqual([f.w, f.h], [1, 2]);
  assert.deepEqual(placeAt(f, 29.1, 12.9, temple), { x: 28.5, y: 12 }, 'a click near the middle of the demo spot');
  assert.deepEqual(placeAt(f, 28.9, 13.2, temple), { x: 28.5, y: 12 }, 'a slightly different click lands in the same place');
  assert.deepEqual(placeAt(f, -3, 999, temple), { x: 0, y: temple.height - 2 }, 'kept on the map');
  const c = toChange({ ...f, kind: 'addStall', name: 'flower stall', ...placeAt(f, 29, 13, temple) }, temple, 'd');
  assert.doesNotThrow(() => applyChanges(temple, [c]), 'touching the wall is allowed');
});
test('people sitting and a slow gate: new events from the engine', () => {
  const l = structuredClone(fest), gate = l.walls.find(w => w.kind === 'gate')!;
  assert.deepEqual(itemsFor('gateSpeed', l), [], 'only open gates can be slowed');
  gate.open = true;
  assert.deepEqual(itemsFor('gateSpeed', l), [gate.name]);
  const slow = toChange({ ...blankForm(), kind: 'gateSpeed', item: gate.name!, perMinute: 40 }, l, 'g');
  assert.equal(slow.label, `${gate.name} slowed to 40 people a minute`);
  assert.throws(() => toChange({ ...blankForm(), kind: 'gateSpeed', item: gate.name! }, l), /people it lets through/);
  const sit = toChange({ ...blankForm(), kind: 'sittingCrowd', x: 5, y: 6, w: 2, h: 3 }, l, 's');
  assert.deepEqual(sit.kind === 'sittingCrowd' && sit.at, { x: 5, y: 6, w: 2, h: 3 });
  const after = applyChanges(l, [sit]).layout, area = after.stalls!.find(s => s.event)!.name!;
  assert.ok(!itemsFor('move', after).includes(area), 'nobody moves people sitting');
  assert.ok(itemsFor('remove', after).includes(area), 'but they can be cleared');
});
test('an improvement is called better, not "little change"', () => {
  const better = judge(runs(314), runs(122));
  assert.equal(headline(better), '61% better than Plan 1');
  assert.match(habitLine(better.habits[0]), /61% better than Plan 1 \(122 person-minutes packed tight, Plan 1 314\)/);
  assert.equal(headline(judge(runs(100), runs(97))), 'Little change from Plan 1');
  assert.equal(headline(judge(runs(100), runs(120))), '20% worse than Plan 1');
});
