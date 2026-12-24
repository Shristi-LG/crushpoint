// The venues and named layouts the results script can run. Add new ones here; nothing else needs to change.
// Each layout is the venue plus a list of changes, written as data so the saved file says exactly what was run.
// A set may also have variants: the same layouts with some engine settings scaled (settings test, rain).
// Each variant's layouts are compared with that variant's own reference layout.
import type { Layout, Params, Wall } from '../src/sim/types.ts';
import { VENUES } from '../src/app/venues.ts';

export type Change =
  | { kind: 'moveWall'; name: string; dx: number; dy: number }
  /** A closed box of four walls (a stall, a fallen person), x along the lane, y across it. */
  | { kind: 'addBox'; name: string; x1: number; x2: number; y1: number; y2: number }
  | { kind: 'removeWall'; name: string };

export interface LayoutSpec { id: string; label: string; changes: Change[] }
export interface Variant {
  id: string; label: string;
  /** Multipliers on src/sim/params.ts, e.g. { v0: 0.7 }. Empty: the engine as it is. */
  scale: Partial<Record<keyof Params, number>>;
}
export interface ResultSet {
  id: string;
  /** id from src/app/venues.ts */
  venue: string;
  /** The layout every other one is compared with, inside each variant. */
  reference: string;
  /** First crowd seed used when the command line gives none. Sets use different ranges so their crowds are fresh. */
  firstSeed: number;
  /** Anything a reader must know about this set, in plain words. */
  notes: string[];
  variants: Variant[];
  layouts: LayoutSpec[];
}

const m = (n: number) => `${n} m`;
export function describe(c: Change): string {
  switch (c.kind) {
    case 'moveWall': return `${c.name} moved ${[c.dx && `${c.dx > 0 ? '+' : ''}${m(c.dx)} in x`, c.dy && `${c.dy > 0 ? '+' : ''}${m(c.dy)} in y`].filter(Boolean).join(' and ')}`;
    case 'addBox': return `${c.name} added: box from x ${c.x1} to ${c.x2}, y ${c.y1} to ${c.y2} (${m(+(c.x2 - c.x1).toFixed(3))} by ${m(+(c.y2 - c.y1).toFixed(3))})`;
    case 'removeWall': return `${c.name} removed or opened`;
  }
}
export function describeScale(s: Variant['scale']): string {
  const k = Object.entries(s);
  return k.length ? k.map(([p, f]) => `${p} x ${f}`).join(', ') : 'engine settings as they are';
}

function only(walls: Wall[], name: string): number {
  const i = walls.map((w, k) => w.name === name ? k : -1).filter(k => k >= 0);
  if (i.length !== 1) throw new Error(`Expected exactly one wall named "${name}", found ${i.length}`);
  return i[0];
}
/** Box walls are always written in one fixed order: bottom (y1), top (y2), left (x1), right (x2), each drawn towards
 *  larger x or y. The engine's answer depends slightly on wall order (floating-point sums), so the same box drawn in
 *  another order gave "Both" 384 to 392 instead of 388 on five crowds. A fixed order makes every run repeatable. */
export function boxWalls(x1: number, x2: number, y1: number, y2: number, name: string): Wall[] {
  return [{ x1, y1, x2, y2: y1, name }, { x1, y1: y2, x2, y2, name }, { x1, y1, x2: x1, y2, name }, { x1: x2, y1, x2, y2, name }];
}
export function apply(base: Layout, changes: Change[]): Layout {
  const lay: Layout = structuredClone(base);
  for (const c of changes) {
    if (c.kind === 'moveWall') { const w = lay.walls[only(lay.walls, c.name)]; w.x1 += c.dx; w.x2 += c.dx; w.y1 += c.dy; w.y2 += c.dy; }
    else if (c.kind === 'removeWall') lay.walls.splice(only(lay.walls, c.name), 1);
    else {
      if (!(c.x2 > c.x1 && c.y2 > c.y1)) throw new Error(`Box "${c.name}" has no size`);
      lay.walls.push(...boxWalls(c.x1, c.x2, c.y1, c.y2, c.name));
    }
  }
  return lay;
}
export function scaled(p: Params, s: Variant['scale']): Params {
  const out = { ...p };
  for (const [k, f] of Object.entries(s) as [keyof Params, number][]) out[k] = +(p[k] * f).toPrecision(12);
  return out;
}
export function venueLayout(id: string): { name: string; layout: Layout } {
  const v = VENUES.find(q => q.id === id);
  if (!v) throw new Error(`Unknown venue "${id}". Known: ${VENUES.map(q => q.id).join(', ')}`);
  return v;
}

