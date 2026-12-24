// Re-runs every result set with one command, in order:
//   temple-clash, temple-clash-b, then picks the repair from temple-clash-b (smallest slide under 12% worse in both
//   habits; else under 15%, "close to the limit"; else none), then temple-settings, temple-rain and temple-fallen.
// Saves one file per set, an index file listing them all, and a small summary file for the trust page.
//
// Usage: npm run results:all -- --tag after-engine-fixes [--note "words"] [--crowds 20] [--workers N] [--out results]
import { parseArgs } from 'node:util';
import { readFileSync } from 'node:fs';
import { sets } from './result-sets.ts';
import { gitState, json, parseSeeds, saveNew, stamp } from './results-lib.ts';
import { runSet, type Habit } from './results-run.ts';
import { chooseRepair, BORDERLINE, MARGIN } from './results-all-lib.ts';
import { compact, summarise } from './results-summary.ts';

const { values: o } = parseArgs({ options: {
  tag: { type: 'string' }, note: { type: 'string' }, crowds: { type: 'string', default: '20' }, workers: { type: 'string' }, out: { type: 'string', default: 'results' },
} });
if (!o.tag || !/^[a-z0-9-]+$/.test(o.tag)) { console.error('Give --tag, for example --tag after-engine-fixes (a-z, 0-9 and - only)'); process.exit(1); }
const started = new Date(), habits: Habit[] = ['avoidQueues', 'shortestWay'], n = +o.crowds;
const opts = (first: number) => ({ seeds: parseSeeds(`${first}-${first + n - 1}`), habits, tag: o.tag, note: o.note, workers: o.workers ? +o.workers : undefined, out: o.out! });
const byId = (all: ReturnType<typeof sets>, id: string) => all.find(s => s.id === id)!;

const files: { set: string; path: string }[] = [];
let all = sets();
for (const id of ['temple-clash', 'temple-clash-b']) { const s = byId(all, id); files.push({ set: id, path: (await runSet(s, opts(s.firstSeed))).path }); }

const b = JSON.parse(readFileSync(files[1].path, 'utf8'));
const pick = chooseRepair(b);
const show = (x: { size: number } | null) => x ? `${x.size} m` : 'none';
console.log(`\nRepair rule: smallest slide under ${MARGIN}% worse in both habits -> ${show(pick.under12)}. Under ${BORDERLINE}%: ${show(pick.under15)}. Chosen: ${pick.repair.label}.`);
for (const q of pick.options) console.log(`  slide ${q.size} m: ${q.worse.map(w => Number.isFinite(w) ? `${w >= 0 ? '+' : ''}${w.toFixed(1)}%` : 'n/a').join(' / ')} (avoid queues / shortest way)`);
if (pick.repair.status === 'none') console.log('WARNING: no repair found. The next sets run without a repair layout, plus the extra slides.');
else if (pick.repair.status === 'close') console.log('WARNING: the repair is close to the limit (under 15% but not under 12%).');
console.log('');

all = sets(pick.repair);
for (const id of ['temple-settings', 'temple-rain', 'temple-fallen']) { const s = byId(all, id); files.push({ set: id, path: (await runSet(s, opts(s.firstSeed))).path }); }

const index = saveNew(o.out!, ['all', o.tag, stamp(started)].join('-'), json({
  what: 'Index of one results-all run.', git: gitState(), tag: o.tag, note: o.note ?? null, createdAt: started.toISOString(), crowds: n,
  repairRule: `Smallest slide under ${MARGIN}% worse than the approved plan in both habits; if none, the smallest under ${BORDERLINE}% ("close to the limit"); if none, no repair found. From temple-clash-b.`,
  repair: pick.repair, smallestUnder12: pick.under12, smallestUnder15: pick.under15, slides: pick.options, files,
}));
const small = saveNew(o.out!, ['summary', o.tag, stamp(started)].join('-'), compact(summarise(files.map(f => ({ path: f.path, file: JSON.parse(readFileSync(f.path, 'utf8')) })), { tag: o.tag, index, repair: pick.repair, repairRule: `Smallest slide under ${MARGIN}% in both habits; else under ${BORDERLINE}% (close to the limit); else none.` })));
console.log(`\nAll done. Index: ${index}\nSummary for the trust page: ${small}`);
