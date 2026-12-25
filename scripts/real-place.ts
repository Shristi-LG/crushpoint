// Job 3, 25 December: a simple layout from the published sizes of the Golden Temple entrance in Amritsar.
// Rules and every assumption: docs/jobs-25-dec-rules.md. Based on published sizes. Not measured or visited by us, and not
// checked by the temple. The objects and changes are invented examples.
//   node scripts/real-place.ts --find-crowd [--workers 10] [--tag after-engine-fixes]
//     finds the largest crowd the starting plan clears on all 20 crowds in both habits, takes 80% of it rounded down to
//     the nearest 100, and writes data/real-place.json (the map with that crowd) and docs/real-place-crowd.md.
import { parseArgs } from 'node:util';
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { PARAMS } from '../src/sim/params.ts';
import { gitState, json, saveNew, stamp } from './results-lib.ts';
import { makePool } from './pool.ts';

import { NAME, SEEDS, layout } from './real-place-map.ts';

{
  const { values: o } = parseArgs({ options: { 'find-crowd': { type: 'boolean', default: false }, workers: { type: 'string' }, tag: { type: 'string', default: 'after-engine-fixes' } } });
  if (!o['find-crowd']) { console.error('Give --find-crowd'); process.exit(1); }
  const W = o.workers ? +o.workers : Math.max(1, availableParallelism() - 2), pool = makePool(W), git = gitState(), t0 = Date.now(), tried: any[] = [];
  const clears = async (n: number) => {
    const L = layout(n), risks = await pool.run([true, false].flatMap(adapt => SEEDS.map(seed => ({ layout: L, params: PARAMS, seed, adapt }))));
    const bad = risks.filter(r => r.left > 0 || r.placed < r.requested).length, row = { people: n, crowds: risks.length, notCleared: bad, clears: bad === 0, maxLeft: Math.max(...risks.map(r => r.left)), allPlaced: risks.every(r => r.placed === r.requested) };
    tried.push(row); console.log(`${((Date.now() - t0) / 60000).toFixed(1)} min  ${n} people: ${row.clears ? 'clears' : `not cleared in ${bad} of ${risks.length} runs`}`);
    return row.clears;
  };
  // double from 200 until it fails, then halve the gap in steps of 100
  let lo = 0, hi = 0;
  for (let n = 200; n <= 12800; n *= 2) { if (await clears(n)) lo = n; else { hi = n; break; } }
  if (lo === 0 && hi === 200) { if (await clears(100)) lo = 100; }
  if (hi) while (hi - lo > 100) { const m = Math.round((lo + hi) / 200) * 100; if (m <= lo || m >= hi) break; if (await clears(m)) lo = m; else hi = m; }
  pool.close();
  const crowd = Math.floor(lo * 0.8 / 100) * 100;
  const path = saveNew('results', `real-place-crowd-${o.tag}-${stamp(new Date())}`, json({ what: 'Largest crowd the starting plan clears on all 20 crowds in both habits; the crowd used is 80% of it, rounded down to the nearest 100.', name: NAME, git, seeds: `${SEEDS[0]} to ${SEEDS.at(-1)}`, largestThatClears: lo, firstThatFails: hi || null, crowdUsed: crowd, tried }));
  if (crowd < 100) { console.error(`No usable crowd (largest that clears: ${lo}). Saved ${path}`); process.exit(2); }
  writeFileSync('data/real-place.json', JSON.stringify({ name: NAME, note: 'Based on published sizes. Not measured or visited by us, and not checked by the temple. The objects and changes are invented examples.', crowdRule: '80% of the largest crowd the starting plan clears on all 20 crowds (seeds 6001 to 6020) in both habits, rounded down to the nearest 100. Fixed before the clash search and not changed afterwards.', largestThatClears: lo, layout: layout(crowd) }, null, 1) + '\n');
  writeFileSync('docs/real-place-crowd.md', `# Real place: the crowd number, fixed before the clash search\n\nRule (written before running): find the largest crowd that the starting plan clears in time on all 20 crowds (seeds 6001 to 6020) in both habits; use 80% of that number, rounded down to the nearest 100. Do not change it afterwards, even if no clash is found.\n\n- Largest crowd that clears: **${lo}** people${hi ? ` (${hi} did not clear)` : ''}.\n- Crowd used for the clash search: **${crowd}** people.\n- Found by \`node scripts/real-place.ts --find-crowd\`, saved in \`${path.replace(/\\\\/g, '/')}\`.\n`);
  console.log(`Largest that clears: ${lo}. Crowd used: ${crowd}. Saved ${path}, data/real-place.json and docs/real-place-crowd.md`);
}
