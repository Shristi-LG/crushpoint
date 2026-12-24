import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Crowds, type RunJobs, type SimJob } from '../src/sim/crowds.ts';
import { crowdNumber, crowdText, people, withMore } from '../src/sim/crowd-number.ts';
import { assess } from '../src/sim/risk.ts';
import { PARAMS } from '../src/sim/params.ts';
import { VENUES } from '../src/app/venues.ts';
import type { Layout } from '../src/sim/types.ts';
const plan = VENUES.find(v => v.id === 'temple')!.layout; // 450 people
const engine = (score: (n: number) => number, fits = Infinity, log: SimJob[] = []): RunJobs => async (jobs, { tick, signal }) => jobs.map(j => {
  signal?.throwIfAborted(); log.push(j); tick(); const n = people(j.layout);
  return { exposure: score(n), peak: 5, clearTime: 60, left: 0, placed: Math.min(n, fits), requested: n };
});
const ask = (e: RunJobs, l: Layout = plan) => crowdNumber(new Crowds(e, 1))(l);
test('finds the last size under 15% worse, and tests it and the next one in full', async () => {
  const log: SimJob[] = [], r = await ask(engine(n => n <= 520 ? 100 : 140, Infinity, log));
  assert.equal(r.count, 518); assert.equal(r.next!.count, 540); assert.equal(r.next!.result.worst.worsePct, 40); assert.deepEqual(r.next!.result.heldOn, { crowds: 20, of: 20 });
  assert.deepEqual(r.tested, [450, 518, 540]); assert.equal(log.filter(j => people(j.layout) === 518).length, 40);
  assert.match(crowdText(r), /up to 518 people \(planned: 450\)\. At 540, it is 40% worse/);
});
test('no spare room, room to spare, no space to stand and an already stuck plan are all said plainly', async () => {
  const none = await ask(engine(n => n > 450 ? 130 : 100)); assert.equal(none.count, 450); assert.match(crowdText(none), /no room for more than the planned 450/);
  const lots = await ask(engine(() => 100)); assert.equal(lots.count, 675); assert.ok(lots.atLeast && !lots.next); assert.match(crowdText(lots), /up to 675 people, the most we tried/);
  const full = await ask(engine(() => 100, 500)); assert.equal(full.count, 495); assert.match(crowdText(full), /not everyone fits or gets out/);
  const stuck = await ask(engine(() => 100, 400)); assert.equal(stuck.count, null); assert.match(crowdText(stuck), /Fix the plan first/);
  assert.match(crowdText(await ask(engine(n => n > 450 ? 115.3 : 100))), /it is 15\.3% worse/); // not a bare 15%, which is the limit itself
  for (const r of [none, lots, full, stuck]) assert.doesNotMatch(crowdText(r), /\bsafe/i);
});
test('more people are shared over the crowd areas, and the plan itself is not changed', () => {
  const l = { ...plan, spawns: [{ x: 1, y: 1, w: 5, h: 5, count: 100 }, { x: 8, y: 1, w: 5, h: 5, count: 40 }] }, was = structuredClone(l);
  assert.deepEqual(withMore(l, 10).spawns.map(s => s.count), [110, 44]); assert.deepEqual(l, was);
});
test('an empty plan is refused, the search can be cancelled, and the bar only moves forward', async () => {
  await assert.rejects(ask(engine(() => 1), { ...plan, spawns: [] }), /no crowd/);
  const stop = new AbortController(); stop.abort(); await assert.rejects(crowdNumber(new Crowds(engine(() => 1), 1))(plan, { signal: stop.signal }), { name: 'AbortError' });
  const bar: number[] = []; await crowdNumber(new Crowds(engine(n => n), 1))(plan, { onProgress: v => bar.push(v) }); assert.ok(bar.every((v, i) => !i || v >= bar[i - 1])); assert.equal(bar.at(-1), 1);
});
test('on the real engine, 20% more people in the lane is far more than 15% worse', () => {
  assert.ok(assess(withMore(plan, 20), PARAMS, 1, false).exposure > assess(plan, PARAMS, 1, false).exposure * 1.3);
});
