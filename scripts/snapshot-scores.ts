// Saves the score of every existing layout (example venues and the ten test layouts), seed 1, both habits, first 30 s,
// to test/fixtures/scores-main.json. Run it on main BEFORE a feature branch changes anything, so the test can prove that
// every existing layout still gives exactly the same score. Usage: node scripts/snapshot-scores.ts
import { writeFileSync } from 'node:fs';
import { assess } from '../src/sim/risk.ts';
import { PARAMS } from '../src/sim/params.ts';
import { VENUES } from '../src/app/venues.ts';
import { TEN } from '../data/test-layouts.ts';
import { gitState } from './results-lib.ts';
const out: Record<string, unknown> = { _made: { git: gitState(), seed: 1, maxTimeSec: 30 } };
for (const [name, l] of [...VENUES.map(v => [v.name, v.layout] as const), ...TEN.map(t => [t.name, t.layout] as const)])
  out[name] = { avoidQueues: assess(l, PARAMS, 1, true, 30).exposure, shortestWay: assess(l, PARAMS, 1, false, 30).exposure };
writeFileSync(new URL('../test/fixtures/scores-main.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
console.log('Saved test/fixtures/scores-main.json');
