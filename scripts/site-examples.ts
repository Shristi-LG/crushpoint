// The four example venues on the website (src/site/venues.js). For each venue, steps[0].lay is Plan 1, and every later
// step that shows a percentage is compared with it the way the app's change desk does it: the app's own crowds (20, or 3
// when part of a crowd area has no way out), both walking habits, people left inside, and the app's judge() for the
// verdict. Nothing is scored in a new way: Crowds, traps and judge come from src/sim, unchanged.
// Saves one new result file and prints the page's numbers next to the new ones. Exit code 3 if any differ after
// rounding to whole percent, or any verdict differs.
// Usage: node scripts/site-examples.ts [--workers 10] [--tag after-engine-fixes]
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { assess, type Risk } from '../src/sim/risk.ts';
import { PARAMS, rainy } from '../src/sim/params.ts';
import { CROWDS, FIRST, TRAPPED, traps, type RunJobs, type SimJob } from '../src/sim/test-change.ts';
import { Crowds } from '../src/sim/crowds.ts';
import { judge, type TestResult } from '../src/sim/changes.ts';
import type { Layout } from '../src/sim/types.ts';
import { VENUES } from '../src/site/venues.js';
import { gitState, json, saveNew, stamp } from './results-lib.ts';

/** Fingerprint of a layout as the page holds it, so a test can tell if the page's layouts change after this run. */
export const layoutSha = (l: unknown) => createHash('sha256').update(JSON.stringify(l)).digest('hex');

if (!isMainThread) {
  parentPort!.on('message', (j: SimJob & { k: number }) => parentPort!.postMessage({ k: j.k, risk: assess(j.layout, j.rain ? rainy(PARAMS) : PARAMS, j.seed, j.adapt) }));
} else {
  const { values: o } = parseArgs({ options: { workers: { type: 'string' }, tag: { type: 'string', default: 'after-engine-fixes' } } });
  const git = gitState();
  if (git.uncommittedChanges !== false) { console.error('Refusing to run: commit everything first.', git.uncommittedFiles); process.exit(1); }
  const W = o.workers ? +o.workers : Math.max(1, availableParallelism() - 2), t0 = Date.now();
  const pool = Array.from({ length: W }, () => new Worker(fileURLToPath(import.meta.url))), idle = [...pool];
  const queue: { job: SimJob; done: (r: Risk) => void }[] = [], waiting = new Map<number, (r: Risk) => void>(); let k = 0;
  const pump = () => { while (idle.length && queue.length) { const w = idle.pop()!, q = queue.shift()!, id = k++; waiting.set(id, q.done); w.postMessage({ ...q.job, k: id }); } };
  for (const w of pool) w.on('message', (m: { k: number; risk: Risk }) => { waiting.get(m.k)!(m.risk); waiting.delete(m.k); idle.push(w); pump(); });
  const run: RunJobs = (jobs, { tick }) => Promise.all(jobs.map(job => new Promise<Risk>(ok => { queue.push({ job, done: r => { tick(); ok(r); } }); pump(); })));
  const crowds = new Crowds(run, FIRST);
  const say = (s: string) => console.log(`${((Date.now() - t0) / 60000).toFixed(1)} min  ${s}`);
  const short = (r: TestResult) => ({ verdict: r.verdict, worstHabit: r.worst.habit, worsePct: r.worst.worsePct, heldOn: r.heldOn, habits: r.habits.map(h => ({ habit: h.habit, score: h.score, plan1Score: h.plan1Score, worsePct: h.worsePct, stuck: h.stuck, plan1Stuck: h.plan1Stuck, verdict: h.verdict })) });
  const whole = (p: number | null | undefined) => p === null || p === undefined ? null : Math.round(p);

  const steps = [];
  for (const v of VENUES as { id: string; name: string; steps: { name: string; lay: Layout; pct?: number; verdict?: string }[] }[]) {
    const plan1 = v.steps[0].lay;
    for (const [i, s] of v.steps.entries()) {
      if (i === 0 || s.pct === undefined) continue;
      const trapped = traps(s.lay), n = trapped ? TRAPPED : CROWDS;
      const [base, now] = await crowds.score([{ layout: plan1, rain: false }, { layout: s.lay, rain: false }], n), r = judge(base, now);
      const matches = whole(r.worst.worsePct) === whole(s.pct) && r.verdict === s.verdict;
      steps.push({ venue: v.id, venueName: v.name, step: i, name: s.name, crowds: n, trapped, plan1Sha: layoutSha(plan1), layoutSha: layoutSha(s.lay),
        page: { pct: s.pct, verdict: s.verdict }, result: short(r), matches });
      say(`${v.name}, ${s.name}: page ${s.pct}% ${s.verdict}; now ${r.worst.worsePct === null ? 'n/a' : r.worst.worsePct.toFixed(1)}% ${r.verdict}, held on ${r.heldOn.crowds} of ${r.heldOn.of}${matches ? '' : '  <-- DIFFERS'}`);
    }
  }
  pool.forEach(w => w.terminate());
  const allMatch = steps.every(s => s.matches);
  const path = saveNew('results', `site-examples-${o.tag}-${stamp(new Date())}`, json({
    what: "The website's four example venues (src/site/venues.js): each later step compared with that venue's steps[0].lay as Plan 1, the change desk's way: its crowds, both habits, people left inside, judge(). Percent shown is the worse habit's.",
    script: 'scripts/site-examples.ts', tag: o.tag, git, node: process.version, crowds: `${CROWDS} (${TRAPPED} when the map traps people)`, firstSeed: FIRST,
    habits: 'both (avoidQueues, shortestWay); the worse one decides', rain: false, matchRule: 'same verdict, and the same whole percent after rounding',
    allMatch, minutes: +((Date.now() - t0) / 60000).toFixed(1), workers: W, steps,
  }));
  say(`Saved ${path}`);
  process.exit(allMatch ? 0 : 3);
}
