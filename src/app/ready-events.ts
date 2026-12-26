// Ready-made events: a venue with every owner filled in and Plan 1 already approved, so a demo or a video
// starts at the change desk with no setup. Person A's stadium/fest gate event can be added to READY the same way.
import type { Layout } from '../sim/types.ts';
import { VENUES } from './venues.ts';
import { approve, measurable, type Approved } from './approval.ts';
import { blankForm, toChange, type Form } from './desk-text.ts';
import type { Change } from '../sim/changes.ts';

/** One change to try. form is what its button types into the change desk: never an answer, which only the real test can give. */
export interface Step { text: string; form: Partial<Form> }
export interface Ready { id: string; name: string; venue: string; owners: Record<string, string>; story: string; steps: Step[] }
/** Shown wherever an example is open, so nobody mistakes it for a real place or real people. */
export const EXAMPLE = 'Example: made-up venue, owners and measurements';
export const READY: Ready[] = [
  { id: 'ready-temple', name: 'Example: Temple lane (approved)', venue: 'temple',
    owners: { 'the side lane gate': 'Gate team lead', 'the shoe-stall barrier': 'Traffic police', 'the queue barrier': 'Queue marshal' },
    story: 'Temple lane is approved as Plan 1. On the day, two people each ask for one small change. Test them in this order.',
    steps: [
      { text: 'Add a 1 × 2 m flower stall at 28.5 across, 12 down (owner: Meena).', form: { kind: 'addStall', name: 'flower stall', w: 1, h: 2, x: 28.5, y: 12, owner: 'Meena' } },
      { text: 'Move the shoe-stall barrier 3 m right (owner: Traffic police).', form: { kind: 'move', item: 'the shoe-stall barrier', dist: 3, dir: 'right', owner: 'Traffic police' } },
    ] },
  { id: 'ready-fest', name: 'Example: College fest exit (approved)', venue: 'fest',
    owners: { 'Gate B': 'Gate volunteer', 'the front barricade': 'Stage crew lead' },
    story: 'College fest exit is approved as Plan 1. On the day, two people each ask for one small change. Test them in this order.',
    steps: [
      { text: 'Add a 1 × 2 m tea stall at 30 across, 12 down (owner: Tea vendor).', form: { kind: 'addStall', name: 'tea stall', w: 1, h: 2, x: 30, y: 12, owner: 'Tea vendor' } },
      { text: 'Add a 1 × 2 m snack stall at 30 across, 16 down (owner: Snack vendor).', form: { kind: 'addStall', name: 'snack stall', w: 1, h: 2, x: 30, y: 16, owner: 'Snack vendor' } },
    ] },
  { id: 'ready-stage', name: 'Example: Open-air stage (approved)', venue: 'stage',
    owners: { 'the east gate': 'Gate team lead', 'the ticket barrier': 'Ticket team', 'the centre divider': 'Stage crew lead' },
    story: 'Open-air stage is approved as Plan 1. On the day, two teams each ask for one small change. Test them in this order.',
    steps: [
      { text: 'Add a 1 × 2 m water stall at 19.5 across, 28 down (owner: Water team).', form: { kind: 'addStall', name: 'water stall', w: 1, h: 2, x: 19.5, y: 28, owner: 'Water team' } },
      { text: 'Add a 2 × 1 m T-shirt table at 17 across, 26.5 down (owner: Merchandise team).', form: { kind: 'addStall', name: 'T-shirt table', w: 2, h: 1, x: 17, y: 26.5, owner: 'Merchandise team' } },
    ] },
  { id: 'ready-market', name: 'Example: Market street (approved)', venue: 'market',
    owners: { 'side lane': 'Gate team lead', 'police barricade': 'Traffic police' },
    story: 'Market street is approved as Plan 1. In the evening, two sellers each ask for one small change. Test them in this order.',
    steps: [
      { text: 'Add a 1 × 2 m fruit cart at 54 across, 8.5 down (owner: Fruit seller).', form: { kind: 'addStall', name: 'fruit cart', w: 1, h: 2, x: 54, y: 8.5, owner: 'Fruit seller' } },
      { text: 'Add a 1 × 2 m juice stall at 53 across, 18 down (owner: Juice seller).', form: { kind: 'addStall', name: 'juice stall', w: 1, h: 2, x: 53, y: 18, owner: 'Juice seller' } },
    ] },
];

/** The event's layout with its owners, approved as Plan 1 now. Measurements match the drawing, as for a venue measured on site. */
export function openReady(r: Ready, now = new Date()): Approved {
  const l: Layout = structuredClone(VENUES.find(v => v.id === r.venue)!.layout);
  for (const i of [...l.walls, ...(l.stalls ?? [])]) if (i.name && r.owners[i.name]) i.owner = r.owners[i.name];
  const ms = measurable(l).slice(0, 2).map(m => ({ ...m, real: m.drawn }));
  return { ...approve(l, ms, now), ready: r.id };
}

/** What a change does to the site. Its id, label and owner do not matter here. */
const effect = (c: Change) => JSON.stringify(c.kind === 'move' ? [c.itemId, c.dx, c.dy] : c.kind === 'addStall' ? [c.stall.name, c.stall.x, c.stall.y, c.stall.w, c.stall.h] : c);
/** The first step not accepted yet, or steps.length when all are. Undoing a change brings its step back. */
export function stepAt(r: Ready, a: Approved): number {
  const done = new Set(a.changes.map(c => effect(c.change))), i = r.steps.findIndex(s => !done.has(effect(toChange({ ...blankForm(), ...s.form }, a.plan1, ''))));
  return i < 0 ? r.steps.length : i;
}
