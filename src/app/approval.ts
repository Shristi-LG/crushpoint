import type { Layout, Stall, Wall } from '../sim/types.ts';
import { cleanLayout } from '../sim/check.ts';
import { applyChanges, planProblems, type Change } from '../sim/changes.ts';

/** One real measurement taken on site, used to check the map is drawn at the right size. */
export interface Measure { item: string; drawn: number; real: number }
/** Plan 1 is frozen when approved. Every change accepted at the change desk is added to `changes`,
 *  so the plan in use is Plan 1 + changes (the same shape the desk functions take). */
export interface Approved { at: string; measures: Measure[]; plan1: Layout; changes: Accepted[]; /** set when opened from a ready-made event */ ready?: string }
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
  // Unnamed walls are described by where they are, in the same "across / down" metres as the change desk, so they can be found on the map.
  const where = (w: Wall, i: number) => {
    const kind = w.kind === 'barricade' ? 'Barricade' : w.kind === 'gate' ? 'Gate' : 'Wall', a = (u: number, v: number) => `${r(Math.min(u, v))}–${r(Math.max(u, v))}`;
    if (w.y1 === w.y2) return `${kind} at ${r(w.y1)} m down (${a(w.x1, w.x2)} m across)`;
    if (w.x1 === w.x2) return `${kind} at ${r(w.x1)} m across (${a(w.y1, w.y2)} m down)`;
    return `${kind} ${i + 1}`;
  };
  l.walls.forEach((w, i) => { const d = Math.hypot(w.x2 - w.x1, w.y2 - w.y1); if (d >= 2) out.push({ item: w.name ?? where(w, i), drawn: r(d) }); });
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
/** The plan number after the first n accepted changes. Plan 1 is the approved plan. Each change adds one; a repair belongs to the change it repairs, so it adds none. */
export const planAfter = (a: Approved, n: number) => 1 + a.changes.slice(0, n).filter((c, i, all) => !c.repairs || !all.slice(0, i).some(p => p.change.id === c.repairs)).length;
export const version = (a: Approved) => planAfter(a, a.changes.length);
/** Tells two plans apart even when they have the same number, as after Undo and a different change. */
export const planKey = (a: Approved) => [a.at, ...a.changes.map(c => c.change.id + '@' + c.at)].join('|');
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
  if (typeof (a as Approved).ready === 'string') out.ready = (a as Approved).ready!.slice(0, 40);
  try { current(out); } catch { return null; }
  return out;
}
export function load(): Approved | null { try { return parse(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return null; } }
export function store(a: Approved | null) { try { if (a) localStorage.setItem(KEY, JSON.stringify(a)); else localStorage.removeItem(KEY); } catch { /* storage off: the app still works */ } }

/** What the page starts with. A shared link always opens as not approved; a plan already approved in this browser is set aside, never deleted. */
export const startWith = (shared: Layout | null, saved: Approved | null): { approved: Approved | null; aside: Approved | null } =>
  shared ? { approved: null, aside: saved } : { approved: saved, aside: null };
/** The question to ask before anything that would delete an approved plan. */
export function lossWarning(a: Approved, action: string): string {
  const n = version(a) - 1;
  return `${action} deletes your approved plan (Plan ${version(a)})${n ? ` and its ${n} accepted change${n > 1 ? 's' : ''}` : ''} from this browser. To keep it, press Cancel and save a day file first. Continue?`;
}

/** The day file: Plan 1, every accepted change with its time, and the measurements, so the day can carry on
 *  on another computer if this browser is cleared. `summary` is for people reading the file, not for the app. */
export interface DayFile extends Approved { app: 'crushpoint'; kind: 'day'; format: 1; savedAt: string; plan: number; summary: string[] }
const clock = (iso: string) => new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export function dayFile(a: Approved, now = new Date()): DayFile {
  const summary = [`Plan 1 approved ${clock(a.at)}`, ...a.changes.map((c, i) => `Plan ${planAfter(a, i + 1)}, ${clock(c.at)}: ${c.change.label}${c.repairs ? ' (repair)' : ''}`)];
  return { app: 'crushpoint', kind: 'day', format: 1, savedAt: now.toISOString(), plan: version(a), summary, ...structuredClone(a) };
}
/** Reads a day file back, with the same checks as the browser copy. */
export function readDayFile(raw: unknown): Approved | null {
  const d = raw as Partial<DayFile>;
  return d && typeof d === 'object' && d.app === 'crushpoint' && d.kind === 'day' ? parse(d) : null;
}
const two = (n: number) => String(n).padStart(2, '0');
export const dayFileName = (a: Approved, now = new Date()) =>
  `crushpoint-day-plan${version(a)}-${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}.json`;

/** When the day file was last saved, so the screen can say if the newest plan is not in a file yet. */
export interface Saved { plan: number; at: string; approvedAt: string; /** planKey of the plan in the file. Missing if saved before a change and its repair counted as one. */ holds?: string }
export const SAVED_KEY = 'crushpoint-day-saved';
export function loadSaved(): Saved | null { try { const s = JSON.parse(localStorage.getItem(SAVED_KEY) ?? 'null'); return s && typeof s.plan === 'number' && typeof s.at === 'string' ? s : null; } catch { return null; } }
export function storeSaved(s: Saved | null) { try { if (s) localStorage.setItem(SAVED_KEY, JSON.stringify(s)); else localStorage.removeItem(SAVED_KEY); } catch { /* storage off */ } }
/** Words for the screen. Saved belongs to this approval only if it was approved at the same moment. */
export function savedLine(a: Approved, s: Saved | null): { text: string; behind: boolean } {
  if (!s || s.approvedAt !== a.at) return { text: 'No day file saved yet. Save one, so the day is not lost if this browser is cleared.', behind: true };
  const t = new Date(s.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  // Before `holds`, the number counted repairs too, so turn it into the number used now.
  const has = s.holds ? s.plan : planAfter(a, s.plan - 1);
  if (s.holds ? s.holds === planKey(a) : s.plan === a.changes.length + 1) return { text: `Day file saved at ${t}, with Plan ${version(a)}.`, behind: false };
  return has === version(a) ? { text: `The plan has changed since the last day file (${t}). Plan ${version(a)} as it is now is not in a file yet.`, behind: true }
    : { text: `The last day file (${t}) has Plan ${has}. Plan ${version(a)} is not in a file yet.`, behind: true };
}
