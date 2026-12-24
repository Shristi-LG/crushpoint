import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { sittingCrowd, SITTING_LIMIT } from '../src/sim/sitting.ts';
import { itemsOf } from '../src/sim/changes.ts';
import { applyChanges, ChangeError } from '../src/sim/changes.ts';
import { assess } from '../src/sim/risk.ts';
import { PARAMS } from '../src/sim/params.ts';
import { VENUES } from '../src/app/venues.ts';
import { TEN } from '../data/test-layouts.ts';

const temple = VENUES.find(v => v.id === 'temple')!.layout;

test('a sitting crowd is one solid block where it sits, and nothing else changes', () => {
  const { layout } = applyChanges(temple, [sittingCrowd('s1', { x: 30, y: 15, w: 3, h: 2 }, 'by the side gate')]);
  assert.deepEqual(layout.stalls, [{ x: 30, y: 15, w: 3, h: 2, name: 'Sitting crowd, 3 m by 2 m, by the side gate' }]);
  assert.deepEqual(layout.walls, temple.walls); assert.deepEqual(layout.exits, temple.exits); assert.deepEqual(layout.spawns, temple.spawns);
  assert.ok(!('stalls' in temple)); // the plan itself is not touched
});
test('a sitting crowd must fit on the map and be at least 0.5 m each way', () => {
  assert.throws(() => applyChanges(temple, [sittingCrowd('s', { x: 45, y: 15, w: 3, h: 2 })]), ChangeError);
  assert.throws(() => applyChanges(temple, [sittingCrowd('s', { x: 30, y: 15, w: 0.4, h: 2 })]), ChangeError);
});
test('without a sitting crowd, nothing is added', () => {
  for (const l of [...VENUES.map(v => v.layout), ...TEN.map(t => t.layout)]) assert.deepEqual(applyChanges(l, []).layout, l);
});

// Every existing layout gives exactly the same score as on main before this branch. The fixture is made on main with
// `node scripts/snapshot-scores.ts` (seed 1, both habits, first 30 s). Skipped until it exists.
const FIXTURE = new URL('./fixtures/scores-main.json', import.meta.url);
test('every existing layout scores exactly as on main', { skip: !existsSync(FIXTURE) && 'make the fixture on main first: node scripts/snapshot-scores.ts' }, () => {
  const want = JSON.parse(readFileSync(FIXTURE, 'utf8'));
  for (const [name, l] of [...VENUES.map(v => [v.name, v.layout] as const), ...TEN.map(t => [t.name, t.layout] as const)])
    for (const adapt of [true, false]) assert.equal(assess(l, PARAMS, 1, adapt, 30).exposure, want[name][adapt ? 'avoidQueues' : 'shortestWay'], `${name}, ${adapt ? 'avoid queues' : 'shortest way'}`);
});
test('on screen it always reads "Sitting crowd", never collapse or blocked area, and the limit is said', () => {
  const c = sittingCrowd('s1', { x: 30, y: 15, w: 3, h: 2 }, 'by the side gate', 'temple volunteers');
  assert.match(c.label, /^Sitting crowd/);
  const shown = [c.label, ...itemsOf(temple, [c]).map(i => i.label + ' ' + i.itemId)].join(' ');
  assert.doesNotMatch(shown, /collapse|blocked/i);
  assert.equal(itemsOf(temple, [c])[0].owner, 'temple volunteers');
  assert.match(SITTING_LIMIT, /solid area/); assert.match(SITTING_LIMIT, /not counted as part of the crowd/);
});
