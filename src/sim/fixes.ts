import type { Layout, Stall, Wall } from './types.ts';
import { goesThrough, overlaps } from './stalls.ts';
export interface Fix { label: string; effort: number; layout: Layout }
const STEPS = [1, 2, 3], WAYS: [number, number, string][] = [[1, 0, 'right'], [-1, 0, 'left'], [0, 1, 'down'], [0, -1, 'up']];

/** Every single change an organiser could realistically make on the day. */
export function candidates(lay: Layout): Fix[] {
  const out: Fix[] = [], swap = (i: number, w: Wall | null): Layout => ({ ...lay, walls: w ? lay.walls.map((q, k) => k === i ? w : q) : lay.walls.filter((_, k) => k !== i) });
  lay.walls.forEach((w, i) => {
    const name = w.name ?? `barricade ${i + 1}`;
    if (w.kind === 'gate' && !w.open) out.push({ label: `Open ${name}`, effort: 1, layout: swap(i, null) });
    if (w.kind !== 'barricade') return;
    out.push({ label: `Remove ${name}`, effort: 2, layout: swap(i, null) });
    for (const s of STEPS) for (const [ux, uy, way] of WAYS) {
      const dx = ux * s, dy = uy * s;
      const m = { ...w, x1: w.x1 + dx, x2: w.x2 + dx, y1: w.y1 + dy, y2: w.y2 + dy };
      if ([m.x1, m.x2].some(v => v < 0 || v > lay.width) || [m.y1, m.y2].some(v => v < 0 || v > lay.height)) continue;
      if (goesThrough(m, lay.walls.filter((_, k) => k !== i), lay.stalls)) continue;
      out.push({ label: `Move ${name} ${s} m ${way}`, effort: 1 + s * 0.25, layout: swap(i, m) });
    }
  });
  const stalls = lay.stalls ?? [], put = (i: number, s: Stall | null): Layout => ({ ...lay, stalls: s ? stalls.map((q, k) => k === i ? s : q) : stalls.filter((_, k) => k !== i) });
  stalls.forEach((s, i) => {
    if (s.event) return; // nobody can tidy away a fallen person, a collapse or a sitting crowd
    const name = s.name ?? `stall ${i + 1}`;
    out.push({ label: `Remove ${name}`, effort: 2, layout: put(i, null) });
    for (const d of STEPS) for (const [ux, uy, way] of WAYS) {
      const m = { ...s, x: s.x + ux * d, y: s.y + uy * d };
      if (m.x < 0 || m.y < 0 || m.x + m.w > lay.width || m.y + m.h > lay.height || overlaps(m, lay.walls, stalls.filter((_, k) => k !== i))) continue;
      out.push({ label: `Move ${name} ${d} m ${way}`, effort: 1 + d * 0.25, layout: put(i, m) });
    }
  });
  return out;
}
