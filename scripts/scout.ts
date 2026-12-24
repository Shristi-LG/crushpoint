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
import { assess, type Risk } from '../src/sim/risk.ts';
import { Sim } from '../src/sim/sim.ts';
import { PARAMS } from '../src/sim/params.ts';
import type { Layout } from '../src/sim/types.ts';
import { VENUES } from '../src/app/venues.ts';
import { TEN } from '../data/test-layouts.ts';
import { RULES, applyMods, boxProblem, moveProblem, pairOk, fineAlone, isClash, worsePcts, type Box, type Mod, type Stats } from './scout-lib.ts';
import { gitState, heldOn, json, saveNew, stamp, summary } from './results-lib.ts';
import { BORDERLINE, MARGIN } from './results-all-lib.ts';

const G = 0.5; // traffic grid, m
type Job = { k: string; layout: Layout; seed: number; adapt: boolean; traffic?: boolean };
type Reply = { k: string; ms: number; risk?: Risk; stranded?: number; counts?: Int32Array; placed?: number };

if (!isMainThread) {
  parentPort!.on('message', (j: Job) => {
    const t = performance.now();
    if (j.traffic) {
      const s = new Sim(j.layout, PARAMS, j.seed, { adapt: j.adapt }), nx = Math.ceil(j.layout.width / G), ny = Math.ceil(j.layout.height / G);
      const counts = new Int32Array(nx * ny), last = new Int32Array(s.n).fill(-1);
      while (s.exited < s.n && s.time < 600) {
        s.step();
        for (let i = 0; i < s.n; i++) if (s.alive[i]) {
          const c = Math.min(ny - 1, Math.max(0, Math.floor(s.y[i] / G))) * nx + Math.min(nx - 1, Math.max(0, Math.floor(s.x[i] / G)));
          if (c !== last[i]) { counts[c]++; last[i] = c; }
        }
      }
      parentPort!.postMessage({ k: j.k, ms: performance.now() - t, counts, placed: s.n });
      return;
    }
    // People with no way out at all: report at once instead of simulating ten minutes of a stuck crowd.
    const stranded = new Sim(j.layout, PARAMS, j.seed, { adapt: j.adapt }).stranded;
    if (stranded) { parentPort!.postMessage({ k: j.k, ms: performance.now() - t, stranded }); return; }
    parentPort!.postMessage({ k: j.k, ms: performance.now() - t, risk: assess(j.layout, PARAMS, j.seed, j.adapt) });
  });
} else {
  const { values: o } = parseArgs({ options: {
    estimate: { type: 'boolean', default: false }, stalls: { type: 'string', default: '10' }, tag: { type: 'string' }, note: { type: 'string' },
    workers: { type: 'string' }, only: { type: 'string' }, out: { type: 'string', default: 'results' },
  } });
  if (o.tag && !/^[a-z0-9-]+$/.test(o.tag)) { console.error('--tag may use only a-z, 0-9 and -'); process.exit(1); }
  const K = +o.stalls, W = o.workers ? +o.workers : availableParallelism() - 1;
  const SCREEN = [5001, 5002, 5003], CONFIRM = Array.from({ length: 20 }, (_, i) => 6001 + i), TRAFFIC_SEED = 4999, TOP = 5;
  const HABITS = [true, false], HN = ['avoidQueues', 'shortestWay'] as const, STEPS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4], REPAIR_CHECKS = 3;

  // ---------- venues, without duplicates. testLayout: one of the ten layouts in data/test-layouts.ts.
  const seen = new Set<string>(), venues: { name: string; layout: Layout; testLayout: boolean }[] = [];
  for (const v of [...VENUES.map(v => ({ name: v.name, layout: v.layout, testLayout: false })), ...TEN.map(t => ({ name: t.name, layout: t.layout, testLayout: true }))]) {
    const key = JSON.stringify(v.layout);
    if (seen.has(key)) { const first = venues.find(q => JSON.stringify(q.layout) === key); if (first && v.testLayout) first.testLayout = true; continue; }
    seen.add(key);
    venues.push(v);
  }
  const chosen = o.only ? venues.filter(v => v.name === o.only) : venues;
  if (!chosen.length) { console.error(`No venue "${o.only}". Known: ${venues.map(v => v.name).join(', ')}`); process.exit(1); }

  // ---------- worker pool
  const pool = Array.from({ length: W }, () => new Worker(fileURLToPath(import.meta.url)));
  let cpuMs = 0;
  async function run(jobs: Job[], what: string): Promise<Map<string, Reply>> {
    const out = new Map<string, Reply>(), t0 = Date.now(); let next = 0, done = 0, shown = 0;
    if (!jobs.length) return out;
    await Promise.all(pool.map(w => new Promise<void>((ok, no) => {
      const go = () => { if (next < jobs.length) w.postMessage(jobs[next++]); else { w.removeAllListeners('message'); w.removeAllListeners('error'); ok(); } };
      w.on('message', (r: Reply) => {
        out.set(r.k, r); done++; cpuMs += r.ms;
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

  // ---------- the single changes for one venue
  async function singlesFor(v: (typeof venues)[number]) {
    const L = v.layout, mods: Mod[] = [], skipped: Record<string, number> = {};
    const skip = (why: string, n = 1) => { skipped[why] = (skipped[why] ?? 0) + n; };
    const traffic = await run(HABITS.map(a => ({ k: `t|${a}`, layout: L, seed: TRAFFIC_SEED, adapt: a, traffic: true })), `${v.name}: walkways`);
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
    // stalls where at least 20% of the crowd passes in either habit, the busiest first, at least 3 m apart
    const nx = Math.ceil(L.width / G), ny = Math.ceil(L.height / G), share = new Float32Array(nx * ny);
    for (const a of HABITS) { const t = traffic.get(`t|${a}`)!; for (let c = 0; c < share.length; c++) share[c] = Math.max(share[c], t.counts![c] / Math.max(1, t.placed!)); }
    for (const [bw, bh, way] of [[1, 2, 'across'], [2, 1, 'along']] as [number, number, string][]) {
      const spots: { box: Box; pass: number }[] = [];
      for (let x1 = 0; x1 + bw <= L.width; x1 += 0.5) for (let y1 = 0; y1 + bh <= L.height; y1 += 0.5) {
        const box = { x1, x2: x1 + bw, y1, y2: y1 + bh };
        let pass = 0;
        for (let j = Math.floor(y1 / G); j < Math.ceil(box.y2 / G); j++) for (let i = Math.floor(x1 / G); i < Math.ceil(box.x2 / G); i++) pass = Math.max(pass, share[j * nx + i]);
        if (pass < RULES.minPassShare) continue;
        const p = boxProblem(L, box);
        if (p) { skip(`stall ${p}`); continue; }
        spots.push({ box, pass });
      }
      spots.sort((a, b) => b.pass - a.pass);
      const picked: typeof spots = [];
      for (const s of spots) {
        if (picked.length >= K) break;
        const c = [(s.box.x1 + s.box.x2) / 2, (s.box.y1 + s.box.y2) / 2];
        if (picked.every(q => Math.hypot((q.box.x1 + q.box.x2) / 2 - c[0], (q.box.y1 + q.box.y2) / 2 - c[1]) >= RULES.stallSpacing)) picked.push(s);
      }
      skip(`stall spots in walkways not used (3 m spacing, or the limit of ${K} each way)`, spots.length - picked.length);
      for (const s of picked) mods.push({ item: `stall:${s.box.x1},${s.box.y1},${way}`, kind: 'stall', label: `Stall ${bw} x ${bh} m at x ${s.box.x1} to ${s.box.x2}, y ${s.box.y1} to ${s.box.y2}`, point: [(s.box.x1 + s.box.x2) / 2, (s.box.y1 + s.box.y2) / 2], box: s.box });
    }
    const A = await run([...jobsFor('ref', L, SCREEN), ...mods.flatMap((m, mi) => jobsFor(`s${mi}`, applyMods(L, [m]), SCREEN))], `${v.name}: single changes`);
    const ref = collect(A, 'ref', SCREEN), msPer = [...A.values()].filter(q => q.risk).reduce((s, q) => s + q.ms, 0) / Math.max(1, [...A.values()].filter(q => q.risk).length);
    const singles = mods.map((m, mi) => { const c = collect(A, `s${mi}`, SCREEN), st: Stats = { mean: c.mean, ref: ref.mean, left: c.left }; return { m, mi, c, worse: c.stranded ? null : worsePcts(st), kept: !c.stranded && fineAlone(st, RULES.singleUnderPct) }; });
    const kept = singles.filter(s => s.kept), pairs: [number, number][] = [];
    for (let a = 0; a < kept.length; a++) for (let b = a + 1; b < kept.length; b++) if (pairOk(L, kept[a].m, kept[b].m)) pairs.push([kept[a].mi, kept[b].mi]);
    return { mods, skipped, ref, singles, pairs, msPer };
  }

  // ---------- repair candidates for one confirmed pair: small moves of a stall or a moved barrier in it
  function repairsFor(L: Layout, mods: Mod[], a: number, b: number) {
    const out: { size: number; label: string; mods: Mod[] }[] = [];
    for (const [mine, other] of [[a, b], [b, a]]) {
      const m = mods[mine], o2 = mods[other];
      for (const d of STEPS) for (const [ux, uy, way] of [[1, 0, 'right'], [-1, 0, 'left'], [0, 1, 'down'], [0, -1, 'up']] as [number, number, string][]) {
        let n: Mod | null = null;
        if (m.kind === 'stall') {
          const box = { x1: m.box!.x1 + ux * d, x2: m.box!.x2 + ux * d, y1: m.box!.y1 + uy * d, y2: m.box!.y2 + uy * d };
          if (!boxProblem(L, box)) n = { ...m, box, point: [m.point[0] + ux * d, m.point[1] + uy * d], label: `${m.label}, then slid ${d} m ${way}` };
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

  const t0 = Date.now(), started = new Date(), git = gitState();
  if (git.warning) console.warn(`WARNING: ${git.warning}`);
  const rules = { ...RULES, repairUnderPct: MARGIN, repairCloseUnderPct: BORDERLINE, stallPositionsPerDirection: K, screenSeeds: SCREEN, confirmSeeds: CONFIRM, trafficSeed: TRAFFIC_SEED, topPerVenue: TOP, repairSteps: STEPS,
    inWords: [
      `Single changes: 1 x 2 m stalls (engine stalls) both ways round where at least 20% of the crowd passes (at most ${K} spots each way, at least 3 m apart, busiest first), each barrier moved 1, 2 or 3 m in four directions, each shut gate opened, each exit locked when there is another.`,
      'Skipped: changes that stand on a wall, a stall, an exit, the starting crowd area, or (in pairs) the other item. Touching is allowed, as in the engine.',
      'Kept alone: less than 12% worse than the approved plan in both habits on 3 crowds, nobody left inside.',
      'Pairs: only two different items. Candidate: more than 30% AND at least 30 person-minutes worse in both habits on 3 crowds.',
      'Blocked: a pair that leaves people inside (or with no way out at all). Listed apart, not re-tested.',
      'Confirmed: on 20 new crowds the pair is still more than 30% and at least 30 person-minutes worse in both habits, nobody left inside, and each change alone is less than 15% worse in both habits.',
      `Repair: slide a stall of the pair, or move a moved barrier further, 0.5 to 4 m in four directions; screened on 3 crowds, the ${REPAIR_CHECKS} smallest that pass checked on the same 20 crowds. Smallest under ${MARGIN}% in both habits; else under ${BORDERLINE}% (close to the limit); else no repair found. Opening a gate or locking an exit cannot be done a little, so they get no repair.`,
      'Locking an exit removes it as a destination; the opening itself stays in the map. Opening a gate uses the engine\'s "open" flag.',
      'Distance: metres between the two items (stall centre, moved barrier middle, gate middle, exit centre).',
    ] };
  const header = (extra: object) => ({
    what: 'Clash scout: candidates only. Person A\'s findClashes is the real tool.', format: 2, tag: o.tag ?? null, note: o.note ?? null,
    createdAt: started.toISOString(), workers: W, node: process.version, git, rules,
    score: 'Person-minutes spent at 4 or more people per m2. Lower is better.', ...extra,
  });

  // ---------- estimate only: walkways and single changes for every venue, then the time the pairs would take
  if (o.estimate) {
    const rows: any[] = [];
    for (const v of chosen) {
      const s = await singlesFor(v);
      const pairsMin = s.pairs.length * SCREEN.length * HABITS.length * s.msPer / W / 60000, confirmMin = (1 + TOP * 3) * CONFIRM.length * HABITS.length * s.msPer / W / 60000;
      rows.push({ venue: v.name, people: v.layout.spawns.reduce((a, q) => a + q.count, 0), singles: s.mods.length, stalls: s.mods.filter(m => m.kind === 'stall').length, kept: s.singles.filter(x => x.kept).length, pairs: s.pairs.length, 'sec/run': +(s.msPer / 1000).toFixed(2), 'pairs min': +pairsMin.toFixed(1), 'retest max min': +confirmMin.toFixed(1) });
    }
    console.table(rows);
    console.log(`Singles took ${((Date.now() - t0) / 60000).toFixed(1)} min. Pairs about ${rows.reduce((a, r) => a + r['pairs min'], 0).toFixed(0)} min, re-tests at most ${rows.reduce((a, r) => a + r['retest max min'], 0).toFixed(0)} min, plus singles again, on ${W} workers.`);
    pool.forEach(w => w.terminate()); process.exit(0);
  }

  const results: any[] = [];
  for (const v of chosen) {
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
    for (const r of rechecks.filter(q => q.confirmed)) {
      const opts = repairsFor(L, mods, r.a, r.b);
      if (!opts.length) { r.repair = { status: 'none', label: 'No repair found', why: 'neither change can be moved a little (a gate or an exit)', tried: 0 }; continue; }
      const R = await run([...jobsFor('ref', L, SCREEN), ...opts.flatMap((p, i) => jobsFor(`r${i}`, applyMods(L, p.mods), SCREEN))], `${v.name}: repairs`);
      const rref = collect(R, 'ref', SCREEN), screened = opts.map((p, i) => { const g = collect(R, `r${i}`, SCREEN); return { ...p, i, g, worse: g.stranded || g.left ? null : worsePcts({ mean: g.mean, ref: rref.mean, left: 0 }) }; });
      const passing = screened.filter(p => p.worse && p.worse.every(w => w < BORDERLINE)).sort((p, q) => p.size - q.size || Math.max(...p.worse!) - Math.max(...q.worse!)).slice(0, REPAIR_CHECKS);
      const R2 = await run(passing.flatMap(p => jobsFor(`r${p.i}`, applyMods(L, p.mods), CONFIRM)), `${v.name}: repair checks`);
      const checked = passing.map(p => { const g = collect(R2, `r${p.i}`, CONFIRM), worse = g.stranded || g.left ? null : worsePcts({ mean: g.mean, ref: ref!.mean, left: 0 }); return { size: p.size, label: p.label, screenWorsePct: p.worse, worsePct: worse, detail: detail(g) }; });
      const ok = (p: (typeof checked)[number], line: number) => !!p.worsePct && p.worsePct.every(w => w < line);
      const best12 = checked.filter(p => ok(p, MARGIN)).sort((p, q) => p.size - q.size)[0], best15 = checked.filter(p => ok(p, BORDERLINE)).sort((p, q) => p.size - q.size)[0];
      const pick = best12 ?? best15;
      r.repair = pick ? { status: best12 ? 'under12' : 'close', label: best12 ? pick.label : `${pick.label} (close to the limit)`, size: pick.size, worsePct: pick.worsePct, detail: pick.detail, tried: opts.length, checked }
        : { status: 'none', label: 'No repair found', tried: opts.length, checked, why: passing.length ? 'none held on the 20 crowds' : `none was under ${BORDERLINE}% on the 3 screening crowds` };
    }
    const out = {
      venue: v.name, testLayout: v.testLayout, people: L.spawns.reduce((a, q) => a + q.count, 0), minutes: +((Date.now() - vt) / 60000).toFixed(1),
      approved: { screenMean: Object.fromEntries(HN.map((h, hi) => [h, s.ref.mean[hi]])), confirmMean: ref ? Object.fromEntries(HN.map((h, hi) => [h, ref.mean[hi]])) : null },
      singlesTested: mods.length, singlesKept: s.singles.filter(x => x.kept).length, skipped: s.skipped,
      singles: s.singles.map(x => ({ change: x.m.label, item: x.m.item, kept: x.kept, worsePct: x.worse, peopleLeft: x.c.left, noWayOut: x.c.stranded })),
      pairsTested: s.pairs.length, candidates: cands.length, blockedPairs: blocked.length, confirmedClashes: rechecks.filter(r => r.confirmed).length,
      rechecks: rechecks.map(({ a, b, ...r }) => r), allCandidates: cands.map(({ a, b, ...r }) => r), blocked: blocked.map(({ a, b, ...r }) => r),
    };
    results.push(out);
    const slug = v.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const path = saveNew(o.out!, ['scout', o.tag, slug, stamp(started)].filter(Boolean).join('-'), json(header({ venue: out })));
    const best = out.rechecks.find(r => r.confirmed);
    console.log(`${v.name}: ${out.pairsTested} pairs, ${out.candidates} candidates, ${out.blockedPairs} blocked, ${out.confirmedClashes} confirmed${best ? `; best: ${best.changes.join(' + ')} ${pct(best.pair.avoidQueues.worsePct)} / ${pct(best.pair.shortestWay.worsePct)}, ${best.distanceM} m apart; repair: ${best.repair.label}` : ''}. Saved ${path} (${out.minutes} min)`);
  }
  pool.forEach(w => w.terminate());
  if (chosen.length > 1) {
    const path = saveNew(o.out!, ['scout', o.tag, stamp(started)].filter(Boolean).join('-'), json(header({ durationMin: +((Date.now() - t0) / 60000).toFixed(1), cpuMin: +(cpuMs / 60000).toFixed(1), venues: results })));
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
