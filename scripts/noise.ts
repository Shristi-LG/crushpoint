// Is a fix really better, or just lucky? Same 12 seeds for each option; prints mean, spread and paired wins.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { assess } from '../src/sim/risk.ts'; import { candidates } from '../src/sim/fixes.ts'; import { PARAMS } from '../src/sim/params.ts'; import { festGate } from '../data/fest-gate.ts';
const all = candidates(festGate), pick = ['Open Gate B', 'Move the front barricade 2 m left', 'Move the front barricade 3 m left', 'Remove the front barricade'];
const opts = [{ label: 'No change', layout: festGate }, ...pick.map(l => all.find(c => c.label === l)!)], S = 12;
if (isMainThread) {
  const e = opts.map(() => new Array<number>(S)), jobs = opts.flatMap((_, i) => Array.from({ length: S }, (_, s) => [i, s]));
  await Promise.all(Array.from({ length: 8 }, (_, k) => new Promise<void>((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: jobs.filter((_, j) => j % 8 === k) }); w.on('message', (m: number[][]) => { for (const [i, s, x] of m) e[i][s] = x; ok(); }); w.on('error', no); })));
  const rm = e[opts.length - 1];
  console.table(opts.map((o, i) => { const m = e[i].reduce((a, b) => a + b) / S; return { change: o.label, mean: +m.toFixed(0), sd: +Math.sqrt(e[i].reduce((a, b) => a + (b - m) ** 2, 0) / (S - 1)).toFixed(0), worst: +Math.max(...e[i]).toFixed(0), beatsRemoving: e[i].filter((x, s) => x < rm[s]).length + '/' + S }; }));
} else parentPort!.postMessage(workerData.map(([i, s]: number[]) => [i, s, assess(opts[i].layout, PARAMS, 100 + s).exposure]));
