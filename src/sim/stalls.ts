import type { Layout, Stall, Wall } from './types.ts';
/** The four sides of a stall, always bottom, top, left, right (bottom is the larger y, as drawn).
 *  Keep this order: adding forces in another order changes rounding, and with it the score, by up to about 2%. */
export function sides(s: Stall): Wall[] {
  const x2 = s.x + s.w, y2 = s.y + s.h, name = s.name ? { name: s.name } : {};
  return [{ x1: s.x, y1: y2, x2, y2, ...name }, { x1: s.x, y1: s.y, x2, y2: s.y, ...name }, { x1: s.x, y1: s.y, x2: s.x, y2, ...name }, { x1: x2, y1: s.y, x2, y2, ...name }];
}
/** Everything people cannot walk through: the walls and shut gates, then the sides of every stall. */
export function solid(l: Layout): Wall[] {
  const walls = l.walls.some(w => w.open) ? l.walls.filter(w => !w.open) : l.walls;
  return l.stalls?.length ? [...walls, ...l.stalls.flatMap(sides)] : walls;
}
export const inStall = (l: Layout, x: number, y: number) => !!l.stalls?.some(s => x > s.x && x < s.x + s.w && y > s.y && y < s.y + s.h);

/** Whether the step or line a-b passes through a wall. Touching is fine. */
export function crosses(w: Wall, ax: number, ay: number, bx: number, by: number): boolean {
  const wx = w.x2 - w.x1, wy = w.y2 - w.y1;
  const p = wx * (ay - w.y1) - wy * (ax - w.x1), q = wx * (by - w.y1) - wy * (bx - w.x1);
  if (p * q >= 0) return false;
  const dx = bx - ax, dy = by - ay;
  return (dx * (w.y1 - ay) - dy * (w.x1 - ax)) * (dx * (w.y2 - ay) - dy * (w.x2 - ax)) < 0;
}
/** Whether a barricade would go through another wall, gate, barricade or stall. Touching is fine. */
export const goesThrough = (b: Wall, walls: Wall[], stalls: Stall[] = []) => walls.some(w => crosses(w, b.x1, b.y1, b.x2, b.y2)) || stalls.some(s => overlaps(s, [b], []));

/** Whether a stall would stand on a wall, barricade, gate or other stall. Touching is fine. */
export function overlaps(s: Stall, walls: Wall[], stalls: Stall[]): boolean {
  const e = 1e-6, x1 = s.x + e, x2 = s.x + s.w - e, y1 = s.y + e, y2 = s.y + s.h - e;
  if (stalls.some(q => q.x < x2 && q.x + q.w > x1 && q.y < y2 && q.y + q.h > y1)) return true;
  return walls.some(w => { // clip the wall to the box; anything left is inside it
    let a = 0, b = 1;
    for (const [from, d, lo, hi] of [[w.x1, w.x2 - w.x1, x1, x2], [w.y1, w.y2 - w.y1, y1, y2]]) {
      if (!d) { if (from < lo || from > hi) return false; continue; }
      const p = (lo - from) / d, q = (hi - from) / d; a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q));
    }
    return a <= b;
  });
}
