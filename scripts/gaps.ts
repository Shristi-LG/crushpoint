// Narrow gaps: for every confirmed clash (and the Temple lane and fest examples), the narrowest walking gap the two
// changes create, for the clash and after its repair. Geometry only: no crowd runs.
//
// A gap is the straight-line distance between two solid things: a wall or barricade (a line), a shut gate (a line),
// or a stall (a box). Open gates, exits and the crowd area are not solid. For each changed item we measure its distance
// to the other changed item and to every other solid thing. Distance 0 means touching (a stall against a wall): that is
// no passage at all, so it is not counted as a gap. This is how Person A measured the fest clash (0.54 m) and its
// 0.5 m repair (0.86 m).
//
// Usage: node scripts/gaps.ts --scout <overnight summary> --recheck <recheck-repairs summary> [--tag t]
import { parseArgs } from 'node:util';
import { readFileSync } from 'node:fs';
import type { Layout } from '../src/sim/types.ts';
import { PARAMS } from '../src/sim/params.ts';
import { VENUES } from '../src/app/venues.ts';
import { TEN } from '../data/test-layouts.ts';
import { applyMods, type Mod } from './scout-lib.ts';
import { gitState, json, saveNew, stamp } from './results-lib.ts';

type Seg = [number, number, number, number];
type Shape = { what: string; segs: Seg[] };
export const LIMIT = 0.9, TOUCH = 1e-6;
/** Below this no body centre fits through (twice the engine's closest approach to a wall), so nobody walks there. */
export const SHUT = 2 * PARAMS.wallGap;

const dot = (ax: number, ay: number, bx: number, by: number) => ax * bx + ay * by;
function pointSeg(px: number, py: number, [x1, y1, x2, y2]: Seg) {
  const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, dot(px - x1, py - y1, dx, dy) / l2)) : 0;
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
const cross = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
function segSeg(a: Seg, b: Seg) {
  const d1 = cross(a[0], a[1], a[2], a[3], b[0], b[1]), d2 = cross(a[0], a[1], a[2], a[3], b[2], b[3]);
  const d3 = cross(b[0], b[1], b[2], b[3], a[0], a[1]), d4 = cross(b[0], b[1], b[2], b[3], a[2], a[3]);
  if (d1 * d2 < 0 && d3 * d4 < 0) return 0;
  return Math.min(pointSeg(a[0], a[1], b), pointSeg(a[2], a[3], b), pointSeg(b[0], b[1], a), pointSeg(b[2], b[3], a));
}
export const gap = (a: Shape, b: Shape) => Math.min(...a.segs.flatMap(s => b.segs.map(t => segSeg(s, t))));
const box = (x: number, y: number, w: number, h: number): Seg[] => [[x, y, x + w, y], [x, y + h, x + w, y + h], [x, y, x, y + h], [x + w, y, x + w, y + h]];

/** Every solid thing in a layout, with a name. */
function solids(L: Layout): Shape[] {
  const out: Shape[] = [];
  L.walls.forEach((w, i) => { if (!(w.kind === 'gate' && w.open)) out.push({ what: w.name ?? `wall ${i + 1} (${w.x1},${w.y1} to ${w.x2},${w.y2})`, segs: [[w.x1, w.y1, w.x2, w.y2]] }); });
  (L.stalls ?? []).forEach((s, i) => out.push({ what: s.name && s.name !== 'scout stall' ? s.name : `stall at x ${s.x}, y ${s.y}`, segs: box(s.x, s.y, s.w, s.h) }));
  return out;
}
/** The changed things in `after` (moved walls, new stalls), found by comparing with the approved plan. */
function changed(plan: Layout, after: Layout): Shape[] {
  const all = solids(after), before = new Set(solids(plan).map(s => JSON.stringify(s.segs)));
  return all.filter(s => !before.has(JSON.stringify(s.segs)));
}
export interface Gaps { between: number | null; narrowest: { m: number; between: [string, string] } | null; under: { m: number; between: [string, string] }[] }
/** Gaps created by the changes in `after`: between the changed items, and from each to every other solid thing. */
export function gapsOf(plan: Layout, after: Layout): Gaps {
  const ch = changed(plan, after), all = solids(after), list: { m: number; between: [string, string] }[] = [], seen = new Set<string>();
  for (const c of ch) for (const o of all) {
    if (o === c) continue;
    const k = [c.what, o.what].sort().join('|'); if (seen.has(k)) continue; seen.add(k);
    const m = gap(c, o); if (m > TOUCH) list.push({ m: +m.toFixed(2), between: [c.what, o.what] });
  }
  list.sort((p, q) => p.m - q.m);
  const between = ch.length === 2 ? +gap(ch[0], ch[1]).toFixed(2) : null;
  return { between, narrowest: list[0] ?? null, under: list.filter(g => g.m < LIMIT) };
}

