// The shared shapes and rules for the change desk, clash finder and repair finder. No simulation runs here.
// Call the functions themselves through `desk` in src/app/desk.ts.
import type { Event, Layout, Rect, Stall, Wall } from './types.ts';
import { MAX_PER_MINUTE } from './check.ts';
import { goesThrough, overlaps } from './stalls.ts';

/** avoidQueues: people may switch to a less jammed exit. shortestWay: everyone keeps the shortest route. */
export type Habit = 'avoidQueues' | 'shortestWay';
export const HABITS: Habit[] = ['avoidQueues', 'shortestWay'];
export type Verdict = 'noProblem' | 'borderline' | 'clash';
/** % worse than Plan 1. Up to BORDERLINE: no problem found. Up to CLASH: borderline. Above: clash. */
export const BORDERLINE = 15, CLASH = 30;
/** A repair should be under MARGIN: ones close to 15% failed when the engine settings were changed a little. */
export const MARGIN = 12;
/** A rise smaller than this many person-minutes is too small for a percentage to mean anything. Our own cut-off. */
export const TINY = 5;

/** itemId is the item's name on the plan, so names must be unique: see planProblems. */
export type Change = {
  id: string;
  /** plain words, e.g. "Barrier 3 moved 2 m right" */
  label: string;
  /** name or role only. Leave out to use the owner on the plan. */
  owner?: string;
} & (
  | { kind: 'addStall'; stall: Stall & { name: string } }
  /** a barricade or a stall, in metres: +dx is right, +dy is down */
  | { kind: 'move'; itemId: string; dx: number; dy: number }
  | { kind: 'remove'; itemId: string }
  | { kind: 'lockGate'; itemId: string }
  | { kind: 'openGate'; itemId: string }
  /** an open gate now lets through at most this many people a minute, e.g. a slow ticket or bag check */
  | { kind: 'gateSpeed'; itemId: string; perMinute: number }
  | { kind: 'fallenPerson'; at: Rect }
  | { kind: 'collapse'; at: Rect }
  /** people sitting or waiting: they stay put and others walk around them */
  | { kind: 'sittingCrowd'; at: Rect }
  | { kind: 'rain' });

export interface HabitResult {
  habit: Habit;
  /** person-minutes packed tight, mean over the crowds */
  score: number; plan1Score: number;
  /** null when Plan 1 had no crowding at all, so there is nothing to take a percentage of */
  worsePct: number | null;
  /** people who did not fit or never got out, mean over the crowds */
  stuck: number; plan1Stuck: number;
  verdict: Verdict;
}
/** What rain alone does to Plan 1. Kept apart from the verdict, so nobody is blamed for the weather. */
export interface Weather {
  /** the habit that rain makes worse */
  habit: Habit;
  dryScore: number; rainScore: number;
  /** null when dry Plan 1 had no crowding at all */
  worsePct: number | null;
  /** more people are stuck in rain than when dry, even with no changes */
  moreStuck: boolean;
}
export interface Item { itemId: string; owner?: string; label: string }
export interface TestResult {
  /** the worse of the two walking habits */
  verdict: Verdict;
  /** the numbers of that worse habit, to show on screen */
  worst: HabitResult;
  /** always both habits */
  habits: HabitResult[];
  /** only when it is raining: show it separately from the verdict */
  weather?: Weather;
  /** in the worse habit, how many crowds on their own reach the same verdict line */
  heldOn: { crowds: number; of: number };
  /** empty when no problem was found */
  itemsInvolved: Item[];
  /** true: a first look at 5 crowds. The full answer follows and may differ. */
  quick?: true;
  /** true: made-up numbers for building screens. Never show, save or quote them as results. */
  fake?: true;
}
export interface Options {
  crowds?: number; onProgress?: (done: number) => void; signal?: AbortSignal;
  /** testChange only: called once with a first answer from 5 crowds, well before the full one. Show it as "first look". */
  onQuick?: (r: TestResult) => void;
}
export interface Clash { pair: [Change, Change]; alone: [TestResult, TestResult]; together: TestResult }
/** closeToLimit: it passes, but only between 12% and 15% worse. Say so on screen.
 *  roomier: the same move half a metre further, tested too, and only given when it fits and scores better: "3 m if you have space". */
