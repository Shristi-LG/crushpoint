import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Crowds, type RunJobs, type SimJob } from '../src/sim/crowds.ts';
import { clashSearch, isClash, SEARCH_FIRST } from '../src/sim/clashes.ts';
import { changeList, middle, routes, MOST_STALLS } from '../src/sim/change-list.ts';
import { changeTester, traps, FIRST } from '../src/sim/test-change.ts';
import { applyChanges, type Change } from '../src/sim/changes.ts';
import { inTheWay } from '../src/sim/repair.ts';
import { VENUES } from '../src/app/venues.ts';
import { TEN } from '../data/test-layouts.ts';
import type { Layout } from '../src/sim/types.ts';
const plan = VENUES.find(v => v.id === 'temple')!.layout, SHOE = 'the shoe-stall barrier', QUEUE = 'the queue barrier';
const put = (id: string, x: number): Change => ({ id, kind: 'addStall', stall: { x, y: 12, w: 1, h: 2, name: id }, label: `New ${id}` });
const slip = (itemId: string, dx: number): Change => ({ id: `${itemId} ${dx}`, kind: 'move', itemId, dx, dy: 0, label: `Move ${itemId} ${dx} m` });
const wall = (l: Layout, n: string) => l.walls.find(w => w.name === n)!.x1, from = wall(plan, SHOE);
/** Extra score by layout: what each test says goes wrong. */
const engine = (extra: (l: Layout) => number, log: SimJob[] = []): RunJobs => async (jobs, { tick, signal }) => jobs.map(j => {
  signal?.throwIfAborted(); log.push(j); tick();
  return { exposure: 100 + extra(j.layout), peak: 5, clearTime: 60, left: 0, placed: 450, requested: 450 };
});
const near = (l: Layout) => !!l.stalls?.some(s => s.x === 28.5) && wall(l, SHOE) >= from + 2;

test('every listed change can be made, traps nobody, stands in no crowd or exit, and has its own label', () => {
  for (const v of [...VENUES, ...TEN]) {
    const list = changeList(v.layout), stalls = list.filter(c => c.kind === 'addStall');
    assert.ok(list.length > 0 && stalls.length <= MOST_STALLS, v.name);
    assert.equal(new Set(list.map(c => c.id)).size, list.length, v.name); assert.equal(new Set(list.map(c => c.label)).size, list.length, v.name);
    for (const c of stalls) { assert.ok(c.owner); const { layout } = applyChanges(v.layout, [c]); assert.ok(!traps(layout)); assert.equal(inTheWay(layout, c.stall.name!), 0); }
  }
});
test('owners on the plan are carried into the list, and an open gate is listed as one that could be locked', () => {
  const l = structuredClone(plan), gate = l.walls.find(w => w.kind === 'gate')!; gate.open = true; gate.owner = 'Ravi'; l.walls.find(w => w.name === SHOE)!.owner = 'Asha';
  const list = changeList(l); assert.ok(list.some(c => c.kind === 'lockGate' && c.owner === 'Ravi'));
  assert.ok(list.filter(c => c.kind === 'move' && c.itemId === SHOE).every(c => c.owner === 'Asha'));
});
test('people walk through the lane, not outside it', () => { const r = routes(plan); assert.ok(r(28, 14) > 0.5); assert.equal(r(5, 1), 0); });
test('the middle of a move is where the item ends up', () => assert.equal(middle(plan, slip(SHOE, 3))[0] - middle(plan, slip(SHOE, 0))[0], 3));

test('finds the pair that is fine alone and bad together, with the smallest slip, on crowds the search never saw', async () => {
  const log: SimJob[] = [], bar: number[] = [];
  const r = await clashSearch(engine(l => near(l) ? 90 : 0, log))(plan, [slip(SHOE, 3), slip(SHOE, 2), slip(SHOE, 1), slip(QUEUE, 1), put('flower stall', 28.5)], { onProgress: v => bar.push(v) });
  assert.equal(r.clashes.length, 1); const [c] = r.clashes; assert.deepEqual(c.pair.map(p => p.id).sort(), ['flower stall', `${SHOE} 2`]);
  assert.deepEqual(c.alone.map(a => a.verdict), ['noProblem', 'noProblem']); assert.equal(c.together.verdict, 'clash'); assert.deepEqual(c.together.heldOn, { crowds: 20, of: 20 });
  const seeds = new Set(log.map(j => j.seed)); assert.ok(seeds.has(SEARCH_FIRST) && seeds.has(FIRST + 19)); assert.ok(SEARCH_FIRST + 20 <= FIRST);
  assert.ok(bar.every((v, i) => !i || v >= bar[i - 1])); assert.equal(bar.at(-1), 1);
});
test('mild near-duplicates and changes that are bad alone do not hide a real clash', async () => {
  // The search crowds see every pair as bad. On the final crowds only a 3 m slip is, and the stall at 27 is bad by itself.
  const run: RunJobs = async (jobs, o) => jobs.map(j => {
    o.tick(); const s = j.layout.stalls?.[0].x, d = wall(j.layout, SHOE) - from, final = j.seed >= FIRST;
    const extra = s && d ? (final ? (d >= 3 ? 90 : 20) : 40 + d * 10) : s === 27 && final ? 18 : 0;
    return { exposure: 100 + extra, peak: 5, clearTime: 60, left: 0, placed: 450, requested: 450 };
  });
  const r = await clashSearch(run)(plan, [slip(SHOE, 1), slip(SHOE, 2), slip(SHOE, 3), put('p', 27), put('q', 28), put('r', 29), put('s', 28.5)]);
  assert.equal(r.clashes.length, 1); assert.ok(r.clashes[0].pair.some(c => c.id === `${SHOE} 3`)); assert.ok(!r.clashes[0].pair.some(c => c.id === 'p'));
});
test('a change that is bad alone is never called a clash, and no clash is said plainly', async () => {
  assert.deepEqual((await clashSearch(engine(l => l.stalls ? 90 : 0))(plan, [slip(SHOE, 2), put('flower stall', 28.5)])).clashes, []);
  const none = await clashSearch(engine(() => 0))(plan, [slip(SHOE, 2), put('flower stall', 28.5)]); assert.deepEqual(none.clashes, []); assert.equal(none.tested.pairs, 1);
});
test('two small rises that only add up are not a clash', async () => {
  const both = async (together: number) => { const t = changeTester(new Crowds(engine(l => { const s = !!l.stalls, m = wall(l, SHOE) !== from; return s && m ? together : s || m ? 14 : 0; }), 1)), a = slip(SHOE, 2), b = put('flower stall', 28.5); return isClash(await t(plan, [], a), await t(plan, [], b), await t(plan, [a], b)); };
  assert.equal(await both(31), false); assert.equal(await both(60), true);
});
test('the search can be cancelled', async () => {
  const c = new AbortController(); c.abort(); await assert.rejects(clashSearch(engine(() => 0))(plan, [slip(SHOE, 2), put('flower stall', 28.5)], { signal: c.signal }), { name: 'AbortError' });
});
