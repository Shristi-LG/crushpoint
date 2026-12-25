// Scouts for more clashes on every example venue and test layout, one venue at a time, saving after each.
// CANDIDATES ONLY: Person A's findClashes is the real tool. This stays in scripts/ and is not used by the app.
//
//  1. Where people really pass: run the approved plan once per habit and count people through each 0.5 m square.
//  2. Single changes: 1 x 2 m stalls (both ways round, as engine stalls) where at least 20% of the crowd passes, each
//     barrier moved 1, 2 or 3 m four ways, each shut gate opened, each exit locked (only if there is another).
//     Changes that stand on a wall, a stall, an exit or the crowd area are skipped (touching is fine, as in the engine).
//  3. Each change alone on 3 crowds, both habits. Kept only if less than 12% worse in both habits and nobody is left.
//  4. Pairs of kept changes to two different items, 3 crowds, both habits. A candidate is more than 30% AND at least
//     30 person-minutes worse in both habits. Pairs that leave people inside are listed apart as "blocked".
//  5. The best 5 candidates, re-tested on 20 new crowds with each change alone. Confirmed if the pair is still a clash
//     (rule 4), nobody is left inside, and each change alone is less than 15% worse in both habits.
//  6. For each confirmed clash, the smallest repair: slide a stall in the pair, or move a moved barrier further,
//     0.5 to 4 m in four directions. Screened on 3 crowds, then checked on the same 20 crowds. Chosen as in
//     findRepair: the smallest under 12% worse in both habits; else under 15% ("close to the limit"); else none.
//
// Usage: node scripts/scout.ts [--estimate] [--only "Temple lane"] [--stalls 10] [--tag after-engine-fixes] [--note "..."] [--workers N]
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { assess, type Risk } from '../src/sim/risk.ts';
import { Sim } from '../src/sim/sim.ts';
import { PARAMS } from '../src/sim/params.ts';
import type { Layout } from '../src/sim/types.ts';
import { VENUES } from '../src/app/venues.ts';
import { TEN } from '../data/test-layouts.ts';
import { RULES, applyMods, boxProblem, moveProblem, pairOk, fineAlone, isClash, worsePcts, pickSpots, touchesWall, type Box, type Mod, type Stats } from './scout-lib.ts';
import { gitState, heldOn, json, saveNew, stamp, summary } from './results-lib.ts';
import { BORDERLINE, MARGIN } from './results-all-lib.ts';

const G = 0.5; // traffic grid, m
type Job = { k: string; layout: Layout; seed: number; adapt: boolean; traffic?: boolean };
type Reply = { k: string; ms: number; risk?: Risk; stranded?: number; across?: Float32Array; along?: Float32Array; placed?: number };

