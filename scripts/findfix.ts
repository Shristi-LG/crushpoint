// Screens every single change with one seed, then re-tests the best five with three unseen seeds.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { assess, type Risk } from '../src/sim/risk.ts';
import { candidates } from '../src/sim/fixes.ts';
import { PARAMS } from '../src/sim/params.ts';
import { festGate } from '../data/fest-gate.ts';
const list = [{ label: 'No change', effort: 0, layout: festGate }, ...candidates(festGate)];
if (isMainThread) {
  const run = async (jobs: { i: number; seed: number }[]) => {
    const out: { i: number; r: Risk }[] = []; let next = 0;
    await Promise.all(Array.from({ length: 8 }, () => new Promise<void>((ok, no) => {
      const w = new Worker(new URL(import.meta.url), { workerData: 0 }), go = () => next < jobs.length ? w.postMessage(jobs[next++]) : (w.terminate(), ok());
      w.on('message', m => { out.push(m); go(); }); w.on('error', no); go();
    })));
    return out;
  };
  const t0 = Date.now(), first = (await run(list.map((_, i) => ({ i, seed: 1 })))).sort((a, b) => a.r.exposure - b.r.exposure);
  console.log('screened', list.length, 'in', Date.now() - t0, 'ms');
  const keep = [0, ...first.filter(f => f.i && !f.r.left).slice(0, 5).map(f => f.i), first[first.length - 1].i].filter((v, k, a) => a.indexOf(v) === k);
  const second = await run(keep.flatMap(i => [21, 22, 23].map(seed => ({ i, seed })))), avg = (i: number, k: keyof Risk) => { const a = second.filter(s => s.i === i).map(s => s.r[k]); return +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1); };
  console.table(keep.map(i => ({ change: list[i].label, exposure: avg(i, 'exposure'), peak: avg(i, 'peak'), clear95: avg(i, 'clearTime'), left: avg(i, 'left'), placed: avg(i, 'placed') })));
  console.log('total', Date.now() - t0, 'ms');
} else parentPort!.on('message', ({ i, seed }) => parentPort!.postMessage({ i, r: assess(list[i].layout, PARAMS, seed) }));
