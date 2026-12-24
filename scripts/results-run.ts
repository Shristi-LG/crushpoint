// Runs one result set on worker threads and saves it to a new dated file. Used by results.ts and results-all.ts.
// This same file is the worker: in a worker thread it only answers jobs.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { execFileSync } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { assess, DENSE, type Risk } from '../src/sim/risk.ts';
import { PARAMS } from '../src/sim/params.ts';
import { cleanLayout } from '../src/sim/check.ts';
import type { Layout, Params } from '../src/sim/types.ts';
import { apply, describe, describeScale, scaled, venueLayout, type ResultSet } from './result-sets.ts';
import { CLASH_PCT, heldOn, json, saveNew, stamp, summary, worsePct } from './results-lib.ts';

export const HABITS = { avoidQueues: true, shortestWay: false } as const;
export type Habit = keyof typeof HABITS;
interface Job { k: string; layout: Layout; params: Params; seed: number; adapt: boolean }

if (!isMainThread) parentPort!.on('message', (j: Job) => parentPort!.postMessage({ k: j.k, risk: assess(j.layout, j.params, j.seed, j.adapt) }));

const git = (...a: string[]) => { try { return execFileSync('git', a, { encoding: 'utf8' }).trim(); } catch { return null; } };

export interface RunOptions { seeds: number[]; habits: Habit[]; tag?: string; note?: string; workers?: number; out: string }
export async function runSet(set: ResultSet, o: RunOptions) {
  // Same checks the app makes on a layout, so a typo in a change cannot run silently.
  const venue = venueLayout(set.venue), layouts = set.layouts.map(l => {
    const lay = apply(venue.layout, l.changes), clean = cleanLayout(lay);
    if (!clean || JSON.stringify(clean) !== JSON.stringify(lay)) throw new Error(`Layout "${l.id}" would be changed by cleanLayout (out of bounds or invalid)`);
    return clean;
  });
  const ref = set.layouts.findIndex(l => l.id === set.reference);
  if (ref < 0) throw new Error(`Reference "${set.reference}" is not in set "${set.id}"`);
  // results/ is left out: a new results file that is not committed yet does not change what was run.
  const dirtyFiles = (git('status', '--porcelain', '--', '.', ':(exclude)results') ?? '').split('\n').filter(Boolean);

  const key = (vi: number, li: number, h: Habit, s: number) => `${vi}|${li}|${h}|${s}`;
  const params = set.variants.map(v => scaled(PARAMS, v.scale));
  const jobs: Job[] = set.variants.flatMap((_, vi) => layouts.flatMap((layout, li) => o.habits.flatMap(h => o.seeds.map(seed => ({ k: key(vi, li, h, seed), layout, params: params[vi], seed, adapt: HABITS[h] })))));
  const W = Math.max(1, Math.min(jobs.length, o.workers ?? availableParallelism() - 1));
  const res = new Map<string, Risk>(), t0 = Date.now(), started = new Date();
  console.log(`${set.id}: ${set.variants.length} case(s) x ${layouts.length} layouts x ${o.habits.length} habits x ${o.seeds.length} crowds = ${jobs.length} runs on ${W} workers${o.tag ? ` [${o.tag}]` : ''}`);
  let next = 0, done = 0;
  await Promise.all(Array.from({ length: W }, () => new Promise<void>((ok, no) => {
    const w = new Worker(fileURLToPath(import.meta.url));
    const go = () => next < jobs.length ? w.postMessage(jobs[next++]) : (w.terminate(), ok());
    w.on('message', (m: { k: string; risk: Risk }) => {
      res.set(m.k, m.risk); done++;
      const s = (Date.now() - t0) / 1000;
      if (process.stdout.isTTY) process.stdout.write(`\r  ${done}/${jobs.length} runs, ${s.toFixed(0)} s, about ${(s / done * (jobs.length - done)).toFixed(0)} s left   `);
      else if (done % Math.max(1, Math.round(jobs.length / 10)) === 0 || done === jobs.length) console.log(`  ${done}/${jobs.length} runs, ${s.toFixed(0)} s`);
      go();
    });
    w.on('error', no); go();
  })));
  if (process.stdout.isTTY) process.stdout.write('\n');

  const variants = set.variants.map((v, vi) => ({
    id: v.id, label: v.label, settings: describeScale(v.scale), scale: v.scale, params: params[vi],
    layouts: set.layouts.map((l, li) => ({
      id: l.id, label: l.label, changes: l.changes.map(describe), changeData: l.changes,
      habits: Object.fromEntries(o.habits.map(h => {
        const r = o.seeds.map(s => res.get(key(vi, li, h, s))!), scores = r.map(q => q.exposure), base = o.seeds.map(s => res.get(key(vi, ref, h, s))!.exposure);
        const sm = summary(scores);
        return [h, {
          scores, ...sm, peopleLeftInside: r.map(q => q.left), crowdsWithPeopleLeft: r.filter(q => q.left > 0).length,
          placed: r.map(q => q.placed), requested: r.map(q => q.requested), clearTime95: r.map(q => q.clearTime), peakDensity: r.map(q => q.peak),
          worsePctThanReference: worsePct(sm.mean, summary(base).mean), worsePctPerCrowd: scores.map((s, i) => worsePct(s, base[i])),
          heldOn: heldOn(scores, base), of: o.seeds.length,
        }];
      })) as Record<Habit, any>,
    })),
  }));

  const file = {
    what: 'CrushPoint results: one venue, several layouts, the same crowds for every layout.', format: 2,
    tag: o.tag ?? null, note: o.note ?? null,
    createdAt: started.toISOString(), createdLocal: started.toString(), durationSec: Math.round((Date.now() - t0) / 1000),
    git: { commit: git('rev-parse', 'HEAD'), branch: git('rev-parse', '--abbrev-ref', 'HEAD'), uncommittedChanges: dirtyFiles.length > 0, uncommittedFiles: dirtyFiles },
    node: process.version, workers: W,
    set: set.id, venue: { id: set.venue, name: venue.name }, notes: set.notes, reference: set.reference,
    score: `Person-minutes spent at ${DENSE} or more people per m2 (assess() in src/sim/risk.ts). Lower is better.`,
    heldOnRule: `Number of crowds on which the layout scored more than ${CLASH_PCT}% worse than "${set.reference}" of the same case, on the same seed and habit.`,
    worsePctNote: 'worsePctThanReference compares the means with the same case\'s reference. null means the reference scored 0 and this layout did not.',
    boxWalls: 'Box walls are written bottom (y1), top (y2), left (x1), right (x2).',
    habitsMeaning: { avoidQueues: 'assess(..., adapt = true): people may switch to a less jammed exit', shortestWay: 'assess(..., adapt = false): everyone keeps the shortest route' },
    seeds: o.seeds, crowds: o.seeds.length, engineParams: PARAMS, maxTimeSec: 600,
    variants,
  };
  const path = saveNew(o.out, [set.id, o.tag, stamp(started)].filter(Boolean).join('-'), json(file));

  const f = (n: number) => n.toFixed(0), pct = (n: number) => Number.isFinite(n) ? `${n >= 0 ? '+' : ''}${n.toFixed(1)}%` : 'n/a';
  const short = { avoidQueues: 'AQ', shortestWay: 'SW' } as const;
  console.table(Object.fromEntries(variants.flatMap(v => v.layouts.map(l => [`${set.variants.length > 1 ? `${v.label} | ` : ''}${l.label}`, Object.fromEntries(o.habits.flatMap(h => {
    const q = l.habits[h];
    return [[`${short[h]} mean`, f(q.mean)], [`${short[h]} range`, `${f(q.lowest)}-${f(q.highest)}`], [`${short[h]} vs ref`, pct(q.worsePctThanReference)], [`${short[h]} held`, `${q.heldOn}/${q.of}`], [`${short[h]} left`, q.crowdsWithPeopleLeft]];
  }))]))));
  if (dirtyFiles.length) console.log(`Warning: uncommitted changes (${dirtyFiles.join(', ')}). The file says so.`);
  console.log(`Saved ${path}`);
  return { path, file };
}