export type RepairAnswer = { repair: Change; result: TestResult; closeToLimit: boolean; roomier?: { repair: Change; result: TestResult } } | { none: true };
export interface CrowdNumber {
  /** the largest crowd with no problem found, or null if people are stuck even with the planned crowd. Never call it "safe". */
  count: number | null;
  planned: number;
  /** true: even the largest crowd we tried was fine, so say "at least" */
  atLeast: boolean;
  /** crowd sizes tested in full, smallest first */
  tested: number[];
  /** the next size up, which was not fine, and how much worse it is */
  next?: { count: number; result: TestResult };
  fake?: true;
}
/** Every call rejects with ChangeError if a change cannot be made, and with an AbortError if cancelled. */
export interface Desk {
  /** Call when a plan is approved, without waiting for it. Tests Plan 1 in the background, so the first change is quicker. */
  prepare(plan1: Layout): Promise<void>;
  /** The new change on top of all earlier ones, always compared with Plan 1.
   *  Once 'rain' is among the changes, both sides are run in rain, and result.weather says what the rain itself does.
   *  Testing 'rain' as the new change checks the site as it now stands against Plan 1 in rain. */
  testChange(plan1: Layout, changesSoFar: Change[], newChange: Change, o?: Options): Promise<TestResult>;
  /** o.rain: search with everyone walking in rain, compared with Plan 1 in rain. 'rain' in the list itself is skipped. */
  findClashes(plan1: Layout, changeList: Change[], o?: Options & { rain?: boolean }): Promise<Clash[]>;
  /** changesSoFar includes the change that clashed. Add the returned repair to the end of the list. */
  findRepair(plan1: Layout, changesSoFar: Change[], o?: Options): Promise<RepairAnswer>;
  /** How many people this plan takes before it is clearly worse than planned. For words on screen, use crowdText from src/sim/crowd-number.ts. */
  safeNumber(plan: Layout, o?: Options): Promise<CrowdNumber>;
}

/** Why a change cannot be made, in words that can go straight on screen. */
export class ChangeError extends Error {}

