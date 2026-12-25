// Change desk: turning the form into a Change, and a TestResult into plain words. No DOM here, so it can be tested.
import { MAX_PER_MINUTE } from '../sim/check.ts';
import { ChangeError, TINY, type Change, type Habit, type HabitResult, type TestResult, type Verdict } from '../sim/changes.ts';
import type { Layout } from '../sim/types.ts';

export type Kind = Change['kind'];
/** In the order the control room is most likely to need them. */
export const KINDS: [Kind, string][] = [
  ['move', 'Something was moved'], ['addStall', 'A stall was added'], ['remove', 'Something was removed'],
  ['lockGate', 'A gate was locked shut'], ['openGate', 'A gate was opened'],
  ['gateSpeed', 'A gate is letting people through slowly'],
  ['fallenPerson', 'Someone has fallen'], ['collapse', 'Something collapsed'], ['sittingCrowd', 'People are sitting or waiting'], ['rain', 'It is raining'],
];
/** Things that happen, not choices: the control room records them rather than approving them. */
export const EVENTS: Kind[] = ['fallenPerson', 'collapse', 'sittingCrowd', 'rain'];
export const DIRS = ['left', 'right', 'up', 'down'] as const;
export type Dir = typeof DIRS[number];

export interface Form {
  kind: Kind; item: string; dist: number; dir: Dir;
  name: string; x: number; y: number; w: number; h: number; owner: string;
  /** gateSpeed: how many people the gate lets through in a minute */
  perMinute: number;
}
export const blankForm = (): Form => ({ kind: 'move', item: '', dist: 2, dir: 'right', name: '', x: NaN, y: NaN, w: 1, h: 2, owner: '', perMinute: NaN });
/** The editor's own snap: every position lands on a half metre, so the same click gives the same stall every time. */
export const snapHalf = (v: number) => Math.round(v * 2) / 2;
/** Where a stall goes when the map is clicked at (x, y): centred on the click, snapped, and kept on the map. */
export function placeAt(f: Form, x: number, y: number, l: { width: number; height: number }): Pick<Form, 'x' | 'y'> {
  const w = Number.isFinite(f.w) && f.w > 0 ? f.w : 1, h = Number.isFinite(f.h) && f.h > 0 ? f.h : 1;
  const fit = (v: number, size: number, max: number) => Math.max(0, Math.min(snapHalf(max - size), snapHalf(v - size / 2)));
  return { x: fit(x, w, l.width), y: fit(y, h, l.height) };
}

/** The items a change of this kind can be made to, by name. */
export function itemsFor(kind: Kind, l: Layout): string[] {
  const gates = l.walls.filter(w => w.kind === 'gate'), names = (a: { name?: string }[]) => a.map(i => i.name).filter((n): n is string => !!n);
  if (kind === 'openGate') return names(gates.filter(g => !g.open));
  if (kind === 'lockGate' || kind === 'gateSpeed') return names(gates.filter(g => g.open));
  // Something that happened (a fall, a collapse, people sitting) can be cleared away, but nobody moves it.
  if (kind === 'move') return names([...l.walls.filter(w => w.kind === 'barricade'), ...(l.stalls ?? []).filter(s => !s.event)]);
  if (kind === 'remove') return names([...l.walls.filter(w => w.kind === 'barricade'), ...(l.stalls ?? [])]);
  return [];
}
const ok = (v: number) => Number.isFinite(v);
const m = (v: number) => `${+v.toFixed(1)} m`;

