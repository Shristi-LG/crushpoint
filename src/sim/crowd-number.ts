// The largest crowd with no problem found: how many more people the plan can take before it is clearly worse than planned.
// "No problem" is the change desk's own rule: under 15% worse than the plan with its planned crowd, in both habits, nobody extra stuck.
import type { Layout } from './types.ts';
import { judge, ChangeError, BORDERLINE, type CrowdNumber, type Desk, type TestResult } from './changes.ts';
import { Crowds, Progress } from './crowds.ts';
import { CROWDS, QUICK } from './test-change.ts';

/** Sizes tried: the planned crowd, then 5% more at a time, up to half as many again. */
export const SIZE_STEP = 5, MOST_EXTRA = 50;
export const people = (l: Layout) => l.spawns.reduce((s, q) => s + q.count, 0);
/** The same plan with pct% more people, shared out over the crowd areas as planned. */
export const withMore = (l: Layout, pct: number): Layout => ({ ...l, spawns: l.spawns.map(s => ({ ...s, count: Math.round(s.count * (100 + pct) / 100) })) });

export function crowdNumber(crowds: Crowds): Desk['safeNumber'] {
  return async (plan, o = {}) => {
    const planned = people(plan), n = Math.max(1, Math.round(o.crowds ?? CROWDS)), top = MOST_EXTRA / SIZE_STEP, signal = o.signal;
    if (!planned) throw new ChangeError('There is no crowd on this plan.');
    const progress = new Progress(n * 2 * 3 + Math.min(n, QUICK) * 2 * 4, o.onProgress), tested = new Map<number, TestResult>();
    const test = async (k: number, each: number) => { const [base, now] = await crowds.score([plan, withMore(plan, k * SIZE_STEP)].map(layout => ({ layout, rain: false })), each, { signal, progress }); return judge(base, now); };
    const [base] = await crowds.score([{ layout: plan, rain: false }], n, { signal, progress });
    if (Object.values(base).some(h => h.stuck.some(s => s > 0))) { progress.end(); return { count: null, planned, atLeast: false, tested: [planned] }; }
    // Halve the range on a few crowds, then check the answer and the next size up on all of them.
    let k = 0;
    for (let bad = top + 1; bad - k > 1;) { const mid = (k + bad) >> 1; if ((await test(mid, Math.min(n, QUICK))).verdict === 'noProblem') k = mid; else bad = mid; }
    const fine = async (i: number) => { if (!tested.has(i)) tested.set(i, await test(i, n)); return tested.get(i)!.verdict === 'noProblem'; };
    while (k > 0 && !await fine(k)) k--;
    while (k < top && await fine(k + 1)) k++;
    progress.end();
    const size = (i: number) => people(withMore(plan, i * SIZE_STEP)), next = tested.get(k + 1);
    return { count: size(k), planned, atLeast: k === top, tested: [...new Set([planned, ...[...tested.keys()].sort((a, b) => a - b).map(size)])], ...(next ? { next: { count: size(k + 1), result: next } } : {}) };
  };
}
/** One line for the screen. Never says safe. */
export function crowdText(c: CrowdNumber): string {
  if (c.count === null) return `Some people do not get out even with the planned ${c.planned.toLocaleString('en')}. Fix the plan first.`;
  const n = c.count.toLocaleString('en');
  if (c.atLeast) return `No problem found in our tests up to ${n} people, the most we tried (planned: ${c.planned.toLocaleString('en')}).`;
  const w = c.next!.result.worst, p = w.worsePct ?? 0, why = w.stuck > w.plan1Stuck ? 'not everyone fits or gets out' : `it is ${p < BORDERLINE + 1 ? p.toFixed(1) : Math.round(p)}% worse than planned`;
  return `${c.count > c.planned ? `No problem found in our tests up to ${n} people (planned: ${c.planned.toLocaleString('en')}).` : `This plan has no room for more than the planned ${n} people.`} At ${c.next!.count.toLocaleString('en')}, ${why}.`;
}
