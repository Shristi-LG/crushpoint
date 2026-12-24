// Runs one venue with a list of named layouts on the same fresh crowds, under both walking habits,
// and saves everything to a new dated file in results/. Every number we quote must come from one of these files.
//
// Usage: node scripts/results.ts <set> [--crowds 20] [--first 1001] [--seeds 401-405] [--habit both|avoidQueues|shortestWay]
//                                      [--tag before-engine-fixes] [--note "words"] [--workers N] [--out results]
// Sets are listed in scripts/result-sets.ts.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { execFileSync } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { assess, DENSE, type Risk } from '../src/sim/risk.ts';
import { PARAMS } from '../src/sim/params.ts';
import { cleanLayout } from '../src/sim/check.ts';
import type { Layout } from '../src/sim/types.ts';
import { SETS, apply, describe, venueLayout } from './result-sets.ts';
import { CLASH_PCT, heldOn, json, parseSeeds, saveNew, stamp, summary, worsePct } from './results-lib.ts';

const HABITS = { avoidQueues: true, shortestWay: false } as const;
type Habit = keyof typeof HABITS;
interface Job { li: number; seed: number; habit: Habit; layout: Layout }

if (!isMainThread) {
  parentPort!.on('message', (j: Job) => parentPort!.postMessage({ li: j.li, seed: j.seed, habit: j.habit, risk: assess(j.layout, PARAMS, j.seed, HABITS[j.habit]) }));
} else {
  const { values: o, positionals } = parseArgs({ allowPositionals: true, options: {
    crowds: { type: 'string', default: '20' }, first: { type: 'string', default: '1001' }, seeds: { type: 'string' },
    habit: { type: 'string', default: 'both' }, tag: { type: 'string' }, note: { type: 'string' },
    workers: { type: 'string' }, out: { type: 'string', default: 'results' },
  } });
  const set = SETS.find(s => s.id === positionals[0]);
  if (!set) { console.error(`Pick a set: ${SETS.map(s => s.id).join(', ')}`); process.exit(1); }
  const seeds = o.seeds ? parseSeeds(o.seeds) : parseSeeds(`${+o.first}-${+o.first + +o.crowds - 1}`);
  const habits: Habit[] = o.habit === 'both' ? ['avoidQueues', 'shortestWay'] : [o.habit as Habit];
  if (!habits.every(h => h in HABITS)) { console.error('--habit must be both, avoidQueues or shortestWay'); process.exit(1); }
  if (o.tag && !/^[a-z0-9-]+$/.test(o.tag)) { console.error('--tag may use only a-z, 0-9 and -'); process.exit(1); }

  // Same checks the app makes on a layout, so a typo in a change cannot run silently.
  const venue = venueLayout(set.venue), layouts = set.layouts.map(l => {
    const lay = apply(venue.layout, l.changes), clean = cleanLayout(lay);
    if (!clean || JSON.stringify(clean) !== JSON.stringify(lay)) throw new Error(`Layout "${l.id}" would be changed by cleanLayout (out of bounds or invalid)`);
    return clean;
  });
  const ref = set.layouts.findIndex(l => l.id === set.reference);
  if (ref < 0) throw new Error(`Reference "${set.reference}" is not in set "${set.id}"`);

  const git = (...a: string[]) => { try { return execFileSync('git', a, { encoding: 'utf8' }).trim(); } catch { return null; } };
  // results/ is left out: a new results file that is not committed yet does not change what was run.
  const dirtyFiles = (git('status', '--porcelain', '--', '.', ':(exclude)results') ?? '').split('\n').filter(Boolean);

  const jobs: Job[] = layouts.flatMap((layout, li) => habits.flatMap(habit => seeds.map(seed => ({ li, seed, habit, layout }))));
  const W = Math.max(1, Math.min(jobs.length, o.workers ? +o.workers : availableParallelism() - 1));
  const res = new Map<string, Risk>(), key = (li: number, h: Habit, s: number) => `${li}|${h}|${s}`;
  const t0 = Date.now(), started = new Date();
  console.log(`${set.id}: ${layouts.length} layouts x ${habits.length} habits x ${seeds.length} crowds = ${jobs.length} runs on ${W} workers${o.tag ? ` [${o.tag}]` : ''}`);
  let next = 0, done = 0;
  await Promise.all(Array.from({ length: W }, () => new Promise<void>((ok, no) => {
    const w = new Worker(fileURLToPath(import.meta.url));
    const go = () => next < jobs.length ? w.postMessage(jobs[next++]) : (w.terminate(), ok());
    w.on('message', (m: { li: number; seed: number; habit: Habit; risk: Risk }) => {
      res.set(key(m.li, m.habit, m.seed), m.risk); done++;
      const s = (Date.now() - t0) / 1000;
      process.stdout.write(`\r  ${done}/${jobs.length} runs, ${s.toFixed(0)} s, about ${(s / done * (jobs.length - done)).toFixed(0)} s left   `);
      go();
    });
    w.on('error', no); go();
  })));
  process.stdout.write('\n');

  const out = set.layouts.map((l, li) => ({
    id: l.id, label: l.label, changes: l.changes.map(describe), changeData: l.changes,
    habits: Object.fromEntries(habits.map(h => {
      const r = seeds.map(s => res.get(key(li, h, s))!), scores = r.map(q => q.exposure), base = seeds.map(s => res.get(key(ref, h, s))!.exposure);
      const sm = summary(scores);
      return [h, {
        scores, ...sm, peopleLeftInside: r.map(q => q.left), crowdsWithPeopleLeft: r.filter(q => q.left > 0).length,
        placed: r.map(q => q.placed), requested: r.map(q => q.requested), clearTime95: r.map(q => q.clearTime), peakDensity: r.map(q => q.peak),
        worsePctThanReference: worsePct(sm.mean, summary(base).mean), worsePctPerCrowd: scores.map((s, i) => worsePct(s, base[i])),
        heldOn: heldOn(scores, base), of: seeds.length,
      }];
    })),
  }));

  const file = {
    what: 'CrushPoint results: one venue, several layouts, the same crowds for every layout.',
    tag: o.tag ?? null, note: o.note ?? null,
    createdAt: started.toISOString(), createdLocal: started.toString(), durationSec: Math.round((Date.now() - t0) / 1000),
    git: { commit: git('rev-parse', 'HEAD'), branch: git('rev-parse', '--abbrev-ref', 'HEAD'), uncommittedChanges: dirtyFiles.length > 0, uncommittedFiles: dirtyFiles },
    node: process.version, workers: W,
    set: set.id, venue: { id: set.venue, name: venue.name }, notes: set.notes, reference: set.reference,
    score: `Person-minutes spent at ${DENSE} or more people per m2 (assess() in src/sim/risk.ts). Lower is better.`,
    heldOnRule: `Number of crowds on which the layout scored more than ${CLASH_PCT}% worse than "${set.reference}" on the same seed and habit.`,
    worsePctNote: 'worsePctThanReference compares the means. null means the reference scored 0 and this layout did not.',
    habitsMeaning: { avoidQueues: 'assess(..., adapt = true): people may switch to a less jammed exit', shortestWay: 'assess(..., adapt = false): everyone keeps the shortest route' },
    seeds, crowds: seeds.length, params: PARAMS, maxTimeSec: 600,
    layouts: out,
  };
  const path = saveNew(o.out!, [set.id, o.tag, stamp(started)].filter(Boolean).join('-'), json(file));

  const f = (n: number) => n.toFixed(0), pct = (n: number) => Number.isFinite(n) ? `${n >= 0 ? '+' : ''}${n.toFixed(0)}%` : 'n/a';
  console.table(Object.fromEntries(out.map(l => [l.label, Object.fromEntries(habits.flatMap(h => {
    const q = l.habits[h];
    return [[`${h} mean`, f(q.mean)], [`${h} range`, `${f(q.lowest)}-${f(q.highest)}`], [`${h} vs ref`, pct(q.worsePctThanReference)], [`${h} held`, `${q.heldOn}/${q.of}`], [`${h} left`, q.crowdsWithPeopleLeft ? `${q.crowdsWithPeopleLeft} crowds` : '0']];
  }))])));
  if (dirtyFiles.length) console.log(`Warning: uncommitted changes (${dirtyFiles.join(', ')}). The file says so.`);
  console.log(`Saved ${path}`);
}
