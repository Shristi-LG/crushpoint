// The wrong-answer test (rules: scripts/desk-check-rules.md). For each case: the app's answer from Person A's testChange
// (unchanged, 20 crowds) and the right answer from 50 fresh crowds judged by the same judge(). One line per finished case
// is added to a .jsonl file, so a stopped run continues with --resume. At the end a report file is saved.
//
// Usage: node scripts/desk-check.ts --cases-file results/desk-check-cases-20261225.json --count 300 [--tag after-engine-fixes] [--workers N] [--resume <run id>]
//        node scripts/desk-check.ts --cases-file ... --trial      (first 5 cases, prints only timing, saves nothing)
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { appendFileSync, existsSync, readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { assess, type Risk } from '../src/sim/risk.ts';
import { PARAMS, rainy } from '../src/sim/params.ts';
import { changeTester, traps, type RunJobs, type SimJob } from '../src/sim/test-change.ts';
import { applyChanges, judge, HABITS, type Habit, type Runs, type TestResult } from '../src/sim/changes.ts';
import type { Layout } from '../src/sim/types.ts';
import { VENUES } from '../src/app/venues.ts';
import { gitState, json, saveNew, stamp } from './results-lib.ts';
import { report, type Done } from './desk-check-lib.ts';
import type { Case } from './desk-check-cases.ts';

export const TRUTH_FIRST = 8001, TRUTH_CROWDS = 50, AT_ONCE = 4, TRIAL = 5;

if (!isMainThread) {
  parentPort!.on('message', (j: SimJob & { k: number }) => parentPort!.postMessage({ k: j.k, risk: assess(j.layout, j.rain ? rainy(PARAMS) : PARAMS, j.seed, j.adapt) }));
} else {
  const { values: o } = parseArgs({ options: {
    'cases-file': { type: 'string' }, count: { type: 'string', default: '300' }, tag: { type: 'string' }, workers: { type: 'string' },
    resume: { type: 'string' }, trial: { type: 'boolean', default: false }, out: { type: 'string', default: 'results' },
  } });
  if (!o['cases-file']) { console.error('Give --cases-file'); process.exit(1); }
  const list = JSON.parse(readFileSync(o['cases-file'], 'utf8')), all: Case[] = list.cases;
  const count = o.trial ? TRIAL : Math.min(+o.count, all.length), cases = all.slice(0, count);
  const W = o.workers ? +o.workers : Math.max(1, availableParallelism() - 2);

  // ---------- worker pool shared by every case; jobs are queued and answered in order per call
  const pool = Array.from({ length: W }, () => new Worker(fileURLToPath(import.meta.url))), idle = [...pool];
  const queue: { job: SimJob; done: (r: Risk) => void }[] = []; let k = 0;
  const waiting = new Map<number, (r: Risk) => void>();
  const pump = () => { while (idle.length && queue.length) { const w = idle.pop()!, q = queue.shift()!, id = k++; waiting.set(id, q.done); w.postMessage({ ...q.job, k: id }); } };
  for (const w of pool) w.on('message', (m: { k: number; risk: Risk }) => { waiting.get(m.k)!(m.risk); waiting.delete(m.k); idle.push(w); pump(); });
  const run: RunJobs = (jobs, { tick }) => Promise.all(jobs.map(job => new Promise<Risk>(ok => { queue.push({ job, done: r => { tick(); ok(r); } }); pump(); })));
  let runsDone = 0; const countingRun: RunJobs = (jobs, opt) => run(jobs, { ...opt, tick: () => { runsDone++; opt.tick(); } });

  // ---------- the app's answer and the right answer
  const plans = new Map(VENUES.map(v => [v.id, v.layout]));
  const testers = new Map(VENUES.map(v => [v.id, changeTester(countingRun)]));
  const truthBase = new Map<string, Promise<Record<Habit, Runs>>>();
  const runs = async (l: Layout): Promise<Record<Habit, Runs>> => {
    const jobs = HABITS.flatMap(h => Array.from({ length: TRUTH_CROWDS }, (_, i): SimJob => ({ layout: l, seed: TRUTH_FIRST + i, adapt: h === 'avoidQueues', rain: false })));
    const res = await countingRun(jobs, { tick: () => {} });
    return Object.fromEntries(HABITS.map((h, hi) => { const r = res.slice(hi * TRUTH_CROWDS, (hi + 1) * TRUTH_CROWDS); return [h, { score: r.map(q => q.exposure), stuck: r.map(q => q.requested - q.placed + q.left) }]; })) as Record<Habit, Runs>;
  };
  const short = (r: TestResult) => ({ verdict: r.verdict, worstHabit: r.worst.habit, habits: r.habits.map(h => ({ habit: h.habit, score: h.score, plan1Score: h.plan1Score, worsePct: h.worsePct, stuck: h.stuck, plan1Stuck: h.plan1Stuck, verdict: h.verdict })), heldOn: r.heldOn });
  async function one(c: Case): Promise<Done> {
    const plan1 = plans.get(c.venue)!, app = await testers.get(c.venue)!(plan1, c.before, c.change);
    const { layout } = applyChanges(plan1, [...c.before, c.change]);
    let truth: Done['truth'], truthPct: number | null = null, truthResult: unknown = null;
    if (traps(layout)) { truth = 'clash'; truthResult = 'part of the crowd area has no way to any exit (traps): clash without running crowds'; }
    else {
      if (!truthBase.has(c.venue)) truthBase.set(c.venue, runs(plan1));
      const [base, now] = await Promise.all([truthBase.get(c.venue)!, runs(layout)]), r = judge(base, now);
      truth = r.verdict; truthPct = r.worst.worsePct; truthResult = short(r);
    }
    return { id: c.id, venue: c.venue, app: app.verdict, truth, truthPct, appResult: short(app), truthResult, changes: [...c.before, c.change].map(q => q.label) };
  }

  const git = gitState();
  const testChangeCommit = (() => { try { return execFileSync('git', ['log', '-1', '--format=%H', '--', 'src/sim/test-change.ts'], { encoding: 'utf8' }).trim(); } catch { return 'unknown'; } })();
  const runId = o.resume ?? stamp(new Date()), progress = join(o.out!, `desk-check-${[o.tag, runId].filter(Boolean).join('-')}.jsonl`);
  const done: Done[] = [];
  if (!o.trial) {
    mkdirSync(o.out!, { recursive: true });
    if (existsSync(progress)) for (const line of readFileSync(progress, 'utf8').split('\n')) if (line.trim()) done.push(JSON.parse(line));
    console.log(`Run id ${runId}. Progress: ${progress}. ${done.length} cases already done. If this stops, start it again with the same options and --resume ${runId}`);
  }
  const todo = cases.filter(c => !done.some(d => d.id === c.id)), t0 = Date.now();
  let next = 0, finished = 0;
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, todo.length) }, async () => {
    while (next < todo.length) {
      const c = todo[next++], d = await one(c);
      if (!o.trial) { appendFileSync(progress, JSON.stringify(d) + '\n'); done.push(d); }
      finished++;
      const s = (Date.now() - t0) / 1000;
      console.log(`  ${finished}/${todo.length} cases, ${runsDone} runs, ${(s / 60).toFixed(1)} min, about ${(s / finished * (todo.length - finished) / 60).toFixed(0)} min left`);
    }
  }));
  pool.forEach(w => w.terminate());
  const minutes = (Date.now() - t0) / 60000;
  if (o.trial) {
    // Timing only: no answers are shown, so the choice of 300 or 200 cases is made without seeing any results.
    console.log(`Trial: ${TRIAL} cases, ${runsDone} runs, ${minutes.toFixed(1)} min on ${W} workers (${(runsDone / TRIAL).toFixed(0)} runs a case).`);
    console.log(`TRIAL_MINUTES_PER_CASE_PER_WORKER=${(minutes * W / TRIAL).toFixed(3)}`);
    process.exit(0);
  }
  const path = saveNew(o.out!, ['desk-check', o.tag, runId].filter(Boolean).join('-'), json({
    what: 'Wrong-answer test: the app (testChange, 20 crowds) against the right answer (same case, 50 fresh crowds, same judge). This checks the app against its own model, not against real life.',
    rules: 'scripts/desk-check-rules.md', tag: o.tag ?? null, runId, git, testChangeCommit, casesFile: o['cases-file'], casesSeed: list.seed, count,
    appCrowds: 'testChange default (20; 3 when the map traps people), seeds from 7001', truthCrowds: `${TRUTH_CROWDS}, seeds ${TRUTH_FIRST} to ${TRUTH_FIRST + TRUTH_CROWDS - 1}`,
    minutesThisSession: +minutes.toFixed(1), workers: W, report: report(done), cases: done.sort((a, b) => a.id - b.id),
  }));
  console.log(JSON.stringify(report(done), null, 1));
  console.log(`Saved ${path}`);
}
