// The venues and named layouts the results script can run. Add new ones here; nothing else needs to change.
// Each layout is the venue plus a list of changes, written as data so the saved file says exactly what was run.
// A set may also have variants: the same layouts with some engine settings scaled (settings test, rain).
// Each variant's layouts are compared with that variant's own reference layout.
import type { Layout, Params, Stall, Wall } from '../src/sim/types.ts';
import { VENUES } from '../src/app/venues.ts';
import { overlaps, sides, solid } from '../src/sim/stalls.ts';

export type Change =
  | { kind: 'moveWall'; name: string; dx: number; dy: number }
  /** A stall, as the engine's own solid box (Layout.stalls). */
  | { kind: 'addStall'; stall: Stall }
  /** Something that is not a stall but blocks people (a fallen person). The engine has no type for it yet,
   *  so it is four fixed walls, drawn with the engine's own sides() so the order matches its stalls. */
  | { kind: 'addObstacle'; box: Stall }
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
    case 'addStall': case 'addObstacle': {
      const b = c.kind === 'addStall' ? c.stall : c.box;
      return `${b.name} added${c.kind === 'addObstacle' ? ' (fixed obstacle, not a stall)' : ''}: x ${b.x} to ${+(b.x + b.w).toFixed(3)}, y ${b.y} to ${+(b.y + b.h).toFixed(3)} (${m(b.w)} by ${m(b.h)})`;
    }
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
/** The one place a stall is made. Keys in exactly this order (x, y, w, h, name): cleanLayout writes them so, and
 *  the results script refuses any layout that cleanLayout would change. */
export function makeStall(x: number, y: number, w: number, h: number, name: string): Stall {
  return { x, y, w, h, name };
}
export function apply(base: Layout, changes: Change[]): Layout {
  const lay: Layout = structuredClone(base);
  for (const c of changes) {
    if (c.kind === 'moveWall') { const w = lay.walls[only(lay.walls, c.name)]; w.x1 += c.dx; w.x2 += c.dx; w.y1 += c.dy; w.y2 += c.dy; }
    else if (c.kind === 'removeWall') lay.walls.splice(only(lay.walls, c.name), 1);
    else if (c.kind === 'addStall') {
      if (overlaps(c.stall, solid(lay), [])) throw new Error(`Stall "${c.stall.name}" would stand on a wall or another stall`);
      lay.stalls = [...(lay.stalls ?? []), c.stall];
    }
    else lay.walls.push(...sides(c.box));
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
const stall = (x: number): Change => ({ kind: 'addStall', stall: makeStall(x, 12, 1, 2, 'the new stall') });
const GATE = 'The side lane gate stays closed in every layout, as in the venue.', BOX = "The stall is the engine's own solid stall: 1 m along the lane (x), 2 m across it (y 12 to 14).";

/** Version B of the clash, the one the robustness sets use: barrier +3 m, stall at x 28.5 to 29.5. */
export const B = { barrier: barrier(3), stallX: 28.5 };
export const SLIDES = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4];
/** Slides always run in the settings and rain sets, as well as the chosen repair, to see which one holds in every case. */
export const EXTRA_SLIDES = [2.5, 3, 3.5, 4];

/** under12: the rule's first choice. close: under 15% only, "close to the limit". none: no repair found. */
export interface Repair { slide: number | null; status: 'under12' | 'close' | 'none'; label: string; note: string }
/** When a set is run on its own, no repair is assumed: scripts/results-all.ts chooses it from temple-clash-b and passes it
 *  in, or give --repair-slide to scripts/results.ts. */
export const defaultRepair = (): Repair => ({ slide: null, status: 'none', label: 'No repair chosen', note: 'No repair chosen for this run (run results-all, or give --repair-slide).' });

function five(r: Repair): LayoutSpec[] {
  return [
    { id: 'approved', label: 'Approved plan', changes: [] },
    { id: 'barrier', label: 'Barrier moved', changes: [B.barrier] },
    { id: 'stall', label: 'Stall added', changes: [stall(B.stallX)] },
    { id: 'both', label: 'Both', changes: [B.barrier, stall(B.stallX)] },
    ...(r.slide === null ? [] : [{ id: 'repair', label: r.label, changes: [B.barrier, stall(B.stallX + r.slide)] }]),
    ...EXTRA_SLIDES.filter(s => s !== r.slide).map(s => ({ id: `slide-${s}`, label: `Both, stall slid ${s} m along`, changes: [B.barrier, stall(B.stallX + s)] })),
  ];
}
const PCT = [-20, 20], SETTINGS = ['v0', 'T', 'l', 'a', 'D', 'tau'] as const;
/** A fallen person: 0.5 m along the lane, 0.7 m across, in the middle of the 2 m gap beside the barrier (y 12 to 14) in the approved plan. */
const fallen: Change = { kind: 'addObstacle', box: { x: 23.75, y: 12.65, w: 0.5, h: 0.7, name: 'a fallen person' } };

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
        // Person A's check: in this example a 2 m slide fails and a 2.5 m slide passes.
        { id: 'both-slid-2.5', label: 'Both, stall slid 2.5 m along', changes: [barrier(2), stall(30)] },
      ],
    },
    {
      id: 'temple-clash-b', venue: 'temple', reference: 'approved', firstSeed: 2001, variants: BASE,
      notes: [GATE, BOX, 'Barrier moved +3 m in x; stall at x 28.5 to 29.5; then the stall slid further along the lane (+x) in 0.5 m steps.',
        'The repair is the smallest slide under 12% worse than the approved plan in both habits; if none, the smallest under 15% ("close to the limit"); if none, no repair found.'],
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
      notes: [GATE, BOX, 'Layouts are temple-clash-b. The engine has no type for a fallen person yet, so it is a small fixed box of four walls (not a stall): it is 0.5 m along the lane and 0.7 m across, in the middle of the 2 m gap beside the barrier in the approved plan (x 23.75 to 24.25, y 12.65 to 13.35). It stays there when the barrier moves.',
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
