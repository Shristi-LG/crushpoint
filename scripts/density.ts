// How tightly the simulated crowd ever packs on the example venues: the highest density around anyone, at any moment.
// It measures the engine as it is. It does not say the density is realistic.
// Usage: node scripts/density.ts [--crowds 20] [--tag after-engine-fixes]
//   Prints the table. With --tag it also saves a new dated file in results/ with the commit and whether there were uncommitted changes.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { gitState, json, saveNew, stamp, summary } from './results-lib.ts';
import { assess } from '../src/sim/risk.ts';
import { PARAMS } from '../src/sim/params.ts';
import { VENUES } from '../src/app/venues.ts';
interface Job { v: number; adapt: boolean; seed: number }
interface Done extends Job { peak: number; left: number; seconds: number }
if (isMainThread) {
  const { values: o } = parseArgs({ options: { crowds: { type: 'string', default: '20' }, tag: { type: 'string' } } });
  const n = +o.crowds, git = gitState(), t0 = Date.now(), W = Math.max(1, Math.min(10, availableParallelism() - 1));
  if (!Number.isInteger(n) || n < 1) throw new Error('--crowds must be a whole number, 1 or more');
  if (git.warning) console.warn(`WARNING: ${git.warning}`);
  const jobs: Job[] = VENUES.flatMap((_, v) => [true, false].flatMap(adapt => Array.from({ length: n }, (_, i) => ({ v, adapt, seed: 1 + i })))), done: Done[] = [];
  await Promise.all(Array.from({ length: W }, (_, k) => new Promise<void>((ok, no) => {
    const w = new Worker(new URL(import.meta.url), { workerData: jobs.filter((_, j) => j % W === k) });
    w.on('message', (m: Done[]) => { done.push(...m); ok(); }); w.on('error', no);
  })));
  const round = (v: number) => +v.toFixed(2);
  const rows = VENUES.flatMap((venue, v) => [true, false].map(adapt => {
    const r = done.filter(d => d.v === v && d.adapt === adapt).sort((a, b) => a.seed - b.seed), peaks = r.map(d => d.peak), s = summary(peaks);
    return { venue: venue.name, people: venue.layout.spawns.reduce((t, q) => t + q.count, 0), habit: adapt ? 'avoidQueues' : 'shortestWay', lowest: round(s.lowest), mean: round(s.mean), highest: round(s.highest), highestCrowd: r[peaks.indexOf(s.highest)].seed, peaks: peaks.map(round) };
  }));
  const all = summary(done.map(d => d.peak)), total = { runs: done.length, lowest: round(all.lowest), mean: round(all.mean), highest: round(all.highest), runsOver9: done.filter(d => d.peak > 9).length };
  console.table(rows.map(({ peaks, ...r }) => r)); console.log(total, `${((Date.now() - t0) / 1000).toFixed(0)} s`);
  if (o.tag) console.log(`Saved ${saveNew('results', `density-${o.tag}-${stamp(new Date())}`, json({ what: 'The highest density around anyone at any moment, on the example venues as drawn. It measures the engine; it does not show the density is realistic.', tag: o.tag, git, createdAt: new Date().toISOString(), node: process.version,
    unit: 'people per m2, on 0.5 m cells averaged over 1.5 m by 1.5 m (DensityMap in src/sim/risk.ts), checked every 0.5 s', crowds: n, seeds: `1 to ${n}`, params: PARAMS, total, rows }))}`);
} else parentPort!.postMessage((workerData as Job[]).map(j => { const t = Date.now(), r = assess(VENUES[j.v].layout, PARAMS, j.seed, j.adapt); return { ...j, peak: r.peak, left: r.left, seconds: (Date.now() - t) / 1000 }; }));
