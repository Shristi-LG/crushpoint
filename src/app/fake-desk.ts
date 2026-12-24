// MADE-UP results, so screens can be built before the real functions exist. Every result says fake: true.
// Which answer you get:
//   one ordinary change                      no problem found (100 -> 105)
//   lockGate or rain                         borderline       (100 -> 120)
//   addStall together with a barricade move  clash            (100 -> 190), repair: slide the stall
//   fallenPerson                             clash, no repair
//   collapse                                 clash, no repair
import { applyChanges, itemsOf, judge, HABITS, type Change, type Desk, type Habit, type Options, type Runs, type TestResult } from '../sim/changes.ts';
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
    const v = has('fallenPerson', 'collapse') || (has('addStall') && has('move') && !fixed) ? 190 : has('lockGate', 'rain') ? 120 : 105;
    return { ...judge(runs(100, o.crowds ?? 20), runs(v, o.crowds ?? 20), itemsOf(plan1, all)), fake: true };
  };
  return {
    async testChange(p, before, c, o = {}) { applyChanges(p, [...before, c]); await wait(o, ms); return answer(p, [...before, c], o); },
    async findClashes(p, list, o = {}) {
      await wait(o, ms);
      const out = [];
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const pair: [Change, Change] = [list[i], list[j]];
        try {
          const alone: [TestResult, TestResult] = [answer(p, [pair[0]], o), answer(p, [pair[1]], o)], together = answer(p, pair, o);
          if (together.verdict === 'clash' && alone.every(a => a.verdict === 'noProblem')) out.push({ pair, alone, together });
        } catch { /* these two cannot both be made */ }
      }
      return out;
    },
    async findRepair(p, all, o = {}) {
      await wait(o, ms);
      const s = all.find(c => c.kind === 'addStall');
      if (s && !all.some(c => c.kind === 'collapse' || c.kind === 'fallenPerson')) for (const dx of [2.5, -2.5]) try {
        const repair: Change = { id: 'fake-repair-' + all.length, kind: 'move', itemId: s.stall.name, dx, dy: 0, label: `Slide ${s.stall.name} 2.5 m ${dx > 0 ? 'right' : 'left'}` };
        return { repair, result: answer(p, [...all, repair], o), closeToLimit: false };
      } catch { /* no room that way */ }
      return { none: true };
    },
    async safeNumber(p, o = {}) {
      await wait(o, ms);
      const n = p.spawns.reduce((s, q) => s + q.count, 0), tested = [1, 1.2, 1.5].map(f => Math.round(n * f));
      return { count: n ? tested[1] : null, tested, fake: true };
    },
  };
}
