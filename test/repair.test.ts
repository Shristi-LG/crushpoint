import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Crowds, type RunJobs, type SimJob } from '../src/sim/crowds.ts';
import { changeTester } from '../src/sim/test-change.ts';
import { repairFinder, repairs } from '../src/sim/repair.ts';
import { applyChanges, ChangeError, type Change, type TestResult } from '../src/sim/changes.ts';
import { VENUES } from '../src/app/venues.ts';
import type { Layout } from '../src/sim/types.ts';
const plan = VENUES.find(v => v.id === 'temple')!.layout, SHOE = 'the shoe-stall barrier', at = (l: Layout) => l.walls.find(w => w.name === SHOE)!.x1;
const barrier: Change = { id: 'b', kind: 'move', itemId: SHOE, dx: 3, dy: 0, label: 'Barrier moved' }, stall: Change = { id: 's', kind: 'addStall', stall: { x: 28.5, y: 12, w: 1, h: 2, name: 'flower stall' }, label: 'New stall' };
/** % worse depends only on the gap between barrier and stall along the lane. */
const engine = (worse: (gap: number, l: Layout) => number, log: SimJob[] = []): RunJobs => async (jobs, { tick, signal }) => jobs.map(j => {
  signal?.throwIfAborted(); log.push(j); tick(); const s = j.layout.stalls?.[0];
  return { exposure: 100 + (s ? worse(s.x - at(j.layout), j.layout) : 0), peak: 5, clearTime: 60, left: 0, placed: 450, requested: 450 };
});
const find = (e: RunJobs, o = {}) => repairFinder(new Crowds(e, 1))(plan, [barrier, stall], o);
test('the repair is the smallest move with room to spare, on the newest item, plus a tested roomier one', async () => {
  const r = await find(engine(g => g >= 4 ? 21 - 2.5 * g : g >= 3.5 ? 14 : 90)); assert.ok('repair' in r);
  assert.equal(r.repair.label, 'Move flower stall 2.5 m right'); assert.equal(r.closeToLimit, false); assert.equal(r.roomier!.repair.label, 'Move flower stall 3 m right');
  assert.ok(r.roomier!.result.worst.worsePct! < r.result.worst.worsePct!); assert.equal(r.result.heldOn.of, 20);
});
test('no roomier move is offered when it is no better', async () => { const r = await find(engine(g => g === 4 ? 5 : g > 4 ? 9 : 90)); assert.ok('repair' in r && !r.roomier); });
test('a repair between 12% and 15% is marked close to the limit, and none is said plainly', async () => {
  const r = await find(engine(g => g >= 4 ? 14 : 90)); assert.ok('repair' in r && r.closeToLimit); assert.equal(r.repair.label, 'Move flower stall 2.5 m right');
  assert.deepEqual(await find(engine(() => 90)), { none: true });
});
test('if the blamed items cannot help, anything else that can move is tried', async () => {
  const r = await find(engine((_, l) => l.walls.find(w => w.name === 'the queue barrier')!.x1 === 16 ? 0 : l.walls.some(w => w.open) ? 90 : 90)); assert.ok('repair' in r);
  assert.equal(r.repair.label, 'Move the queue barrier 1 m left');
});
test('repairs are never impossible: no walls crossed or jumped, nobody trapped, no gap too narrow to trust', () => {
  const all = [barrier, stall], list = repairs(plan, all, ['flower stall', SHOE, 'the side lane gate']), has = (l: string) => list.some(t => t.repair.label === l);
  assert.ok(has('Move flower stall 2.5 m right') && has('Open the side lane gate') && has(`Move ${SHOE} 1 m up`));
  assert.ok(!list.some(t => /^Move flower stall [\d.]+ m up/.test(t.repair.label)), 'the lane wall is above the stall');
  assert.ok(!has('Move flower stall 0.5 m down') && !has(`Move ${SHOE} 0.5 m up`), 'would leave a 0.5 m gap');
  for (const t of list) assert.deepEqual(applyChanges(plan, [...all, t.repair]).layout, t.layout);
});
test('a stall against a wall is slid along it before being pulled into the lane', async () => {
  const out = (l: Layout) => l.stalls![0].y === 14, slid = await find(engine((g, l) => g >= 4 || out(l) ? 0 : 90)); assert.ok('repair' in slid); assert.equal(slid.repair.label, 'Move flower stall 2.5 m right');
  const only = await find(engine((_, l) => out(l) ? 0 : 90)); assert.ok('repair' in only); assert.equal(only.repair.label, 'Move flower stall 2 m down');
});
test('the newest change is asked to move first, even if another item could move less', async () => {
  const e = engine((g, l) => g >= 4 || l.walls.find(w => w.name === SHOE)!.y1 === 13 ? 0 : 90), r = await find(e); assert.ok('repair' in r); assert.equal(r.repair.label, 'Move flower stall 2.5 m right');
  const back = await repairFinder(new Crowds(e, 1))(plan, [stall, barrier]); assert.ok('repair' in back); assert.equal(back.repair.label, `Move ${SHOE} 2.5 m left`);
});
test('nothing to repair is refused', async () => { await assert.rejects(find(engine(() => 5)), ChangeError); await assert.rejects(repairFinder(new Crowds(engine(() => 0), 1))(plan, []), ChangeError); });
test('a first look comes from 5 crowds before the full answer', async () => {
  const log: SimJob[] = [], quick: [TestResult, number][] = [], r = await changeTester(engine(() => 90, log), 1)(plan, [barrier], stall, { onQuick: q => quick.push([q, log.length]) });
  assert.equal(quick.length, 1); assert.equal(quick[0][0].quick, true); assert.equal(quick[0][0].heldOn.of, 5); assert.equal(quick[0][1], 20); assert.equal(r.quick, undefined); assert.equal(r.heldOn.of, 20);
});
test('no crowd is run twice, even by two calls at once, and one being cancelled does not break the other', async () => {
  const log: SimJob[] = [], slow: RunJobs = async (jobs, o) => { await new Promise((ok, no) => { setTimeout(ok, 30); o.signal?.addEventListener('abort', () => no(o.signal!.reason)); }); return engine(() => 5, log)(jobs, o); };
  const c = new Crowds(slow, 1), t = changeTester(c), stop = new AbortController(), site = { layout: plan, rain: false };
  await Promise.all([c.score([site], 20), t(plan, [], stall)]); assert.equal(log.length, 80);
  const a = t(plan, [], barrier, { signal: stop.signal }), b = t(plan, [], barrier); stop.abort();
  await assert.rejects(a, { name: 'AbortError' }); assert.equal((await b).verdict, 'noProblem');
});
