// Realistic small changes that people make on the day, each with its owner. Input for findClashes.
import type { Layout, Stall } from './types.ts';
import { applyChanges, named, ChangeError, type Change } from './changes.ts';
import { Field } from './field.ts';
import { PARAMS } from './params.ts';
import { describe } from './plan.ts';
import { box, inTheWay, overFence, WAYS } from './repair.ts';
import { traps } from './test-change.ts';

/** At most this many places for a new stall, the busiest first. */
export const MOST_STALLS = 40;
const NEAR = 2.5, BUSY = 0.2;

/** How much of the crowd walks close to a point on its way out, from 0 to 1. Follows the routes on the map, to every exit
 *  in turn, because people may leave a queue for another exit. No simulation. */
export function routes(l: Layout): (x: number, y: number) => number {
  const starts = l.spawns.flatMap(s => Array.from({ length: 36 }, (_, i) => [s.x + s.w * (i % 6 + 0.5) / 6, s.y + s.h * (Math.floor(i / 6) + 0.5) / 6, s.count / 36])), people = l.spawns.reduce((t, s) => t + s.count, 0) || 1;
  const W = Math.ceil(l.width), H = Math.ceil(l.height), busy = l.exits.map(e => {
    const f = new Field({ ...l, exits: [e] }, 0.2, PARAMS.wallGap), seen = new Float32Array(W * H), d = new Float64Array(2);
    for (const [sx, sy, n] of starts) {
      let x = sx, y = sy; const mine = new Set<number>();
      for (let k = 0; k < 4000 && f.sample(x, y, d); k++) {
        if (x >= e.x && x <= e.x + e.w && y >= e.y && y <= e.y + e.h) break;
        mine.add(Math.min(H - 1, Math.max(0, Math.floor(y))) * W + Math.min(W - 1, Math.max(0, Math.floor(x)))); x += d[0] * 0.2; y += d[1] * 0.2;
      }
      for (const c of mine) seen[c] += n / people;
    }
    return seen;
  });
  return (x, y) => { let top = 0; for (const b of busy) for (let j = Math.max(0, Math.floor(y - NEAR)); j <= Math.min(H - 1, y + NEAR); j++) for (let i = Math.max(0, Math.floor(x - NEAR)); i <= Math.min(W - 1, x + NEAR); i++) if (Math.hypot(i + 0.5 - x, j + 0.5 - y) <= NEAR) top = Math.max(top, b[j * W + i]); return top; };
}
/** Stalls set up against a fixed wall where people walk: 1 m along it and 2 m out, or 2 m along it and 1 m out. */
function stallSpots(l: Layout): Stall[] {
  const busy = routes(l), out = new Map<string, { s: Stall; pass: number }>();
  for (const w of l.walls) {
    const flat = w.y1 === w.y2; if (w.kind || (!flat && w.x1 !== w.x2)) continue;
    const a = flat ? Math.min(w.x1, w.x2) : Math.min(w.y1, w.y2), b = flat ? Math.max(w.x1, w.x2) : Math.max(w.y1, w.y2), at = flat ? w.y1 : w.x1;
    for (const [along, deep] of [[1, 2], [2, 1]]) for (let q = a; q + along <= b; q += along) for (const from of [at, at - deep]) {
      const s = flat ? { x: q, y: from, w: along, h: deep } : { x: from, y: q, w: deep, h: along }, pass = busy(s.x + s.w / 2, s.y + s.h / 2);
      if (pass >= BUSY) out.set([s.x, s.y, s.w, s.h].join(), { s, pass });
    }
  }
  return [...out.values()].sort((p, q) => q.pass - p.pass).map(o => o.s);
}
export function changeList(plan1: Layout): Change[] {
  const out: Change[] = [], can = (c: Change) => { try { return !traps(applyChanges(plan1, [c]).layout); } catch (e) { if (e instanceof ChangeError) return false; throw e; } };
  for (const i of named(plan1)) {
    if (!i.name) continue;
    const base = { itemId: i.name, ...(i.owner ? { owner: i.owner } : {}) };
    if ('kind' in i && i.kind === 'gate') {
      const c: Change = i.open ? { ...base, id: `lock ${i.name}`, kind: 'lockGate', label: `Lock ${i.name}` } : { ...base, id: `open ${i.name}`, kind: 'openGate', label: `Open ${i.name}` };
      if (can(c)) out.push(c);
    } else for (const s of [1, 2, 3]) for (const [ux, uy, way] of WAYS) {
      const c = { ...base, id: `move ${i.name} ${s} ${way}`, kind: 'move' as const, dx: ux * s, dy: uy * s, label: `Move ${i.name} ${s} m ${way}` };
      if (!overFence(plan1, i.name, c.dx, c.dy) && can(c) && inTheWay(applyChanges(plan1, [c]).layout, i.name) <= inTheWay(plan1, i.name)) out.push(c);
    }
  }
  let n = 0;
  for (const s of stallSpots(plan1)) {
    if (n >= MOST_STALLS) break;
    const name = `new stall ${n + 1}`, where = describe(plan1, s.x + s.w / 2, s.y + s.h / 2), at = where === 'See the map' ? `at ${s.x} m across, ${s.y} m down` : where[0].toLowerCase() + where.slice(1);
    const c: Change = { id: name, kind: 'addStall', stall: { ...s, name }, owner: 'stall vendor', label: `New ${s.w} m by ${s.h} m stall ${at}` };
    if (can(c) && !inTheWay(applyChanges(plan1, [c]).layout, name)) { out.push(c); n++; }
  }
  // Two stalls can be "about 5 m above the gate": add where on the map, so no two changes read the same.
  const count = new Map<string, number>(); for (const c of out) count.set(c.label, (count.get(c.label) ?? 0) + 1);
  return out.map(c => c.kind === 'addStall' && count.get(c.label)! > 1 ? { ...c, label: `${c.label} (${c.stall.x} m across, ${c.stall.y} m down)` } : c);
}
/** The middle of whatever a change touches, once it is made. */
export function middle(plan1: Layout, c: Change): [number, number] {
  if (c.kind === 'rain') return [0, 0];
  const b = c.kind === 'fallenPerson' || c.kind === 'collapse' ? c.at : c.kind === 'addStall' ? c.stall : box(named(applyChanges(plan1, [c]).layout).find(i => i.name === c.itemId) ?? named(plan1).find(i => i.name === c.itemId)!);
  return [b.x + b.w / 2, b.y + b.h / 2];
}
