import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { worsePct, heldOn, summary, parseSeeds, saveNew, smallestUnder, gitState } from '../scripts/results-lib.ts';
import { SETS, apply, venueLayout, boxWalls, scaled, sets, SLIDES } from '../scripts/result-sets.ts';
import { chooseRepair } from '../scripts/results-all-lib.ts';
import { PARAMS } from '../src/sim/params.ts';

test('% worse is measured against the approved plan', () => {
  assert.equal(worsePct(260, 200), 30);
  assert.equal(worsePct(150, 200), -25);
  assert.equal(worsePct(200, 200), 0);
  assert.equal(worsePct(0, 0), 0);
  assert.equal(worsePct(5, 0), Infinity);
});
test('held on counts only crowds more than 30% worse on the same seed', () => {
  // exactly 30% worse is not held; 31% is; a low score on another crowd's reference does not count
  assert.equal(heldOn([130, 131, 100, 300], [100, 100, 100, 300]), 1);
  assert.equal(heldOn([1, 0], [0, 0]), 1);
  assert.throws(() => heldOn([1], [1, 2]));
});
test('summary and seed lists', () => {
  assert.deepEqual(summary([3, 1, 2]), { mean: 2, lowest: 1, highest: 3 });
  assert.deepEqual(parseSeeds('401-405'), [401, 402, 403, 404, 405]);
  assert.deepEqual(parseSeeds('7, 9-10'), [7, 9, 10]);
  assert.throws(() => parseSeeds('5-3')); assert.throws(() => parseSeeds('1,1'));
});
test('an old results file is never overwritten', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cp-')), old = join(dir, 'run.json');
  try {
    writeFileSync(old, 'old');
    const a = saveNew(dir, 'run', 'new 1'), b = saveNew(dir, 'run', 'new 2');
    assert.equal(readFileSync(old, 'utf8'), 'old');
    assert.notEqual(a, old); assert.notEqual(b, a);
    assert.equal(readFileSync(a, 'utf8'), 'new 1'); assert.equal(readFileSync(b, 'utf8'), 'new 2');
  } finally { rmSync(dir, { recursive: true }); }
});
test('temple layouts: the stall is a closed 1 x 2 m box and the gate stays closed', () => {
  const set = SETS.find(s => s.id === 'temple-clash')!, base = venueLayout('temple').layout;
  const both = apply(base, set.layouts.find(l => l.id === 'both')!.changes), box = both.walls.filter(w => w.name === 'the new stall');
  assert.equal(box.length, 4);
  for (const [x, y] of [[27.5, 12], [28.5, 12], [28.5, 14], [27.5, 14]]) assert.equal(box.filter(w => (w.x1 === x && w.y1 === y) || (w.x2 === x && w.y2 === y)).length, 2);
  const bar = both.walls.find(w => w.name === 'the shoe-stall barrier')!;
  assert.deepEqual([bar.x1, bar.x2], [26, 26]);
  for (const l of set.layouts) assert.equal(apply(base, l.changes).walls.filter(w => w.kind === 'gate' && w.name === 'the side lane gate').length, 1);
  assert.equal(base.walls.length, 11); // the venue itself was not changed
  assert.throws(() => apply(base, [{ kind: 'moveWall', name: 'no such wall', dx: 1, dy: 0 }]));
});
test('the same seeds give the same result, run after run', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cp-'));
  try {
    const run = () => execFileSync(process.execPath, ['scripts/results.ts', 'temple-clash', '--seeds', '401', '--habit', 'shortestWay', '--workers', '4', '--out', dir], { stdio: 'ignore' });
    run(); run();
    const files = readdirSync(dir);
    assert.equal(files.length, 2);
    const [a, b] = files.map(f => JSON.parse(readFileSync(join(dir, f), 'utf8')));
    assert.deepEqual(a.seeds, [401]);
    assert.deepEqual(a.variants[0].layouts.map((l: any) => l.habits.shortestWay.scores), b.variants[0].layouts.map((l: any) => l.habits.shortestWay.scores));
    assert.ok(a.variants[0].layouts[0].habits.shortestWay.scores[0] > 0);
  } finally { rmSync(dir, { recursive: true }); }
});
test('box walls are always written bottom, top, left, right', () => {
  assert.deepEqual(boxWalls(1, 2, 3, 5, 'b').map(w => [w.x1, w.y1, w.x2, w.y2]), [[1, 3, 2, 3], [1, 5, 2, 5], [1, 3, 1, 5], [2, 3, 2, 5]]);
});
test('settings test changes one setting at a time by 20%, and rain is v0 x 0.7 and l x 1.1', () => {
  const st = SETS.find(s => s.id === 'temple-settings')!;
  assert.equal(st.variants.length, 13); // the engine as it is, plus 12 cases
  for (const v of st.variants.slice(1)) {
    const p = scaled(PARAMS, v.scale), diff = (Object.keys(PARAMS) as (keyof typeof PARAMS)[]).filter(k => p[k] !== PARAMS[k]);
    assert.equal(diff.length, 1); assert.ok(Math.abs(Math.abs(p[diff[0]] / PARAMS[diff[0]] - 1) - 0.2) < 1e-9);
  }
  const rain = scaled(PARAMS, SETS.find(s => s.id === 'temple-rain')!.variants[1].scale);
  assert.ok(Math.abs(rain.v0 - PARAMS.v0 * 0.7) < 1e-9 && Math.abs(rain.l - PARAMS.l * 1.1) < 1e-9 && rain.T === PARAMS.T);
});
test('the repair is the smallest slide under the line under both habits', () => {
  const o = [{ size: 2, worse: [5, 14] }, { size: 1, worse: [10, 16] }, { size: 3, worse: [1, 9] }];
  assert.equal(smallestUnder(o, 15)?.size, 2); assert.equal(smallestUnder(o, 12)?.size, 3); assert.equal(smallestUnder(o, 1), null);
  const file = (w: (s: number) => [number | null, number | null]) => ({ tag: 't', variants: [{ layouts: SLIDES.map(s => ({ id: `slide-${s}`, habits: { avoidQueues: { worsePctThanReference: w(s)[0] }, shortestWay: { worsePctThanReference: w(s)[1] } } })) }] });
  const c = chooseRepair(file(s => [20 - s * 4, 30 - s * 5]));
  assert.equal(c.under15!.size, 3.5); assert.equal(c.repair.slide, 3.5); assert.equal(c.under12!.size, 4);
  const none = chooseRepair(file(s => [50, s === 4 ? 20 : null]));
  assert.equal(none.under15, null); assert.equal(none.repair.slide, 4); assert.match(none.repair.label, /did NOT pass/);
  assert.equal(sets(c.repair).find(s => s.id === 'temple-rain')!.layouts.find(l => l.id === 'repair')!.changes.length, 2);
});
test('if git cannot be read, the commit and uncommitted changes are saved as unknown, never as "no changes"', () => {
  const broken = gitState(() => { throw new Error('git not found'); });
  assert.equal(broken.commit, 'unknown'); assert.equal(broken.uncommittedChanges, 'unknown'); assert.ok(broken.warning);
  const noStatus = gitState((...a) => { if (a[0] === 'status') throw new Error('fails'); return 'abc123\n'; });
  assert.equal(noStatus.commit, 'abc123'); assert.equal(noStatus.uncommittedChanges, 'unknown'); assert.ok(noStatus.warning);
  const clean = gitState(a => a === 'status' ? '' : 'abc123\n');
  assert.equal(clean.uncommittedChanges, false); assert.equal(clean.warning, null);
  const dirty = gitState(a => a === 'status' ? ' M scripts/x.ts\n?? y.ts\n' : 'abc123\n');
  assert.equal(dirty.uncommittedChanges, true); assert.deepEqual(dirty.uncommittedFiles, [' M scripts/x.ts', '?? y.ts']);
});
test('run outside any git repository, the results file says unknown', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cp-')), script = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'results.ts');
  try {
    const err = execFileSync(process.execPath, [script, 'temple-clash', '--seeds', '401', '--habit', 'avoidQueues', '--workers', '4', '--out', dir],
      { cwd: dir, env: { ...process.env, GIT_CEILING_DIRECTORIES: dirname(dir) }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const f = JSON.parse(readFileSync(join(dir, readdirSync(dir)[0]), 'utf8'));
    assert.equal(f.git.commit, 'unknown'); assert.equal(f.git.uncommittedChanges, 'unknown');
    assert.match(String(err), /Saved/);
  } finally { rmSync(dir, { recursive: true }); }
});
