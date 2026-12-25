// Ready-made events: a venue with every owner filled in and Plan 1 already approved, so a demo or a video
// starts at the change desk with no setup. Person A's stadium/fest gate event can be added to READY the same way.
import type { Layout } from '../sim/types.ts';
import { VENUES } from './venues.ts';
import { approve, measurable, type Approved } from './approval.ts';

export interface Ready { id: string; name: string; venue: string; owners: Record<string, string>; story: string }
export const READY: Ready[] = [
  { id: 'ready-temple', name: 'Temple lane event (approved, ready to use)', venue: 'temple',
    owners: { 'the side lane gate': 'Gate team lead', 'the shoe-stall barrier': 'Shoe-stall volunteer', 'the queue barrier': 'Queue marshal' },
    story: 'Temple lane, Plan 1 approved with owners. Try the change desk: add a 1 × 2 m stall at 28.5 across, 12 down, then move the shoe-stall barrier.' },
];

/** The event's layout with its owners, approved as Plan 1 now. Measurements match the drawing, as for a venue measured on site. */
export function openReady(r: Ready, now = new Date()): Approved {
  const l: Layout = structuredClone(VENUES.find(v => v.id === r.venue)!.layout);
  for (const i of [...l.walls, ...(l.stalls ?? [])]) if (i.name && r.owners[i.name]) i.owner = r.owners[i.name];
  const ms = measurable(l).slice(0, 2).map(m => ({ ...m, real: m.drawn }));
  return { ...approve(l, ms, now), ready: r.id };
}
