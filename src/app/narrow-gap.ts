// A message only: gaps so narrow that our results are less reliable there. It never changes a score, a verdict or a repair.
import type { Layout } from '../sim/types.ts';
import { applyChanges, named, type Change } from '../sim/changes.ts';
import { gaps } from '../sim/repair.ts';

/** Metres. Gaps narrower than this get the message. Our own cut-off, close to the narrowest gap in the real recordings (0.9 m). */
export const WARN_UNDER = 1;
export interface NarrowGap { item: string; other: string; width: number }
/** The item a change adds, moves or shuts. Nothing for a change that only takes something away, or for rain. */
const touched = (c: Change): string | null =>
  c.kind === 'addStall' ? c.stall.name : c.kind === 'move' || c.kind === 'lockGate' ? c.itemId : c.kind === 'fallenPerson' || c.kind === 'collapse' || c.kind === 'sittingCrowd' ? c.label : null;

/** Gaps wider than 0 and under 1 m between this item and each wall, barricade, shut gate and stall. Touching is not a gap.
 *  Walls without a name are all "a wall", so only the narrowest of those is given. */
export function narrowGaps(l: Layout, item: string): NarrowGap[] {
  const me = named(l).find(i => i.name === item), out = new Map<string, NarrowGap>();
  if (!me || ('open' in me && me.open)) return [];
  const walls = l.walls.filter(w => w === me), stalls = (l.stalls ?? []).filter(s => s === me);
  const check = (name: string | undefined, pair: Layout) => {
    const other = name ?? 'a wall', width = Math.min(...gaps(pair, item));
    if (width > 1e-6 && width < WARN_UNDER - 1e-6 && width < (out.get(other)?.width ?? Infinity)) out.set(other, { item, other, width });
  };
  for (const w of l.walls) if (w !== me && !w.open) check(w.name, { ...l, walls: [...walls, w], stalls });
  for (const s of l.stalls ?? []) if (s !== me) check(s.name ?? 'a stall', { ...l, walls, stalls: [...stalls, s] });
  return [...out.values()].sort((a, b) => a.width - b.width);
}
/** The narrow gaps beside whatever these changes touch, once every change so far has been made. */
export function gapsAfter(plan1: Layout, before: Change[], now: Change[]): NarrowGap[] {
  const { layout } = applyChanges(plan1, [...before, ...now]), seen = new Set<string>();
  return [...new Set(now.map(touched))].flatMap(i => i ? narrowGaps(layout, i) : []).filter(g => { const k = [g.item, g.other].sort().join('|'); return !seen.has(k) && !!seen.add(k); });
}
/** To the nearest centimetre, but a gap under 1 m never reads as "1.00 m". */
const metres = (v: number) => Math.min(v, 0.99).toFixed(2);
const the = (n: string) => /^(the|a|an) /i.test(n) ? n : `the ${n}`;
export function gapText(g: NarrowGap[]): string {
  if (!g.length) return '';
  return `${g.map(q => `${metres(q.width)} m between ${the(q.item)} and ${the(q.other)}.`).join(' ')} ${g.length > 1 ? 'These gaps are' : 'This gap is'} under 1 m. Our results are less reliable here.`;
}
