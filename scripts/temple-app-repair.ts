// The Temple lane example: the shoe-stall barrier moved 3 m right and a 1 x 2 m stall at x 28.5 to 29.5, y 12 to 14, in both orders.
// Asks the app's own testChange and findRepair, unchanged, with their normal crowds and both walking habits, what they say,
// and saves the app's repair as a clash file for scripts/fest-strength.ts --clash. Rules: docs/temple-app-repair-rules.md.
// Exit code 2 if in neither order the app's repair is "move the shoe-stall barrier 2 m up" (the strength run must then not start).
// Usage: node scripts/temple-app-repair.ts [--workers 10] [--tag after-engine-fixes]
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { assess, type Risk } from '../src/sim/risk.ts';
import { PARAMS, rainy } from '../src/sim/params.ts';
import { changeTester, CROWDS, FIRST, type RunJobs, type SimJob } from '../src/sim/test-change.ts';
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

  const plan1 = VENUES.find(v => v.id === 'temple')!.layout;
  const barrier: Change = { id: 'barrier', kind: 'move', itemId: 'the shoe-stall barrier', dx: 3, dy: 0, owner: 'police', label: 'Move the shoe-stall barrier 3 m right' };
  const stall: Change = { id: 'stall', kind: 'addStall', stall: { x: 28.5, y: 12, w: 1, h: 2, name: 'the new stall' }, owner: 'stall vendor', label: 'New 1 x 2 m stall at x 28.5 to 29.5, y 12 to 14' };
  const crowds = new Crowds(run, FIRST), test = changeTester(crowds), repair = repairFinder(crowds);
  const short = (r: TestResult) => ({ verdict: r.verdict, habits: r.habits.map(h => ({ habit: h.habit, worsePct: h.worsePct, stuck: h.stuck, plan1Stuck: h.plan1Stuck, verdict: h.verdict })), itemsInvolved: r.itemsInvolved?.map(i => i.itemId) ?? [] });
  const say = (s: string) => console.log(`${((Date.now() - t0) / 60000).toFixed(1)} min  ${s}`);
  const isExpected = (r: Change | null) => !!r && r.kind === 'move' && r.itemId === 'the shoe-stall barrier' && r.dx === 0 && r.dy === -2;
  const bAlone = await test(plan1, [], barrier), sAlone = await test(plan1, [], stall);
  const orders: Record<string, unknown> = {}; let chosen: { first: Change; second: Change; r: Change; order: string } | null = null;
  for (const [order, first, second] of [['barrier then stall', barrier, stall], ['stall then barrier', stall, barrier]] as const) {
    const both = await test(plan1, [first], second), fix: RepairAnswer = await repair(plan1, [first, second]);
    const answer = 'none' in fix ? { none: true } : { repair: fix.repair, closeToLimit: fix.closeToLimit, result: short(fix.result), roomier: fix.roomier ? { repair: fix.roomier.repair, result: short(fix.roomier.result) } : null };
    const r = 'none' in fix ? null : fix.repair;
    orders[order] = { together: short(both), appRepair: answer, isMoveBarrier2mUp: isExpected(r) };
    say(`${order}: together ${both.verdict}; app's repair ${JSON.stringify(answer).slice(0, 300)}`);
    if (!chosen && r && isExpected(r)) chosen = { first, second, r, order };
  }
  const path = saveNew('results', `temple-app-repair-${o.tag}-${stamp(new Date())}`, json({
    what: "The app's own testChange and findRepair, unchanged, on the Temple lane example (barrier 3 m right, stall at x 28.5), in both orders. Its normal crowds and both habits.",
    rules: 'docs/temple-app-repair-rules.md', tag: o.tag, git, node: process.version, crowds: CROWDS, firstSeed: FIRST,
    changes: { barrier, stall }, barrierAlone: short(bAlone), stallAlone: short(sAlone), orders, strengthUses: chosen?.order ?? null,
  }));
  say(`Saved ${path}`);
  if (chosen) say(`Saved ${saveNew('results', `temple-app-repair-clash-${o.tag}-${stamp(new Date())}`, json({ name: `Temple lane: ${chosen.order}; the app's repair: ${chosen.r.label}`, from: path, first: chosen.first, second: chosen.second, repaired: [chosen.first, chosen.second, chosen.r] }))}`);
  pool.forEach(w => w.terminate());
  process.exit(chosen ? 0 : 2);
}
