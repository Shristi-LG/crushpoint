import type { Event, Layout, Rect, Stall, Wall } from './types.ts';
export const MAX_PEOPLE = 2000, MAX_SIZE = 120, MAX_PER_MINUTE = 1000;
const EVENTS: Event[] = ['fallen', 'collapse', 'sitting'];
const num = (v: unknown, lo: number, hi: number, d: number) => typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d;
const list = (v: unknown, n: number): any[] => Array.isArray(v) ? v.slice(0, n).filter(q => q && typeof q === 'object') : [];
const text = <K extends string>(o: any, k: K): { [P in K]?: string } => (typeof o[k] === 'string' ? { [k]: o[k].slice(0, 40) } : {}) as { [P in K]?: string };

/** Turns untrusted data (shared link, imported file) into a layout that is safe to simulate, or null. */
export function cleanLayout(raw: any): Layout | null {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.walls) || !Array.isArray(raw.exits) || !Array.isArray(raw.spawns)) return null;
  const width = num(raw.width, 10, MAX_SIZE, 40), height = num(raw.height, 10, MAX_SIZE, 30);
  const rect = (r: any, least = 1): Rect => { const x = num(r.x, 0, width - least, 0), y = num(r.y, 0, height - least, 0); return { x, y, w: num(r.w, least, width - x, least), h: num(r.h, least, height - y, least) }; };
  const walls = list(raw.walls, 300).map((w): Wall => ({
    x1: num(w.x1, 0, width, 0), y1: num(w.y1, 0, height, 0), x2: num(w.x2, 0, width, 0), y2: num(w.y2, 0, height, 0),
    ...(w.kind === 'barricade' || w.kind === 'gate' ? { kind: w.kind as 'barricade' | 'gate' } : {}), ...text(w, 'name'), ...(w.kind === 'gate' && w.open === true ? { open: true } : {}), ...(w.kind === 'gate' && w.perMinute > 0 ? { perMinute: num(w.perMinute, 1, MAX_PER_MINUTE, 1) } : {}), ...text(w, 'owner'),
  }));
  const stalls = list(raw.stalls, 100).map((s): Stall => ({ ...rect(s, 0.5), ...text(s, 'name'), ...text(s, 'owner'), ...(EVENTS.includes(s.event) ? { event: s.event as Event } : {}) }));
  let room = MAX_PEOPLE;
  const spawns = list(raw.spawns, 30).map(s => { const count = Math.min(room, Math.round(num(s.count, 0, MAX_PEOPLE, 0))); room -= count; return { ...rect(s), count }; });
  return { width, height, walls, exits: list(raw.exits, 30).map(r => rect(r)), spawns, ...(stalls.length ? { stalls } : {}) };
}
/** Changes the venue size without moving anything drawn. It stops at the smallest size that still holds everything. */
export function resize(l: Layout, width: number, height: number): Layout {
  const boxes = [...l.exits, ...l.spawns, ...(l.stalls ?? [])], fit = (want: number, now: number, ends: number[]) => Math.max(10, Math.min(MAX_SIZE, Math.max(Math.min(now, Math.ceil(Math.max(0, ...ends))), want)));
  return { ...l, width: fit(width, l.width, [...l.walls.flatMap(w => [w.x1, w.x2]), ...boxes.map(b => b.x + b.w)]), height: fit(height, l.height, [...l.walls.flatMap(w => [w.y1, w.y2]), ...boxes.map(b => b.y + b.h)]) };
}
/** What stops this layout from giving a meaningful answer, in plain words. */
export function problems(requested: number, placed: number, stranded: number, exits: number): string[] {
  const out: string[] = [];
  if (!exits) out.push('Add an exit so people have somewhere to go.');
  if (!requested) out.push('Add a crowd.');
  if (placed < requested) out.push(`Only ${placed} of ${requested} people fit in the crowd area. Make it bigger.`);
  if (exits && stranded) out.push(`${stranded} people have no way to reach an exit.`);
  return out;
}
