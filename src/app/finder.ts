import type { Layout } from '../sim/types.ts';
import { search, runs, type Done, type Found, type Job } from '../sim/search.ts';
export type { Found, Result } from '../sim/search.ts';
export class Cancelled extends Error {}
const cores = () => navigator.hardwareConcurrency || 4;
/** Workers to use once someone is waiting for the answer. */
export const FULL = () => Math.max(1, Math.min(10, cores() - 2));
/** Workers for a quiet head start. None on small devices, to spare the battery and the animation. */
export const QUIET = () => cores() >= 8 ? 4 : 0;

/** Searches one layout in background workers. It can start small and grow when the user asks for the answer. */
export class Finder {
  progress = 0; onprogress: (p: number) => void = () => {}; readonly result: Promise<Found>;
  private pool: Worker[] = []; private idle: Worker[] = []; private queue: { job: Job; ok: (d: Done) => void }[] = [];
  private fail!: (e: Error) => void; private done = 0;
  constructor(layout: Layout, workers: number) {
    const total = runs(layout), stop = new Promise<never>((_, no) => { this.fail = no; });
    const run = (jobs: Job[]) => Promise.all(jobs.map(job => new Promise<Done>(ok => { this.queue.push({ job, ok }); this.pump(); })));
    this.grow(workers);
    this.result = Promise.race([search(layout, run), stop]).finally(() => this.close());
    this.result.catch(() => {}); // a head start nobody asked for may fail quietly; whoever awaits result still sees it
    this.count = () => { this.progress = ++this.done / total; this.onprogress(this.progress); };
  }
  private count: () => void;
  grow(n: number) {
    while (this.pool.length < n) {
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      w.onerror = e => this.fail(new Error(e.message)); this.pool.push(w); this.idle.push(w);
    }
    this.pump();
  }
  private pump() {
    while (this.idle.length && this.queue.length) {
      const w = this.idle.pop()!, q = this.queue.shift()!;
      w.onmessage = e => { this.idle.push(w); this.count(); q.ok(e.data); this.pump(); };
      w.postMessage(q.job);
    }
  }
  private close() { this.pool.forEach(w => w.terminate()); this.pool = []; this.idle = []; this.queue = []; }
  cancel() { this.fail(new Cancelled()); this.close(); }
}
