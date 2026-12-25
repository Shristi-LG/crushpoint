import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assess } from '../src/sim/risk.ts';
import { PARAMS } from '../src/sim/params.ts';
import { VENUES } from '../src/app/venues.ts';

/** People per m2. This guards against the engine getting worse. It is NOT proof that the density is realistic: the real
 *  recordings we tuned on reach only about 5 people per m2, so anything above that is unchecked (the screen says "Over 5").
 *  Where it comes from: results/density-after-engine-fixes-20261225-133649.json, the 4 example venues, 20 crowds, both walking
 *  habits. The highest of those 160 peaks was 9.78. One person more or less in the 2.25 m2 window is 0.44, so 10.5 leaves room
 *  for one more person (10.22) and fails at two (10.67). If this fails, find out what changed; do not just raise the limit. */
const LIMIT = 10.5;
/** One peak jumps about by luck, so the mean of the four runs below is checked too. It was 9.33 when measured; 9.6 allows two
 *  more people over the four. Tried by making the body spacing smaller: 10% and more fails, 5% does not. So this is a coarse guard. */
const MEAN_LIMIT = 9.6;
/** Each venue's most tightly packed run in that file. avoidQueues: people may switch to a less jammed exit. */
const WORST: Record<string, { crowd: number; avoidQueues: boolean }> = {
  fest: { crowd: 6, avoidQueues: false }, temple: { crowd: 17, avoidQueues: true }, stage: { crowd: 7, avoidQueues: false }, market: { crowd: 2, avoidQueues: false },
};
test('the crowd on the example venues packs no tighter than it did when we measured it', () => {
  const peaks: number[] = [];
  for (const v of VENUES) {
    const w = WORST[v.id]; assert.ok(w, `${v.name} has no measured run: measure it with scripts/density.ts and add it here`);
    const r = assess(v.layout, PARAMS, w.crowd, w.avoidQueues);
    assert.ok(r.peak > 4 && r.peak < LIMIT, `${v.name}: ${r.peak.toFixed(2)} people per m2, limit ${LIMIT}`); peaks.push(r.peak);
  }
  const mean = peaks.reduce((t, p) => t + p, 0) / peaks.length;
  assert.ok(mean < MEAN_LIMIT, `mean of the four peaks: ${mean.toFixed(2)} people per m2, limit ${MEAN_LIMIT}`);
});
