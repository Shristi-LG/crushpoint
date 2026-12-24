import type { Desk } from '../sim/changes.ts';
import { Crowds } from '../sim/crowds.ts';
import { changeTester, CROWDS, FIRST } from '../sim/test-change.ts';
import { repairFinder } from '../sim/repair.ts';
import { fakeDesk } from './fake-desk.ts';
import { runJobs } from './run-jobs.ts';
const crowds = new Crowds(runJobs, FIRST);
/** Screens import this and nothing else. testChange and findRepair are real; findClashes and safeNumber still say fake: true. */
export const desk: Desk = {
  ...fakeDesk(), testChange: changeTester(crowds), findRepair: repairFinder(crowds),
  prepare: async plan1 => { await crowds.score([{ layout: plan1, rain: false }], CROWDS); },
};
