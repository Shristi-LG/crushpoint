import type { Layout, Wall } from './types.ts';
export interface Fix { label: string; effort: number; layout: Layout }
const STEPS = [1, 2, 3];

/** Every single change an organiser could realistically make on the day. */
export function candidates(lay: Layout): Fix[] {
  const out: Fix[] = [], swap = (i: number, w: Wall | null): Layout => ({ ...lay, walls: w ? lay.walls.map((q, k) => k === i ? w : q) : lay.walls.filter((_, k) => k !== i) });
  lay.walls.forEach((w, i) => {
    const name = w.name ?? `barricade ${i + 1}`;
    if (w.kind === 'gate') out.push({ label: `Open ${name}`, effort: 1, layout: swap(i, null) });
    if (w.kind !== 'barricade') return;
    out.push({ label: `Remove ${name}`, effort: 2, layout: swap(i, null) });
    for (const s of STEPS) for (const [dx, dy, way] of [[s, 0, 'right'], [-s, 0, 'left'], [0, s, 'down'], [0, -s, 'up']] as [number, number, string][]) {
      const m = { ...w, x1: w.x1 + dx, x2: w.x2 + dx, y1: w.y1 + dy, y2: w.y2 + dy };
      if ([m.x1, m.x2].some(v => v < 0 || v > lay.width) || [m.y1, m.y2].some(v => v < 0 || v > lay.height)) continue;
      out.push({ label: `Move ${name} ${s} m ${way}`, effort: 1 + s * 0.25, layout: swap(i, m) });
    }
  });
  return out;
}
