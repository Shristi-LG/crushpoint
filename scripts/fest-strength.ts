// Job 1, 25 December: how strong is the College fest exit clash? Rules: docs/jobs-25-dec-rules.md (written before running).
// Stall first (1 x 2 m at x 29 to 30, y 19.5 to 21.5), then the front barricade 1 m down. Repair: the barricade 0.5 m left.
// Each engine setting 20% up and 20% down, and rain, on 20 crowds in both habits; then the engine as it is on 50 new crowds.
// Uses the app's own applyChanges, judge and under, unchanged. Resumable: finished parts are kept in a progress file.
// Usage: node scripts/fest-strength.ts --run-id <id> [--workers 10] [--tag after-engine-fixes] [--finish]
// Another venue: --venue temple --clash <file> --rules <rules file>; results are then named <venue>-strength-*.
import { parseArgs } from 'node:util';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { PARAMS, rainy } from '../src/sim/params.ts';
import { applyChanges, judge, under, BORDERLINE, MARGIN, HABITS, type Change, type Runs, type Habit, type TestResult } from '../src/sim/changes.ts';
import type { Layout, Params } from '../src/sim/types.ts';
import { VENUES } from '../src/app/venues.ts';
import { scaled } from './result-sets.ts';
import { gitState, heldOn, json, saveNew, stamp } from './results-lib.ts';
import { makePool } from './pool.ts';

export const SEEDS20 = Array.from({ length: 20 }, (_, i) => 7001 + i), SEEDS50 = Array.from({ length: 50 }, (_, i) => 9001 + i);
const SETTINGS = ['v0', 'T', 'l', 'a', 'D', 'tau'] as const;
export const VARIANTS: { id: string; label: string; params: Params; seeds: number[] }[] = [
  { id: 'base', label: 'Engine as it is', params: PARAMS, seeds: SEEDS20 },
  ...SETTINGS.flatMap(k => [-20, 20].map(p => ({ id: `${k}${p > 0 ? '+' : ''}${p}%`, label: `${k} ${p > 0 ? '+' : ''}${p}%`, params: scaled(PARAMS, { [k]: 1 + p / 100 }), seeds: SEEDS20 }))),
  { id: 'rain', label: 'Rain (our assumption: 30% slower, 10% more space)', params: rainy(PARAMS), seeds: SEEDS20 },
  { id: 'base-50', label: 'Engine as it is, 50 new crowds', params: PARAMS, seeds: SEEDS50 },
];
export const stall: Change = { id: 'stall', kind: 'addStall', stall: { x: 29, y: 19.5, w: 1, h: 2, name: 'new stall' }, owner: 'stall vendor', label: 'New 1 m by 2 m stall at x 29 to 30, y 19.5 to 21.5' };
export const barrier: Change = { id: 'barrier', kind: 'move', itemId: 'the front barricade', dx: 0, dy: 1, owner: 'police', label: 'Move the front barricade 1 m down' };
export const repair: Change = { id: 'repair', kind: 'move', itemId: 'the front barricade', dx: -0.5, dy: 0, owner: 'police', label: 'Move the front barricade 0.5 m left' };
/** --clash <file>: another clash on the same venue, { name, first, second, repaired: Change[] } in the app's own change
 *  format. "stall" and "barrier" below are then the first and second change, whatever they are. */
const clashFile = (() => { const i = process.argv.indexOf('--clash'); return i > 0 ? JSON.parse(readFileSync(process.argv[i + 1], 'utf8')) : null; })();
export const NAME: string = clashFile?.name ?? 'stall first, then the front barricade 1 m down; repair the barricade 0.5 m left';
export const LAYOUTS: { id: string; label: string; changes: Change[] }[] = clashFile ? [
  { id: 'plan1', label: 'Approved plan', changes: [] },
  { id: 'stall', label: `${clashFile.first.label} alone`, changes: [clashFile.first] },
  { id: 'barrier', label: `${clashFile.second.label} alone`, changes: [clashFile.second] },
  { id: 'clash', label: 'Both', changes: [clashFile.first, clashFile.second] },
  { id: 'repaired', label: 'Both, with the repair', changes: clashFile.repaired },
] : [
  { id: 'plan1', label: 'Approved plan', changes: [] },
  { id: 'stall', label: 'Stall alone', changes: [stall] },
  { id: 'barrier', label: 'Barricade 1 m down alone', changes: [barrier] },
  { id: 'clash', label: 'Stall, then barricade 1 m down', changes: [stall, barrier] },
  { id: 'repaired', label: 'Both, then the repair (barricade 0.5 m left)', changes: [stall, barrier, repair] },
];

