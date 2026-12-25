// Where the names go on the printed map. No DOM here, so it can be tested.
import type { Layout, Stall, Wall } from '../sim/types.ts';

export interface Box { x: number; y: number; w: number; h: number }
/** One name to place: what it says, and the thing on the map it belongs to. */
export interface Named { text: string; at: Box }
/** x, y: the middle of the text. line: drawn from the text to its thing when they are too far apart to be read together. */
export interface Label extends Box { text: string; cx: number; cy: number; line?: [number, number, number, number] }

/** The name as it stands in the owners table. */
export const plainName = (i: { name?: string }) => (i.name ?? '').replace(/^the /, '');
/** Text size on the map, in metres: names, and the round numbers of the spots to watch. */
export const nameSize = (l: Layout) => Math.max(l.width, l.height) / 34 * 0.9;
export const spotRadius = (l: Layout) => Math.max(l.width, l.height) / 34 * 0.95 + 0.075;
export const wallBox = (w: Wall): Box => ({ x: Math.min(w.x1, w.x2), y: Math.min(w.y1, w.y2), w: Math.abs(w.x1 - w.x2), h: Math.abs(w.y1 - w.y2) });
const stallBox = (s: Stall): Box => ({ x: s.x, y: s.y, w: s.w, h: s.h });
export const grow = (b: Box, m: number): Box => ({ x: b.x - m, y: b.y - m, w: b.w + 2 * m, h: b.h + 2 * m });
export const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const gap = (a: Box, b: Box) => Math.hypot(Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w), Math.max(0, a.y - b.y - b.h, b.y - a.y - a.h));
/** Does the line from p to q pass through the box? */
function crosses(b: Box, x1: number, y1: number, x2: number, y2: number): boolean {
  let lo = 0, hi = 1;
  for (const [p, d, a, z] of [[x1, x2 - x1, b.x, b.x + b.w], [y1, y2 - y1, b.y, b.y + b.h]]) {
    if (Math.abs(d) < 1e-9) { if (p < a || p > z) return false; continue; }
    const t = (a - p) / d, u = (z - p) / d; lo = Math.max(lo, Math.min(t, u)); hi = Math.min(hi, Math.max(t, u));
  }
  return lo <= hi;
}

/** Every gate, barrier and stall that has a name. */
export const namedItems = (l: Layout): Named[] => [
  ...l.walls.filter(w => w.name && w.kind).map(w => ({ text: w.kind === 'gate' ? `${plainName(w)}: ${w.open ? 'open' : 'shut'}` : plainName(w), at: wallBox(w) })),
  ...(l.stalls ?? []).filter(s => s.name).map(s => ({ text: plainName(s), at: stallBox(s) })),
];
/** What a name must not cover: the numbered spots, stalls, barriers, gates and the word "Exit". */
export function keepClear(l: Layout, spots: { x: number; y: number }[]): Box[] {
  const r = spotRadius(l), e = nameSize(l);
  return [...spots.map(s => ({ x: s.x - r, y: s.y - r, w: 2 * r, h: 2 * r })), ...(l.stalls ?? []).map(s => grow(stallBox(s), 0.1)), ...l.walls.filter(w => w.kind).map(w => grow(wallBox(w), 0.3)),
    ...l.exits.map(x => { const [w, h] = x.h > x.w ? [e * 1.4, e * 2.4] : [e * 2.4, e * 1.4]; return { x: x.x + x.w / 2 - w / 2, y: x.y + x.h / 2 - h / 2, w, h }; })];
}

/** About how wide a name is in Barlow Condensed, on the wide side so there is room to spare. */
const textWidth = (t: string, size: number) => [...t].reduce((n, c) => n + (/[A-Z0-9mwMW@%]/.test(c) ? 0.58 : 0.4), 0) * size;

/** Puts each name in the nearest place that covers nothing it must keep clear of, on the map and off the walls if it can. */
export function placeLabels(l: Layout, spots: { x: number; y: number }[], items: Named[] = namedItems(l)): Label[] {
  const size = nameSize(l), h = size * 1.25, clear = keepClear(l, spots), walls = l.walls.filter(w => !w.kind), out: Label[] = [], STEP = 0.25, PAD = 0.15;
  for (const it of items) {
    const w = textWidth(it.text, size), hard = [...clear, ...out], mx = it.at.x + it.at.w / 2, my = it.at.y + it.at.h / 2;
    let best: Label | null = null, least = Infinity;
    for (let y = 0; y <= l.height - h; y += STEP) for (let x = 0; x <= l.width - w; x += STEP) {
      const b = { x, y, w, h }, d = gap(b, it.at), cx = x + w / 2, cy = y + h / 2;
      let cost = d * 2 + Math.hypot(cx - mx, cy - my) * 0.5;
      if (cost >= least) continue;
      for (const k of hard) { const o = overlap(grow(b, PAD), k); if (o) cost += 1000 + o; }
      if (cost >= least) continue;
      for (const k of walls) if (crosses(b, k.x1, k.y1, k.x2, k.y2)) cost += 4;
      // A name closer to another thing than to its own would be read as the other thing's name.
      for (const o of items) if (o !== it && gap(b, o.at) <= d + 0.5) cost += 6;
      // Two names stacked tightly read as one label.
      for (const o of out) if (gap(b, o) < size) cost += 6;
      const far: Label['line'] = d > 1 ? [Math.max(x, Math.min(x + w, mx)), Math.max(y, Math.min(y + h, my)), Math.max(it.at.x, Math.min(it.at.x + it.at.w, cx)), Math.max(it.at.y, Math.min(it.at.y + it.at.h, cy))] : undefined;
      if (far) for (const k of hard) if (!overlap(k, grow(it.at, 0.01)) && crosses(k, ...far)) cost += 20;
      if (cost < least) { least = cost; best = { x, y, w, h, text: it.text, cx, cy, ...(far ? { line: far } : {}) }; }
    }
    if (best) out.push(best); // only a name wider than the whole map has no place
  }
  return out;
}
