// The real findRepair: tries small moves on the whole site and keeps the smallest that passes in both walking habits.
// "Smallest" is within one item: the newest change is tried first, then the other items involved, then the rest of the site.
import type { Layout, Rect, Stall, Wall } from './types.ts';
import { applyChanges, judge, named, pickRepair, under, ChangeError, BORDERLINE, MARGIN, type Change, type Desk, type RepairAnswer, type TestResult } from './changes.ts';
import { Crowds, Progress } from './crowds.ts';
import { closestOnWall } from './field.ts';
import { crosses, sides, solid } from './stalls.ts';
import { changeTester, traps, CROWDS, QUICK } from './test-change.ts';

/** NARROW: the narrowest gap in the real recordings, m. A repair may not make a tighter one. */
export const STEP = 0.5, FURTHEST = 4, NARROW = 0.9;
/** Loose limits for the quick rounds, so luck on a few crowds does not throw out a good repair. */
const ONE_CROWD = 27, FEW_CROWDS = 19, LIKELY = 14, MOST_FULL_TESTS = 8;
/** loose: it stood against something and now stands free, such as a stall pulled out into the middle of a lane. */
interface Try { repair: Change; size: number; layout: Layout; loose: boolean }
export const WAYS: [number, number, string][] = [[1, 0, 'right'], [-1, 0, 'left'], [0, 1, 'down'], [0, -1, 'up']];
export const box = (i: Wall | Stall): Rect => 'x1' in i ? { x: Math.min(i.x1, i.x2), y: Math.min(i.y1, i.y2), w: Math.abs(i.x2 - i.x1), h: Math.abs(i.y2 - i.y1) } : i;
const meets = (a: Rect, b: Rect) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
/** How many crowd areas and exits an item stands in. Nothing we suggest may add one. */
export const inTheWay = (l: Layout, id: string) => { const b = box(get(l, id)); return [...l.exits, ...l.spawns].filter(r => meets(b, r)).length; };

const get = (l: Layout, id: string) => named(l).find(i => i.name === id)!;
/** How far this item is from every wall and other item. */
function gaps(l: Layout, id: string): number[] {
  const me = get(l, id), mine = 'x1' in me ? [me] : sides(me), others = solid({ ...l, walls: l.walls.filter(w => w !== me), ...(l.stalls ? { stalls: l.stalls.filter(s => s !== me) } : {}) });
  const near = (a: Wall, b: Wall) => [[a.x1, a.y1], [a.x2, a.y2]].map(([x, y]) => { const [p, q] = closestOnWall(b, x, y); return Math.hypot(x - p, y - q); });
  return others.map(o => Math.min(...mine.flatMap(m => [...near(m, o), ...near(o, m)])));
}
/** How many gaps beside it are too narrow to trust. */
const squeezes = (l: Layout, id: string) => gaps(l, id).filter(d => d > 1e-6 && d < NARROW - 1e-6).length;
const touches = (l: Layout, id: string) => gaps(l, id).some(d => d <= 1e-6);
/** Whether carrying the item there would mean lifting it over a wall or shut gate. */
export function overFence(l: Layout, id: string, dx: number, dy: number): boolean {
  const b = box(get(l, id)), x = b.x + b.w / 2, y = b.y + b.h / 2;
  return l.walls.some(w => w.kind !== 'barricade' && !w.open && crosses(w, x, y, x + dx, y + dy));
}
function move(plan1: Layout, now: Layout, all: Change[], itemId: string, ux: number, uy: number, way: string, size: number): Try | null {
  const repair = { id: `repair-${all.length + 1}`, kind: 'move' as const, itemId, dx: ux * size, dy: uy * size, label: `Move ${itemId} ${size} m ${way}` };
  if (overFence(now, itemId, repair.dx, repair.dy)) return null;
  try { const { layout } = applyChanges(plan1, [...all, repair]); return inTheWay(layout, itemId) > inTheWay(now, itemId) || squeezes(layout, itemId) > squeezes(now, itemId) || traps(layout) ? null : { repair, size, layout, loose: touches(now, itemId) && !touches(layout, itemId) }; }
  catch (e) { if (e instanceof ChangeError) return null; throw e; }
}
/** Every small move of these items, smallest first; for the same size, items earlier in the list first. A gate counts as 1 m. */
export function repairs(plan1: Layout, all: Change[], items: string[]): Try[] {
  const now = applyChanges(plan1, all).layout, out: Try[] = [];
  for (const id of items) {
    const i = named(now).find(q => q.name === id);
    if (!i || all.some(c => (c.kind === 'fallenPerson' || c.kind === 'collapse') && c.label === id)) continue;
    if ('kind' in i && i.kind === 'gate') {
      const repair: Change = { id: `repair-${all.length + 1}`, kind: i.open ? 'lockGate' : 'openGate', itemId: id, label: `${i.open ? 'Lock' : 'Open'} ${id}` }, { layout } = applyChanges(plan1, [...all, repair]);
      if (!traps(layout)) out.push({ repair, size: 1, layout, loose: false });
    } else for (let s = STEP; s <= FURTHEST; s += STEP) for (const [ux, uy, way] of WAYS) { const t = move(plan1, now, all, id, ux, uy, way, s); if (t) out.push(t); }
  }
  return out.sort((a, b) => a.size - b.size);
}

