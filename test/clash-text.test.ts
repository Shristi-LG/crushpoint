import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aloneLine, foundLine, habitLines, heldText, ownerOf, testedLine, togetherLine } from '../src/app/clash-text.ts';
import { OneTest, DESK_RUNNING, SEARCH_RUNNING } from '../src/app/one-test.ts';
import { judge, ChangeError, type Change, type Clash } from '../src/sim/changes.ts';
import type { ClashSearch } from '../src/sim/clashes.ts';
const runs = (score: number, last = score, stuck = 0) => { const r = { score: [...Array(19).fill(score), last], stuck: Array(20).fill(stuck) }; return { avoidQueues: r, shortestWay: r }; };
const plan = runs(100), move: Change = { id: 'm', kind: 'move', itemId: 'bar', dx: 3, dy: 0, owner: 'Traffic police', label: 'Move bar 3 m right' }, stall: Change = { id: 's', kind: 'addStall', stall: { x: 1, y: 1, w: 1, h: 2, name: 's' }, label: 'New stall' };
const clash: Clash = { pair: [move, stall], alone: [judge(plan, runs(103)), judge(plan, runs(110))], together: judge(plan, runs(200, 100)) };
const search = (clashes: Clash[], t: Partial<ClashSearch['tested']> = {}): ClashSearch => ({ clashes, tested: { changes: 58, harmlessAlone: 50, pairs: 500, pairsLeftOut: 1204, confirmed: 3, ...t } });

test('a clash gives each change alone, both together, and how many crowds it held on', () => {
  assert.equal(aloneLine(clash.alone[0], 1), 'Alone: little change from Plan 1');
  assert.equal(aloneLine(clash.alone[1], 1), 'Alone: 10% worse than Plan 1');
  assert.equal(togetherLine(clash.together, 1), 'Together: 95% worse than Plan 1');
  assert.equal(heldText(clash.together), 'Held on 19 of 20 crowds.');
  assert.equal(togetherLine(judge(plan, runs(100, 100, 2)), 1), 'Together: some people do not get out');
});
test('the text names the plan that was searched, not always Plan 1', () => {
  assert.equal(togetherLine(clash.together, 3), 'Together: 95% worse than Plan 3');
  for (const l of habitLines(clash.together, 3)) { assert.match(l, /Plan 3/); assert.doesNotMatch(l, /Plan 1\b/); }
});
test('an owner is shown, and a missing one is said', () => { assert.equal(ownerOf(move), 'Traffic police'); assert.equal(ownerOf(stall), 'no owner named'); });
test('what was tested and left out is counted', () => {
  assert.equal(testedLine(search([])), 'Tested: 58 changes and 500 pairs. Left out: 1,204 pairs, the ones furthest apart.');
  assert.equal(testedLine(search([], { changes: 2, pairs: 1, pairsLeftOut: 0 })), 'Tested: 2 changes and 1 pair. No pairs were left out.');
});
test('no result is ever called safe or clash-free', () => {
  assert.equal(foundLine(search([])), 'No clash found in the pairs we tested');
  assert.equal(foundLine(search([clash])), '1 clash found in the pairs we tested');
  assert.match(foundLine(search([], { pairs: 0 })), /cannot say anything/);
  for (const s of [search([]), search([clash]), search([], { pairs: 0 })]) assert.doesNotMatch(foundLine(s) + testedLine(s), /safe|no clashes exist|prevent/i);
});
test('the clash search and the change desk never run together, and a stop frees the other', async () => {
  const one = new OneTest(); let stop!: (e: Error) => void, changes = 0; one.onChange = () => changes++;
  const hold = () => new Promise<void>((_, no) => { stop = no; });
  const searching = one.forSearch(hold); let ran = false;
  await assert.rejects(one.forDesk(async () => { ran = true; }), (e: Error) => e instanceof ChangeError && e.message === SEARCH_RUNNING);
  await assert.rejects(one.forSearch(async () => { ran = true; }), { message: SEARCH_RUNNING });
  stop(new Error('cancelled')); await assert.rejects(searching, /cancelled/);
  const testing = one.forDesk(hold); assert.equal(one.deskBusy, true);
  await assert.rejects(one.forSearch(async () => { ran = true; }), { message: DESK_RUNNING });
  stop(new Error('cancelled')); await assert.rejects(testing, /cancelled/);
  assert.equal(ran, false); assert.equal(one.deskBusy, false); assert.equal(changes, 4);
  assert.equal(await one.forSearch(async () => 7), 7);
});
