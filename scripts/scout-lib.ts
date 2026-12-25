// Geometry and rules for scripts/scout.ts, kept apart so tests can check them.
import type { Layout, Rect } from '../src/sim/types.ts';
import { makeStall } from './result-sets.ts';
import { overlaps, solid } from '../src/sim/stalls.ts';

export interface Box { x1: number; x2: number; y1: number; y2: number }
/** One realistic single change to one item. Two changes form a pair only if their items differ. */
export interface Mod {
  item: string; label: string; kind: 'stall' | 'move' | 'open' | 'lock';
  /** Where the item is (after the change), for measuring how far apart two items are. */
  point: [number, number];
  wall?: number; dx?: number; dy?: number; exit?: number; box?: Box;
}
type Seg = { x1: number; y1: number; x2: number; y2: number };

const EPS = 1e-9;
const orient = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => {
  const v = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  return Math.abs(v) < EPS ? 0 : Math.sign(v);
};
/** True if two segments cross, or lie on top of each other for some length. Touching at one point is allowed. */
export function segsClash(a: Seg, b: Seg): boolean {
  const o1 = orient(a.x1, a.y1, a.x2, a.y2, b.x1, b.y1), o2 = orient(a.x1, a.y1, a.x2, a.y2, b.x2, b.y2);
  const o3 = orient(b.x1, b.y1, b.x2, b.y2, a.x1, a.y1), o4 = orient(b.x1, b.y1, b.x2, b.y2, a.x2, a.y2);
  if (o1 * o2 < 0 && o3 * o4 < 0) return true;
  if (o1 === 0 && o2 === 0) {
    // collinear: overlap of positive length along the longer axis
    const useX = Math.abs(a.x2 - a.x1) + Math.abs(b.x2 - b.x1) >= Math.abs(a.y2 - a.y1) + Math.abs(b.y2 - b.y1);
    const [p1, p2] = useX ? [Math.min(a.x1, a.x2), Math.max(a.x1, a.x2)] : [Math.min(a.y1, a.y2), Math.max(a.y1, a.y2)];
    const [q1, q2] = useX ? [Math.min(b.x1, b.x2), Math.max(b.x1, b.x2)] : [Math.min(b.y1, b.y2), Math.max(b.y1, b.y2)];
    return Math.min(p2, q2) - Math.max(p1, q1) > EPS;
  }
  return false;
}
const inBox = (b: Box, x: number, y: number) => x > b.x1 && x < b.x2 && y > b.y1 && y < b.y2;
/** True if a segment touches or enters a box (the box grown by `pad`). */
export function segHitsBox(s: Seg, b0: Box, pad = 0): boolean {
  const b = { x1: b0.x1 - pad, x2: b0.x2 + pad, y1: b0.y1 - pad, y2: b0.y2 + pad };
  if (inBox(b, s.x1, s.y1) || inBox(b, s.x2, s.y2)) return true;
  const edges: Seg[] = [{ x1: b.x1, y1: b.y1, x2: b.x2, y2: b.y1 }, { x1: b.x1, y1: b.y2, x2: b.x2, y2: b.y2 }, { x1: b.x1, y1: b.y1, x2: b.x1, y2: b.y2 }, { x1: b.x2, y1: b.y1, x2: b.x2, y2: b.y2 }];
  return edges.some(e => segsClash(s, e));
}
export const rectBox = (r: Rect): Box => ({ x1: r.x, x2: r.x + r.w, y1: r.y, y2: r.y + r.h });
/** Same tolerance as the engine's overlaps(): touching, or off by a rounding error, is not overlapping. */
export const TOUCH = 1e-6;
export const boxesOverlap = (a: Box, b: Box, pad = 0) => a.x1 < b.x2 + pad - TOUCH && b.x1 < a.x2 + pad - TOUCH && a.y1 < b.y2 + pad - TOUCH && b.y1 < a.y2 + pad - TOUCH;
const shrink = (b: Box): Box => ({ x1: b.x1 + TOUCH, x2: b.x2 - TOUCH, y1: b.y1 + TOUCH, y2: b.y2 - TOUCH });
const segInBounds = (s: Seg, L: Layout) => [s.x1, s.x2].every(v => v >= 0 && v <= L.width) && [s.y1, s.y2].every(v => v >= 0 && v <= L.height);

/** Why a moved barrier is not allowed, or null. */
export function moveProblem(L: Layout, i: number, dx: number, dy: number): string | null {
  const w = L.walls[i], s = { x1: w.x1 + dx, y1: w.y1 + dy, x2: w.x2 + dx, y2: w.y2 + dy };
  if (!segInBounds(s, L)) return 'outside the map';
  if (L.walls.some((q, k) => k !== i && segsClash(s, q))) return 'overlaps a wall';
  if ((L.stalls ?? []).some(st => overlaps(st, [s], []))) return 'overlaps a stall';
  if (L.exits.some(e => segHitsBox(s, shrink(rectBox(e))))) return 'overlaps an exit';
  if (L.spawns.some(p => segHitsBox(s, shrink(rectBox(p))))) return 'overlaps the crowd area';
  return null;
}
const asStall = (b: Box) => makeStall(b.x1, b.y1, +(b.x2 - b.x1).toFixed(3), +(b.y2 - b.y1).toFixed(3), 'scout stall');
/** Why a stall box is not allowed, or null. Uses the engine's own rule: it may touch a wall but not stand on one.
 *  It must not overlap an exit or the crowd area either. */
