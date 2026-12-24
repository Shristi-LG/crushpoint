// Ten layouts the tool was not designed around. Pass rules were fixed before the first run:
//  finishes - everyone reaches an exit in every unchanged run
//  holds    - the recommended fix beats no change on all fresh crowds (6 unless --crowds is given)
//  Also saved for each layout: wonOn (crowds where the fix beat no change, out of `of`) and averageChangePct.
//  The rule for the re-run after the engine fixes is written in docs/ten-layout-rule.md.
//  best     - no other shortlisted fix is more than 5% better on the fresh crowds
// Usage: node scripts/challenge.ts [from] [to] [--crowds 6] [--tag after-engine-fixes]
//   Without --tag it writes data/challenge.json as before (only when all ten ran). With --tag it saves a new dated file in
//   results/ with the commit and whether there were uncommitted changes, and leaves data/ alone.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { gitState, json, saveNew, stamp } from './results-lib.ts';
import { assess } from '../src/sim/risk.ts';
import { PARAMS } from '../src/sim/params.ts';
import { search, type Done, type Job } from '../src/sim/search.ts';
import { TEN } from '../data/test-layouts.ts';
if (isMainThread) {
  const pool = Array.from({ length: 9 }, () => new Worker(new URL(import.meta.url))), idle = [...pool], queue: { job: Job; ok: (d: Done) => void }[] = [];
  const pump = () => { while (idle.length && queue.length) { const w = idle.pop()!, q = queue.shift()!; w.once('message', (d: Done) => { idle.push(w); q.ok(d); pump(); }); w.postMessage(q.job); } };
  const run = (jobs: Job[]) => Promise.all(jobs.map(job => new Promise<Done>(ok => { queue.push({ job, ok }); pump(); })));
  const { values: o, positionals } = parseArgs({ allowPositionals: true, options: { crowds: { type: 'string', default: '6' }, tag: { type: 'string' } } });
  const FRESH = Array.from({ length: +o.crowds }, (_, i) => 301 + i), t0 = Date.now(), out: any[] = [], git = gitState();
  if (git.warning) console.warn(`WARNING: ${git.warning}`);
  await Promise.all(TEN.slice(Number(positionals[0] ?? 0), Number(positionals[1] ?? 10)).map(async (t, k) => {
    const f = await search(t.layout, run), opts = [{ label: 'No change', layout: t.layout }, ...f.best.map(b => b.fix)];
    const r = await run(opts.flatMap((o, id) => FRESH.map(seed => ({ id, layout: o.layout, seed }))));
    const of = (id: number) => FRESH.map(s => r.find(q => q.id === id && q.seed === s)!.risk), avg = (id: number) => of(id).reduce((s, q) => s + q.exposure, 0) / FRESH.length;
    const means = opts.map((_, i) => avg(i)), base = of(0), pick = f.best.length ? of(1) : null;
    out.push({ k, layout: t.name, people: base[0].placed, tried: f.tried, finishes: base.every(b => b.left === 0), before: Math.round(means[0]), fix: f.best[0]?.fix.label ?? '(none helps)', after: pick ? Math.round(means[1]) : null,
      change: pick ? Math.round((means[1] / means[0] - 1) * 100) + '%' : null, ifUnguided: f.best[0] ? Math.round(f.best[0].unguided * 100) + '%' : null, holds: pick ? pick.every((p, i) => p.left <= base[i].left && p.exposure < base[i].exposure) : null,
      // how close it came: crowds where the fix beat no change, and the average change, so a near miss is clear
      wonOn: pick ? pick.filter((p, i) => p.left <= base[i].left && p.exposure < base[i].exposure).length : null, of: FRESH.length, averageChangePct: pick && means[0] > 0 ? +((means[1] / means[0] - 1) * 100).toFixed(1) : null, best: pick ? Math.min(...means.slice(1)) >= means[1] * 0.95 : null });
  }));
  out.sort((a, b) => a.k - b.k); for (const o of out) delete o.k;
  console.table(out); console.log(((Date.now() - t0) / 1000).toFixed(0) + ' s'); pool.forEach(w => w.terminate());
  if (out.length === TEN.length) {
    if (o.tag) console.log(`Saved ${saveNew('results', `challenge-${o.tag}-${stamp(new Date())}`, json({ what: 'Ten layouts the tool was not designed around; pass rules fixed before the first run.', tag: o.tag, git, crowds: FRESH.length, freshSeeds: `${FRESH[0]} to ${FRESH[FRESH.length - 1]}`, holdsRule: `the recommended fix beats no change on all ${FRESH.length} fresh crowds`, layouts: out }))}`);
    else writeFileSync(new URL('../data/challenge.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
  }
} else parentPort!.on('message', (j: Job) => parentPort!.postMessage({ id: j.id, seed: j.seed, adapt: j.adapt, risk: assess(j.layout, PARAMS, j.seed, j.adapt) }));