export function repairFinder(crowds: Crowds): Desk['findRepair'] {
  const test = changeTester(crowds);
  return async (plan1, all, o = {}) => {
    if (!all.length) throw new ChangeError('There is no change to repair.');
    const n = Math.max(1, Math.round(o.crowds ?? CROWDS)), few = Math.min(n, QUICK), signal = o.signal, progress = new Progress(n * 2 * 4 + 100, o.onProgress);
    const bad = await test(plan1, all.slice(0, -1), all.at(-1)!, { crowds: n, signal }), { layout: now, rain } = applyChanges(plan1, all);
    if (under(bad, BORDERLINE)) throw new ChangeError('No repair is needed: this passes already.');
    const plan = { layout: plan1, rain }, last = all.at(-1)!, newest = last.kind === 'addStall' ? last.stall.name : 'itemId' in last ? last.itemId : '';
    const results = async (t: Try[], crowdsEach: number) => { const [b, ...r] = await crowds.score([plan, ...t.map(q => ({ layout: q.layout, rain }))], crowdsEach, { signal, progress }); return r.map(q => judge(b, q)); };

    async function look(tries: Try[]): Promise<RepairAnswer> {
      // Round 1: every move on one crowd taking the shortest way, usually the worse habit.
      if (!tries.length) return { none: true };
      const [b, ...one] = await crowds.score([plan, ...tries.map(q => ({ layout: q.layout, rain }))], 1, { signal, progress, habits: ['shortestWay'] }), as = (r: typeof b) => ({ avoidQueues: r.shortestWay, shortestWay: r.shortestWay });
      const left = tries.filter((_, i) => under(judge(as(b), as(one[i])), ONE_CROWD));
      // Round 2: five crowds, both habits, smallest first. Round 3: all crowds for the likely ones, until one has room to spare.
      const tested: (Try & { result: TestResult })[] = [], later: Try[] = [];
      const full = async (t: Try) => { const result = (await results([t], n))[0]; tested.push({ ...t, result }); return under(result, MARGIN); };
      search: for (let i = 0; i < left.length; i += 6) {
        const some = left.slice(i, i + 6), quick = await results(some, few);
        for (const [k, t] of some.entries()) {
          if (!under(quick[k], FEW_CROWDS)) continue;
          if (!under(quick[k], LIKELY)) { later.push(t); continue; }
          if (await full(t) || tested.length >= MOST_FULL_TESTS) break search;
        }
      }
      // Nothing under 12%: the ones that looked close may still pass under 15%.
      if (!tested.some(t => under(t.result, MARGIN))) for (const t of later.slice(0, MOST_FULL_TESTS / 2)) if (await full(t)) break;
      return pickRepair(tested);
    }
    // Ask the owner of the newest change first: it is often not in place yet, and nobody else has to move anything.
    // Then the other items that cause the problem, then anything else that can move. Stop at the first with room to spare.
    const blamed = bad.itemsInvolved.map(i => i.itemId), others = named(now).flatMap(i => i.name ? [i.name] : []);
    let found: RepairAnswer = { none: true };
    // Something that stands against a wall is slid along it if that works, before being pulled out into the open.
    search: for (const items of [[newest], blamed.filter(i => i !== newest), others.filter(i => i !== newest && !blamed.includes(i))]) for (const loose of [false, true]) {
      const next = await look(repairs(plan1, all, items).filter(t => t.loose === loose));
      if (!('none' in next) && ('none' in found || !next.closeToLimit)) found = next;
      if (!('none' in found) && !found.closeToLimit) break search;
    }
    if (!('none' in found) && found.repair.kind === 'move') {
      const { itemId, dx, dy } = found.repair, size = Math.abs(dx + dy) + STEP, way = WAYS.find(w => w[0] === Math.sign(dx) && w[1] === Math.sign(dy))!, t = move(plan1, now, all, itemId, ...way, size);
      if (t) { const [result] = await results([t], n); if (under(result, MARGIN) && (result.worst.worsePct ?? 0) < (found.result.worst.worsePct ?? 0)) found = { ...found, roomier: { repair: t.repair, result } }; }
    }
    progress.end();
    return found;
  };
}