export function boxProblem(L: Layout, b: Box): string | null {
  if (b.x1 < 0 || b.y1 < 0 || b.x2 > L.width || b.y2 > L.height) return 'outside the map';
  if (overlaps(asStall(b), solid(L), L.stalls ?? [])) return 'overlaps a wall or stall';
  if (L.exits.some(e => boxesOverlap(b, rectBox(e)))) return 'overlaps an exit';
  if (L.spawns.some(p => boxesOverlap(b, rectBox(p)))) return 'overlaps the crowd area';
  return null;
}
const movedSeg = (L: Layout, m: Mod): Seg => { const w = L.walls[m.wall!]; return { x1: w.x1 + m.dx!, y1: w.y1 + m.dy!, x2: w.x2 + m.dx!, y2: w.y2 + m.dy! }; };
/** Two changes can be tested together only if they are different items and do not overlap each other. */
export function pairOk(L: Layout, a: Mod, b: Mod): boolean {
  if (a.item === b.item) return false;
  if (a.kind === 'stall' && b.kind === 'stall') return !overlaps(asStall(a.box!), [], [asStall(b.box!)]);
  for (const [s, m] of [[a, b], [b, a]] as [Mod, Mod][]) {
    if (s.kind === 'stall' && m.kind === 'move' && overlaps(asStall(s.box!), [movedSeg(L, m)], [])) return false;
  }
  if (a.kind === 'move' && b.kind === 'move' && segsClash(movedSeg(L, a), movedSeg(L, b))) return false;
  return true;
}
export function applyMods(L: Layout, mods: Mod[]): Layout {
  const out: Layout = structuredClone(L), dropExit = new Set<number>();
  for (const m of mods) {
    if (m.kind === 'move') { const w = out.walls[m.wall!]; w.x1 += m.dx!; w.x2 += m.dx!; w.y1 += m.dy!; w.y2 += m.dy!; }
    else if (m.kind === 'open') out.walls[m.wall!].open = true; // the engine's own "gate standing open"
    else if (m.kind === 'lock') dropExit.add(m.exit!);
  }
  out.exits = out.exits.filter((_, k) => !dropExit.has(k));
  // Stalls go into the engine's stalls list, in the order the changes are given (pairs are always given in one order).
  const stalls = mods.filter(m => m.kind === 'stall').map(m => asStall(m.box!));
  if (stalls.length) out.stalls = [...(out.stalls ?? []), ...stalls];
  return out;
}

/** The scout's rules, fixed before the run. */
export const RULES = {
  singleUnderPct: 12, clashOverPct: 30, clashMinPersonMinutes: 30, confirmAloneUnderPct: 15,
  minPassShare: 0.2,
  /** A stall moved as a repair must stay where at least this share of the crowd walks (so it is not pushed outside). */
  repairMinPassShare: 0.01,
};
export interface Stats { mean: number[]; ref: number[]; left: number }
const worse = (m: number, r: number) => r > 0 ? (m - r) / r * 100 : (m > 0 ? Infinity : 0);
/** Fine alone: less than `line` % worse than the approved plan in every habit, and nobody left inside. */
export const fineAlone = (s: Stats, line: number) => s.left === 0 && s.mean.every((m, h) => worse(m, s.ref[h]) < line);
/** A clash: more than 30% AND at least 30 person-minutes worse in every habit. */
export const isClash = (s: Stats) => s.mean.every((m, h) => worse(m, s.ref[h]) > RULES.clashOverPct && m - s.ref[h] >= RULES.clashMinPersonMinutes);
export const worsePcts = (s: Stats) => s.mean.map((m, h) => worse(m, s.ref[h]));

// ---------- stall spots
export interface Spot { box: Box; pass: number; atWall: boolean; fine: boolean }
/** Whether a stall stands right against a wall or stall (touching it), as real stalls often do. */
export function touchesWall(L: Layout, b: Box): boolean {
  const g = 0.05, grown = { x1: b.x1 - g, x2: b.x2 + g, y1: b.y1 - g, y2: b.y2 + g };
  return !overlaps(asStall(b), solid(L), L.stalls ?? []) && overlaps(asStall(grown), solid(L), L.stalls ?? []);
}
/** Picks the stall spots to pair up, after every spot has been tested alone:
 *  only spots that were fine alone; half against a wall and half in the open (one group fills in if the other runs
 *  short); busiest first, ties by position; at least `spacing` metres apart (centre to centre). */
export function pickSpots(spots: Spot[], k: number, spacing: number): Spot[] {
  const order = (a: Spot, b: Spot) => b.pass - a.pass || a.box.x1 - b.box.x1 || a.box.y1 - b.box.y1;
  const fine = spots.filter(s => s.fine).sort(order), picked: Spot[] = [];
  const c = (s: Spot) => [(s.box.x1 + s.box.x2) / 2, (s.box.y1 + s.box.y2) / 2];
  const far = (s: Spot) => picked.every(q => { const [ax, ay] = c(s), [bx, by] = c(q); return Math.hypot(ax - bx, ay - by) >= spacing - TOUCH; });
  const take = (pool: Spot[], upTo: number) => { for (const s of pool) { if (picked.length >= upTo) break; if (!picked.includes(s) && far(s)) picked.push(s); } };
  const wall = fine.filter(s => s.atWall), open = fine.filter(s => !s.atWall);
  take(wall, Math.ceil(k / 2)); take(open, k); take(wall, k);
  return picked;
}

