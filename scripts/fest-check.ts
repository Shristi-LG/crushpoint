// Checks the app's own testChange, findClashes and findRepair on the clash our search found on College fest exit:
// the front barricade moved 1 m down, and a 1 x 2 m stall at x 29 to 30, y 19.5 to 21.5. Uses the app code unchanged,
// with its normal 20 crowds and both walking habits, and saves everything to a new dated file in results/.
// Usage: node scripts/fest-check.ts [--workers 10] [--tag after-engine-fixes]
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { assess, type Risk } from '../src/sim/risk.ts';
import { PARAMS, rainy } from '../src/sim/params.ts';
import { changeTester, CROWDS, FIRST, type RunJobs, type SimJob } from '../src/sim/test-change.ts';
import { clashSearch, isClash, SEARCH_FIRST } from '../src/sim/clashes.ts';
import { repairFinder } from '../src/sim/repair.ts';
import { changeList } from '../src/sim/change-list.ts';
import { Crowds } from '../src/sim/crowds.ts';
import type { Change, TestResult, RepairAnswer, Clash } from '../src/sim/changes.ts';
import { VENUES } from '../src/app/venues.ts';
import { gitState, json, saveNew, stamp } from './results-lib.ts';

if (!isMainThread) {
  parentPort!.on('message', (j: SimJob & { k: number }) => parentPort!.postMessage({ k: j.k, risk: assess(j.layout, j.rain ? rainy(PARAMS) : PARAMS, j.seed, j.adapt) }));
} else {
  const { values: o } = parseArgs({ options: { workers: { type: 'string' }, tag: { type: 'string', default: 'after-engine-fixes' } } });
  const W = o.workers ? +o.workers : Math.max(1, availableParallelism() - 2), git = gitState(), t0 = Date.now();
  const pool = Array.from({ length: W }, () => new Worker(fileURLToPath(import.meta.url))), idle = [...pool];
  const queue: { job: SimJob; done: (r: Risk) => void }[] = [], waiting = new Map<number, (r: Risk) => void>(); let k = 0, runs = 0;
  const pump = () => { while (idle.length && queue.length) { const w = idle.pop()!, q = queue.shift()!, id = k++; waiting.set(id, q.done); w.postMessage({ ...q.job, k: id }); } };
  for (const w of pool) w.on('message', (m: { k: number; risk: Risk }) => { waiting.get(m.k)!(m.risk); waiting.delete(m.k); idle.push(w); pump(); });
  const run: RunJobs = (jobs, { tick }) => Promise.all(jobs.map(job => new Promise<Risk>(ok => { queue.push({ job, done: r => { runs++; tick(); ok(r); } }); pump(); })));

  const venue = VENUES.find(v => v.id === 'fest')!, plan1 = venue.layout;
  const barrier: Change = { id: 'barrier', kind: 'move', itemId: 'the front barricade', dx: 0, dy: 1, owner: 'police', label: 'Move the front barricade 1 m down' };
  const stall: Change = { id: 'stall', kind: 'addStall', stall: { x: 29, y: 19.5, w: 1, h: 2, name: 'new stall' }, owner: 'stall vendor', label: 'New 1 m by 2 m stall at x 29 to 30, y 19.5 to 21.5' };
  const test = changeTester(run), crowds = new Crowds(run, FIRST), repair = repairFinder(crowds), search = clashSearch(run, crowds, SEARCH_FIRST);
  const short = (r: TestResult) => ({ verdict: r.verdict, worst: r.worst.habit, habits: r.habits.map(h => ({ habit: h.habit, worsePct: h.worsePct, score: h.score, plan1Score: h.plan1Score, stuck: h.stuck, plan1Stuck: h.plan1Stuck, verdict: h.verdict })), itemsInvolved: r.itemsInvolved?.map(i => i.itemId) ?? [] });
  const rep = (a: RepairAnswer) => 'none' in a ? { none: true } : { repair: a.repair, closeToLimit: a.closeToLimit, result: short(a.result), roomier: a.roomier ? { repair: a.roomier.repair, result: short(a.roomier.result) } : null };
  const clash = (c: Clash) => ({ pair: c.pair.map(x => x.label), alone: c.alone.map(short), together: short(c.together) });
  const say = (s: string) => console.log(`${((Date.now() - t0) / 60000).toFixed(1)} min  ${s}`);
  const line = (r: TestResult) => `${r.verdict}  ${r.habits.map(h => `${h.habit} ${h.worsePct === null ? '-' : h.worsePct.toFixed(1) + '%'}${h.stuck > h.plan1Stuck ? ' (stuck)' : ''}`).join(', ')}  items: ${(r.itemsInvolved ?? []).map(i => i.itemId).join(' + ') || '-'}`;

  const out: Record<string, unknown> = {
    what: 'The app\'s own testChange, findClashes and findRepair on the College fest exit clash found by our search (scout +75.0% / +75.3%, repair: barricade 0.5 m more left). App code unchanged.',
    tag: o.tag, git, node: process.version, crowds: CROWDS, firstSeed: FIRST, searchFirstSeed: SEARCH_FIRST, workers: W, changes: { barrier, stall },
  };
  const alone1 = await test(plan1, [], barrier); say(`barrier alone: ${line(alone1)}`);
  const alone2 = await test(plan1, [], stall); say(`stall alone:   ${line(alone2)}`);
  const ab = await test(plan1, [barrier], stall); say(`barrier then stall: ${line(ab)}`);
  const ba = await test(plan1, [stall], barrier); say(`stall then barrier: ${line(ba)}`);
  out.testChange = { barrierAlone: short(alone1), stallAlone: short(alone2), barrierThenStall: short(ab), stallThenBarrier: short(ba), isClashBarrierThenStall: isClash(alone1, alone2, ab), isClashStallThenBarrier: isClash(alone2, alone1, ba) };
  const fixAB = ab.verdict === 'noProblem' ? null : await repair(plan1, [barrier, stall]); if (fixAB) say(`repair, barrier then stall: ${JSON.stringify(rep(fixAB)).slice(0, 300)}`);
  const fixBA = ba.verdict === 'noProblem' ? null : await repair(plan1, [stall, barrier]); if (fixBA) say(`repair, stall then barrier: ${JSON.stringify(rep(fixBA)).slice(0, 300)}`);
  out.findRepair = { barrierThenStall: fixAB ? rep(fixAB) : 'not asked: no problem found', stallThenBarrier: fixBA ? rep(fixBA) : 'not asked: no problem found' };
  // Our own repair from the search, tested with the app: move the barricade 0.5 m more left (after both changes).
  const ours: Change = { id: 'ours', kind: 'move', itemId: 'the front barricade', dx: -0.5, dy: 0, label: 'Move the front barricade 0.5 m left' };
  const oursR = await test(plan1, [barrier, stall], ours); say(`our search's repair (barricade 0.5 m left): ${line(oursR)}`);
  out.ourRepairTestedByApp = short(oursR);
  const two = await search(plan1, [barrier, stall]); say(`findClashes on just these two: ${two.clashes.length} clash(es) ${JSON.stringify(two.tested)}`);
  const list = changeList(plan1), own = await search(plan1, list); say(`findClashes on the app's own list (${list.length} changes): ${own.clashes.length} clash(es) ${JSON.stringify(own.tested)}`);
  out.findClashes = {
    onTheseTwo: { tested: two.tested, clashes: two.clashes.map(clash) },
    onAppList: { listSize: list.length, barrierInList: list.some(c => c.kind === 'move' && c.itemId === 'the front barricade' && c.dx === 0 && c.dy === 1), sameStallInList: list.some(c => c.kind === 'addStall' && c.stall.x === 29 && c.stall.y === 19.5 && c.stall.w === 1 && c.stall.h === 2), tested: own.tested, clashes: own.clashes.map(clash) },
  };
  out.minutes = +((Date.now() - t0) / 60000).toFixed(1); out.runs = runs;
  console.log(`Saved ${saveNew('results', `fest-check-${o.tag}-${stamp(new Date())}`, json(out))}`);
  for (const w of pool) w.terminate();
}
