import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packPlan, unpackPlan } from '../src/app/plan-link.ts';
import { cleanLayout } from '../src/sim/check.ts';
import { VENUES } from '../src/app/venues.ts';
test('the printed sheet link opens the same plan, owners included, and is short', async () => {
  for (const v of VENUES) {
    const l = cleanLayout(structuredClone(v.layout))!; for (const w of l.walls) if (w.kind) w.owner = 'Volunteer lead';
    const s = await packPlan(l);
    assert.deepEqual(await unpackPlan(s), l);
    assert.ok(s.length < 500, `${v.id}: ${s.length} characters`);
    assert.match(s, /^[\w-]+$/, 'safe in a link');
  }
  assert.equal(await unpackPlan('not a plan'), null);
});
