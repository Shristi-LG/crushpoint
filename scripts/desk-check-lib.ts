// The wrong-answer test's counting rules (scripts/desk-check-rules.md), kept apart so tests can check them.
import type { Verdict } from '../src/sim/changes.ts';
import { BORDERLINE, CLASH } from '../src/sim/changes.ts';

export const CLOSE = 3; // percentage points from the 15% or 30% line that count as a close case
export interface Done {
  id: number; venue: string;
  app: Verdict; truth: Verdict;
  /** % worse in the habit that decides the right answer; null when there is nothing to take a percentage of (or trapped) */
  truthPct: number | null;
  [k: string]: unknown;
}
const V: Verdict[] = ['noProblem', 'borderline', 'clash'];
export const isClose = (pct: number | null) => pct !== null && [BORDERLINE, CLASH].some(l => Math.abs(pct - l) <= CLOSE);

export function report(done: Done[]) {
  const n = (f: (d: Done) => boolean) => done.filter(f).length;
  const realClashes = n(d => d.truth === 'clash');
  const missed = n(d => d.truth === 'clash' && d.app === 'noProblem');
  const close = done.filter(d => isClose(d.truthPct));
  return {
    cases: done.length,
    realClashes,
    smallSample: realClashes < 30,
    missedClashes: { count: missed, outOfRealClashes: realClashes, pct: realClashes ? missed / realClashes * 100 : null },
    clashesCalledBorderline: n(d => d.truth === 'clash' && d.app === 'borderline'),
    otherProblemsMissed: { count: n(d => d.truth === 'borderline' && d.app === 'noProblem'), outOfRealBorderline: n(d => d.truth === 'borderline') },
    falseAlarms: { calledBorderline: n(d => d.truth === 'noProblem' && d.app === 'borderline'), calledClash: n(d => d.truth === 'noProblem' && d.app === 'clash'), outOfRealNoProblem: n(d => d.truth === 'noProblem') },
    closeCases: { count: close.length, appDifferent: close.filter(d => d.app !== d.truth).length },
    /** rows: right answer; columns: app answer */
    table: Object.fromEntries(V.map(t => [t, Object.fromEntries(V.map(a => [a, n(d => d.truth === t && d.app === a)]))])),
  };
}
