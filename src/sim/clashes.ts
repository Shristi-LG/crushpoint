// The real findClashes: changes that are fine alone and dangerous together.
import type { Layout } from './types.ts';
import { applyChanges, judge, under, ChangeError, BORDERLINE, CLASH, TINY, type Change, type Clash, type Habit, type Options, type TestResult } from './changes.ts';
import { middle } from './change-list.ts';
import { Crowds, Progress, type RunJobs } from './crowds.ts';
import { changeTester, traps, CROWDS, FIRST } from './test-change.ts';

/** The search uses its own crowds, so the final test is on crowds it has never seen. */
export const SEARCH_FIRST = 5001;
/** Loose lines for the search rounds; the final test uses the real ones. */
const ALONE_SEARCH = 19, TOGETHER_SEARCH = 24, MOST_PAIRS = 500, SAME_PLACE = 4, TRIES = 3;
/** The most different clashes to confirm. */
export const MOST_CLASHES = 5;
export interface ClashSearch {
  clashes: Clash[];
  /** what was looked at, for honest reporting */
  tested: { changes: number; harmlessAlone: number; pairs: number; pairsLeftOut: number; confirmed: number };
}
const itemOf = (c: Change) => c.kind === 'addStall' ? c.stall.name : 'itemId' in c ? c.itemId : c.id;
const moved = (c: Change) => c.kind === 'move' ? Math.hypot(c.dx, c.dy) : 0;
const rise = (r: TestResult, h: Habit) => { const q = r.habits.find(v => v.habit === h)!; return q.score - q.plan1Score; };
/** Fine alone, a clash together, and clearly worse than the two rises added up: otherwise it is two small problems, not a clash. */
export function isClash(a: TestResult, b: TestResult, both: TestResult): boolean {
  if (a.verdict !== 'noProblem' || b.verdict !== 'noProblem' || both.verdict !== 'clash') return false;
  const h = both.worst; if (h.stuck > h.plan1Stuck) return true;
  return rise(both, h.habit) - Math.max(0, rise(a, h.habit)) - Math.max(0, rise(b, h.habit)) >= Math.max(TINY, h.plan1Score * BORDERLINE / 100);
}
export function clashSearch(run: RunJobs, final = new Crowds(run, FIRST), searchFirst = SEARCH_FIRST) {
  const quick = new Crowds(run, searchFirst), test = changeTester(final);
  return async (plan1: Layout, list: Change[], o: Options & { rain?: boolean } = {}): Promise<ClashSearch> => {
    const n = Math.max(1, Math.round(o.crowds ?? CROWDS)), few = Math.min(2, n), signal = o.signal, rain = !!o.rain, sky: Change[] = rain ? [{ id: 'rain', kind: 'rain', label: 'Rain' }] : [], plan = { layout: plan1, rain };
    const site = (...c: Change[]) => { try { return applyChanges(plan1, c).layout; } catch (e) { if (e instanceof ChangeError) return null; throw e; } };
    const singles = list.filter(c => c.kind !== 'rain').flatMap(c => { const layout = site(c); return layout && !traps(layout) ? [{ c, layout }] : []; });
    const progress = new Progress(singles.length * few * 2 + Math.min(MOST_PAIRS, singles.length * singles.length / 3) + n * 2 * 8, o.onProgress);
    // Round 1: each change alone, two crowds, both habits.
    const [base, ...one] = await quick.score([plan, ...singles.map(s => ({ layout: s.layout, rain }))], few, { signal, progress });
    const fine = singles.filter((_, i) => under(judge(base, one[i]), ALONE_SEARCH)).map(s => ({ ...s, at: middle(plan1, s.c) }));
    // Round 2: pairs of different items, the nearest first, on one crowd taking the shortest way, usually the worse habit.
    const all = fine.flatMap((a, i) => fine.slice(i + 1).filter(b => itemOf(a.c) !== itemOf(b.c)).map(b => ({ a, b, far: Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) }))).sort((p, q) => p.far - q.far);
    const pairs: ((typeof all)[number] & { layout: Layout; trap: boolean })[] = []; let left = 0;
    for (const p of all) { if (pairs.length >= MOST_PAIRS) { left++; continue; } const layout = site(p.a.c, p.b.c); if (layout) pairs.push({ ...p, layout, trap: traps(layout) }); if (pairs.length % 50 === 0) { await new Promise(r => setTimeout(r)); signal?.throwIfAborted(); } }
    const open = pairs.filter(p => !p.trap), [b, ...two] = await quick.score([plan, ...open.map(p => ({ layout: p.layout, rain }))], 1, { signal, progress, habits: ['shortestWay'] });
    const worse = (i: number) => { const s = b.shortestWay.score[0], r = two[i].shortestWay; return r.stuck[0] > b.shortestWay.stuck[0] ? Infinity : r.score[0] - s < TINY ? 0 : (r.score[0] - s) / Math.max(s, 1e-9) * 100; };
    const bad = [...pairs.filter(p => p.trap).map(p => ({ ...p, worse: Infinity })), ...open.map((p, i) => ({ ...p, worse: worse(i) }))].filter(p => p.worse > Math.min(TOGETHER_SEARCH, CLASH));
    // Round 3: one from each group of near-identical pairs, the smallest slip first, on all the final crowds.
    bad.sort((p, q) => moved(p.a.c) + moved(p.b.c) - moved(q.a.c) - moved(q.b.c) || (p.worse === q.worse ? 0 : q.worse - p.worse));
    const kind = (x: typeof fine[number]) => x.c.kind === 'addStall' ? 'stall' : itemOf(x.c), alike = (x: typeof fine[number], y: typeof x) => kind(x) === kind(y) && (x.c.kind !== 'addStall' || Math.hypot(x.at[0] - y.at[0], x.at[1] - y.at[1]) <= SAME_PLACE);
    const groups: (typeof bad)[] = [];
    for (const p of bad) { const g = groups.find(([q]) => (alike(p.a, q.a) && alike(p.b, q.b)) || (alike(p.a, q.b) && alike(p.b, q.a))); if (g) g.push(p); else groups.push([p]); }
    groups.sort((p, q) => { const w = (g: typeof bad) => Math.max(...g.map(v => v.worse)); return w(p) === w(q) ? 0 : w(q) - w(p); });
    const clashes: Clash[] = []; let confirmed = 0; const notFine = new Set<Change>();
    for (const g of groups) {
      if (clashes.length >= MOST_CLASHES || confirmed >= MOST_CLASHES * 3) break;
      const opt = { crowds: n, signal }, left = [...g];
      // The smallest slip first. If that turns out too mild, the strongest ones: near-duplicates must not hide a real clash.
      for (let t = 0; t < TRIES && left.length;) {
        const p = t ? left.reduce((x, y) => y.worse > x.worse ? y : x) : left[0]; left.splice(left.indexOf(p), 1);
        if (notFine.has(p.a.c) || notFine.has(p.b.c)) continue;
        const a = await test(plan1, sky, p.a.c, opt), c = await test(plan1, sky, p.b.c, opt); progress.tick();
        if (a.verdict !== 'noProblem') notFine.add(p.a.c); if (c.verdict !== 'noProblem') notFine.add(p.b.c);
        if (notFine.has(p.a.c) || notFine.has(p.b.c)) continue; // not harmless alone after all: this costs no try
        t++; confirmed++;
        const together = await test(plan1, [...sky, p.a.c], p.b.c, opt); progress.tick();
        if (isClash(a, c, together)) { clashes.push({ pair: [p.a.c, p.b.c], alone: [a, c], together }); break; }
      }
    }
    progress.end();
    const size = (c: Clash) => c.together.worst.stuck > c.together.worst.plan1Stuck ? Infinity : Math.min(...c.together.habits.map(h => h.worsePct ?? Infinity));
    clashes.sort((p, q) => { const a = size(p), z = size(q); return a === z ? 0 : z - a; });
    return { clashes, tested: { changes: singles.length, harmlessAlone: fine.length, pairs: pairs.length, pairsLeftOut: left, confirmed } };
  };
}
