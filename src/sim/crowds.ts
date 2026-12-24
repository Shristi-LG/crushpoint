// Runs crowds on layouts and remembers every answer, so the same crowd is never simulated twice.
import type { Layout } from './types.ts';
import type { Risk } from './risk.ts';
import { HABITS, type Habit, type Runs } from './changes.ts';

export interface SimJob { layout: Layout; seed: number; adapt: boolean; rain: boolean }
/** Runs every job and answers in the same order. Calls tick once per finished job. Rejects if cancelled. */
export type RunJobs = (jobs: SimJob[], o: { tick: () => void; signal?: AbortSignal }) => Promise<Risk[]>;
export interface Site { layout: Layout; rain: boolean }
export type Both = Record<Habit, Runs>;
type One = { score: number; stuck: number };

/** A bar that only moves forward, even when more work turns up than was expected. */
export class Progress {
  private done = 0; private shown = 0; private expected: number; private tell?: (v: number) => void;
  constructor(expected: number, tell?: (v: number) => void) { this.expected = expected; this.tell = tell; }
  tick = () => { this.done++; const v = Math.min(0.99, this.done / Math.max(this.expected, this.done + 1)); if (v > this.shown) this.tell?.(this.shown = v); };
  end() { this.tell?.(1); }
}
const orCancelled = <T>(p: Promise<T>, signal?: AbortSignal) => signal ? new Promise<T>((ok, no) => {
  const stop = () => no(signal.reason); if (signal.aborted) return stop();
  signal.addEventListener('abort', stop); p.then(ok, no).finally(() => signal.removeEventListener('abort', stop));
}) : p;

export class Crowds {
  private run: RunJobs; private first: number; private kept = new Map<string, Map<string, Promise<One>>>();
  constructor(run: RunJobs, first: number) { this.run = run; this.first = first; }
  private of(s: Site) {
    const k = JSON.stringify([s.layout, s.rain]), m = this.kept.get(k) ?? new Map<string, Promise<One>>();
    this.kept.delete(k); this.kept.set(k, m); // most recently used last
    return m;
  }
  /** The first n crowds on each site. Crowds already run, or being run by another call, are reused. */
  async score(sites: Site[], n: number, o: { signal?: AbortSignal; progress?: Progress; habits?: Habit[] } = {}): Promise<Both[]> {
    const habits = o.habits ?? HABITS;
    for (;;) {
      o.signal?.throwIfAborted();
      const jobs: SimJob[] = [], put: ((batch: Promise<Risk[]>) => void)[] = [], maps = sites.map(s => this.of(s)), claimed = new Set<string>();
      sites.forEach((s, a) => { for (const h of habits) for (let i = 0; i < n; i++) {
        const id = h + i, m = maps[a], at = jobs.length;
        if (m.has(id) || claimed.has(maps.indexOf(m) + id)) continue;
        claimed.add(maps.indexOf(m) + id); jobs.push({ layout: s.layout, seed: this.first + i, adapt: h === 'avoidQueues', rain: s.rain });
        put.push(batch => { const p = batch.then(r => ({ score: r[at].exposure, stuck: r[at].requested - r[at].placed + r[at].left })); m.set(id, p); p.catch(() => { if (m.get(id) === p) m.delete(id); }); });
      } });
      const mine = jobs.length ? this.run(jobs, { tick: o.progress?.tick ?? (() => {}), signal: o.signal }) : Promise.resolve([]);
      put.forEach(f => f(mine));
      const all = maps.map(m => habits.map(h => Array.from({ length: n }, (_, i) => m.get(h + i)!)));
      while (this.kept.size > 200) this.kept.delete(this.kept.keys().next().value!);
      await orCancelled(mine, o.signal);
      let got: One[][][];
      try { got = await orCancelled(Promise.all(all.map(s => Promise.all(s.map(h => Promise.all(h))))), o.signal); }
      catch { continue; } // another call was cancelled while running a crowd we also need: run it ourselves
      return got.map(s => Object.fromEntries(HABITS.map(h => { const r = s[habits.indexOf(h)] ?? []; return [h, { score: r.map(q => q.score), stuck: r.map(q => q.stuck) }]; })) as Both);
    }
  }
}
