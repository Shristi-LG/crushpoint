// Makes the list of cases for the wrong-answer test (rules: scripts/desk-check-rules.md) and saves it to results/.
// The same seed always gives the same list. Usage: node scripts/desk-check-cases.ts [--seed 20261225] [--cases 300] [--out results]
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { rng } from '../src/sim/rng.ts';
import { Sim } from '../src/sim/sim.ts';
import { PARAMS } from '../src/sim/params.ts';
import { overlaps, solid } from '../src/sim/stalls.ts';
import { applyChanges, ChangeError, type Change } from '../src/sim/changes.ts';
import type { Layout, Rect } from '../src/sim/types.ts';
import { VENUES } from '../src/app/venues.ts';
import { gitState, json, saveNew } from './results-lib.ts';

export const SEED = 20261225, CASES = 300, TRAFFIC_SEED = 4999, MIN_PASS = 0.2, G = 0.5;
export interface Case { id: number; venue: string; before: Change[]; change: Change }

/** For every 1 x 2 m stall spot (both ways round, top-left on a 0.5 m grid): the share of the crowd that walks through it. */
export function walkwayShare(L: Layout) {
  const nx = Math.ceil(L.width / G), ny = Math.ceil(L.height / G), cells = nx * ny, out = { across: new Float32Array(cells), along: new Float32Array(cells) };
  for (const adapt of [true, false]) {
    const s = new Sim(L, PARAMS, TRAFFIC_SEED, { adapt }), seen = new Uint8Array(s.n * cells);
    while (s.exited < s.n && s.time < 600) {
      s.step();
      for (let i = 0; i < s.n; i++) if (s.alive[i]) seen[i * cells + Math.min(ny - 1, Math.max(0, Math.floor(s.y[i] / G))) * nx + Math.min(nx - 1, Math.max(0, Math.floor(s.x[i] / G)))] = 1;
    }
    for (const [way, cw, ch] of [['across', 2, 4], ['along', 4, 2]] as const) for (let j0 = 0; j0 + ch <= ny; j0++) for (let i0 = 0; i0 + cw <= nx; i0++) {
      let n = 0;
      for (let p = 0; p < s.n; p++) { const b = p * cells; let hit = 0; for (let jj = j0; jj < j0 + ch && !hit; jj++) for (let ii = i0; ii < i0 + cw; ii++) if (seen[b + jj * nx + ii]) { hit = 1; break; } n += hit; }
      out[way][j0 * nx + i0] = Math.max(out[way][j0 * nx + i0], n / Math.max(1, s.n));
    }
  }
  return { nx, ...out };
}
const E = 1e-6, hits = (a: Rect, b: Rect) => a.x < b.x + b.w - E && b.x < a.x + a.w - E && a.y < b.y + b.h - E && b.y < a.y + a.h - E;
/** Stall spots in walkways that stand on nothing in the approved plan (touching is allowed). */
export function stallSpots(L: Layout, share: ReturnType<typeof walkwayShare>) {
  const out: Rect[] = [];
  for (const [way, w, h] of [['across', 1, 2], ['along', 2, 1]] as const) for (let y = 0; y + h <= L.height; y += G) for (let x = 0; x + w <= L.width; x += G) {
    if (share[way][Math.round(y / G) * share.nx + Math.round(x / G)] < MIN_PASS) continue;
    const r = { x, y, w, h };
    if (overlaps(r, solid(L), L.stalls ?? []) || L.exits.some(e => hits(r, e)) || L.spawns.some(s => hits(r, s))) continue;
    out.push(r);
  }
  return out;
}

export function makeCases(seed: number, count: number, venues: { id: string; layout: Layout; spots: Rect[] }[]): Case[] {
  const r = rng(seed), pick = <T>(a: T[]): T => a[Math.floor(r() * a.length)], cases: Case[] = [];
  for (let id = 0; id < count; id++) {
    const v = pick(venues), L = v.layout, want = 1 + Math.floor(r() * 3), changes: Change[] = [], used = new Set<string>();
    const barricades = L.walls.filter(w => w.kind === 'barricade' && w.name).map(w => w.name!), gates = L.walls.filter(w => w.kind === 'gate' && w.name && !w.open).map(w => w.name!);
    for (let tries = 0; changes.length < want && tries < 1000; tries++) {
      const free = (a: string[]) => a.filter(n => !used.has(n)), kinds = [...(free(barricades).length ? ['move', 'remove'] : []), ...(free(gates).length ? ['openGate'] : []), 'addStall'];
      const kind = pick(kinds), cid = `c${id}-${changes.length}`;
      let c: Change, item: string;
      if (kind === 'move') {
        item = pick(free(barricades)); const d = pick([1, 2, 3]), [dx, dy, way] = pick([[d, 0, 'right'], [-d, 0, 'left'], [0, d, 'down'], [0, -d, 'up']] as [number, number, string][]);
        c = { id: cid, kind: 'move', itemId: item, dx, dy, label: `${item} moved ${d} m ${way}` };
      } else if (kind === 'remove') { item = pick(free(barricades)); c = { id: cid, kind: 'remove', itemId: item, label: `${item} removed` }; }
      else if (kind === 'openGate') { item = pick(free(gates)); c = { id: cid, kind: 'openGate', itemId: item, label: `${item} opened` }; }
      else {
        const s = pick(v.spots); item = `new stall ${changes.filter(q => q.kind === 'addStall').length + 1}`;
        c = { id: cid, kind: 'addStall', stall: { x: s.x, y: s.y, w: s.w, h: s.h, name: item }, label: `${item} added (${s.w} x ${s.h} m at x ${s.x}, y ${s.y})` };
      }
      try { applyChanges(L, [...changes, c]); } catch (e) { if (e instanceof ChangeError) continue; throw e; }
      changes.push(c); used.add(item);
    }
    if (changes.length < want) throw new Error(`Could not make case ${id}`);
    cases.push({ id, venue: v.id, before: changes.slice(0, -1), change: changes[changes.length - 1] });
  }
  return cases;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values: o } = parseArgs({ options: { seed: { type: 'string', default: String(SEED) }, cases: { type: 'string', default: String(CASES) }, out: { type: 'string', default: 'results' } } });
  const venues = VENUES.map(v => { const share = walkwayShare(v.layout), spots = stallSpots(v.layout, share); console.log(`${v.name}: ${spots.length} stall spots in walkways`); return { id: v.id, name: v.name, layout: v.layout, spots }; });
  const cases = makeCases(+o.seed, +o.cases, venues);
  const path = saveNew(o.out!, `desk-check-cases-${o.seed}`, json({
    what: 'Cases for the wrong-answer test. Made before any case was run. Rules: scripts/desk-check-rules.md', seed: +o.seed, git: gitState(),
    venues: venues.map(v => ({ id: v.id, name: v.name, stallSpots: v.spots.length })),
    count: cases.length, byVenue: Object.fromEntries(venues.map(v => [v.id, cases.filter(c => c.venue === v.id).length])),
    byEarlierChanges: [0, 1, 2].map(k => cases.filter(c => c.before.length === k).length), cases,
  }));
  console.log(`Saved ${path}`);
}
