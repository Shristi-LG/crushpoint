// Runs one result set and saves it to a new dated file in results/. Every number we quote must come from one of these files.
//
// Usage: node scripts/results.ts <set> [--crowds 20] [--first N] [--seeds 401-405] [--habit both|avoidQueues|shortestWay]
//                                      [--repair-slide 1.5] [--tag before-engine-fixes] [--note "words"] [--workers N] [--out results]
// Sets are listed in scripts/result-sets.ts. Without --first or --seeds, each set uses its own firstSeed.
// To run every set at once, use scripts/results-all.ts.
import { parseArgs } from 'node:util';
import { sets, defaultRepair } from './result-sets.ts';
import { parseSeeds } from './results-lib.ts';
import { runSet, HABITS, type Habit } from './results-run.ts';
import { repairFromSlide } from './results-all-lib.ts';

const { values: o, positionals } = parseArgs({ allowPositionals: true, options: {
  crowds: { type: 'string', default: '20' }, first: { type: 'string' }, seeds: { type: 'string' },
  habit: { type: 'string', default: 'both' }, 'repair-slide': { type: 'string' }, tag: { type: 'string' }, note: { type: 'string' },
  workers: { type: 'string' }, out: { type: 'string', default: 'results' },
} });
const all = sets(o['repair-slide'] ? repairFromSlide(+o['repair-slide'], 'given on the command line') : defaultRepair());
const set = all.find(s => s.id === positionals[0]);
if (!set) { console.error(`Pick a set: ${all.map(s => s.id).join(', ')}`); process.exit(1); }
const first = o.first ? +o.first : set.firstSeed;
const seeds = o.seeds ? parseSeeds(o.seeds) : parseSeeds(`${first}-${first + +o.crowds - 1}`);
const habits: Habit[] = o.habit === 'both' ? ['avoidQueues', 'shortestWay'] : [o.habit as Habit];
if (!habits.every(h => h in HABITS)) { console.error('--habit must be both, avoidQueues or shortestWay'); process.exit(1); }
if (o.tag && !/^[a-z0-9-]+$/.test(o.tag)) { console.error('--tag may use only a-z, 0-9 and -'); process.exit(1); }
await runSet(set, { seeds, habits, tag: o.tag, note: o.note, workers: o.workers ? +o.workers : undefined, out: o.out! });
