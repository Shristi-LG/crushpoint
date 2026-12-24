// Scouts for more clashes on every example venue and test layout. OLD-ENGINE CANDIDATES ONLY: Person A's findClashes
// is the real tool. This stays in scripts/ and is not used by the app.
//
//  1. Where people really pass: run the approved plan once per habit and count people through each 0.5 m square.
//  2. Single changes: 1 x 2 m box stalls (both ways round) where at least 20% of the crowd passes, each barrier moved
//     1, 2 or 3 m four ways, each closed gate opened, each exit locked (only if there is another). Changes that touch a
//     wall, an exit, the crowd area or another item are skipped.
//  3. Each change alone on 3 crowds, both habits. Kept only if less than 12% worse in both habits and nobody is left.
//  4. Pairs of kept changes to two different items, 3 crowds, both habits. A candidate is more than 30% AND at least
//     30 person-minutes worse in both habits. Pairs that leave people inside are listed apart as "blocked".
//  5. The best 5 candidates per venue, re-tested on 20 new crowds with each change alone. Confirmed if the pair is still
//     a clash (rule 4), nobody is left inside, and each change alone is less than 15% worse in both habits.
//
// Usage: node scripts/scout.ts [--estimate] [--stalls 10] [--tag before-engine-fixes] [--note "..."] [--workers N] [--only "Temple lane"]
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
  const K = +o.stalls, W = o.workers ? +o.workers : availableParallelism() - 1;
  const SCREEN = [5001, 5002, 5003], CONFIRM = Array.from({ length: 20 }, (_, i) => 6001 + i), TRAFFIC_SEED = 4999, TOP = 5;
  const HABITS = [true, false], HN = ['avoidQueues', 'shortestWay'];

  // ---------- venues, without duplicates
  const seen = new Set<string>(), venues: { name: string; layout: Layout }[] = [];
  for (const v of [...VENUES.map(v => ({ name: v.name, layout: v.layout })), ...TEN.map(t => ({ name: t.name, layout: t.layout }))]) {
    const key = JSON.stringify(v.layout); if (seen.has(key)) continue; seen.add(key);
    if (!o.only || o.only === v.name) venues.push(v);
  }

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
        if (done === jobs.length || s - shown >= 15) { shown = s; console.log(`  ${what}: ${done}/${jobs.length} runs, ${s.toFixed(0)} s, about ${(s / done * (jobs.length - done) / 60).toFixed(1)} min left`); }
        go();
      });
      w.on('error', no); go();
    })));
    return out;
  }
  const t0 = Date.now();

  // ---------- 1. where people pass
  const traffic = await run(venues.flatMap((v, vi) => HABITS.map(a => ({ k: `t|${vi}|${a}`, layout: v.layout, seed: TRAFFIC_SEED, adapt: a, traffic: true }))), 'walkways');

  // ---------- 2. single changes
  const plan = venues.map((v, vi) => {
    const L = v.layout, mods: Mod[] = [], skipped: Record<string, number> = {};
    const skip = (why: string) => { skipped[why] = (skipped[why] ?? 0) + 1; };
    L.walls.forEach((w, i) => {
      const name = w.name ?? `barrier ${i + 1}`, mid = (dx = 0, dy = 0): [number, number] => [(w.x1 + w.x2) / 2 + dx, (w.y1 + w.y2) / 2 + dy];
      if (w.kind === 'gate') mods.push({ item: `wall:${i}`, kind: 'open', label: `Open ${name}`, point: mid(), wall: i });
      if (w.kind !== 'barricade') return;
      for (const s of [1, 2, 3]) for (const [dx, dy, way] of [[s, 0, 'right'], [-s, 0, 'left'], [0, s, 'down'], [0, -s, 'up']] as [number, number, string][]) {
        const p = moveProblem(L, i, dx, dy);
        if (p) skip(`barrier move ${p}`); else mods.push({ item: `wall:${i}`, kind: 'move', label: `Move ${name} ${s} m ${way}`, point: mid(dx, dy), wall: i, dx, dy });
      }
    });
    if (L.exits.length > 1) L.exits.forEach((e, k) => mods.push({ item: `exit:${k}`, kind: 'lock', label: `Lock exit ${k + 1} (x ${e.x} to ${e.x + e.w}, y ${e.y} to ${e.y + e.h})`, point: [e.x + e.w / 2, e.y + e.h / 2], exit: k }));
    // stalls where at least 20% of the crowd passes in either habit, the busiest first, at least 3 m apart
    const nx = Math.ceil(L.width / G), ny = Math.ceil(L.height / G), share = new Float32Array(nx * ny);
    for (const a of HABITS) { const t = traffic.get(`t|${vi}|${a}`)!; for (let c = 0; c < share.length; c++) share[c] = Math.max(share[c], t.counts![c] / Math.max(1, t.placed!)); }
    const stalls: Mod[] = [];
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
      skipped[`stall spots in walkways not used (spacing or limit of ${K})`] = (skipped[`stall spots in walkways not used (spacing or limit of ${K})`] ?? 0) + spots.length - picked.length;
      for (const s of picked) stalls.push({ item: `stall:${s.box.x1},${s.box.y1},${way}`, kind: 'stall', label: `Stall ${bw} x ${bh} m at x ${s.box.x1} to ${s.box.x2}, y ${s.box.y1} to ${s.box.y2} (${Math.round(s.pass * 100)}% of the crowd passes here)`, point: [(s.box.x1 + s.box.x2) / 2, (s.box.y1 + s.box.y2) / 2], box: s.box });
    }
    mods.push(...stalls);
    return { v, mods, skipped };
  });

  // ---------- 3. each change alone, 3 crowds, both habits
  const jobsFor = (vi: number, id: string, layout: Layout, seeds: number[]) => HABITS.flatMap(a => seeds.map(seed => ({ k: `${vi}|${id}|${a}|${seed}`, layout, seed, adapt: a })));
  const A = await run(plan.flatMap(({ v, mods }, vi) => [...jobsFor(vi, 'ref', v.layout, SCREEN), ...mods.flatMap((m, mi) => jobsFor(vi, `s${mi}`, applyMods(v.layout, [m]), SCREEN))]), 'single changes');
  const collect = (res: Map<string, Reply>, vi: number, id: string, seeds: number[]) => {
    const per = HABITS.map(a => seeds.map(s => res.get(`${vi}|${id}|${a}|${s}`)!));
    const stranded = per.flat().some(r => r.stranded), scores = per.map(rs => rs.map(r => r.risk?.exposure ?? NaN)), left = per.flat().reduce((n, r) => n + (r.stranded ?? r.risk!.left), 0);
    return { stranded, scores, left, mean: scores.map(s => summary(s).mean) };
  };
  const msPer = plan.map((_, vi) => { const r = [...A.values()].filter(q => q.k.startsWith(`${vi}|`) && q.risk); return r.reduce((s, q) => s + q.ms, 0) / Math.max(1, r.length); });
  const screened = plan.map(({ v, mods }, vi) => {
    const ref = collect(A, vi, 'ref', SCREEN);
    const singles = mods.map((m, mi) => { const c = collect(A, vi, `s${mi}`, SCREEN), st: Stats = { mean: c.mean, ref: ref.mean, left: c.left }; return { m, mi, c, worse: c.stranded ? null : worsePcts(st), kept: !c.stranded && fineAlone(st, RULES.singleUnderPct) }; });
    const kept = singles.filter(s => s.kept), pairs: [number, number][] = [];
    for (let a = 0; a < kept.length; a++) for (let b = a + 1; b < kept.length; b++) if (pairOk(v.layout, kept[a].m, kept[b].m)) pairs.push([kept[a].mi, kept[b].mi]);
    return { ref, singles, pairs };
  });

  // ---------- estimate
  const runsB = screened.map(s => s.pairs.length * SCREEN.length * HABITS.length), runsC = screened.map(() => (1 + TOP * 3) * CONFIRM.length * HABITS.length);
  const estMin = (runs: number[]) => runs.reduce((s, n, vi) => s + n * msPer[vi], 0) / W / 60000;
  console.table(plan.map((p, vi) => ({ venue: p.v.name, people: p.v.layout.spawns.reduce((s, q) => s + q.count, 0), singles: p.mods.length, stalls: p.mods.filter(m => m.kind === 'stall').length, kept: screened[vi].singles.filter(s => s.kept).length, pairs: screened[vi].pairs.length, 'sec/run': +(msPer[vi] / 1000).toFixed(2), 'pairs min': +(runsB[vi] * msPer[vi] / W / 60000).toFixed(1) })));
  console.log(`So far ${((Date.now() - t0) / 60000).toFixed(1)} min. Estimate for the rest: pairs ${estMin(runsB).toFixed(0)} min + re-tests at most ${estMin(runsC).toFixed(0)} min, on ${W} workers.`);
  if (o.estimate) { pool.forEach(w => w.terminate()); process.exit(0); }

  // ---------- 4. pairs
  const B = await run(screened.flatMap((s, vi) => s.pairs.flatMap(([a, b]) => jobsFor(vi, `p${a}-${b}`, applyMods(plan[vi].v.layout, [plan[vi].mods[a], plan[vi].mods[b]]), SCREEN))), 'pairs');
  const dist = (a: Mod, b: Mod) => +Math.hypot(a.point[0] - b.point[0], a.point[1] - b.point[1]).toFixed(1);
  const found = screened.map((s, vi) => {
    const mods = plan[vi].mods, cands: any[] = [], blocked: any[] = [];
    for (const [a, b] of s.pairs) {
      const c = collect(B, vi, `p${a}-${b}`, SCREEN), row = { a, b, changes: [mods[a].label, mods[b].label], distanceM: dist(mods[a], mods[b]), mean: c.mean, worsePct: c.stranded ? null : worsePcts({ mean: c.mean, ref: s.ref.mean, left: c.left }), peopleLeft: c.left, noWayOut: c.stranded };
      if (c.stranded || c.left > 0) blocked.push(row);
      else if (isClash({ mean: c.mean, ref: s.ref.mean, left: 0 })) cands.push(row);
    }
    cands.sort((p, q) => Math.min(...q.worsePct) - Math.min(...p.worsePct));
    return { cands, blocked };
  });

  // ---------- 5. re-test the best 5 on 20 new crowds, with each change alone
  const C = await run(found.flatMap((f, vi) => {
    const top = f.cands.slice(0, TOP), alone = [...new Set(top.flatMap(c => [c.a, c.b]))], L = plan[vi].v.layout, mods = plan[vi].mods;
    return top.length ? [...jobsFor(vi, 'ref', L, CONFIRM), ...alone.flatMap(mi => jobsFor(vi, `s${mi}`, applyMods(L, [mods[mi]]), CONFIRM)), ...top.flatMap(c => jobsFor(vi, `p${c.a}-${c.b}`, applyMods(L, [mods[c.a], mods[c.b]]), CONFIRM))] : [];
  }), 're-tests');
  const detail = (vi: number, id: string, ref: ReturnType<typeof collect>) => {
    const c = collect(C, vi, id, CONFIRM);
    return Object.fromEntries(HN.map((h, hi) => [h, { scores: c.scores[hi], ...summary(c.scores[hi]), worsePct: c.stranded ? null : worsePcts({ mean: c.mean, ref: ref.mean, left: 0 })[hi], heldOn: c.stranded ? null : heldOn(c.scores[hi], ref.scores[hi]), of: CONFIRM.length }])) as any;
  };
  const venuesOut = plan.map((p, vi) => {
    const f = found[vi], s = screened[vi], top = f.cands.slice(0, TOP);
    const ref = top.length ? collect(C, vi, 'ref', CONFIRM) : null;
    const rechecks = top.map(c => {
      const pair = collect(C, vi, `p${c.a}-${c.b}`, CONFIRM), A1 = collect(C, vi, `s${c.a}`, CONFIRM), B1 = collect(C, vi, `s${c.b}`, CONFIRM);
      const st = (x: typeof pair): Stats => ({ mean: x.mean, ref: ref!.mean, left: x.left });
      const confirmed = !pair.stranded && pair.left === 0 && isClash(st(pair)) && !A1.stranded && !B1.stranded && fineAlone(st(A1), RULES.confirmAloneUnderPct) && fineAlone(st(B1), RULES.confirmAloneUnderPct);
      return { changes: c.changes, distanceM: c.distanceM, confirmed, peopleLeftInside: { pair: pair.left, first: A1.left, second: B1.left },
        pair: detail(vi, `p${c.a}-${c.b}`, ref!), first: detail(vi, `s${c.a}`, ref!), second: detail(vi, `s${c.b}`, ref!) };
    });
    return {
      venue: p.v.name, people: p.v.layout.spawns.reduce((a, q) => a + q.count, 0),
      approved: { screenMean: Object.fromEntries(HN.map((h, hi) => [h, s.ref.mean[hi]])), confirmMean: ref ? Object.fromEntries(HN.map((h, hi) => [h, ref.mean[hi]])) : null },
      singlesTested: p.mods.length, singlesKept: s.singles.filter(x => x.kept).length, skipped: p.skipped,
      singles: s.singles.map(x => ({ change: x.m.label, item: x.m.item, kept: x.kept, worsePct: x.worse, peopleLeft: x.c.left, noWayOut: x.c.stranded })),
      pairsTested: s.pairs.length, candidates: f.cands.length, blockedPairs: f.blocked.length,
      confirmedClashes: rechecks.filter(r => r.confirmed).length,
      rechecks, allCandidates: f.cands.map(({ a, b, ...r }) => r), blocked: f.blocked.map(({ a, b, ...r }) => r),
    };
  });
  pool.forEach(w => w.terminate());

  const git = gitState();
  const started = new Date(t0);
  const file = {
    what: 'Clash scout: candidates only. Person A\'s findClashes is the real tool.', format: 1, tag: o.tag ?? null, note: o.note ?? null,
    createdAt: started.toISOString(), durationMin: +((Date.now() - t0) / 60000).toFixed(1), cpuMin: +(cpuMs / 60000).toFixed(1), workers: W, node: process.version,
    git,
    rules: { ...RULES, stallPositionsPerDirection: K, screenSeeds: SCREEN, confirmSeeds: CONFIRM, trafficSeed: TRAFFIC_SEED, topPerVenue: TOP,
      inWords: [
        'Single changes: 1 x 2 m box stalls both ways round where at least 20% of the crowd passes (at most ' + K + ' spots each way, at least 3 m apart, busiest first), each barrier moved 1, 2 or 3 m in four directions, each closed gate opened, each exit locked when there is another.',
        'Skipped: changes that touch a wall, an exit, the starting crowd area, or (in pairs) the other item.',
        'Kept alone: less than 12% worse than the approved plan in both habits on 3 crowds, nobody left inside.',
        'Pairs: only two different items. Candidate: more than 30% AND at least 30 person-minutes worse in both habits on 3 crowds.',
        'Blocked: a pair that leaves people inside (or with no way out at all). Listed apart, not re-tested.',
        'Confirmed: on 20 new crowds the pair is still more than 30% and at least 30 person-minutes worse in both habits, nobody left inside, and each change alone is less than 15% worse in both habits.',
        'Locking an exit removes it as a destination; the opening itself stays in the map.',
        'Distance: metres between the two items (stall centre, moved barrier middle, gate middle, exit centre).',
      ] },
    score: 'Person-minutes spent at 4 or more people per m2. Lower is better.',
    venues: venuesOut,
  };
  const path = saveNew(o.out!, ['scout', o.tag, stamp(started)].filter(Boolean).join('-'), json(file));
  const pct = (n: number | null) => n === null ? 'n/a' : `${n >= 0 ? '+' : ''}${n.toFixed(0)}%`;
  console.table(venuesOut.map(v => {
    const best = v.rechecks.find(r => r.confirmed) ?? v.rechecks[0];
    return { venue: v.venue, singles: `${v.singlesKept}/${v.singlesTested} kept`, pairs: v.pairsTested, candidates: v.candidates, blocked: v.blockedPairs, confirmed: v.confirmedClashes,
      best: best ? `${best.confirmed ? '' : '(not confirmed) '}${best.changes.join(' + ')}` : '-', 'AQ / SW': best ? `${pct(best.pair.avoidQueues.worsePct)} / ${pct(best.pair.shortestWay.worsePct)}` : '-', metres: best?.distanceM ?? '-' };
  }));
  if (git.warning) console.warn(`WARNING: ${git.warning}`);
  else if (git.uncommittedChanges) console.log(`Warning: uncommitted changes (${git.uncommittedFiles.join(', ')}). The file says so.`);
  console.log(`Saved ${path} (${file.durationMin} min)`);
}