// ---------- Temple lane
const BASE: Variant[] = [{ id: 'base', label: 'Engine as it is', scale: {} }];
const barrier = (dx: number): Change => ({ kind: 'moveWall', name: 'the shoe-stall barrier', dx, dy: 0 });
/** A stall 1 m along the lane (x) and 2 m across it (y 12 to 14). */
const stall = (x1: number): Change => ({ kind: 'addBox', name: 'the new stall', x1, x2: x1 + 1, y1: 12, y2: 14 });
const GATE = 'The side lane gate stays closed in every layout, as in the venue.', BOX = 'The stall is a box of four walls: 1 m along the lane (x), 2 m across it (y 12 to 14).';

/** Version B of the clash, the one the robustness sets use: barrier +3 m, stall at x 28.5 to 29.5. */
export const B = { barrier: barrier(3), stallX: 28.5 };
export const SLIDES = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4];
/** The repair chosen from temple-clash-b on 24 Dec, OLD engine, seeds 2001-2020: the smallest slide under 15% worse
 *  under both habits (2 m: +5.8% avoid queues, +14.3% shortest way). Used only when a set is run on its own;
 *  scripts/results-all.ts re-chooses it from each new temple-clash-b run and passes it in. */
export const CHOSEN_SLIDE = 2;

export interface Repair { slide: number; label: string; note: string }
export const defaultRepair = (): Repair => ({ slide: CHOSEN_SLIDE, label: `Repair: stall slid ${CHOSEN_SLIDE} m along`, note: `Repair = stall slid ${CHOSEN_SLIDE} m along the lane, chosen from temple-clash-b (CHOSEN_SLIDE in scripts/result-sets.ts).` });

function five(r: Repair): LayoutSpec[] {
  return [
    { id: 'approved', label: 'Approved plan', changes: [] },
    { id: 'barrier', label: 'Barrier moved', changes: [B.barrier] },
    { id: 'stall', label: 'Stall added', changes: [stall(B.stallX)] },
    { id: 'both', label: 'Both', changes: [B.barrier, stall(B.stallX)] },
    { id: 'repair', label: r.label, changes: [B.barrier, stall(B.stallX + r.slide)] },
    // Bigger slides too, to see which one stays under 15% in every settings case (the 2 m repair did not).
    ...EXTRA_SLIDES.filter(s => s !== r.slide).map(s => ({ id: `slide-${s}`, label: `Both, stall slid ${s} m along`, changes: [B.barrier, stall(B.stallX + s)] })),
  ];
}
export const EXTRA_SLIDES = [2.5, 3];
const PCT = [-20, 20], SETTINGS = ['v0', 'T', 'l', 'a', 'D', 'tau'] as const;
/** A fallen person: 0.5 m along the lane, 0.7 m across, in the middle of the 2 m gap beside the barrier (y 12 to 14) in the approved plan. */
const fallen: Change = { kind: 'addBox', name: 'a fallen person', x1: 23.75, x2: 24.25, y1: 12.65, y2: 13.35 };

