import type { Layout } from './types.ts';
import type { Risk } from './risk.ts';
import { candidates, type Fix } from './fixes.ts';
export interface Job { id: number; layout: Layout; seed: number; adapt?: boolean }
export interface Done { id: number; seed: number; adapt?: boolean; risk: Risk }
export interface Result { fix: Fix; exposure: number; clearTime: number; left: number; change: number;
  /** the same change if everyone takes the shortest way instead of spreading out */
  unguided: number;
  /** person-minutes packed tight if everyone takes the shortest way */
  shortest: number }
export interface Found { base: Result; best: Result[]; tried: number }
export const RECHECK = [21, 22, 23], KEEP = 5;

/** Screen every change on one random crowd, then re-test the best few on three crowds the screening never saw,
 *  both with people avoiding queues and with everyone taking the shortest way. */
export async function search(layout: Layout, run: (jobs: Job[]) => Promise<Done[]>): Promise<Found> {
  const list: Fix[] = [{ label: 'No change', effort: 0, layout }, ...candidates(layout)];
  const first = await run(list.map((f, id) => ({ id, layout: f.layout, seed: 1 }))), base = first.find(f => f.id === 0)!.risk;
  const keep = [0, ...first.filter(f => f.id && f.risk.placed === base.placed).sort((a, b) => a.risk.left - b.risk.left || a.risk.exposure - b.risk.exposure).slice(0, KEEP).map(f => f.id)];
  const again = await run(keep.flatMap(id => [true, false].flatMap(adapt => RECHECK.map(seed => ({ id, layout: list[id].layout, seed, adapt })))));
  const mean = (id: number, k: keyof Risk, adapt = true) => again.filter(a => a.id === id && a.adapt === adapt).reduce((s, a) => s + a.risk[k], 0) / RECHECK.length;
  const b = mean(0, 'exposure'), u = mean(0, 'exposure', false), res = keep.map(id => ({ fix: list[id], exposure: mean(id, 'exposure'), shortest: mean(id, 'exposure', false), clearTime: mean(id, 'clearTime'), left: mean(id, 'left'), change: b > 0 ? mean(id, 'exposure') / b - 1 : 0, unguided: u > 0 ? mean(id, 'exposure', false) / u - 1 : 0 }));
  const beats = (r: Result) => r.left < res[0].left || (r.left === res[0].left && r.exposure < b * 0.95);
  return { base: res[0], best: res.slice(1).filter(beats).sort((x, y) => x.left - y.left || worst(x) - worst(y)), tried: list.length - 1 };
}
/** How many runs a search will take, for the progress bar. */
export function runs(layout: Layout): number { const n = candidates(layout).length; return 1 + n + (1 + Math.min(KEEP, n)) * RECHECK.length * 2; }
/** Safety first: a fix is only as good as its result when nobody directs the crowd. */
export const worst = (r: Result) => Math.max(r.change, r.unguided);
/** This fix only works if someone directs people, because the shortest way alone would overload. */
export const needsGuiding = (r: Result) => r.unguided > -0.05;