if (!isMainThread) {
  parentPort!.on('message', (j: Job) => {
    const t = performance.now();
    if (j.traffic) {
      // Which 0.5 m squares each person walked through; then, for every 1 x 2 m spot (both ways round), the share of
      // the crowd that walked through any part of it.
      const s = new Sim(j.layout, PARAMS, j.seed, { adapt: j.adapt }), nx = Math.ceil(j.layout.width / G), ny = Math.ceil(j.layout.height / G), cells = nx * ny;
      const seen = new Uint8Array(s.n * cells);
      while (s.exited < s.n && s.time < 600) {
        s.step();
        for (let i = 0; i < s.n; i++) if (s.alive[i]) seen[i * cells + Math.min(ny - 1, Math.max(0, Math.floor(s.y[i] / G))) * nx + Math.min(nx - 1, Math.max(0, Math.floor(s.x[i] / G)))] = 1;
      }
      const share = (cw: number, ch: number) => {
        const out = new Float32Array(cells);
        for (let j0 = 0; j0 + ch <= ny; j0++) for (let i0 = 0; i0 + cw <= nx; i0++) {
          let n = 0;
          for (let p = 0; p < s.n; p++) { const b = p * cells; let hit = 0; for (let jj = j0; jj < j0 + ch && !hit; jj++) for (let ii = i0; ii < i0 + cw; ii++) if (seen[b + jj * nx + ii]) { hit = 1; break; } n += hit; }
          out[j0 * nx + i0] = n / Math.max(1, s.n);
        }
        return out;
      };
      parentPort!.postMessage({ k: j.k, ms: performance.now() - t, across: share(1 / G, 2 / G), along: share(2 / G, 1 / G), placed: s.n });
      return;
    }
    // People with no way out at all: report at once instead of simulating ten minutes of a stuck crowd.
    const stranded = new Sim(j.layout, PARAMS, j.seed, { adapt: j.adapt }).stranded;
    if (stranded) { parentPort!.postMessage({ k: j.k, ms: performance.now() - t, stranded }); return; }
    parentPort!.postMessage({ k: j.k, ms: performance.now() - t, risk: assess(j.layout, PARAMS, j.seed, j.adapt) });
  });
} else {
  const { values: o } = parseArgs({ options: {
    estimate: { type: 'boolean', default: false }, stalls: { type: 'string', default: '10' }, spacing: { type: 'string', default: '1' }, tag: { type: 'string' }, note: { type: 'string' },
    workers: { type: 'string' }, only: { type: 'string' }, out: { type: 'string', default: 'results' }, resume: { type: 'string' }, first: { type: 'string' }, recheck: { type: 'string' }, repairs: { type: 'boolean', default: false }, map: { type: 'string' }, cache: { type: 'string' },
  } });
  if (o.resume && !/^\d{8}-\d{6}$/.test(o.resume)) { console.error('--resume takes the run id printed at the start, like 20261224-230000'); process.exit(1); }
  if (o.tag && !/^[a-z0-9-]+$/.test(o.tag)) { console.error('--tag may use only a-z, 0-9 and -'); process.exit(1); }
  const K = +o.stalls, SPACING = +o.spacing, W = o.workers ? +o.workers : availableParallelism() - 1;
  const SCREEN = [5001, 5002, 5003], CONFIRM = Array.from({ length: 20 }, (_, i) => 6001 + i), TRAFFIC_SEED = 4999, TOP = 5;
  const HABITS = [true, false], HN = ['avoidQueues', 'shortestWay'] as const, STEPS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4], REPAIR_CHECKS = 3;

  // ---------- venues, without duplicates. testLayout: one of the ten layouts in data/test-layouts.ts.
  const seen = new Set<string>(), venues: { name: string; layout: Layout; testLayout: boolean }[] = [];
  // --map <file>: one extra map from a JSON file { name, layout } instead of the example venues and test layouts
  const sources = o.map ? [(m => ({ name: m.name as string, layout: m.layout as Layout, testLayout: false }))(JSON.parse(readFileSync(o.map, 'utf8')))]
    : [...VENUES.map(v => ({ name: v.name, layout: v.layout, testLayout: false })), ...TEN.map(t => ({ name: t.name, layout: t.layout, testLayout: true }))];
  for (const v of sources) {
    const key = JSON.stringify(v.layout);
    if (seen.has(key)) { const first = venues.find(q => JSON.stringify(q.layout) === key); if (first && v.testLayout) first.testLayout = true; continue; }
    seen.add(key);
    venues.push(v);
  }
  // --first puts one venue at the front, so it finishes (and can be checked) before the others
  const ordered = o.first ? [...venues.filter(v => v.name === o.first), ...venues.filter(v => v.name !== o.first)] : venues;
  if (o.first && !venues.some(v => v.name === o.first)) { console.error(`No venue "${o.first}"`); process.exit(1); }
  const chosen = o.only ? ordered.filter(v => v.name === o.only) : ordered;
  if (!chosen.length) { console.error(`No venue "${o.only}". Known: ${venues.map(v => v.name).join(', ')}`); process.exit(1); }

  // ---------- worker pool
  const pool = Array.from({ length: W }, () => new Worker(fileURLToPath(import.meta.url)));
  let cpuMs = 0;
  // --cache <file>: every finished crowd run (not the walkway runs) is kept in this file, keyed by its map, crowd and habit,
  // so a run that stops and is started again skips the runs it already did. The results are the same either way.
  const cache = new Map<string, { ms: number; risk?: Risk; stranded?: number }>();
  if (o.cache && existsSync(o.cache)) for (const l of readFileSync(o.cache, 'utf8').split('\n')) { if (!l) continue; try { const x = JSON.parse(l); cache.set(x.key, x); } catch { /* a half-written last line */ } }
  const keyOf = (j: Job) => createHash('sha1').update(JSON.stringify([j.layout, j.seed, j.adapt])).digest('hex');
  async function run(all: Job[], what: string): Promise<Map<string, Reply>> {
    const out = new Map<string, Reply>(), t0 = Date.now(); let next = 0, done = 0, shown = 0;
    const keys = new Map<string, string>(), jobs: Job[] = [];
    for (const j of all) { const c = o.cache && !j.traffic ? cache.get(keyOf(j)) : undefined; if (c) out.set(j.k, { k: j.k, ms: c.ms, risk: c.risk, stranded: c.stranded }); else { jobs.push(j); if (o.cache && !j.traffic) keys.set(j.k, keyOf(j)); } }
    if (out.size) console.log(`  ${what}: ${out.size} runs taken from the cache`);
    if (!jobs.length) return out;
    await Promise.all(pool.map(w => new Promise<void>((ok, no) => {
      const go = () => { if (next < jobs.length) w.postMessage(jobs[next++]); else { w.removeAllListeners('message'); w.removeAllListeners('error'); ok(); } };
      w.on('message', (r: Reply) => {
        out.set(r.k, r); done++; cpuMs += r.ms;
        const key = keys.get(r.k); if (key) { const x = { key, ms: r.ms, risk: r.risk, stranded: r.stranded }; cache.set(key, x); appendFileSync(o.cache!, JSON.stringify(x) + '\n'); }
        const s = (Date.now() - t0) / 1000;
        if (done === jobs.length || s - shown >= 20) { shown = s; console.log(`  ${what}: ${done}/${jobs.length} runs, ${s.toFixed(0)} s, about ${(s / done * (jobs.length - done) / 60).toFixed(1)} min left`); }
        go();
      });
      w.on('error', no); go();
    })));
    return out;
  }
  const jobsFor = (id: string, layout: Layout, seeds: number[]): Job[] => HABITS.flatMap(a => seeds.map(seed => ({ k: `${id}|${a}|${seed}`, layout, seed, adapt: a })));
  const collect = (res: Map<string, Reply>, id: string, seeds: number[]) => {
    const per = HABITS.map(a => seeds.map(s => res.get(`${id}|${a}|${s}`)!));
    const stranded = per.flat().some(r => r.stranded), scores = per.map(rs => rs.map(r => r.risk?.exposure ?? NaN)), left = per.flat().reduce((n, r) => n + (r.stranded ?? r.risk!.left), 0);
    return { stranded, scores, left, mean: scores.map(s => summary(s).mean) };
  };
  type Got = ReturnType<typeof collect>;
  const dist = (a: Mod, b: Mod) => +Math.hypot(a.point[0] - b.point[0], a.point[1] - b.point[1]).toFixed(1);
  const pct = (n: number | null) => n === null || !Number.isFinite(n) ? 'n/a' : `${n >= 0 ? '+' : ''}${n.toFixed(1)}%`;

  // ---------- the plan for one venue: walkways, the non-stall changes, and every stall spot in a walkway
  async function planFor(v: (typeof venues)[number]) {
    const L = v.layout, mods: Mod[] = [], skipped: Record<string, number> = {};
    const skip = (why: string, n = 1) => { skipped[why] = (skipped[why] ?? 0) + n; };
    const traffic = await run(HABITS.map(a => ({ k: `t|${a}`, layout: L, seed: TRAFFIC_SEED, adapt: a, traffic: true })), `${v.name}: walkways`);
    const msTraffic = [...traffic.values()].reduce((a, q) => a + q.ms, 0) / traffic.size;
    L.walls.forEach((w, i) => {
      const name = w.name ?? `barrier ${i + 1}`, mid = (dx = 0, dy = 0): [number, number] => [(w.x1 + w.x2) / 2 + dx, (w.y1 + w.y2) / 2 + dy];
      if (w.kind === 'gate' && !w.open) mods.push({ item: `wall:${i}`, kind: 'open', label: `Open ${name}`, point: mid(), wall: i });
      if (w.kind !== 'barricade') return;
      for (const s of [1, 2, 3]) for (const [dx, dy, way] of [[s, 0, 'right'], [-s, 0, 'left'], [0, s, 'down'], [0, -s, 'up']] as [number, number, string][]) {
        const p = moveProblem(L, i, dx, dy);
        if (p) skip(`barrier move ${p}`); else mods.push({ item: `wall:${i}`, kind: 'move', label: `Move ${name} ${s} m ${way}`, point: mid(dx, dy), wall: i, dx, dy });
      }
    });
    if (L.exits.length > 1) L.exits.forEach((e, k) => mods.push({ item: `exit:${k}`, kind: 'lock', label: `Lock exit ${k + 1} (x ${e.x} to ${e.x + e.w}, y ${e.y} to ${e.y + e.h})`, point: [e.x + e.w / 2, e.y + e.h / 2], exit: k }));
    // every spot on a 0.5 m grid where at least 20% of the crowd passes in either habit, touching walls allowed
    const nx = Math.ceil(L.width / G), ny = Math.ceil(L.height / G), passOf = (way: 'across' | 'along', x1: number, y1: number) => {
      const i = Math.round(x1 / G), j = Math.round(y1 / G);
      return i < 0 || j < 0 || i >= nx || j >= ny ? 0 : Math.max(...HABITS.map(a => traffic.get(`t|${a}`)![way]![j * nx + i]));
    };
    const spots: { way: string; bw: number; bh: number; box: Box; pass: number; atWall: boolean; mod: Mod }[] = [];
    for (const [bw, bh, way] of [[1, 2, 'across'], [2, 1, 'along']] as [number, number, 'across' | 'along'][]) {
      for (let x1 = 0; x1 + bw <= L.width; x1 += 0.5) for (let y1 = 0; y1 + bh <= L.height; y1 += 0.5) {
        const box = { x1, x2: x1 + bw, y1, y2: y1 + bh }, pass = passOf(way, x1, y1);
        if (pass < RULES.minPassShare) continue;
        const p = boxProblem(L, box);
        if (p) { skip(`stall ${p}`); continue; }
        const atWall = touchesWall(L, box);
        spots.push({ way, bw, bh, box, pass, atWall, mod: { item: `stall:${x1},${y1},${way}`, kind: 'stall', label: `Stall ${bw} x ${bh} m at x ${x1} to ${box.x2}, y ${y1} to ${box.y2}${atWall ? ' (against a wall)' : ''}`, point: [(x1 + box.x2) / 2, (y1 + box.y2) / 2], box } });
      }
    }
    return { L, mods, spots, skipped, msTraffic, passOf };
  }

  // ---------- test every change and every stall spot alone, then pick the stall spots to pair up
  async function singlesFor(v: (typeof venues)[number]) {
    const { L, mods: fixed, spots, skipped, passOf } = await planFor(v);
    const all = [...fixed, ...spots.map(s => s.mod)];
    const A = await run([...jobsFor('ref', L, SCREEN), ...all.map((m, mi) => jobsFor(`s${mi}`, applyMods(L, [m]), SCREEN)).flat()], `${v.name}: single changes and stall spots`);
    const ref = collect(A, 'ref', SCREEN), timed = [...A.values()].filter(q => q.risk), msPer = timed.reduce((a, q) => a + q.ms, 0) / Math.max(1, timed.length);
    const tested = all.map((m, mi) => { const c = collect(A, `s${mi}`, SCREEN), st: Stats = { mean: c.mean, ref: ref.mean, left: c.left }; return { m, c, worse: c.stranded ? null : worsePcts(st), fine: !c.stranded && fineAlone(st, RULES.singleUnderPct) }; });
    const spotTests = tested.slice(fixed.length);
    const picked = new Set<Mod>();
    for (const way of ['across', 'along']) {
      const mine = spots.map((s, i) => ({ s, t: spotTests[i] })).filter(q => q.s.way === way);
      for (const p of pickSpots(mine.map(q => ({ box: q.s.box, pass: q.s.pass, atWall: q.s.atWall, fine: q.t.fine })), K, SPACING)) picked.add(mine.find(q => q.s.box === p.box)!.s.mod);
    }
    const stallSpots = { tested: spots.length, fineAlone: spotTests.filter(t => t.fine).length, againstWall: spots.filter(s => s.atWall).length, picked: picked.size };
    // the changes that go on to pairs: every non-stall change, and the picked stall spots (all with their single result)
    const singles = tested.filter((t, i) => i < fixed.length || picked.has(t.m)).map(t => ({ ...t, kept: t.fine }));
    const mods = singles.map(t => t.m);
    const keptIdx = singles.map((t, i) => t.kept ? i : -1).filter(i => i >= 0), pairs: [number, number][] = [];
    for (let a = 0; a < keptIdx.length; a++) for (let b = a + 1; b < keptIdx.length; b++) if (pairOk(L, mods[keptIdx[a]], mods[keptIdx[b]])) pairs.push([keptIdx[a], keptIdx[b]]);
    return { mods, skipped, ref, singles, pairs, msPer, stallSpots, passOf };
  }

  // ---------- repair candidates for one confirmed pair: small moves of a stall or a moved barrier in it
  function repairsFor(L: Layout, mods: Mod[], a: number, b: number, passOf: (way: 'across' | 'along', x1: number, y1: number) => number) {
    const out: { size: number; label: string; mods: Mod[] }[] = [];
    for (const [mine, other] of [[a, b], [b, a]]) {
      const m = mods[mine], o2 = mods[other];
      for (const d of STEPS) for (const [ux, uy, way] of [[1, 0, 'right'], [-1, 0, 'left'], [0, 1, 'down'], [0, -1, 'up']] as [number, number, string][]) {
        let n: Mod | null = null;
        if (m.kind === 'stall') {
          const box = { x1: m.box!.x1 + ux * d, x2: m.box!.x2 + ux * d, y1: m.box!.y1 + uy * d, y2: m.box!.y2 + uy * d };
          const orient = box.x2 - box.x1 < box.y2 - box.y1 ? 'across' : 'along';
          if (!boxProblem(L, box) && passOf(orient, box.x1, box.y1) >= RULES.repairMinPassShare) n = { ...m, box, point: [m.point[0] + ux * d, m.point[1] + uy * d], label: `${m.label}, then slid ${d} m ${way}` };
        } else if (m.kind === 'move') {
          const dx = m.dx! + ux * d, dy = m.dy! + uy * d;
          if ((dx || dy) && !moveProblem(L, m.wall!, dx, dy)) n = { ...m, dx, dy, point: [m.point[0] + ux * d, m.point[1] + uy * d], label: `${m.label}, then ${d} m more ${way}` };
        }
        if (!n || !pairOk(L, n, o2)) continue;
        // keep the pair's order, so the stalls list is always written the same way
        out.push({ size: d, label: n.label, mods: mine === a ? [n, o2] : [o2, n] });
      }
    }
    return out;
  }

  // ---------- the smallest repair for one confirmed pair (the same rule for the first run and for --recheck --repairs)
  async function repairOf(L: Layout, pm: Mod[], passOf: (way: 'across' | 'along', x1: number, y1: number) => number, ref: Got, detail: (c: Got) => any, name: string) {
    const opts = repairsFor(L, pm, 0, 1, passOf);
    if (!opts.length) return { status: 'none', label: 'No repair found', why: 'neither change can be moved a little (a gate or an exit)', tried: 0 };
    const R = await run([...jobsFor('ref', L, SCREEN), ...opts.flatMap((p, i) => jobsFor(`r${i}`, applyMods(L, p.mods), SCREEN))], `${name}: repairs`);
    const rref = collect(R, 'ref', SCREEN), screened = opts.map((p, i) => { const g = collect(R, `r${i}`, SCREEN); return { ...p, i, g, worse: g.stranded || g.left ? null : worsePcts({ mean: g.mean, ref: rref.mean, left: 0 }) }; });
    const passing = screened.filter(p => p.worse && p.worse.every(w => w < BORDERLINE)).sort((p, q) => p.size - q.size || Math.max(...p.worse!) - Math.max(...q.worse!)).slice(0, REPAIR_CHECKS);
    const R2 = await run(passing.flatMap(p => jobsFor(`r${p.i}`, applyMods(L, p.mods), CONFIRM)), `${name}: repair checks`);
    const checked = passing.map(p => { const g = collect(R2, `r${p.i}`, CONFIRM), worse = g.stranded || g.left ? null : worsePcts({ mean: g.mean, ref: ref.mean, left: 0 }); return { size: p.size, label: p.label, screenWorsePct: p.worse, worsePct: worse, detail: detail(g) }; });
    const ok = (p: (typeof checked)[number], line: number) => !!p.worsePct && p.worsePct.every(w => w < line);
    const best12 = checked.filter(p => ok(p, MARGIN)).sort((p, q) => p.size - q.size)[0], best15 = checked.filter(p => ok(p, BORDERLINE)).sort((p, q) => p.size - q.size)[0];
    const pick = best12 ?? best15;
    return pick ? { status: best12 ? 'under12' : 'close', label: best12 ? pick.label : `${pick.label} (close to the limit)`, size: pick.size, worsePct: pick.worsePct, detail: pick.detail, tried: opts.length, checked }
      : { status: 'none', label: 'No repair found', tried: opts.length, checked, why: passing.length ? 'none held on the 20 crowds' : `none was under ${BORDERLINE}% on the 3 screening crowds` };
  }

  const t0 = Date.now(), started = new Date(), git = gitState();
  // One id for the whole run: every venue file carries it, so --resume <id> skips the venues already saved.
  const runId = o.resume ?? stamp(started);
  if (git.warning) console.warn(`WARNING: ${git.warning}`);
  const pickingHistory = 'Changed after a failed test: on 24 Dec the first Temple lane test missed our known barrier and stall clash, because stall spots were picked 3 m apart before being tested alone, so one spot that was bad alone blocked the good spots next to it. Since then every spot is tested alone first, spacing applies only among spots that are fine alone, and spots against walls are included. At the same time we found that "20% of the crowd passes" had been measured per 0.5 m square, not over the whole stall spot, so wide venues had no stall spots at all; it is now measured over the whole 1 x 2 m spot, as the rule says. The clash rules were not changed and the known example was not added by hand. The failed test is saved as results/scout-test-temple-lane-20261224-205549.json.';
  const rules = { ...RULES, spotSpacing: SPACING, pickingHistory, repairUnderPct: MARGIN, repairCloseUnderPct: BORDERLINE, stallPositionsPerDirection: K, screenSeeds: SCREEN, confirmSeeds: CONFIRM, trafficSeed: TRAFFIC_SEED, topPerVenue: TOP, repairSteps: STEPS,
    inWords: [
      `Single changes: each barrier moved 1, 2 or 3 m in four directions, each shut gate opened, each exit locked when there is another, and 1 x 2 m stalls (engine stalls, both ways round).`,
      `Stall spots: every spot on a 0.5 m grid where at least 20% of the crowd passes is tested alone first. Then, among spots that are fine alone, up to ${K} each way are picked, half against a wall and half in the open, busiest first, at least ${SPACING} m apart.`,
      'Skipped: changes that stand on a wall, a stall, an exit, the starting crowd area, or (in pairs) the other item. Touching is allowed, as in the engine.',
      'Kept alone: less than 12% worse than the approved plan in both habits on 3 crowds, nobody left inside.',
      'Pairs: only two different items. Candidate: more than 30% AND at least 30 person-minutes worse in both habits on 3 crowds.',
      'Blocked: a pair that leaves people inside (or with no way out at all). Listed apart, not re-tested.',
      'Confirmed: on 20 new crowds the pair is still more than 30% and at least 30 person-minutes worse in both habits, nobody left inside, and each change alone is less than 15% worse in both habits.',
      `Repair: slide a stall of the pair (it must stay where at least 1% of the crowd walks, so it is not pushed outside), or move a moved barrier further, 0.5 to 4 m in four directions; screened on 3 crowds, the ${REPAIR_CHECKS} smallest that pass checked on the same 20 crowds. Smallest under ${MARGIN}% in both habits; else under ${BORDERLINE}% (close to the limit); else no repair found. Opening a gate or locking an exit cannot be done a little, so they get no repair.`,
      'Locking an exit removes it as a destination; the opening itself stays in the map. Opening a gate uses the engine\'s "open" flag.',
      'Distance: metres between the two items (stall centre, moved barrier middle, gate middle, exit centre).',
    ] };
  const header = (extra: object) => ({
    what: 'Clash scout: candidates only. Person A\'s findClashes is the real tool.', format: 2, tag: o.tag ?? null, note: o.note ?? null,
    createdAt: started.toISOString(), workers: W, node: process.version, git, rules,
    score: 'Person-minutes spent at 4 or more people per m2. Lower is better.', ...extra,
  });

  // ---------- estimate only: walkways and counts for every venue, timed from the walkway runs. No single changes run.
  // Pairs are counted as if every change were kept, so this is the longest it could take.
  if (o.estimate) {
    const rows: any[] = []; let total = 0;
    for (const v of chosen) {
      const p = await planFor(v), n = p.mods.length + Math.min(p.spots.length, 2 * K), ms = p.msTraffic;
      const runs = { singles: (1 + p.mods.length + p.spots.length) * 6, pairs: n * (n - 1) / 2 * 6, retest: (1 + TOP * 3) * 40, repairs: TOP * (2 * STEPS.length * 4 * 6 + REPAIR_CHECKS * 40) };
      const min = (r: number) => r * ms / W / 60000, all = Object.values(runs).reduce((a, r) => a + min(r), 0); total += all;
      rows.push({ venue: v.name, people: v.layout.spawns.reduce((a, q) => a + q.count, 0), changes: p.mods.length, 'stall spots': p.spots.length, 'at wall': p.spots.filter(s => s.atWall).length, 'sec/run': +(ms / 1000).toFixed(2), 'singles min': +min(runs.singles).toFixed(1), 'pairs min (max)': +min(runs.pairs).toFixed(1), 'total min (max)': +all.toFixed(1) });
    }
    console.table(rows);
    console.log(`Longest it could take: about ${(total / 60).toFixed(1)} h on ${W} workers (${K} stall spots each way, ${SPACING} m apart). This estimate took ${((Date.now() - t0) / 60000).toFixed(1)} min.`);
    pool.forEach(w => w.terminate()); process.exit(0);
  }

  // ---------- --recheck <scout summary file>: re-check, on the same 20 confirm crowds and with the same rule, every candidate
  // that the first run did not re-check (it re-checked only the best few per venue). No repairs: only confirmed or failed.
  if (o.recheck) {
    const src = JSON.parse(readFileSync(o.recheck, 'utf8')), key = (c: string[]) => c.join(' + '), rows: any[] = [];
    const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), recheckName = (name: string) => [o.repairs ? 'recheck-repairs' : 'recheck', o.tag, slug(name), runId].filter(Boolean).join('-');
    console.log(`Re-check run id ${runId}. If this stops, start it again with the same options and --resume ${runId}`);
    for (const sv of src.venues) {
      const checked = new Set((sv.rechecks ?? []).map((r: any) => key(r.changes))), todo = (sv.allCandidates ?? []).filter((c: any) => !checked.has(key(c.changes)));
      if (!todo.length) continue;
      const f = join(o.out!, `${recheckName(sv.venue)}.json`);
      if (existsSync(f)) { rows.push(JSON.parse(readFileSync(f, 'utf8')).venue); console.log(`${sv.venue}: already re-checked in this run, skipped`); continue; }
      const v = venues.find(q => q.name === sv.venue);
      if (!v) { rows.push({ venue: sv.venue, notRebuilt: todo.map((c: any) => c.changes), why: 'venue not found' }); continue; }
      const vt = Date.now(), p = await planFor(v), byLabel = new Map([...p.mods, ...p.spots.map(q => q.mod)].map(m => [m.label, m]));
      const want = todo.map((c: any) => ({ c, a: byLabel.get(c.changes[0]), b: byLabel.get(c.changes[1]) })), ok = want.filter((w: any) => w.a && w.b);
      const alone = [...new Set(ok.flatMap((w: any) => [w.a, w.b]))] as Mod[];
      const C = await run([...jobsFor('ref', v.layout, CONFIRM), ...alone.flatMap((m, i) => jobsFor(`s${i}`, applyMods(v.layout, [m]), CONFIRM)), ...ok.flatMap((w: any, i: number) => jobsFor(`p${i}`, applyMods(v.layout, [w.a, w.b]), CONFIRM))], `${v.name}: re-check`);
      const ref = collect(C, 'ref', CONFIRM), st = (x: Got): Stats => ({ mean: x.mean, ref: ref.mean, left: x.left });
      const detail = (c: Got) => Object.fromEntries(HN.map((h, hi) => [h, { scores: c.scores[hi], ...summary(c.scores[hi]), worsePct: c.stranded ? null : worsePcts({ mean: c.mean, ref: ref.mean, left: 0 })[hi], heldOn: c.stranded ? null : heldOn(c.scores[hi], ref.scores[hi]), of: CONFIRM.length, peopleLeft: c.left }]));
      const rechecked = ok.map((w: any, i: number) => {
        const pair = collect(C, `p${i}`, CONFIRM), A1 = collect(C, `s${alone.indexOf(w.a)}`, CONFIRM), B1 = collect(C, `s${alone.indexOf(w.b)}`, CONFIRM), why: string[] = [];
        if (pair.stranded || pair.left > 0) why.push('people were left inside');
        else if (!isClash(st(pair))) why.push('together it was not more than 30% and at least 30 person-minutes worse in both habits');
        for (const [g, m] of [[A1, w.a], [B1, w.b]] as [Got, Mod][]) if (g.stranded || !fineAlone(st(g), RULES.confirmAloneUnderPct)) why.push(`${m.label} alone was 15% or more worse (or left people inside)`);
        return { changes: w.c.changes, distanceM: w.c.distanceM, screenWorsePct: w.c.worsePct, confirmed: why.length === 0, why, pair: detail(pair), first: detail(A1), second: detail(B1), w, repair: undefined as any };
      });
      // --repairs: the smallest repair for each confirmed one, with the same rule as the first run
      if (o.repairs) for (const r of rechecked.filter((q: any) => q.confirmed)) r.repair = await repairOf(v.layout, [r.w.a, r.w.b], p.passOf, ref, detail, v.name);
      for (const r of rechecked as any[]) delete r.w;
      const out = { venue: v.name, minutes: +((Date.now() - vt) / 60000).toFixed(1), unchecked: todo.length, rechecked: rechecked.length, confirmed: rechecked.filter((r: any) => r.confirmed).length,
        notRebuilt: want.filter((w: any) => !(w.a && w.b)).map((w: any) => w.c.changes), approvedConfirmMean: Object.fromEntries(HN.map((h, hi) => [h, ref.mean[hi]])), rechecks: rechecked };
      rows.push(out);
      console.log(`${v.name}: ${out.rechecked} re-checked, ${out.confirmed} confirmed, ${out.notRebuilt.length} could not be rebuilt. Saved ${saveNew(o.out!, recheckName(v.name), json(header({ from: o.recheck, venue: out, runId })))}`);
    }
    pool.forEach(w => w.terminate());
    const total = (k: string) => rows.reduce((a, r) => a + (r[k] ?? 0), 0);
    const path = saveNew(o.out!, [o.repairs ? 'recheck-repairs' : 'recheck', o.tag, runId].filter(Boolean).join('-'), json(header({ from: o.recheck, runId, durationMin: +((Date.now() - t0) / 60000).toFixed(1),
      totals: { unchecked: total('unchecked'), rechecked: total('rechecked'), confirmed: total('confirmed'), notRebuilt: rows.reduce((a, r) => a + (r.notRebuilt?.length ?? 0), 0) }, venues: rows })));
    console.log(`Saved ${path}`);
    process.exit(0);
  }

  const results: any[] = [];
  console.log(`Run id ${runId}. If this stops, start it again with the same options and --resume ${runId}`);
  const slugOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const fileOf = (name: string) => join(o.out!, `${['scout', o.tag, slugOf(name), runId].filter(Boolean).join('-')}.json`);
  for (const v of chosen) {
    if (existsSync(fileOf(v.name))) { results.push(JSON.parse(readFileSync(fileOf(v.name), 'utf8')).venue); console.log(`${v.name}: already saved in this run, skipped`); continue; }
    const vt = Date.now(), L = v.layout, s = await singlesFor(v), mods = s.mods;
    console.log(`${v.name}: ${s.singles.filter(x => x.kept).length}/${mods.length} single changes kept, ${s.pairs.length} pairs`);
    // pairs
    const B = await run(s.pairs.flatMap(([a, b]) => jobsFor(`p${a}-${b}`, applyMods(L, [mods[a], mods[b]]), SCREEN)), `${v.name}: pairs`);
    const cands: any[] = [], blocked: any[] = [];
    for (const [a, b] of s.pairs) {
      const c = collect(B, `p${a}-${b}`, SCREEN), row = { a, b, changes: [mods[a].label, mods[b].label], distanceM: dist(mods[a], mods[b]), mean: c.mean, worsePct: c.stranded ? null : worsePcts({ mean: c.mean, ref: s.ref.mean, left: c.left }), peopleLeft: c.left, noWayOut: c.stranded };
      if (c.stranded || c.left > 0) blocked.push(row);
      else if (isClash({ mean: c.mean, ref: s.ref.mean, left: 0 })) cands.push(row);
    }
    cands.sort((p, q) => Math.min(...q.worsePct) - Math.min(...p.worsePct));
    // re-test the best 5 on 20 new crowds
    const top = cands.slice(0, TOP), alone = [...new Set(top.flatMap(c => [c.a, c.b]))];
    const C = top.length ? await run([...jobsFor('ref', L, CONFIRM), ...alone.flatMap(mi => jobsFor(`s${mi}`, applyMods(L, [mods[mi]]), CONFIRM)), ...top.flatMap(c => jobsFor(`p${c.a}-${c.b}`, applyMods(L, [mods[c.a], mods[c.b]]), CONFIRM))], `${v.name}: re-tests`) : new Map<string, Reply>();
    const ref = top.length ? collect(C, 'ref', CONFIRM) : null;
    const detail = (c: Got) => Object.fromEntries(HN.map((h, hi) => [h, { scores: c.scores[hi], ...summary(c.scores[hi]), worsePct: c.stranded ? null : worsePcts({ mean: c.mean, ref: ref!.mean, left: 0 })[hi], heldOn: c.stranded ? null : heldOn(c.scores[hi], ref!.scores[hi]), of: CONFIRM.length, peopleLeft: c.left }])) as any;
    const st = (x: Got): Stats => ({ mean: x.mean, ref: ref!.mean, left: x.left });
    const rechecks = top.map(c => {
      const pair = collect(C, `p${c.a}-${c.b}`, CONFIRM), A1 = collect(C, `s${c.a}`, CONFIRM), B1 = collect(C, `s${c.b}`, CONFIRM);
      const confirmed = !pair.stranded && pair.left === 0 && isClash(st(pair)) && !A1.stranded && !B1.stranded && fineAlone(st(A1), RULES.confirmAloneUnderPct) && fineAlone(st(B1), RULES.confirmAloneUnderPct);
      return { a: c.a, b: c.b, changes: c.changes, distanceM: c.distanceM, confirmed, pair: detail(pair), first: detail(A1), second: detail(B1), repair: null as any };
    });
    // smallest repair for each confirmed clash
    for (const r of rechecks.filter(q => q.confirmed)) r.repair = await repairOf(L, [mods[r.a], mods[r.b]], s.passOf, ref!, detail, v.name);
    const out = {
      venue: v.name, testLayout: v.testLayout, people: L.spawns.reduce((a, q) => a + q.count, 0), minutes: +((Date.now() - vt) / 60000).toFixed(1),
      approved: { screenMean: Object.fromEntries(HN.map((h, hi) => [h, s.ref.mean[hi]])), confirmMean: ref ? Object.fromEntries(HN.map((h, hi) => [h, ref.mean[hi]])) : null },
      singlesTested: mods.length, singlesKept: s.singles.filter(x => x.kept).length, stallSpots: s.stallSpots, skipped: s.skipped,
      singles: s.singles.map(x => ({ change: x.m.label, item: x.m.item, kept: x.kept, worsePct: x.worse, peopleLeft: x.c.left, noWayOut: x.c.stranded })),
      pairsTested: s.pairs.length, candidates: cands.length, blockedPairs: blocked.length, confirmedClashes: rechecks.filter(r => r.confirmed).length,
      rechecks: rechecks.map(({ a, b, ...r }) => r), allCandidates: cands.map(({ a, b, ...r }) => r), blocked: blocked.map(({ a, b, ...r }) => r),
    };
    results.push(out);
    const path = saveNew(o.out!, ['scout', o.tag, slugOf(v.name), runId].filter(Boolean).join('-'), json(header({ venue: out, runId })));
    const best = out.rechecks.find(r => r.confirmed);
    console.log(`${v.name}: ${out.pairsTested} pairs, ${out.candidates} candidates, ${out.blockedPairs} blocked, ${out.confirmedClashes} confirmed${best ? `; best: ${best.changes.join(' + ')} ${pct(best.pair.avoidQueues.worsePct)} / ${pct(best.pair.shortestWay.worsePct)}, ${best.distanceM} m apart; repair: ${best.repair.label}` : ''}. Saved ${path} (${out.minutes} min)`);
  }
  pool.forEach(w => w.terminate());
  if (chosen.length > 1) {
    const path = saveNew(o.out!, ['scout', o.tag, runId].filter(Boolean).join('-'), json(header({ runId, durationMin: +((Date.now() - t0) / 60000).toFixed(1), cpuMin: +(cpuMs / 60000).toFixed(1), venues: results })));
    console.log(`Saved ${path}`);
  }
  console.table(results.map(v => {
    const best = v.rechecks.find((r: any) => r.confirmed) ?? v.rechecks[0];
    return { venue: v.venue, pairs: v.pairsTested, candidates: v.candidates, blocked: v.blockedPairs, confirmed: v.confirmedClashes,
      best: best ? `${best.confirmed ? '' : '(not confirmed) '}${best.changes.join(' + ')}` : '-', 'AQ / SW': best ? `${pct(best.pair.avoidQueues.worsePct)} / ${pct(best.pair.shortestWay.worsePct)}` : '-', metres: best?.distanceM ?? '-', repair: best?.repair?.label ?? '-' };
  }));
  if (git.warning) console.warn(`WARNING: ${git.warning}`);
  else if (git.uncommittedChanges) console.log(`Warning: uncommitted changes (${git.uncommittedFiles.join(', ')}). The file says so.`);
}