export function sets(r: Repair = defaultRepair()): ResultSet[] {
  return [
    {
      id: 'temple-clash', venue: 'temple', reference: 'approved', firstSeed: 1001, notes: [GATE, BOX], variants: BASE,
      layouts: [
        { id: 'approved', label: 'Approved plan', changes: [] },
        { id: 'barrier', label: 'Barrier moved', changes: [barrier(2)] },
        { id: 'stall', label: 'Stall added', changes: [stall(27.5)] },
        { id: 'both', label: 'Both', changes: [barrier(2), stall(27.5)] },
        { id: 'both-slid', label: 'Both, stall slid 2 m along', changes: [barrier(2), stall(29.5)] },
      ],
    },
    {
      id: 'temple-clash-b', venue: 'temple', reference: 'approved', firstSeed: 2001, variants: BASE,
      notes: [GATE, BOX, 'Barrier moved +3 m in x; stall at x 28.5 to 29.5; then the stall slid further along the lane (+x) in 0.5 m steps.',
        'The repair is the smallest slide that is less than 15% worse than the approved plan under both habits.'],
      layouts: [
        { id: 'approved', label: 'Approved plan', changes: [] },
        { id: 'barrier', label: 'Barrier moved +3 m', changes: [B.barrier] },
        { id: 'stall', label: 'Stall added', changes: [stall(B.stallX)] },
        { id: 'both', label: 'Both', changes: [B.barrier, stall(B.stallX)] },
        ...SLIDES.map(s => ({ id: `slide-${s}`, label: `Both, stall slid ${s} m along`, changes: [B.barrier, stall(B.stallX + s)] })),
      ],
    },
    {
      id: 'temple-settings', venue: 'temple', reference: 'approved', firstSeed: 3001,
      notes: [GATE, BOX, 'Layouts are temple-clash-b. ' + r.note, 'Each engine setting is changed by -20% and +20%, one at a time. Each case is compared with its own approved plan.',
        'The "base" case (engine as it is) is also a check of the repair on crowds that were not used to choose it.'],
      variants: [...BASE, ...SETTINGS.flatMap(k => PCT.map(p => ({ id: `${k}${p > 0 ? '+' : ''}${p}%`, label: `${k} ${p > 0 ? '+' : ''}${p}%`, scale: { [k]: 1 + p / 100 } })))],
      layouts: five(r),
    },
    {
      id: 'temple-rain', venue: 'temple', reference: 'approved', firstSeed: 3001,
      notes: [GATE, BOX, 'Layouts are temple-clash-b. ' + r.note,
        'Rain is OUR OWN ASSUMPTION, not measured: walking speed v0 x 0.7 and body spacing l x 1.1. The brief says about 30% slower and more personal space.',
        'The "dry" case is the engine as it is, on the same crowds, so rain can be compared with dry.'],
      variants: [{ id: 'dry', label: 'Dry', scale: {} }, { id: 'rain', label: 'Rain (our assumption)', scale: { v0: 0.7, l: 1.1 } }],
      layouts: five(r),
    },
    {
      id: 'temple-fallen', venue: 'temple', reference: 'approved', firstSeed: 3001, variants: BASE,
      notes: [GATE, BOX, 'Layouts are temple-clash-b. A fallen person is a fixed box 0.5 m along the lane and 0.7 m across, in the middle of the 2 m gap beside the barrier in the approved plan (x 23.75 to 24.25, y 12.65 to 13.35). It stays there when the barrier moves.',
        'Everything is compared with the approved plan without the fallen person.'],
      layouts: [
        { id: 'approved', label: 'Approved plan', changes: [] },
        { id: 'fallen', label: 'Fallen person', changes: [fallen] },
        { id: 'barrier', label: 'Barrier moved +3 m', changes: [B.barrier] },
        { id: 'fallen-barrier', label: 'Fallen person + barrier moved', changes: [fallen, B.barrier] },
        { id: 'stall', label: 'Stall added', changes: [stall(B.stallX)] },
        { id: 'fallen-stall', label: 'Fallen person + stall added', changes: [fallen, stall(B.stallX)] },
      ],
    },
  ];
}
export const SETS = sets();
