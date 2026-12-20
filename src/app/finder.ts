import type { Layout } from '../sim/types.ts';
import { search, runs, type Done, type Found, type Job } from '../sim/search.ts';
export type { Found, Result } from '../sim/search.ts';
export class Cancelled extends Error {}

/** Runs the search across background workers so the page never freezes. */
export class Finder {
  private pool: Worker[] = []; private stopped = false; private reject: ((e: Error) => void) | null = null;
  cancel() { this.stopped = true; this.pool.forEach(w => w.terminate()); this.pool = []; this.reject?.(new Cancelled()); }
  private run(jobs: Job[], tick: () => void) {
    return new Promise<Done[]>((ok, no) => {
      this.reject = no;
      if (this.stopped) return no(new Cancelled());
      const out: Done[] = []; let next = 0;
      for (const w of this.pool) {
        const give = () => { if (next < jobs.length) w.postMessage(jobs[next++]); };
        w.onmessage = e => { out.push(e.data); tick(); if (out.length === jobs.length) ok(out); else give(); };
        w.onerror = e => no(new Error(e.message));
        give();
      }
    });
  }
  async find(layout: Layout, progress: (p: number) => void): Promise<Found> {
    const n = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1)), total = runs(layout); let done = 0;
    this.pool = Array.from({ length: n }, () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
    try { return await search(layout, jobs => this.run(jobs, () => progress(++done / total))); }
    finally { this.pool.forEach(w => w.terminate()); this.pool = []; this.reject = null; }
  }
}
