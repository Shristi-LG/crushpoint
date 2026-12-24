import type { Risk } from '../sim/risk.ts';
import type { RunJobs, SimJob } from '../sim/crowds.ts';
import { FULL } from './finder.ts';
// One set of background workers, shared by every call and kept warm between calls.
interface Batch { left: number; out: Risk[]; tick: () => void; ok: (r: Risk[]) => void; no: (e: unknown) => void }
interface Task { job: SimJob; i: number; batch: Batch }
let queue: Task[] = []; const idle: Worker[] = [], busy = new Map<Worker, Task>();
function pump() {
  while (queue.length && (idle.length || busy.size < FULL())) {
    const w = idle.pop() ?? new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), t = queue.shift()!;
    busy.set(w, t);
    w.onmessage = e => { busy.delete(w); idle.push(w); t.batch.out[t.i] = e.data.risk; t.batch.tick(); if (!--t.batch.left) t.batch.ok(t.batch.out); pump(); };
    w.onerror = e => drop(t.batch, new Error(e.message));
    w.postMessage({ id: t.i, ...t.job });
  }
}
/** Stops one batch at once and lets the others carry on. */
function drop(b: Batch, why: unknown) {
  queue = queue.filter(t => t.batch !== b);
  for (const [w, t] of busy) if (t.batch === b) { w.terminate(); busy.delete(w); }
  b.no(why); pump();
}
export const runJobs: RunJobs = (jobs, { tick, signal }) => new Promise<Risk[]>((ok, no) => {
  if (!jobs.length) return ok([]);
  const stop = () => drop(batch, signal!.reason), end = () => signal?.removeEventListener('abort', stop);
  const batch: Batch = { left: jobs.length, out: Array(jobs.length), tick, ok: r => { end(); ok(r); }, no: e => { end(); no(e); } };
  signal?.addEventListener('abort', stop);
  queue.push(...jobs.map((job, i) => ({ job, i, batch }))); pump();
});
