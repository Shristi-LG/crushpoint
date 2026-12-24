import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyChanges, itemsOf, judge, pickRepair, planProblems, ChangeError, type Change, type Runs, type TestResult } from '../src/sim/changes.ts';
import { cleanLayout } from '../src/sim/check.ts';
import { candidates } from '../src/sim/fixes.ts';
import { assess } from '../src/sim/risk.ts';
import { PARAMS } from '../src/sim/params.ts';
import { VENUES } from '../src/app/venues.ts';
import { fakeDesk } from '../src/app/fake-desk.ts';
import type { Layout } from '../src/sim/types.ts';
const temple = VENUES.find(v => v.id === 'temple')!.layout, SHOE = 'the shoe-stall barrier', GATE = 'the side lane gate';
const plan: Layout = { ...temple, walls: temple.walls.map(w => w.kind ? { ...w, owner: w.kind === 'gate' ? 'gate team' : 'traffic police' } : w) };
const move = (dx: number, dy = 0, itemId = SHOE): Change => ({ id: 'm', kind: 'move', itemId, dx, dy, label: 'Barrier moved' });
const add = (x = 28.5, name = 'flower stall'): Change => ({ id: 's', kind: 'addStall', stall: { x, y: 12, w: 1, h: 2, name }, owner: 'Meena', label: 'New flower stall' });
const runs = (a: number[], b = a, stuck = a.map(() => 0)) => ({ avoidQueues: { score: a, stuck } as Runs, shortestWay: { score: b, stuck } as Runs });
const base = runs([100, 100]);

test('the worse walking habit decides, on the 15% and 30% lines', () => {
  const v = (a: number, b: number) => judge(base, runs([a, a], [b, b]));
  assert.equal(v(100, 115).verdict, 'noProblem'); assert.equal(v(104, 115.5).verdict, 'borderline'); assert.equal(v(104, 130).verdict, 'borderline'); assert.equal(v(131, 100).verdict, 'clash');
  const r = v(104, 116); assert.equal(r.worst.habit, 'shortestWay'); assert.equal(r.worst.worsePct, 16); assert.equal(r.habits.length, 2);
  assert.deepEqual(judge(base, runs([100, 180])).heldOn, { crowds: 1, of: 2 });
});
test('tiny rises are no problem, and people who cannot get out always are', () => {
  assert.equal(judge(runs([1, 1]), runs([4, 4])).verdict, 'noProblem');
  const zero = judge(runs([0, 0]), runs([50, 50])); assert.equal(zero.verdict, 'clash'); assert.equal(zero.worst.worsePct, null);
  assert.equal(judge(base, runs([90, 90], [90, 90], [0, 1])).verdict, 'clash');
});
test('a repair is the smallest under 12%, else the smallest under 15% marked as close, else none', () => {
  const t = (size: number, a: number, b: number) => ({ size, repair: move(size), result: judge(base, runs([a, a], [b, b])) });
  const pick = (...o: ReturnType<typeof t>[]) => { const r = pickRepair(o); return 'none' in r ? null : [(r.repair as { dx: number }).dx, r.closeToLimit]; };
  assert.deepEqual(pick(t(3, 101, 109), t(2, 106, 114), t(2.5, 103, 111)), [2.5, false]);
  assert.deepEqual(pick(t(2, 106, 114), t(1, 111, 118)), [2, true]); assert.equal(pick(t(1, 100, 115)), null);
});
test('changes stack in order and never alter Plan 1', () => {
  const was = structuredClone(plan), r = applyChanges(plan, [move(3), add(), { id: 'r', kind: 'rain', label: 'Rain' }, move(2.5, 0, 'flower stall')]);
  assert.deepEqual(plan, was); assert.ok(r.rain); assert.equal(r.layout.walls.find(w => w.name === SHOE)!.x1, 27); assert.equal(r.layout.stalls![0].x, 31);
  assert.deepEqual(cleanLayout(r.layout), r.layout);
});
test('impossible changes are refused in plain words', () => {
  const no = (re: RegExp, ...c: Change[]) => assert.throws(() => applyChanges(plan, c), (e: Error) => e instanceof ChangeError && re.test(e.message));
  no(/go through/, move(0, 3)); no(/outside/, move(40)); no(/no "x"/, move(1, 0, 'x')); no(/only be opened/, move(1, 0, GATE)); no(/stand on/, add(23.5), move(0, 1, 'flower stall')); no(/already/, add(), add(34)); no(/not a gate/, { id: 'g', kind: 'lockGate', itemId: SHOE, label: '' });
});
test('a gate can be opened and locked again, and open means walk through', () => {
  const g = (kind: 'openGate' | 'lockGate'): Change => ({ id: kind, kind, itemId: GATE, label: kind }), open = applyChanges(plan, [g('openGate')]).layout;
  const gone = { ...plan, walls: plan.walls.filter(w => w.name !== GATE) };
  assert.deepEqual(assess(open, PARAMS, 1), assess(gone, PARAMS, 1)); assert.deepEqual(applyChanges(plan, [g('openGate'), g('lockGate')]).layout, plan);
  assert.ok(!candidates(open).some(c => c.label === `Open ${GATE}`));
});
test('owners and open gates survive saving and sharing', () => {
  const l = applyChanges(plan, [add(), { id: 'g', kind: 'openGate', itemId: GATE, label: '' }]).layout; l.stalls![0].owner = 'Meena';
  assert.deepEqual(cleanLayout(JSON.parse(JSON.stringify(l))), l);
});
test('a plan needs a unique name and an owner on every item', () => {
  assert.deepEqual(planProblems(plan), []); assert.equal(planProblems(temple).length, 3);
  assert.match(planProblems({ ...plan, stalls: [{ x: 1, y: 1, w: 1, h: 1, name: SHOE, owner: 'x' }] })[0], /Two items/);
});
test('the people to talk to come from the change, the plan, or the stall added earlier', () => {
  assert.deepEqual(itemsOf(plan, [move(3), add(), move(1, 0, 'flower stall')]).map(i => i.owner), ['traffic police', 'Meena', 'Meena']);
});
test('the stand-in desk gives every kind of answer, marked as fake', async () => {
  const d = fakeDesk(0), v = async (before: Change[], c: Change) => { const r: TestResult = await d.testChange(plan, before, c); assert.equal(r.fake, true); return r; };
  assert.equal((await v([], move(3))).verdict, 'noProblem'); assert.equal((await v([], { id: 'r', kind: 'rain', label: 'Rain' })).verdict, 'borderline');
  const bad = await v([move(3)], add()); assert.equal(bad.verdict, 'clash'); assert.deepEqual(bad.itemsInvolved.map(i => i.owner), ['traffic police', 'Meena']);
  const fix = await d.findRepair(plan, [move(3), add()]); assert.ok('repair' in fix && fix.result.verdict === 'noProblem');
  assert.ok('none' in await d.findRepair(plan, [{ id: 'c', kind: 'collapse', at: { x: 30, y: 13, w: 2, h: 2 }, label: 'Collapse' }]));
  assert.equal((await d.findClashes(plan, [move(3), add(), { id: 'r', kind: 'rain', label: 'Rain' }])).length, 1);
  await assert.rejects(d.testChange(plan, [], move(40)), ChangeError); await assert.rejects(d.testChange(plan, [], move(3), { signal: AbortSignal.abort() }));
});
