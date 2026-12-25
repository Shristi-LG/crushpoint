import type { Desk } from '../sim/changes.ts';
import { Crowds } from '../sim/crowds.ts';
import { changeTester, CROWDS, FIRST } from '../sim/test-change.ts';
import { repairFinder } from '../sim/repair.ts';
import { clashSearch } from '../sim/clashes.ts';
import { crowdNumber } from '../sim/crowd-number.ts';
import { runJobs } from './run-jobs.ts';
const crowds = new Crowds(runJobs, FIRST), search = clashSearch(runJobs, crowds);
/** Screens import this and nothing else. All of it is real. For made-up answers while building a screen, use fakeDesk().
 *  For findClashes, pass changeList(plan1) from src/sim/change-list.ts. */
export const desk: Desk = {
  testChange: changeTester(crowds), findRepair: repairFinder(crowds), safeNumber: crowdNumber(crowds),
  findClashes: async (plan1, list, o) => (await search(plan1, list, o)).clashes,
  prepare: async plan1 => { await crowds.score([{ layout: plan1, rain: false }], CROWDS); },
};
