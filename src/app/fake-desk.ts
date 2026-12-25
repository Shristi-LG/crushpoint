// MADE-UP results, so screens can be built before the real functions exist. Every result says fake: true.
// Which answer you get:
//   one ordinary change                      no problem found (100 -> 105)
//   lockGate                                 borderline       (100 -> 120)
//   rain                                     adds result.weather (20% worse); the verdict then compares rain with rain
//   addStall together with a barricade move  clash            (100 -> 190), repair: slide the stall
//   fallenPerson                             clash, no repair
//   collapse, sittingCrowd                   clash, no repair
import { applyChanges, itemsOf, judge, weatherOf, HABITS, type Change, type Desk, type Habit, type Options, type Runs, type TestResult } from '../sim/changes.ts';
import type { Layout } from '../sim/types.ts';
const runs = (v: number, n: number): Record<Habit, Runs> => Object.fromEntries(HABITS.map(h => [h, { score: Array(n).fill(v), stuck: Array(n).fill(0) }])) as Record<Habit, Runs>;
async function wait(o: Options, ms: number) {
  for (let k = 1; k <= 10; k++) { await new Promise(r => setTimeout(r, ms / 10)); o.signal?.throwIfAborted(); o.onProgress?.(k / 10); }
}
/** ms: how long each call pretends to take. */
export function fakeDesk(ms = 2000): Desk {
  const answer = (plan1: Layout, all: Change[], o: Options): TestResult => {
    applyChanges(plan1, all); // the same errors as the real thing
    const has = (...k: Change['kind'][]) => all.some(c => k.includes(c.kind)), fixed = all.some(c => c.id.startsWith('fake-repair'));
    const v = has('fallenPerson', 'collapse', 'sittingCrowd') || (has('addStall') && has('move') && !fixed) ? 190 : has('lockGate') ? 120 : all.some(c => c.kind !== 'rain') ? 105 : 100;
    const n = o.crowds ?? 20, wet = has('rain') ? 1.2 : 1, base = runs(100 * wet, n);
    return { ...judge(base, runs(v * wet, n), itemsOf(plan1, all), wet > 1 ? weatherOf(runs(100, n), base) : undefined), fake: true };
  };
  return {
    async prepare() {},
    async testChange(p, before, c, o = {}) { applyChanges(p, [...before, c]); await wait(o, ms / 2); o.onQuick?.({ ...answer(p, [...before, c], o), quick: true }); await wait(o, ms / 2); return answer(p, [...before, c], o); },
    async findClashes(p, list, o = {}) {
      await wait(o, ms);
      const out = [], sky: Change[] = o.rain ? [{ id: 'rain', kind: 'rain', label: 'Rain' }] : [];
      list = list.filter(c => c.kind !== 'rain');
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const pair: [Change, Change] = [list[i], list[j]];
        try {
          const alone: [TestResult, TestResult] = [answer(p, [...sky, pair[0]], o), answer(p, [...sky, pair[1]], o)], together = answer(p, [...sky, ...pair], o);
          if (together.verdict === 'clash' && alone.every(a => a.verdict === 'noProblem')) out.push({ pair, alone, together });
        } catch { /* these two cannot both be made */ }
      }
      return out;
    },
    async findRepair(p, all, o = {}) {
      await wait(o, ms);
      const s = all.find(c => c.kind === 'addStall');
      if (s && !all.some(c => 'at' in c)) for (const dx of [2.5, -2.5]) try {
        const repair: Change = { id: 'fake-repair-' + all.length, kind: 'move', itemId: s.stall.name, dx, dy: 0, label: `Slide ${s.stall.name} 2.5 m ${dx > 0 ? 'right' : 'left'}` };
        return { repair, result: answer(p, [...all, repair], o), closeToLimit: false };
      } catch { /* no room that way */ }
      return { none: true };
    },
    async safeNumber(p, o = {}) {
      await wait(o, ms);
      const n = p.spawns.reduce((s, q) => s + q.count, 0), tested = [1, 1.2, 1.25].map(f => Math.round(n * f)), result = { ...judge(runs(100, 20), runs(118, 20)), fake: true as const };
      return { count: tested[1], planned: n, atLeast: false, tested, next: { count: tested[2], result }, fake: true };
    },
  };
}
