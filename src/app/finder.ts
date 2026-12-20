import type { Layout } from '../sim/types.ts';
import type { Risk } from '../sim/risk.ts';
import { candidates, type Fix } from '../sim/fixes.ts';
export interface Result { fix: Fix; exposure: number; clearTime: number; left: number; change: number }
export interface Found { base: Result; best: Result[]; tried: number }
export class Cancelled extends Error {}

export class Finder {
  private pool: Worker[] = []; private stopped = false; private reject: ((e: Error) => void) | null = null;
  cancel() { this.stopped = true; this.pool.forEach(w => w.terminate()); this.pool = []; this.reject?.(new Cancelled()); }
  private run(jobs: { id: number; layout: Layout; seed: number }[], tick: () => void) {
    return new Promise<{ id: number; risk: Risk }[]>((ok, no) => {
      this.reject = no; if (this.stopped) return no(new Cancelled());
      const out: { id: number; risk: Risk }[] = []; let next = 0;
      for (const w of this.pool) {
        const give = () => { if (next < jobs.length) w.postMessage(jobs[next++]); };
        w.onmessage = e => { out.push(e.data); tick(); if (out.length === jobs.length) ok(out); else give(); };
        w.onerror = e => no(new Error(e.message)); give();
      }
    });
  }
  /** Screen every change once, then re-test the best five on three crowds the screening never saw. */
  async find(layout: Layout, progress: (p: number) => void): Promise<Found> {
    const list: Fix[] = [{ label: 'No change', effort: 0, layout }, ...candidates(layout)];
    const n = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1));
    this.pool = Array.from({ length: n }, () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
    const total = list.length + Math.min(6, list.length) * 3; let done = 0;
    const tick = () => progress(++done / total);
    try {
      const first = await this.run(list.map((f, id) => ({ id, layout: f.layout, seed: 1 })), tick), base = first.find(f => f.id === 0)!.risk;
      const order = (a: Risk, b: Risk) => a.left - b.left || a.exposure - b.exposure;
      const keep = [0, ...first.filter(f => f.id && f.risk.placed === base.placed).sort((a, b) => order(a.risk, b.risk)).slice(0, 5).map(f => f.id)];
      const again = await this.run(keep.flatMap(id => [21, 22, 23].map(seed => ({ id, layout: list[id].layout, seed }))), tick);
      const mean = (id: number, k: keyof Risk) => again.filter(a => a.id === id).reduce((s, a) => s + a.risk[k], 0) / 3;
      const b = mean(0, 'exposure'), res = keep.map(id => ({ fix: list[id], exposure: mean(id, 'exposure'), clearTime: mean(id, 'clearTime'), left: mean(id, 'left'), change: b > 0 ? mean(id, 'exposure') / b - 1 : 0 }));
      const beats = (r: Result) => r.left < res[0].left || (r.left === res[0].left && r.exposure < b * 0.95);
      return { base: res[0], best: res.slice(1).filter(beats).sort((x, y) => x.left - y.left || x.exposure - y.exposure), tried: list.length - 1 };
    } finally { this.pool.forEach(w => w.terminate()); this.pool = []; this.reject = null; }
  }
}
