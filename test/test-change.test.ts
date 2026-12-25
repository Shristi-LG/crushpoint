import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changeTester, traps, type RunJobs, type SimJob } from '../src/sim/test-change.ts';
import { ChangeError, type Change } from '../src/sim/changes.ts';
import { candidates } from '../src/sim/fixes.ts';
import { goesThrough } from '../src/sim/stalls.ts';
import { assess } from '../src/sim/risk.ts';
import { PARAMS, rainy } from '../src/sim/params.ts';
import { VENUES } from '../src/app/venues.ts';
import { TEN } from '../data/test-layouts.ts';
import type { Layout } from '../src/sim/types.ts';
const temple = VENUES.find(v => v.id === 'temple')!.layout, SHOE = 'the shoe-stall barrier', QUEUE = 'the queue barrier';
const plan: Layout = { ...temple, walls: temple.walls.map(w => w.name === SHOE ? { ...w, owner: 'traffic police' } : w) };
const move = (dx: number, itemId = SHOE, id = 'm' + itemId): Change => ({ id, kind: 'move', itemId, dx, dy: 0, label: `Moved ${itemId}` });
const stall: Change = { id: 's', kind: 'addStall', stall: { x: 28.5, y: 12, w: 1, h: 2, name: 'flower stall' }, owner: 'Meena', label: 'New flower stall' }, rain: Change = { id: 'r', kind: 'rain', label: 'Rain' };
const at = (l: Layout, n: string) => l.walls.find(w => w.name === n)!.x1;
// A stand-in engine with known answers: barrier + stall clash, the queue barrier does nothing, rain adds 20%.
const stub = () => {
  const seen: SimJob[] = [];
  const run: RunJobs = async (jobs, { tick, signal }) => jobs.map(j => { signal?.throwIfAborted(); seen.push(j); tick(); const both = j.layout.stalls?.length && at(j.layout, SHOE) > 26; return { exposure: (both ? 190 : j.layout.stalls?.length ? 109 : 100) * (j.rain ? 1.2 : 1), peak: 5, clearTime: 60, left: 0, placed: 450, requested: 450 }; });
  return { seen, run };
};
test('a clash names only the items that cause it, with their owners', async () => {
  const s = stub(), r = await changeTester(s.run)(plan, [move(1, QUEUE), move(3)], stall);
  assert.equal(r.verdict, 'clash'); assert.deepEqual(r.itemsInvolved.map(i => [i.itemId, i.owner]), [[SHOE, 'traffic police'], ['flower stall', 'Meena']]);
  assert.equal(r.fake, undefined); assert.deepEqual(r.heldOn, { crowds: 20, of: 20 });
});
test('an item changed twice is blamed once, and removing it removes both changes', async () => {
  const r = await changeTester(stub().run)(plan, [move(3), stall], move(0.5, 'flower stall'));
  assert.deepEqual(r.itemsInvolved.map(i => i.itemId), [SHOE, 'flower stall']);
});
test('in rain both sides walk in rain, and the weather is separate', async () => {
  const r = await changeTester(stub().run)(plan, [rain], stall);
  assert.equal(r.verdict, 'noProblem'); assert.equal(Math.round(r.worst.worsePct!), 9); assert.equal(Math.round(r.weather!.worsePct!), 20);
});
test('Plan 1 is only simulated once, and always on the same crowds', async () => {
  const s = stub(), t = changeTester(s.run), was = JSON.stringify(plan); await t(plan, [], move(3)); const n = s.seen.length; await t(plan, [move(3)], move(1, QUEUE));
  assert.equal(n, 80); assert.equal(s.seen.slice(n).filter(j => JSON.stringify(j.layout) === was).length, 0); assert.equal(new Set(s.seen.map(j => j.seed)).size, 20);
});
test('progress only goes up and ends at 1; cancelling and impossible changes reject', async () => {
  const p: number[] = [], t = changeTester(stub().run); await t(plan, [move(3)], stall, { onProgress: v => p.push(v) });
  assert.equal(p.at(-1), 1); for (let i = 1; i < p.length; i++) assert.ok(p[i] >= p[i - 1], `${p[i - 1]} then ${p[i]}`);
  await assert.rejects(t(plan, [], move(2), { signal: AbortSignal.abort() }), { name: 'AbortError' }); await assert.rejects(t(plan, [], move(90)), ChangeError);
});
test('locking the only way out is a clash, found without 20 long runs', async () => {
  const l: Layout = { width: 20, height: 12, walls: [{ x1: 10, y1: 0, x2: 10, y2: 4 }, { x1: 10, y1: 8, x2: 10, y2: 12 }, { x1: 10, y1: 4, x2: 10, y2: 8, kind: 'gate', name: 'gate', open: true }], exits: [{ x: 17, y: 0, w: 3, h: 12 }], spawns: [{ x: 1, y: 1, w: 7, h: 10, count: 30 }] };
  const direct: RunJobs = async (jobs, { tick }) => jobs.map(j => { tick(); return assess(j.layout, PARAMS, j.seed, j.adapt); });
  assert.ok(!traps(l)); const r = await changeTester(direct)(l, [], { id: 'g', kind: 'lockGate', itemId: 'gate', label: 'Gate locked' });
  assert.equal(r.verdict, 'clash'); assert.equal(r.worst.stuck, 30); assert.equal(r.heldOn.of, 3);
});
test('no example venue or test layout traps anyone', () => { for (const v of [...VENUES, ...TEN]) assert.ok(!traps(v.layout), v.name); });
test('the real engine finds the Temple lane clash', async () => {
  const direct: RunJobs = async (jobs, { tick }) => jobs.map(j => { tick(); return assess(j.layout, j.rain ? rainy(PARAMS) : PARAMS, j.seed, j.adapt); }), t = changeTester(direct), o = { crowds: 2 };
  assert.equal((await t(plan, [], stall, o)).verdict, 'noProblem');
  const r = await t(plan, [move(3)], stall, o); assert.equal(r.verdict, 'clash'); assert.deepEqual(r.itemsInvolved.map(i => i.owner), ['traffic police', 'Meena']);
});
test('find a fix never pushes a barricade through a wall', () => {
  assert.ok(!candidates(temple).some(c => c.label === `Move ${SHOE} 3 m down`)); assert.ok(candidates(temple).some(c => c.label === `Move ${SHOE} 3 m right`));
  for (const v of [...VENUES, ...TEN]) for (const c of candidates(v.layout)) for (const w of c.layout.walls) if (w.kind === 'barricade' && !v.layout.walls.includes(w)) assert.ok(!goesThrough(w, c.layout.walls.filter(q => q !== w)), `${v.name}: ${c.label}`);
});
