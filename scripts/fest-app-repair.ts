// The College fest exit event: stall A (1 x 2 m at x 30 to 31, y 12 to 14) added, then stall B (x 30 to 31, y 16 to 18).
// Asks the app's own testChange and findRepair, unchanged, with their normal crowds and both walking habits, what they say,
// and saves the app's repair as a clash file for scripts/fest-strength.ts --clash. Rules: docs/fest-app-repair-rules.md.
// Exit code 2 if the app's repair is not "move stall B 1 m down" (the strength run must then not start).
// Usage: node scripts/fest-app-repair.ts [--workers 10] [--tag after-engine-fixes]
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { assess, type Risk } from '../src/sim/risk.ts';
import { PARAMS, rainy } from '../src/sim/params.ts';
import { changeTester, CROWDS, FIRST, type RunJobs, type SimJob } from '../src/sim/test-change.ts';
import { isClash } from '../src/sim/clashes.ts';
import { repairFinder } from '../src/sim/repair.ts';
import { Crowds } from '../src/sim/crowds.ts';
import type { Change, TestResult, RepairAnswer } from '../src/sim/changes.ts';
import { VENUES } from '../src/app/venues.ts';
import { gitState, json, saveNew, stamp } from './results-lib.ts';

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

  const chosen = JSON.parse(readFileSync('data/fest-chosen-clash.json', 'utf8'));
  const A: Change = chosen.first, B: Change = chosen.second, plan1 = VENUES.find(v => v.id === 'fest')!.layout;
  const crowds = new Crowds(run, FIRST), test = changeTester(crowds), repair = repairFinder(crowds);
  const short = (r: TestResult) => ({ verdict: r.verdict, habits: r.habits.map(h => ({ habit: h.habit, worsePct: h.worsePct, stuck: h.stuck, plan1Stuck: h.plan1Stuck, verdict: h.verdict })), itemsInvolved: r.itemsInvolved?.map(i => i.itemId) ?? [] });
  const say = (s: string) => console.log(`${((Date.now() - t0) / 60000).toFixed(1)} min  ${s}`);

  const aAlone = await test(plan1, [], A), bAlone = await test(plan1, [], B), ab = await test(plan1, [A], B);
  say(`A alone ${aAlone.verdict}, B alone ${bAlone.verdict}, A then B ${ab.verdict}`);
  const fix: RepairAnswer = await repair(plan1, [A, B]);
  const answer = 'none' in fix ? { none: true } : { repair: fix.repair, closeToLimit: fix.closeToLimit, result: short(fix.result), roomier: fix.roomier ? { repair: fix.roomier.repair, result: short(fix.roomier.result) } : null };
  const r = 'none' in fix ? null : fix.repair;
  const expected = !!r && r.kind === 'move' && r.itemId === 'stall B' && r.dx === 0 && r.dy === 1;
  say(`app's repair: ${JSON.stringify(answer).slice(0, 400)}`);
  const path = saveNew('results', `fest-app-repair-${o.tag}-${stamp(new Date())}`, json({
    what: "The app's own testChange and findRepair, unchanged, on the College fest exit event: stall A added, then stall B. Its normal crowds and both habits.",
    rules: 'docs/fest-app-repair-rules.md', tag: o.tag, git, node: process.version, crowds: CROWDS, firstSeed: FIRST,
    changes: { A, B }, aAlone: short(aAlone), bAlone: short(bAlone), aThenB: short(ab), isClash: isClash(aAlone, bAlone, ab),
    appRepair: answer, isMoveStallB1mDown: expected,
    clashFileForStrength: r ? { name: `stall A at x 30 to 31, y 12 to 14, then stall B at x 30 to 31, y 16 to 18; the app's repair: ${r.label}`, first: A, second: B, repaired: [A, B, r] } : null,
  }));
  say(`Saved ${path}`);
  if (r) say(`Saved ${saveNew('results', `fest-app-repair-clash-${o.tag}-${stamp(new Date())}`, json({ name: `stall A at x 30 to 31, y 12 to 14, then stall B at x 30 to 31, y 16 to 18; the app's repair: ${r.label}`, from: path, first: A, second: B, repaired: [A, B, r] }))}`);
  pool.forEach(w => w.terminate());
  process.exit(expected ? 0 : 2);
}
