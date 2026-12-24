import type { Desk } from '../sim/changes.ts';
import { Crowds } from '../sim/crowds.ts';
import { changeTester, CROWDS, FIRST } from '../sim/test-change.ts';
import { repairFinder } from '../sim/repair.ts';
import { clashSearch } from '../sim/clashes.ts';
import { fakeDesk } from './fake-desk.ts';
import { runJobs } from './run-jobs.ts';
const crowds = new Crowds(runJobs, FIRST), search = clashSearch(runJobs, crowds);
/** Screens import this and nothing else. All real except safeNumber, which still says fake: true.
 *  For findClashes, pass changeList(plan1) from src/sim/change-list.ts. */
export const desk: Desk = {
  ...fakeDesk(), testChange: changeTester(crowds), findRepair: repairFinder(crowds),
  findClashes: async (plan1, list, o) => (await search(plan1, list, o)).clashes,
  prepare: async plan1 => { await crowds.score([{ layout: plan1, rain: false }], CROWDS); },
};