// ---------- rebuild a change from its label, exactly as the scout wrote it
const DIR: Record<string, [number, number]> = { right: [1, 0], left: [-1, 0], down: [0, 1], up: [0, -1] };
const NUM = '(\\d+(?:\\.\\d+)?)';
export function modOf(L: Layout, label: string): Mod {
  let m = label.match(new RegExp(`^Move (.+) ${NUM} m (left|right|up|down)(?:, then ${NUM} m more (left|right|up|down))?$`));
  if (m) {
    const wall = L.walls.findIndex((w, i) => (w.name ?? `barrier ${i + 1}`) === m![1]);
    if (wall < 0) throw new Error(`no barrier "${m[1]}"`);
    const [ux, uy] = DIR[m[3]], [vx, vy] = m[5] ? DIR[m[5]] : [0, 0], d2 = m[4] ? +m[4] : 0;
    return { item: `wall:${wall}`, kind: 'move', label, point: [0, 0], wall, dx: ux * +m[2] + vx * d2, dy: uy * +m[2] + vy * d2 };
  }
  m = label.match(new RegExp(`^Stall ${NUM} x ${NUM} m at x ${NUM} to ${NUM}, y ${NUM} to ${NUM}(?: \\(against a wall\\))?(?:, then slid ${NUM} m (left|right|up|down))?$`));
  if (m) {
    const [ux, uy] = m[8] ? DIR[m[8]] : [0, 0], d = m[7] ? +m[7] : 0;
    return { item: `stall:${m[3]},${m[5]}`, kind: 'stall', label, point: [0, 0], box: { x1: +m[3] + ux * d, x2: +m[4] + ux * d, y1: +m[5] + uy * d, y2: +m[6] + uy * d } };
  }
  m = label.match(/^Open (.+)$/);
  if (m) { const wall = L.walls.findIndex((w, i) => (w.name ?? `barrier ${i + 1}`) === m![1]); if (wall >= 0) return { item: `wall:${wall}`, kind: 'open', label, point: [0, 0], wall }; }
  m = label.match(/^Lock exit (\d+) /);
  if (m) return { item: `exit:${+m[1] - 1}`, kind: 'lock', label, point: [0, 0], exit: +m[1] - 1 };
  throw new Error(`cannot rebuild "${label}"`);
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1].endsWith('gaps.ts')) {
  const { values: o } = parseArgs({ options: { scout: { type: 'string' }, recheck: { type: 'string' }, tag: { type: 'string' }, out: { type: 'string', default: 'results' } } });
  const venueOf = (name: string) => [...VENUES, ...TEN].find(v => v.name === name)!.layout;
  const rows: any[] = [];
  const w2 = (h: any) => h ? [h.avoidQueues.worsePct, h.shortestWay.worsePct].map((x: number | null) => x === null ? null : +x.toFixed(1)) : null;
  const add = (source: string, venue: string, changes: string[], repair: { label: string; status: string; worsePct?: number[] } | null, r: any) => {
    const L = venueOf(venue), mods = changes.map(c => modOf(L, c));
    const clash = gapsOf(L, applyMods(L, mods));
    let repaired: Gaps | null = null;
    if (repair && repair.status !== 'none') {
      const fixed = repair.label.replace(/ \(close to the limit\)$/, ''), k = changes.findIndex(c => fixed.startsWith(c + ','));
      if (k < 0) throw new Error(`repair "${fixed}" matches no change of ${changes.join(' + ')}`);
      const rm = mods.slice(); rm[k] = modOf(L, fixed);
      repaired = gapsOf(L, applyMods(L, rm));
    }
    rows.push({ source, venue, changes, worsePct: { together: w2(r.pair), first: w2(r.first), second: w2(r.second) }, heldOn: [r.pair.avoidQueues.heldOn, r.pair.shortestWay.heldOn], repair: repair ? { label: repair.label, status: repair.status, worsePct: repair.worsePct?.map(x => +x.toFixed(1)) ?? null } : null, clash, repaired });
  };
  const scout = JSON.parse(readFileSync(o.scout!, 'utf8')), recheck = JSON.parse(readFileSync(o.recheck!, 'utf8'));
  for (const v of scout.venues) for (const r of v.rechecks) if (r.confirmed) add('first 26 (overnight run)', v.venue, r.changes, r.repair, r);
  for (const v of recheck.venues) for (const r of v.rechecks ?? []) if (r.confirmed) add('20 confirmed in the re-check', v.venue, r.changes, r.repair ?? null, r);
  // The two examples we show: the Temple lane clash (version B, README) and the fest clash (stall first, barricade 1 m down).
  const temple = venueOf('Temple lane'), fest = venueOf('College fest exit');
  const ex = (name: string, L: Layout, clash: Mod[], fixed: Mod[], repairLabel: string) => ({ example: name, repair: repairLabel, clash: gapsOf(L, applyMods(L, clash)), repaired: gapsOf(L, applyMods(L, fixed)) });
  const shoe = temple.walls.findIndex(w => w.name === 'the shoe-stall barrier'), front = fest.walls.findIndex(w => w.name === 'the front barricade');
  const st = (x: number, y: number, w: number, h: number): Mod => ({ item: `stall:${x},${y}`, kind: 'stall', label: '', point: [0, 0], box: { x1: x, x2: x + w, y1: y, y2: y + h } });
  const mv = (wall: number, dx: number, dy: number): Mod => ({ item: `wall:${wall}`, kind: 'move', label: '', point: [0, 0], wall, dx, dy });
  const examples = [
    ex('Temple lane demo (barrier 3 m right, stall at x 28.5 to 29.5)', temple, [mv(shoe, 3, 0), st(28.5, 12, 1, 2)], [mv(shoe, 3, 0), st(31, 12, 1, 2)], 'stall slid 2.5 m along the lane'),
    ex('Fest clash (stall x 29 to 30, y 19.5 to 21.5; barricade 1 m down)', fest, [st(29, 19.5, 1, 2), mv(front, 0, 1)], [st(29, 19.5, 1, 2), mv(front, -0.5, 1)], 'barricade 0.5 m left'),
    ex('Fest clash with the repair "barricade 1 m left"', fest, [st(29, 19.5, 1, 2), mv(front, 0, 1)], [st(29, 19.5, 1, 2), mv(front, -1, 1)], 'barricade 1 m left'),
  ];
  const narrow = (g: Gaps | null) => !!g?.narrowest && g.narrowest.m < LIMIT;
  const count = (rs: any[]) => ({
    clashes: rs.length,
    twoItemsUnder09: rs.filter(r => r.clash.between !== null && r.clash.between > TOUCH && r.clash.between < LIMIT).length,
    twoItemsTouching: rs.filter(r => r.clash.between !== null && r.clash.between <= TOUCH).length,
    anyGapUnder09InClash: rs.filter(r => narrow(r.clash)).length,
    anyGapUnder09AfterRepair: rs.filter(r => narrow(r.repaired)).length,
    anyGapUnder09InClashOrRepair: rs.filter(r => narrow(r.clash) || narrow(r.repaired)).length,
    allGapsAtLeast1mBothWays: rs.filter(r => r.repaired && (r.clash.narrowest?.m ?? 99) >= 1 && (r.repaired.narrowest?.m ?? 99) >= 1).length,
    repairUnder12: rs.filter(r => r.repair?.status === 'under12').length,
    repairCloseOnly: rs.filter(r => r.repair?.status === 'close').length,
    noRepair: rs.filter(r => !r.repair || r.repair.status === 'none').length,
  });
  // Item 3 rule (Person C, 25 Dec): the best College fest exit clash has every gap at least 1 m in the clash and after its
  // repair, each change alone under 12% worse, and together over 30% worse, in both habits (20 re-check crowds); the repair
  // must be under 12%. If several qualify: the widest narrowest gap; then (our tie rule) the larger of the two habits' lower worse-%.
  const lowest = (g: Gaps | null) => g?.narrowest?.m ?? Infinity;
  const festRows = rows.filter(r => r.venue === 'College fest exit').map(r => {
    const why: string[] = [];
    if (lowest(r.clash) < 1) why.push(`a gap under 1 m in the clash (${r.clash.narrowest.m} m)`);
    if (!r.repaired) why.push('no repair'); else if (lowest(r.repaired) < 1) why.push(`a gap under 1 m after the repair (${r.repaired.narrowest.m} m)`);
    if (r.repair?.status !== 'under12') why.push('repair not under 12%');
    for (const [k, n] of [['first', 0], ['second', 1]] as const) if (!r.worsePct[k] || r.worsePct[k].some((x: number | null) => x === null || x >= 12)) why.push(`${r.changes[n]} alone is 12% or more worse`);
    if (!r.worsePct.together || r.worsePct.together.some((x: number | null) => x === null || x <= 30)) why.push('together not over 30% in both habits');
    return { changes: r.changes, narrowest: Math.min(lowest(r.clash), lowest(r.repaired)), together: r.worsePct.together, alone: [r.worsePct.first, r.worsePct.second], repair: r.repair, qualifies: why.length === 0, why };
  });
  const chosen = festRows.filter(f => f.qualifies).sort((a, b) => b.narrowest - a.narrowest || Math.min(...b.together) - Math.min(...a.together))[0] ?? null;
  const first = rows.filter(r => r.source.startsWith('first')), out = {
    what: 'Narrowest walking gaps created by the changes in each confirmed clash, for the clash and after its repair. Geometry only, no crowd runs.',
    git: gitState(), createdAt: new Date().toISOString(), from: { scout: o.scout, recheck: o.recheck },
    rules: [
      'Gap: straight-line distance between two solid things (walls, barricades and shut gates are lines; stalls are boxes). Open gates, exits and the crowd area are not solid.',
      'For each changed item (a moved barrier or a new or slid stall): its distance to the other changed item and to every other solid thing. Touching (distance 0) is no passage and is not counted.',
      `Narrow: under ${LIMIT} m, where our model is less reliable (it let 14% fewer people through a 0.9 m gap than the real crowd did). Gaps under ${SHUT.toFixed(2)} m let no body centre through in the engine, so nobody walks there; they are counted as narrow too, and listed.`,
    ],
    counts: { first26: count(first), all46: count(rows) }, festChoice: { rule: 'Every gap at least 1 m in the clash and after the repair; each change alone under 12% worse and together over 30% worse in both habits (20 re-check crowds); repair under 12%. Several: widest narrowest gap, then the stronger clash (higher of the lower habit).', chosen, candidates: festRows }, examples, clashes: rows,
  };
  const path = saveNew(o.out!, ['gaps', o.tag, stamp(new Date())].filter(Boolean).join('-'), json(out));
  console.log(JSON.stringify(out.counts, null, 1));
  for (const e of examples) console.log(e.example, '| clash', e.clash.narrowest?.m, e.clash.narrowest?.between.join(' / '), '| repaired', e.repaired.narrowest?.m, e.repaired.narrowest?.between.join(' / '));
  console.log('Fest choice:', JSON.stringify(chosen));
  console.log(`Saved ${path}`);
}
