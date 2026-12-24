import type { Risk } from '../sim/risk.ts';
import type { RunJobs } from '../sim/test-change.ts';
import { FULL } from './finder.ts';
/** Runs simulations on background workers and stops them all at once if cancelled. */
export const runJobs: RunJobs = (jobs, { tick, signal }) => new Promise((ok, no) => {
  const out: Risk[] = Array(jobs.length); let next = 0, done = 0;
  const end = () => { pool.forEach(w => w.terminate()); signal?.removeEventListener('abort', stop); }, stop = () => { end(); no(signal!.reason); };
  const pool = Array.from({ length: Math.min(FULL(), jobs.length) }, () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
  const give = (w: Worker) => { if (next < jobs.length) w.postMessage({ id: next, ...jobs[next++] }); };
  signal?.addEventListener('abort', stop);
  for (const w of pool) {
    w.onerror = e => { end(); no(new Error(e.message)); };
    w.onmessage = e => { out[e.data.id] = e.data.risk; tick(); if (++done === jobs.length) { end(); ok(out); } else give(w); };
    give(w);
  }
});