/** The form as a Change for the desk. Throws ChangeError with words for the screen when something is missing. */
export function toChange(f: Form, l: Layout, id = `c${Date.now()}`): Change {
  const owner = f.owner.trim() ? { owner: f.owner.trim().slice(0, 40) } : {};
  const need = (cond: boolean, msg: string) => { if (!cond) throw new ChangeError(msg); };
  switch (f.kind) {
    case 'move': {
      need(!!f.item, 'Choose what was moved.'); need(ok(f.dist) && f.dist > 0, 'Say how far it was moved, in metres.');
      const s = f.dir === 'left' || f.dir === 'up' ? -f.dist : f.dist, side = f.dir === 'left' || f.dir === 'right';
      return { id, kind: 'move', itemId: f.item, dx: side ? s : 0, dy: side ? 0 : s, label: `${f.item} moved ${m(f.dist)} ${f.dir}`, ...owner };
    }
    case 'remove': need(!!f.item, 'Choose what was removed.'); return { id, kind: 'remove', itemId: f.item, label: `${f.item} removed`, ...owner };
    case 'openGate': need(!!f.item, 'Choose the gate.'); return { id, kind: 'openGate', itemId: f.item, label: `${f.item} opened`, ...owner };
    case 'lockGate': need(!!f.item, 'Choose the gate.'); return { id, kind: 'lockGate', itemId: f.item, label: `${f.item} locked shut`, ...owner };
    case 'addStall': {
      const name = f.name.trim().slice(0, 40);
      need(!!name, 'Give the stall a name, so people can find it.');
      need([f.x, f.y, f.w, f.h].every(ok), 'Give where the stall is and its size, in metres.');
      return { id, kind: 'addStall', stall: { x: f.x, y: f.y, w: f.w, h: f.h, name, ...owner }, label: `${name} added (${m(f.w)} by ${m(f.h)})`, ...owner };
    }
    case 'fallenPerson': need(ok(f.x) && ok(f.y), 'Say where, in metres from the top-left corner.');
      return { id, kind: 'fallenPerson', at: { x: f.x, y: f.y, w: 1, h: 1 }, label: `Someone fallen ${m(f.x)} across, ${m(f.y)} down` };
    case 'collapse': need([f.x, f.y, f.w, f.h].every(ok), 'Say where it is and how big, in metres.');
      return { id, kind: 'collapse', at: { x: f.x, y: f.y, w: f.w, h: f.h }, label: `Collapse ${m(f.w)} by ${m(f.h)}, ${m(f.x)} across, ${m(f.y)} down` };
    case 'sittingCrowd': need([f.x, f.y, f.w, f.h].every(ok), 'Say where they are sitting and how big the area is, in metres.');
      return { id, kind: 'sittingCrowd', at: { x: f.x, y: f.y, w: f.w, h: f.h }, label: `People sitting ${m(f.w)} by ${m(f.h)}, ${m(f.x)} across, ${m(f.y)} down` };
    case 'gateSpeed': need(!!f.item, 'Choose the gate.'); need(ok(f.perMinute) && f.perMinute > 0 && f.perMinute <= MAX_PER_MINUTE, 'Say how many people it lets through in a minute.');
      return { id, kind: 'gateSpeed', itemId: f.item, perMinute: f.perMinute, label: `${f.item} slowed to ${f.perMinute} people a minute`, ...owner };
    case 'rain': return { id, kind: 'rain', label: 'Rain' };
  }
}

export const VERDICT: Record<Verdict, string> = { noProblem: 'No problem found', borderline: 'Borderline', clash: 'Clash' };
export const HABIT: Record<Habit, string> = { avoidQueues: 'people avoid queues', shortestWay: 'everyone takes the shortest way' };

/** Better, worse or about the same as Plan 1. A change smaller than TINY person-minutes either way is "little change". */
function compared(h: HabitResult): string {
  const d = h.score - h.plan1Score, p = h.worsePct ?? 0;
  if (d <= -TINY && Math.round(-p) > 0) return `${Math.round(-p)}% better than Plan 1`;
  if (d < TINY || Math.round(p) === 0) return 'little change from Plan 1';
  return `${Math.round(p)}% worse than Plan 1`;
}
/** One line comparing this habit with Plan 1. Never says "safe". */
export function habitLine(h: HabitResult): string {
  const s = Math.round(h.score), p = Math.round(h.plan1Score), stuck = h.stuck > h.plan1Stuck ? ' Some people do not get out.' : '';
  if (h.worsePct === null) return `When ${HABIT[h.habit]}: ${s} person-minutes packed tight. Plan 1 had none, so there is no percentage.${stuck}`;
  return `When ${HABIT[h.habit]}: ${compared(h)} (${s} person-minutes packed tight, Plan 1 ${p}).${stuck}`;
}
/** The headline number: the worse habit decides. */
export function headline(r: TestResult): string {
  const w = r.worst;
  if (w.stuck > w.plan1Stuck) return 'Some people do not get out';
  if (w.worsePct === null) return `${Math.round(w.score)} person-minutes packed tight, where Plan 1 had none`;
  return compared(w).replace(/^./, c => c.toUpperCase());
}
export const heldLine = (r: TestResult) => `${r.heldOn.crowds} of ${r.heldOn.of} crowds on their own give the same answer.`;
/** Who to talk to: "Meena (front barricade)". Items with no owner are still listed. */
export const talkTo = (r: TestResult) => r.itemsInvolved.map(i => i.owner ? `${i.owner} (${i.itemId.replace(/^the /, '')})` : i.itemId.replace(/^the /, ''));
