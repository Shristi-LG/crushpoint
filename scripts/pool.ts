// A small pool of worker threads that run the crowd engine's own assess() for the job scripts of 25 December.
// Each job may carry its own engine settings (params), so settings checks and rain run through the same pool.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { assess, type Risk } from '../src/sim/risk.ts';
import type { Layout, Params } from '../src/sim/types.ts';

export interface Job { layout: Layout; params: Params; seed: number; adapt: boolean }

if (!isMainThread && process.env.CRUSHPOINT_POOL_WORKER === '1') {
  parentPort!.on('message', (j: Job & { k: number }) => parentPort!.postMessage({ k: j.k, risk: assess(j.layout, j.params, j.seed, j.adapt) }));
}

/** run(jobs) answers in the same order as the jobs. */
export function makePool(size: number) {
  const pool = Array.from({ length: size }, () => new Worker(fileURLToPath(import.meta.url), { env: { ...process.env, CRUSHPOINT_POOL_WORKER: '1' } }));
  const idle = [...pool], queue: { job: Job; done: (r: Risk) => void }[] = [], waiting = new Map<number, (r: Risk) => void>();
  let k = 0, runs = 0;
  const pump = () => { while (idle.length && queue.length) { const w = idle.pop()!, q = queue.shift()!, id = k++; waiting.set(id, q.done); w.postMessage({ ...q.job, k: id }); } };
  for (const w of pool) w.on('message', (m: { k: number; risk: Risk }) => { runs++; waiting.get(m.k)!(m.risk); waiting.delete(m.k); idle.push(w); pump(); });
  return {
    run: (jobs: Job[]) => Promise.all(jobs.map(job => new Promise<Risk>(ok => { queue.push({ job, done: ok }); pump(); }))),
    runs: () => runs,
    close: () => pool.forEach(w => w.terminate()),
  };
}
