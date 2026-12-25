import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { worsePct, heldOn, summary, parseSeeds, saveNew, smallestUnder, gitState } from '../scripts/results-lib.ts';
import { SETS, apply, venueLayout, makeStall, scaled, sets, SLIDES, EXTRA_SLIDES } from '../scripts/result-sets.ts';
import { chooseRepair } from '../scripts/results-all-lib.ts';
import { casesUnder } from '../scripts/results-summary.ts';
import { cleanLayout } from '../src/sim/check.ts';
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
test('temple layouts: the stall is the engine\'s own stall, and the gate stays closed', () => {
  const set = SETS.find(s => s.id === 'temple-clash')!, base = venueLayout('temple').layout;
  const both = apply(base, set.layouts.find(l => l.id === 'both')!.changes);
  assert.deepEqual(both.stalls, [{ x: 27.5, y: 12, w: 1, h: 2, name: 'the new stall' }]);
  assert.equal(JSON.stringify(cleanLayout(both)), JSON.stringify(both)); // cleanLayout keeps it exactly as written
  assert.equal(both.walls.length, 11); // no walls added for the stall
  const bar = both.walls.find(w => w.name === 'the shoe-stall barrier')!;
  assert.deepEqual([bar.x1, bar.x2], [26, 26]);
  for (const l of set.layouts) assert.equal(apply(base, l.changes).walls.filter(w => w.kind === 'gate' && w.name === 'the side lane gate').length, 1);
  assert.ok(!('stalls' in base) && base.walls.length === 11); // the venue itself was not changed
  assert.throws(() => apply(base, [{ kind: 'moveWall', name: 'no such wall', dx: 1, dy: 0 }]));
  assert.throws(() => apply(base, [{ kind: 'addStall', stall: makeStall(23.5, 15, 1, 2, 'on the barrier') }]), /would stand on a wall/);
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
test('a stall is made in one place with keys x, y, w, h, name; the fallen person is a stalls entry, listed before the stall', () => {
  assert.deepEqual(Object.keys(makeStall(1, 2, 3, 4, 'n')), ['x', 'y', 'w', 'h', 'name']);
  const f = SETS.find(s => s.id === 'temple-fallen')!, base = venueLayout('temple').layout, lay = (id: string) => apply(base, f.layouts.find(l => l.id === id)!.changes);
  const person = { x: 23.75, y: 12.65, w: 0.5, h: 0.7, name: 'a fallen person' };
  assert.deepEqual(lay('fallen').stalls, [person]); assert.equal(lay('fallen').walls.length, 11);
  assert.deepEqual(lay('fallen-stall').stalls, [person, { x: 28.5, y: 12, w: 1, h: 2, name: 'the new stall' }]);
  for (const id of ['fallen', 'fallen-barrier', 'fallen-stall']) assert.equal(JSON.stringify(cleanLayout(lay(id))), JSON.stringify(lay(id)));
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
test('repair rule: under 12% first, else under 15% "close to the limit", else no repair found', () => {
  const o = [{ size: 2, worse: [5, 14] }, { size: 1, worse: [10, 16] }, { size: 3, worse: [1, 9] }];
  assert.equal(smallestUnder(o, 15)?.size, 2); assert.equal(smallestUnder(o, 12)?.size, 3); assert.equal(smallestUnder(o, 1), null);
  const file = (w: (s: number) => [number | null, number | null]) => ({ tag: 't', variants: [{ layouts: SLIDES.map(s => ({ id: `slide-${s}`, habits: { avoidQueues: { worsePctThanReference: w(s)[0] }, shortestWay: { worsePctThanReference: w(s)[1] } } })) }] });
  // 1. under 12% in both habits: 2 m is under 15% only, 3 m is the first under 12%
  const a = chooseRepair(file(s => [5, s < 2 ? 30 : s < 3 ? 14 : 11]));
  assert.equal(a.repair.slide, 3); assert.equal(a.repair.status, 'under12'); assert.doesNotMatch(a.repair.label, /close/);
  // 2. nothing under 12%, so the smallest under 15%, marked close to the limit
  const b = chooseRepair(file(s => [5, s < 2.5 ? 20 : 13]));
  assert.equal(b.repair.slide, 2.5); assert.equal(b.repair.status, 'close'); assert.match(b.repair.label, /close to the limit/);
  // 3. nothing under 15% (a null in the file never counts as under)
  const c = chooseRepair(file(s => [50, s === 4 ? null : 16]));
  assert.equal(c.repair.slide, null); assert.equal(c.repair.status, 'none'); assert.equal(c.repair.label, 'No repair found');
  // the settings set runs the repair plus 2.5, 3, 3.5 and 4 m, without repeating one
  const ids = (r: typeof a.repair) => sets(r).find(s => s.id === 'temple-settings')!.layouts.map(l => l.id);
  assert.deepEqual(ids(a.repair), ['approved', 'barrier', 'stall', 'both', 'repair', 'slide-2.5', 'slide-3.5', 'slide-4']);
  assert.deepEqual(ids(c.repair), ['approved', 'barrier', 'stall', 'both', ...EXTRA_SLIDES.map(s => `slide-${s}`)]);
});
test('the summary counts settings cases that pass in both habits', () => {
  const v = (label: string, scale: object, w: [number | null, number]) => ({ label, scale, layouts: [{ id: 'repair', habits: { avoidQueues: { worsePctThanReference: w[0] }, shortestWay: { worsePctThanReference: w[1] } } }] });
  const r = casesUnder([v('base', {}, [99, 99]), v('A', { v0: 0.8 }, [5, 14.9]), v('B', { v0: 1.2 }, [5, 15]), v('C', { T: 0.8 }, [null, 1])], 'repair', 15);
  assert.deepEqual(r, { passed: 1, of: 3, failedIn: ['B', 'C'] });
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

test('trust page summary of the clash search and the wrong-answer test counts straight from the full files', async () => {
  const { readFileSync } = await import('node:fs');
  const { scoutSummary, deskSummary } = await import('../scripts/results-summary.ts');
  const read = (p: string) => ({ path: p, file: JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')) });
  const sc = read('results/scout-after-engine-fixes-20261224-225834.json'), s = scoutSummary(sc);
  const add = (f: (v: any) => number) => sc.file.venues.reduce((a: number, v: any) => a + f(v), 0);
  assert.equal(s.maps, sc.file.venues.length);
  assert.equal(s.pairsTested, add(v => v.pairsTested));
  assert.equal(s.suspected, add(v => v.candidates));
  assert.equal(s.confirmed, add(v => v.confirmedClashes));
  assert.equal(s.rechecked, add(v => (v.rechecks ?? []).length));
  assert.equal(s.mapsWithClash.length + s.mapsWithNone.length, s.maps);
  const dk = read('results/desk-check-after-engine-fixes-20261225-032322.json'), d = deskSummary(dk);
  assert.equal(d.wrong.length, dk.file.cases.filter((c: any) => c.app !== c.truth).length);
  assert.equal(d.report.missedClashes.count, dk.file.cases.filter((c: any) => c.truth === 'clash' && c.app === 'noProblem').length);
});
