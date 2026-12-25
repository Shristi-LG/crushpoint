// Ready-made events: a venue with every owner filled in and Plan 1 already approved, so a demo or a video
// starts at the change desk with no setup. Person A's stadium/fest gate event can be added to READY the same way.
import type { Layout } from '../sim/types.ts';
import { VENUES } from './venues.ts';
import { approve, measurable, type Approved } from './approval.ts';

export interface Ready { id: string; name: string; venue: string; owners: Record<string, string>; story: string }
/** Owners in the examples are invented. The screen says so, so nobody mistakes them for real people. */
export const READY: Ready[] = [
  { id: 'ready-temple', name: 'Example: Temple lane (approved)', venue: 'temple',
    owners: { 'the side lane gate': 'Gate team lead', 'the shoe-stall barrier': 'Shoe-stall volunteer', 'the queue barrier': 'Queue marshal' },
    story: 'Example: Temple lane, Plan 1 approved, with made-up owners. Try the change desk: add a 1 × 2 m flower stall at 28.5 across, 12 down, then move the shoe-stall barrier 3 m.' },
  { id: 'ready-fest', name: 'Example: College fest exit (approved)', venue: 'fest',
    owners: { 'Gate B': 'Gate volunteer', 'the front barricade': 'Stage crew lead' },
    story: 'Example: College fest exit, Plan 1 approved, with made-up owners. Try the change desk: add a 1 × 2 m tea stall at 30 across, 12 down (owner: Tea vendor), then a 1 × 2 m snack stall at 30 across, 16 down (owner: Snack vendor).' },
];

/** The event's layout with its owners, approved as Plan 1 now. Measurements match the drawing, as for a venue measured on site. */
export function openReady(r: Ready, now = new Date()): Approved {
  const l: Layout = structuredClone(VENUES.find(v => v.id === r.venue)!.layout);
  for (const i of [...l.walls, ...(l.stalls ?? [])]) if (i.name && r.owners[i.name]) i.owner = r.owners[i.name];
  const ms = measurable(l).slice(0, 2).map(m => ({ ...m, real: m.drawn }));
  return { ...approve(l, ms, now), ready: r.id };
}
