import { test } from 'node:test';
import assert from 'node:assert/strict';
import { search, needsGuiding, runs, type Job } from '../src/sim/search.ts';
import { festGate } from '../data/fest-gate.ts';
// A stand-in simulator with known answers, so the ranking itself is what gets tested.
const fake = (score: (walls: number, adapt: boolean) => number) => { let n = 0; return { count: () => n, run: async (jobs: Job[]) => { n += jobs.length; return jobs.map(j => ({ ...j, risk: { exposure: score(j.layout.walls.length * 1000 + Math.round(j.layout.walls.reduce((s, w) => s + (w.kind === 'barricade' ? w.x1 * 10 : 0), 0)), j.adapt ?? true), peak: 5, clearTime: 60, left: 0, placed: 600, requested: 600 } })); } }; };
const base = 8288, moved1 = 8278, gateOpen = 7288;
test('a fix that backfires without guidance ranks below a smaller safe one', async () => {
  const f = fake((k, adapt) => k === base ? 100 : k === gateOpen ? (adapt ? 20 : 250) : k === moved1 ? 60 : 100), r = await search(festGate, f.run);
  assert.equal(r.best[0].fix.label, 'Move the front barricade 1 m left'); assert.equal(r.best[1].fix.label, 'Open Gate B');
  assert.ok(needsGuiding(r.best[1]) && !needsGuiding(r.best[0])); assert.equal(f.count(), runs(festGate));
});
test('nothing is recommended when nothing helps', async () => { assert.equal((await search(festGate, fake(() => 100).run)).best.length, 0); });
