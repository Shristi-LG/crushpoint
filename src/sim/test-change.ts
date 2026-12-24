// The real testChange. It only decides what to simulate; `run` does the simulating (workers in the app, directly in tests).
import type { Layout } from './types.ts';
import type { Risk } from './risk.ts';
import { applyChanges, itemsOf, judge, weatherOf, HABITS, type Change, type Desk, type Habit, type Item, type Runs, type TestResult } from './changes.ts';
import { Field } from './field.ts';
import { inStall } from './stalls.ts';
import { PARAMS } from './params.ts';

export interface SimJob { layout: Layout; seed: number; adapt: boolean; rain: boolean }
/** Runs every job and answers in the same order. Calls tick once per finished job. Rejects if cancelled. */
export type RunJobs = (jobs: SimJob[], o: { tick: () => void; signal?: AbortSignal }) => Promise<Risk[]>;
/** CROWDS decide the verdict. BLAME crowds are enough to see which items matter. TRAPPED: enough when somebody cannot get out. */
export const CROWDS = 20, BLAME = 5, TRAPPED = 3, FIRST = 7001;

/** True if part of a crowd area has no way to any exit. One look at the map, no simulation. */
export function traps(l: Layout): boolean {
  const h = 0.2, f = new Field(l, h, PARAMS.wallGap);
  return l.spawns.some(s => {
    for (let y = s.y + h; y < s.y + s.h; y += h) for (let x = s.x + h; x < s.x + s.w; x += h) {
      const k = Math.min(f.ny - 1, Math.floor(y / h)) * f.nx + Math.min(f.nx - 1, Math.floor(x / h));
      if (!f.blocked[k] && f.dist[k] === Infinity && !inStall(l, x, y)) return true;
    }
    return false;
  });
}
/** Same item, same group: adding a stall and then sliding it is one thing to blame, not two. */
function groups(plan1: Layout, changes: Change[]): { item: Item; without: Change[] }[] {
  const items = itemsOf(plan1, changes), real = changes.filter(c => c.kind !== 'rain'), out = new Map<string, Item>();
  for (const i of items) out.set(i.itemId, { ...out.get(i.itemId), ...i });
  return [...out.values()].map(item => ({ item, without: changes.filter(c => c.kind === 'rain' || items[real.indexOf(c)].itemId !== item.itemId) }));
}

/** first: the first crowd seed. Every call uses the same crowds, so each change is compared fairly with Plan 1. */
export function changeTester(run: RunJobs, first = FIRST): Desk['testChange'] {
  type Both = Record<Habit, Runs>;
  const kept = new Map<string, Both>();
  return async (plan1, before, newChange, o = {}) => {
    const all = [...before, newChange], { layout, rain } = applyChanges(plan1, all);
    const crowds = Math.max(1, Math.round(o.crowds ?? CROWDS)), trapped = traps(layout), n = trapped ? Math.min(crowds, TRAPPED) : crowds;
    const suspects = groups(plan1, all), few = Math.min(n, BLAME);
    let done = 0, total = 1;
    const score = async (sites: { layout: Layout; rain: boolean; n: number }[]): Promise<Both[]> => {
      o.signal?.throwIfAborted();
      const key = (s: typeof sites[number]) => JSON.stringify([s.layout, s.rain, s.n]), todo = [...new Map(sites.filter(s => !kept.has(key(s))).map(s => [key(s), s])).entries()];
      const jobs = todo.flatMap(([, s]) => HABITS.flatMap(h => Array.from({ length: s.n }, (_, i): SimJob => ({ layout: s.layout, seed: first + i, adapt: h === 'avoidQueues', rain: s.rain }))));
      total += jobs.length;
      const res = jobs.length ? await run(jobs, { tick: () => o.onProgress?.(Math.min(0.99, ++done / total)), signal: o.signal }) : [];
      let k = 0;
      for (const [id, s] of todo) kept.set(id, Object.fromEntries(HABITS.map(h => {
        const r = res.slice(k, k += s.n);
        return [h, { score: r.map(q => q.exposure), stuck: r.map(q => q.requested - q.placed + q.left) }];
      })) as Both);
      const out = sites.map(s => kept.get(key(s))!);
      while (kept.size > 60) kept.delete(kept.keys().next().value!);
      return out;
    };
    const blame = suspects.length > 1;
    if (blame) total += suspects.length * few * 2; // allow for the second round, so the bar does not jump back
    const [base, now, dry] = await score([{ layout: plan1, rain, n }, { layout, rain, n }, ...(rain ? [{ layout: plan1, rain: false, n }] : [])]);
    const weather = rain ? weatherOf(dry, base) : undefined, r = judge(base, now, suspects.map(s => s.item), weather);
    if (blame) total -= suspects.length * few * 2;
    if (r.verdict !== 'noProblem' && blame) {
      // Take each item away in turn. The ones that matter are those without which the answer gets better.
      const cut = (b: Both): Both => Object.fromEntries(HABITS.map(h => [h, { score: b[h].score.slice(0, few), stuck: b[h].stuck.slice(0, few) }])) as Both;
      const can = suspects.flatMap(s => { try { return [{ item: s.item, site: applyChanges(plan1, s.without).layout }]; } catch { return []; } });
      const got = await score(can.map(c => ({ layout: c.site, rain, n: few }))), full = judge(cut(base), cut(now));
      r.itemsInvolved = involved(full, can.map((c, i) => ({ item: c.item, result: judge(cut(base), got[i]) })), suspects.map(s => s.item));
    }
    o.onProgress?.(1);
    return r;
  };
}
const RANK = { noProblem: 0, borderline: 1, clash: 2 };
/** Items without which the verdict improves. If none does alone, those that carry at least a quarter of the rise. If still none, all. */
export function involved(full: TestResult, without: { item: Item; result: TestResult }[], all: Item[]): Item[] {
  const rise = (r: TestResult) => { const h = r.habits.find(q => q.habit === full.worst.habit)!; return h.score - h.plan1Score; };
  const better = without.filter(w => RANK[w.result.verdict] < RANK[full.verdict]), part = without.filter(w => rise(full) > 0 && rise(full) - rise(w.result) >= rise(full) / 4);
  return (better.length ? better : part).map(w => w.item).concat(better.length || part.length ? [] : all);
}
