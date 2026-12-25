import type { Desk, Options } from '../sim/changes.ts';
import { changeList } from '../sim/change-list.ts';
import type { Layout } from '../sim/types.ts';
import { Crowds } from '../sim/crowds.ts';
import { changeTester, CROWDS, FIRST } from '../sim/test-change.ts';
import { repairFinder } from '../sim/repair.ts';
import { clashSearch } from '../sim/clashes.ts';
import { crowdNumber } from '../sim/crowd-number.ts';
import { runJobs } from './run-jobs.ts';
import { OneTest } from './one-test.ts';
const crowds = new Crowds(runJobs, FIRST), search = clashSearch(runJobs, crowds);
const test = changeTester(crowds), repair = repairFinder(crowds), number = crowdNumber(crowds);
/** Keeps the clash search and the change desk from running at the same time. */
export const oneTest = new OneTest();
/** Screens import this and nothing else. All of it is real. For made-up answers while building a screen, use fakeDesk().
 *  For findClashes, pass changeList(plan1) from src/sim/change-list.ts. */
export const desk: Desk = {
  testChange: (...a) => oneTest.forDesk(() => test(...a)), findRepair: (...a) => oneTest.forDesk(() => repair(...a)), safeNumber: (...a) => oneTest.forDesk(() => number(...a)),
  findClashes: async (plan1, list, o) => (await oneTest.forSearch(() => search(plan1, list, o))).clashes,
  prepare: async plan1 => { await crowds.score([{ layout: plan1, rain: false }], CROWDS); },
};
/** The clash search with its counts of what was tested, on every change in changeList(plan). The first pause lets the screen redraw. */
export const searchPlan = (plan: Layout, o: Options & { rain?: boolean }) => oneTest.forSearch(async () => {
  await new Promise(r => setTimeout(r, 30)); o.signal?.throwIfAborted();
  return search(plan, changeList(plan), o);
});
