// Words for the clash search screen. No DOM here, so it can be tested. Every number comes from the search result.
import type { Change, TestResult } from '../sim/changes.ts';
import type { ClashSearch } from '../sim/clashes.ts';
import { habitLine, headline } from './desk-text.ts';

export const HOW_LONG = 'This can take several minutes: Temple lane took 7 min 21 s on our laptop.';
/** The search compares with the plan as it stands now, which is Plan 1 only until a change is accepted. */
const against = (text: string, plan: number) => text.replaceAll('Plan 1', `Plan ${plan}`);
const lower = (s: string) => s.replace(/^./, c => c.toLowerCase());
export const ownerOf = (c: Change) => c.owner ?? 'no owner named';
export const aloneLine = (r: TestResult, plan: number) => `Alone: ${lower(against(headline(r), plan))}`;
export const togetherLine = (r: TestResult, plan: number) => `Together: ${lower(against(headline(r), plan))}`;
export const heldText = (r: TestResult) => `Held on ${r.heldOn.crowds} of ${r.heldOn.of} crowds.`;
export const habitLines = (r: TestResult, plan: number) => r.habits.map(h => against(habitLine(h), plan));

const count = (n: number, one: string) => `${n.toLocaleString('en-IN')} ${one}${n === 1 ? '' : 's'}`;
export function foundLine({ clashes, tested }: ClashSearch): string {
  if (!tested.pairs) return 'There were no pairs to test on this plan, so we cannot say anything about clashes.';
  return clashes.length ? `${clashes.length === 1 ? '1 clash' : `${clashes.length} clashes`} found in the pairs we tested` : 'No clash found in the pairs we tested';
}
export function testedLine({ tested: t }: ClashSearch): string {
  return `Tested: ${count(t.changes, 'change')} and ${count(t.pairs, 'pair')}. ${t.pairsLeftOut ? `Left out: ${count(t.pairsLeftOut, 'pair')}, the ones furthest apart.` : 'No pairs were left out.'}`;
}
