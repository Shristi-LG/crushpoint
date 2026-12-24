import type { Desk } from '../sim/changes.ts';
import { changeTester } from '../sim/test-change.ts';
import { fakeDesk } from './fake-desk.ts';
import { runJobs } from './run-jobs.ts';
/** Screens import this and nothing else. testChange is real; the others are still made up and say fake: true. */
export const desk: Desk = { ...fakeDesk(), testChange: changeTester(runJobs) };
