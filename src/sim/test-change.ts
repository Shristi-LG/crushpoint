// The real testChange. It only decides what to simulate; `run` does the simulating (workers in the app, directly in tests).
import type { Layout } from './types.ts';
import { applyChanges, itemsOf, judge, weatherOf, HABITS, type Change, type Desk, type Item, type TestResult } from './changes.ts';
import { Crowds, Progress, type Both, type RunJobs } from './crowds.ts';
export type { RunJobs, SimJob } from './crowds.ts';
import { Field } from './field.ts';
import { inStall } from './stalls.ts';
import { PARAMS } from './params.ts';

/** CROWDS decide the verdict. QUICK crowds give a first answer. BLAME crowds are enough to see which items matter. TRAPPED: enough when somebody cannot get out. */
export const CROWDS = 20, QUICK = 5, BLAME = 5, TRAPPED = 3, FIRST = 7001;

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
/** The first n crowds only. */
const cut = (b: Both, n: number): Both => Object.fromEntries(HABITS.map(h => [h, { score: b[h].score.slice(0, n), stuck: b[h].stuck.slice(0, n) }])) as Both;
/** Same item, same group: adding a stall and then sliding it is one thing to blame, not two. */
function groups(plan1: Layout, changes: Change[]): { item: Item; without: Change[] }[] {
  const items = itemsOf(plan1, changes), real = changes.filter(c => c.kind !== 'rain'), out = new Map<string, Item>();
  for (const i of items) out.set(i.itemId, { ...out.get(i.itemId), ...i });
  return [...out.values()].map(item => ({ item, without: changes.filter(c => c.kind === 'rain' || items[real.indexOf(c)].itemId !== item.itemId) }));
}

/** first: the first crowd seed. Every call uses the same crowds, so each change is compared fairly with Plan 1. */
export function changeTester(run: RunJobs | Crowds, first = FIRST): Desk['testChange'] {
  const crowds = run instanceof Crowds ? run : new Crowds(run, first);
  return async (plan1, before, newChange, o = {}) => {
    const all = [...before, newChange], { layout, rain } = applyChanges(plan1, all), asked = Math.max(1, Math.round(o.crowds ?? CROWDS));
    const n = traps(layout) ? Math.min(asked, TRAPPED) : asked, suspects = groups(plan1, all), items = suspects.map(s => s.item), few = Math.min(n, BLAME), signal = o.signal;
    const sites = [{ layout: plan1, rain }, { layout, rain }, ...(rain ? [{ layout: plan1, rain: false }] : [])];
    const progress = new Progress(sites.length * n * 2 + (suspects.length > 1 ? few * 2 : 0), o.onProgress);
    const answer = ([base, now, dry]: Both[]) => judge(base, now, items, rain ? weatherOf(dry, base) : undefined);
    if (o.onQuick && n > QUICK) o.onQuick({ ...answer(await crowds.score(sites, QUICK, { signal, progress })), quick: true });
    const scored = await crowds.score(sites, n, { signal, progress }), [base, now] = scored, r = answer(scored);
    if (r.verdict !== 'noProblem' && suspects.length > 1) {
      // Take each item away in turn. The ones that matter are those without which the answer gets better.
      const can = suspects.flatMap(s => { try { return [{ item: s.item, layout: applyChanges(plan1, s.without).layout }]; } catch { return []; } });
      const got = await crowds.score(can.map(c => ({ layout: c.layout, rain })), few, { signal, progress }), b = cut(base, few);
      r.itemsInvolved = involved(judge(b, cut(now, few)), can.map((c, i) => ({ item: c.item, result: judge(b, got[i]) })), items);
    }
    progress.end();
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
