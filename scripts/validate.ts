// Compares the simulation with every real run, several random seeds each. Widths not used for tuning are marked HELD-OUT.
// Usage: node scripts/validate.ts [--crowds 5] [--tag after-engine-fixes]
//   Without --tag it writes data/validation.json as before. With --tag it saves a new dated file in results/ with the
//   commit and whether there were uncommitted changes, and leaves data/ alone.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { gitState, json, saveNew, stamp } from './results-lib.ts';
import { runBottleneck } from './bottleneck.ts';
import { PARAMS } from '../src/sim/params.ts';
if (isMainThread) {
  const { values: o } = parseArgs({ options: { crowds: { type: 'string', default: '5' }, tag: { type: 'string' } } });
  const train = [0.9, 1.4, 2.0], seeds = +o.crowds, git = gitState();
  if (git.warning) console.warn(`WARNING: ${git.warning}`);
  const runs = JSON.parse(readFileSync(new URL('../data/bottleneck.json', import.meta.url), 'utf8')).runs;
  const jobs = runs.flatMap((r: any, i: number) => Array.from({ length: seeds }, (_, k) => ({ i, r, seed: 11 + k }))), out: any[][] = runs.map(() => []);
  await Promise.all(Array.from({ length: 8 }, (_, k) => new Promise<void>((ok, no) => {
    const w = new Worker(new URL(import.meta.url), { workerData: jobs.filter((_: any, j: number) => j % 8 === k) });
    w.on('message', (m: any[]) => { for (const q of m) out[q.i].push(q.o); ok(); }); w.on('error', no);
  })));
  const mean = (a: number[]) => a.reduce((s, q) => s + q, 0) / a.length, rows = runs.map((r: any, i: number) => {
    const f = out[i].map(o => o.flow), d = out[i].map(o => o.density);
    return { width: r.width, heldOut: !train.includes(r.width), realFlow: r.flow, simFlow: +mean(f).toFixed(2), simFlowMin: +Math.min(...f).toFixed(2), simFlowMax: +Math.max(...f).toFixed(2), realDensity: r.density, simDensity: +mean(d).toFixed(2), jams: out[i].filter(o => !o.done).length };
  });
  const held = rows.filter((r: any) => r.heldOut), mape = (a: string, b: string) => +(100 * mean(held.map((r: any) => Math.abs(r[a] - r[b]) / r[b]))).toFixed(1);
  console.table(rows);
  const summary = { heldOutFlowErrorPct: mape('simFlow', 'realFlow'), heldOutDensityErrorPct: mape('simDensity', 'realDensity'), seeds };
  console.log(summary);
  if (o.tag) console.log(`Saved ${saveNew('results', `validation-${o.tag}-${stamp(new Date())}`, json({ what: 'Simulation against the Jülich gap recordings.', tag: o.tag, git, crowds: seeds, seeds: `${11} to ${10 + seeds}`, params: PARAMS, summary, rows }))}`);
  else writeFileSync(new URL('../data/validation.json', import.meta.url), JSON.stringify({ params: PARAMS, summary, rows }, null, 1));
} else parentPort!.postMessage(workerData.map((j: any) => ({ i: j.i, o: runBottleneck(PARAMS, j.r.width, j.r.length, j.r.n, j.seed) })));
