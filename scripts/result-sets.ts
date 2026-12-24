// The venues and named layouts the results script can run. Add new ones here; nothing else needs to change.
// Each layout is the venue plus a list of changes, written as data so the saved file says exactly what was run.
import type { Layout, Wall } from '../src/sim/types.ts';
import { VENUES } from '../src/app/venues.ts';

export type Change =
  | { kind: 'moveWall'; name: string; dx: number; dy: number }
  /** A stall as a closed box of four walls, x along the lane, y across it. */
  | { kind: 'addBox'; name: string; x1: number; x2: number; y1: number; y2: number }
  | { kind: 'removeWall'; name: string };

export interface LayoutSpec { id: string; label: string; changes: Change[] }
export interface ResultSet {
  id: string;
  /** id from src/app/venues.ts */
  venue: string;
  /** The layout every other one is compared with. */
  reference: string;
  /** Anything a reader must know about this set, in plain words. */
  notes: string[];
  layouts: LayoutSpec[];
}

const m = (n: number) => `${n} m`;
export function describe(c: Change): string {
  switch (c.kind) {
    case 'moveWall': return `${c.name} moved ${[c.dx && `${c.dx > 0 ? '+' : ''}${m(c.dx)} in x`, c.dy && `${c.dy > 0 ? '+' : ''}${m(c.dy)} in y`].filter(Boolean).join(' and ')}`;
    case 'addBox': return `${c.name} added: box from x ${c.x1} to ${c.x2}, y ${c.y1} to ${c.y2} (${m(c.x2 - c.x1)} by ${m(c.y2 - c.y1)})`;
    case 'removeWall': return `${c.name} removed or opened`;
  }
}

function only(walls: Wall[], name: string): number {
  const i = walls.map((w, k) => w.name === name ? k : -1).filter(k => k >= 0);
  if (i.length !== 1) throw new Error(`Expected exactly one wall named "${name}", found ${i.length}`);
  return i[0];
}
export function apply(base: Layout, changes: Change[]): Layout {
  const lay: Layout = structuredClone(base);
  for (const c of changes) {
    if (c.kind === 'moveWall') { const w = lay.walls[only(lay.walls, c.name)]; w.x1 += c.dx; w.x2 += c.dx; w.y1 += c.dy; w.y2 += c.dy; }
    else if (c.kind === 'removeWall') lay.walls.splice(only(lay.walls, c.name), 1);
    else {
      const { x1, x2, y1, y2, name } = c;
      if (!(x2 > x1 && y2 > y1)) throw new Error(`Box "${name}" has no size`);
      lay.walls.push({ x1, y1, x2, y2: y1, name }, { x1: x2, y1, x2, y2, name }, { x1: x2, y1: y2, x2: x1, y2, name }, { x1, y1: y2, x2: x1, y2: y1, name });
    }
  }
  return lay;
}
export function venueLayout(id: string): { name: string; layout: Layout } {
  const v = VENUES.find(q => q.id === id);
  if (!v) throw new Error(`Unknown venue "${id}". Known: ${VENUES.map(q => q.id).join(', ')}`);
  return v;
}

const barrier: Change = { kind: 'moveWall', name: 'the shoe-stall barrier', dx: 2, dy: 0 };
const stall = (x1: number): Change => ({ kind: 'addBox', name: 'the new stall', x1, x2: x1 + 1, y1: 12, y2: 14 });

export const SETS: ResultSet[] = [
  {
    id: 'temple-clash', venue: 'temple', reference: 'approved',
    notes: ['The side lane gate stays closed in every layout, as in the venue.', 'The stall is a box of four walls: 1 m along the lane (x), 2 m across it (y).'],
    layouts: [
      { id: 'approved', label: 'Approved plan', changes: [] },
      { id: 'barrier', label: 'Barrier moved', changes: [barrier] },
      { id: 'stall', label: 'Stall added', changes: [stall(27.5)] },
      { id: 'both', label: 'Both', changes: [barrier, stall(27.5)] },
      { id: 'both-slid', label: 'Both, stall slid 2 m along', changes: [barrier, stall(29.5)] },
    ],
  },
];