/** What the rules call "the clash holds" and "the repair works", from the app's own judge. */
export function verdicts(runs: Record<string, Record<Habit, Runs>>) {
  const p = runs.plan1, r = (id: string) => judge(p, runs[id]);
  const stallR = r('stall'), barrierR = r('barrier'), clashR = r('clash'), repairedR = r('repaired');
  const held = Object.fromEntries(HABITS.map(h => [h, heldOn(runs.clash[h].score, p[h].score)]));
  return {
    stallAlone: stallR.verdict, barrierAlone: barrierR.verdict, together: clashR.verdict,
    clashHolds: clashR.verdict === 'clash', bothFineAlone: stallR.verdict === 'noProblem' && barrierR.verdict === 'noProblem',
    repair: under(repairedR, MARGIN) ? 'works (under 12% in both habits)' : under(repairedR, BORDERLINE) ? 'close to the limit (under 15%, not under 12%)' : 'does not work (15% or more, or people left inside)',
    clashMoreThan30PctOn: held,
    worsePct: Object.fromEntries((['stall', 'barrier', 'clash', 'repaired'] as const).map(id => [id, Object.fromEntries(r(id).habits.map(h => [h.habit, h.worsePct === null ? null : +h.worsePct.toFixed(1)]))])),
    peopleLeft: Object.fromEntries(LAYOUTS.map(l => [l.id, Object.fromEntries(HABITS.map(h => [h, runs[l.id][h].stuck.reduce((a, b) => a + b, 0)]))])),
  };
}

{
  const { values: o } = parseArgs({ options: { 'run-id': { type: 'string' }, workers: { type: 'string' }, tag: { type: 'string', default: 'after-engine-fixes' }, finish: { type: 'boolean', default: false }, clash: { type: 'string' }, venue: { type: 'string', default: 'fest' }, rules: { type: 'string', default: 'docs/jobs-25-dec-rules.md' } } });
  const venue = o.venue!, pre = venue === 'fest' ? 'fest' : venue;
  if (!o['run-id']) { console.error('Give --run-id'); process.exit(1); }
  const runId = o['run-id'], progress = `results/${pre}-strength-progress-${runId}.jsonl`, git = gitState(), t0 = Date.now();
  const done = new Map<string, any>(existsSync(progress) ? readFileSync(progress, 'utf8').trim().split('\n').filter(Boolean).map(l => { const x = JSON.parse(l); return [x.variant, x]; }) : []);
  const plan1: Layout = VENUES.find(v => v.id === venue)!.layout;
  if (!o.finish) {
    const W = o.workers ? +o.workers : Math.max(1, availableParallelism() - 2), pool = makePool(W);
    for (const v of VARIANTS) {
      if (done.has(v.id)) { console.log(`${v.id}: already done, skipped`); continue; }
      const jobs = LAYOUTS.flatMap(l => { const layout = applyChanges(plan1, l.changes).layout; return HABITS.flatMap(h => v.seeds.map(seed => ({ layout, params: v.params, seed, adapt: h === 'avoidQueues' }))); });
      const risks = await pool.run(jobs), runs: Record<string, Record<Habit, Runs>> = {};
      let i = 0;
      for (const l of LAYOUTS) { runs[l.id] = {} as Record<Habit, Runs>; for (const h of HABITS) { const rs = risks.slice(i, i + v.seeds.length); i += v.seeds.length; runs[l.id][h] = { score: rs.map(r => r.exposure), stuck: rs.map(r => r.left) }; } }
      const row = { variant: v.id, label: v.label, crowds: v.seeds.length, seeds: `${v.seeds[0]} to ${v.seeds.at(-1)}`, params: v.params, ...verdicts(runs), runs, finishedAt: new Date().toISOString() };
      appendFileSync(progress, JSON.stringify(row) + '\n'); done.set(v.id, row);
      console.log(`${((Date.now() - t0) / 60000).toFixed(1)} min  ${v.id}: alone ${row.stallAlone}/${row.barrierAlone}, together ${row.together}, repair ${row.repair}  ${JSON.stringify(row.worsePct.clash)}`);
    }
    pool.close();
  }
  const rows = VARIANTS.map(v => done.get(v.id)).filter(Boolean), missing = VARIANTS.filter(v => !done.has(v.id)).map(v => v.id);
  const settings = rows.filter(r => r.variant !== 'base' && r.variant !== 'base-50' && r.variant !== 'rain');
  const path = saveNew('results', `${pre}-strength-${clashFile ? 'chosen-' : ''}${o.tag}-${stamp(new Date())}`, json({
    what: `${VENUES.find(v => v.id === venue)!.name} clash strength: ${NAME}. Settings checks, rain, and 50 new crowds. The app's own judge.`, clash: clashFile, layouts: LAYOUTS,
    rules: o.rules, venue, tag: o.tag, runId, git, node: process.version, complete: missing.length === 0, missing,
    summary: {
      clashHoldsIn: `${settings.filter(r => r.clashHolds).length} of ${settings.length} settings cases`,
      repairWorksIn: `${settings.filter(r => r.repair.startsWith('works')).length} of ${settings.length} settings cases`,
      base: done.get('base') ? { together: done.get('base').together, repair: done.get('base').repair } : null,
      rain: done.get('rain') ? { together: done.get('rain').together, repair: done.get('rain').repair } : null,
      crowds50: done.get('base-50') ? { together: done.get('base-50').together, repair: done.get('base-50').repair } : null,
    },
    variants: rows,
  }));
  console.log(`Saved ${path}${missing.length ? ` (INCOMPLETE: missing ${missing.join(', ')})` : ''}`);
}
