import type { Layout, Stall, Wall } from '../sim/types.ts';
import { cleanLayout } from '../sim/check.ts';
import { applyChanges, planProblems, type Change } from '../sim/changes.ts';

/** One real measurement taken on site, used to check the map is drawn at the right size. */
export interface Measure { item: string; drawn: number; real: number }
/** Plan 1 is frozen when approved. Every change accepted at the change desk is added to `changes`,
 *  so the plan in use is Plan 1 + changes (the same shape the desk functions take). */
export interface Approved { at: string; measures: Measure[]; plan1: Layout; changes: Accepted[] }
/** repairs: the id of the change this one repairs. A change and its repair are undone together. */
export interface Accepted { change: Change; at: string; repairs?: string }

export const KEY = 'crushpoint-approved';
/** How far a measurement may differ from the drawing before we say the map is the wrong size. Our own cut-off. */
export const SCALE_TOLERANCE = 0.1;

/** Everything that needs a name and an owner: barricades, gates and stalls. */
export const ownedItems = (l: Layout): (Wall | Stall)[] => [...l.walls.filter(w => w.kind === 'barricade' || w.kind === 'gate'), ...(l.stalls ?? [])];
/** What stops approval. Person A's planProblems (names, duplicates, owners) is the one rule for the whole team. */
export const approvalProblems = (l: Layout): string[] => planProblems(l);
/** Owner names that a link, file or QR code would carry, so we can warn before sharing. */
export const ownersIn = (l: Layout): string[] => [...new Set(ownedItems(l).map(i => i.owner).filter((o): o is string => !!o))];

/** Things that can be measured on site: walls, barricades and gates 2 m or longer, and the long side of each stall.
 *  (Not the map's own width and depth: that is the drawing area, not something on the ground.) */
export function measurable(l: Layout): { item: string; drawn: number }[] {
  const out: { item: string; drawn: number }[] = [], r = (v: number) => Math.round(v * 10) / 10;
  l.walls.forEach((w, i) => { const d = Math.hypot(w.x2 - w.x1, w.y2 - w.y1); if (d >= 2) out.push({ item: w.name ?? `${w.kind === 'barricade' ? 'Barricade' : w.kind === 'gate' ? 'Gate' : 'Wall'} ${i + 1}`, drawn: r(d) }); });
  (l.stalls ?? []).forEach((s, i) => out.push({ item: `${s.name ?? `Stall ${i + 1}`}, long side`, drawn: r(Math.max(s.w, s.h)) }));
  return out;
}

/** Checks the real measurements against the drawing. Needs two different items. */
export function scaleCheck(ms: Measure[]): { ok: boolean; message: string } {
  const good = ms.filter(m => m.drawn > 0 && m.real > 0 && Number.isFinite(m.real));
  if (new Set(good.map(m => m.item)).size < 2) return { ok: false, message: 'Measure two different things on site before approving.' };
  const off = good.map(m => ({ m, r: m.real / m.drawn })).filter(x => Math.abs(x.r - 1) > SCALE_TOLERANCE);
  if (!off.length) return { ok: true, message: 'The map matches your measurements.' };
  const { m } = off.sort((a, b) => Math.abs(b.r - 1) - Math.abs(a.r - 1))[0];
  return { ok: false, message: `The map may be drawn at the wrong size: ${m.item} is drawn ${m.drawn} m but measured ${m.real} m. Fix the drawing, then approve.` };
}

export function approve(l: Layout, ms: Measure[], now = new Date()): Approved {
  return { at: now.toISOString(), measures: ms, plan1: structuredClone(l), changes: [] };
}
/** Plan 1 is version 1; each accepted change adds one. */
export const version = (a: Approved) => a.changes.length + 1;
/** The site as it stands now: Plan 1 with every accepted change. */
export const current = (a: Approved): Layout => applyChanges(a.plan1, a.changes.map(c => c.change)).layout;
/** Called by the change desk when a change is accepted. */
export const accept = (a: Approved, change: Change, now = new Date(), repairs?: string): Approved => ({ ...a, changes: [...a.changes, { change, at: now.toISOString(), ...(repairs ? { repairs } : {}) }] });
/** Takes back the last accepted change, and the change it repaired if it was a repair. */
export function undoLast(a: Approved): Approved {
  const last = a.changes[a.changes.length - 1];
  if (!last) return a;
  return { ...a, changes: a.changes.slice(0, -1).filter(c => !last.repairs || c.change.id !== last.repairs) };
}

/** Reads a saved approval, rejecting anything damaged or that no longer applies. */
export function parse(raw: unknown): Approved | null {
  const a = raw as Approved;
  if (!a || typeof a !== 'object' || typeof a.at !== 'string' || !Array.isArray(a.measures) || !Array.isArray(a.changes)) return null;
  const plan1 = cleanLayout(a.plan1);
  if (!plan1) return null;
  const out: Approved = { at: a.at, plan1, measures: a.measures.filter(m => m && typeof m.item === 'string').map(m => ({ item: m.item, drawn: Number(m.drawn), real: Number(m.real) })), changes: a.changes.filter(c => c && c.change && typeof c.change.kind === 'string').map(c => ({ change: c.change, at: String(c.at), ...(typeof c.repairs === 'string' ? { repairs: c.repairs } : {}) })) };
  try { current(out); } catch { return null; }
  return out;
}
export function load(): Approved | null { try { return parse(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return null; } }
export function store(a: Approved | null) { try { if (a) localStorage.setItem(KEY, JSON.stringify(a)); else localStorage.removeItem(KEY); } catch { /* storage off: the app still works */ } }