/** One score per crowd, for Plan 1 and the changed site, on the same crowds in the same order. */
export interface Runs { score: number[]; stuck: number[] }
const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
const pct = (score: number, base: number) => base > 0 ? (score - base) / base * 100 : null;
const line = (score: number, base: number, moreStuck: boolean): Verdict => {
  if (moreStuck) return 'clash';
  if (score - base < TINY) return 'noProblem';
  const p = pct(score, base) ?? Infinity;
  return p > CLASH ? 'clash' : p > BORDERLINE ? 'borderline' : 'noProblem';
};
const RANK: Record<Verdict, number> = { noProblem: 0, borderline: 1, clash: 2 };
/** Compares Plan 1 in rain with Plan 1 when dry. One extra set of runs, and it can be kept for the whole day. */
export function weatherOf(dry: Record<Habit, Runs>, rain: Record<Habit, Runs>): Weather {
  const all = HABITS.map((habit): Weather => { const d = mean(dry[habit].score), r = mean(rain[habit].score); return { habit, dryScore: d, rainScore: r, worsePct: pct(r, d), moreStuck: false }; });
  const worst = all.reduce((a, b) => (b.worsePct ?? Infinity) > (a.worsePct ?? Infinity) ? b : a);
  return { ...worst, moreStuck: HABITS.some(h => mean(rain[h].stuck) > mean(dry[h].stuck)) };
}
/** One line for the screen. */
export function weatherText(w: Weather): string {
  if (w.moreStuck) return 'In rain, some people do not get out even with no changes. Ask the safety officer what to do if it rains.';
  if (w.rainScore - w.dryScore < TINY) return 'Rain makes little difference to this plan in our tests.';
  return `${w.worsePct === null ? 'Rain brings crowding to this plan' : `Rain makes this plan about ${Math.round(w.worsePct)}% worse`}. Ask the safety officer what to do if it rains.`;
}
/** Turns raw scores into a verdict. The worse habit decides. Both sides must have the same weather. */
export function judge(plan1: Record<Habit, Runs>, now: Record<Habit, Runs>, items: Item[] = [], weather?: Weather): TestResult {
  const habits = HABITS.map((habit): HabitResult => {
    const a = plan1[habit], b = now[habit];
    if (!a.score.length || a.score.length !== b.score.length) throw new Error('Both sides must use the same crowds');
    const score = mean(b.score), plan1Score = mean(a.score), stuck = mean(b.stuck), plan1Stuck = mean(a.stuck);
    return { habit, score, plan1Score, worsePct: pct(score, plan1Score), stuck, plan1Stuck, verdict: line(score, plan1Score, stuck > plan1Stuck) };
  });
  const worst = habits.reduce((a, b) => (RANK[b.verdict] - RANK[a.verdict] || (b.worsePct ?? Infinity) - (a.worsePct ?? Infinity)) > 0 ? b : a);
  const a = plan1[worst.habit], b = now[worst.habit], each = b.score.map((s, i) => RANK[line(s, a.score[i], b.stuck[i] > a.stuck[i])]);
  const crowds = each.filter(r => worst.verdict === 'noProblem' ? r === 0 : r >= RANK[worst.verdict]).length;
  return { verdict: worst.verdict, worst, habits, heldOn: { crowds, of: each.length }, itemsInvolved: worst.verdict === 'noProblem' ? [] : items, ...(weather ? { weather } : {}) };
}
export const under = (r: TestResult, limit: number) => r.habits.every(h => h.stuck <= h.plan1Stuck && (h.score - h.plan1Score < TINY || (h.worsePct ?? Infinity) < limit));
/** The smallest repair under 12% worse in both habits; if there is none, the smallest under 15%, marked as close. */
export function pickRepair(tried: { repair: Change; size: number; result: TestResult }[]): RepairAnswer {
  const bySize = [...tried].sort((a, b) => a.size - b.size), good = bySize.find(t => under(t.result, MARGIN)), ok = good ?? bySize.find(t => under(t.result, BORDERLINE));
  return ok ? { repair: ok.repair, result: ok.result, closeToLimit: !good } : { none: true };
}

type Named = Wall | Stall;
export const named = (l: Layout): Named[] => [...l.walls.filter(w => w.kind), ...(l.stalls ?? [])];
const kindOf = (i: Named) => 'kind' in i ? i.kind === 'gate' ? 'gate' : 'barricade' : 'stall';
/** What must be fixed before a plan can be approved: every stall, gate and barricade needs its own name and an owner. */
export function planProblems(l: Layout): string[] {
  const out: string[] = [], seen = new Set<string>();
  for (const i of named(l)) {
    if (!i.name) { out.push(`A ${kindOf(i)} has no name.`); continue; }
    if (seen.has(i.name)) out.push(`Two items are called "${i.name}".`); else seen.add(i.name);
    if (!i.owner) out.push(`"${i.name}" has no owner.`);
  }
  return out;
}
/** Who to talk to about these changes. Rain is left out: it is nobody's doing. */
export function itemsOf(plan1: Layout, changes: Change[]): Item[] {
  return changes.filter(c => c.kind !== 'rain').map(c => {
    const itemId = c.kind === 'addStall' ? c.stall.name : 'itemId' in c ? c.itemId : c.id;
    // A stall added earlier today is not on Plan 1, so look at the change that added it too.
    const added = changes.find(q => q.kind === 'addStall' && q.stall.name === itemId);
    const owner = c.owner ?? named(plan1).find(i => i.name === itemId)?.owner ?? added?.owner ?? (added?.kind === 'addStall' ? added.stall.owner : undefined);
    return { itemId, ...(owner ? { owner } : {}), label: c.label };
  });
}

/** The kinds that put down something solid nobody chose to put there. */
export const EVENT_OF: Partial<Record<Change['kind'], Event>> = { fallenPerson: 'fallen', collapse: 'collapse', sittingCrowd: 'sitting' };
/** The site after these changes, in order. Rain changes how people walk, not the layout, so it is returned separately. */
export function applyChanges(plan1: Layout, changes: Change[]): { layout: Layout; rain: boolean } {
  const l = structuredClone(plan1); let rain = false;
  const inside = (r: Rect) => { if (![r.x, r.y, r.w, r.h].every(Number.isFinite) || r.x < 0 || r.y < 0 || r.x + r.w > l.width || r.y + r.h > l.height) throw new ChangeError('That is outside the map.'); if (r.w < 0.5 || r.h < 0.5) throw new ChangeError('It must be at least 0.5 m each way.'); };
  const find = (id: string): Named => {
    const f = named(l).filter(i => i.name === id);
    if (f.length !== 1) throw new ChangeError(f.length ? `Two items are called "${id}".` : `There is no "${id}" on the site.`);
    return f[0];
  };
  const standing = (s: Stall) => { inside(s); if (overlaps(s, l.walls, (l.stalls ?? []).filter(q => q !== s))) throw new ChangeError(`"${s.name}" would stand on something else.`); };
  for (const c of changes) {
    if (c.kind === 'rain') rain = true;
    else if (c.kind === 'fallenPerson' || c.kind === 'collapse' || c.kind === 'sittingCrowd') { inside(c.at); (l.stalls ??= []).push({ ...c.at, name: c.label, event: EVENT_OF[c.kind]! }); }
    else if (c.kind === 'addStall') {
      if (named(l).some(i => i.name === c.stall.name)) throw new ChangeError(`There is already something called "${c.stall.name}".`);
      standing(c.stall); (l.stalls ??= []).push({ ...c.stall });
    } else {
      const i = find(c.itemId), gate = 'kind' in i && i.kind === 'gate';
      if (c.kind === 'lockGate' || c.kind === 'openGate') {
        if (!gate) throw new ChangeError(`"${c.itemId}" is not a gate.`);
        if (c.kind === 'openGate') i.open = true; else delete i.open;
      } else if (c.kind === 'gateSpeed') {
        if (!gate) throw new ChangeError(`"${c.itemId}" is not a gate.`);
        if (!i.open) throw new ChangeError(`"${c.itemId}" is shut, so nobody gets through it.`);
        if (!(c.perMinute >= 1 && c.perMinute <= MAX_PER_MINUTE)) throw new ChangeError(`Give between 1 and ${MAX_PER_MINUTE} people a minute.`);
        i.perMinute = c.perMinute;
      } else if (gate) throw new ChangeError('A gate can only be opened, locked or slowed.');
      else if (c.kind === 'move' && 'event' in i) throw new ChangeError(`"${c.itemId}" cannot be moved. Remove it once it is cleared.`);
      else if (c.kind === 'remove') { if ('kind' in i) l.walls.splice(l.walls.indexOf(i), 1); else l.stalls!.splice(l.stalls!.indexOf(i as Stall), 1); }
      else if ('kind' in i) {
        i.x1 += c.dx; i.x2 += c.dx; i.y1 += c.dy; i.y2 += c.dy;
        if (![i.x1, i.x2].every(v => v >= 0 && v <= l.width) || ![i.y1, i.y2].every(v => v >= 0 && v <= l.height)) throw new ChangeError('That is outside the map.');
        if (goesThrough(i, l.walls.filter(w => w !== i), l.stalls)) throw new ChangeError(`"${c.itemId}" would go through something else.`);
      } else { const s = i as Stall; s.x += c.dx; s.y += c.dy; standing(s); }
    }
  }
  return { layout: l, rain };
}
