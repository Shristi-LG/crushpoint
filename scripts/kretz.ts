// Second real-people test: Kretz, Grünebohm and Schreckenberg (2006), widths 1.0 m and 1.2 m only.
// Rules (written before running): docs/kretz-test-rules.md. Engine and PARAMS unchanged.
// Usage: node scripts/kretz.ts [--check]   (--check: build the layouts and place the people, no walking)
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { parseArgs } from 'node:util';
import type { Layout } from '../src/sim/types.ts';
import { Sim } from '../src/sim/sim.ts';
import { PARAMS } from '../src/sim/params.ts';
import { gitState, json, saveNew, stamp } from './results-lib.ts';

export const REAL: Record<string, number> = { '1': 0.56, '1.2': 0.47 }; // Table 3, average time gap, s
export const WIDTHS = [1, 1.2], SEEDS = Array.from({ length: 20 }, (_, i) => 8001 + i), PEOPLE = 94, MEASURED = 80, MAX_T = 300;
const ROOM_W = 4, ROOM_D = 9, CAB = 0.4, BEHIND_W = 12, BEHIND_D = 8;

/** x: the room spans x 4..8 inside a 12 m wide map; y: back wall at 0, cabinets from 9 to 9.4, then the area behind. */
export function layout(width: number): Layout {
  const x0 = (BEHIND_W - ROOM_W) / 2, x1 = x0 + ROOM_W, c = BEHIND_W / 2, a = c - width / 2, b = c + width / 2, y = ROOM_D, y2 = ROOM_D + CAB, end = y2 + BEHIND_D;
  const w = (x1_: number, y1_: number, x2_: number, y2_: number) => ({ x1: x1_, y1: y1_, x2: x2_, y2: y2_ });
  return {
    width: BEHIND_W, height: end + 1.5,
    walls: [
      w(x0, 0, x1, 0), w(x0, 0, x0, y), w(x1, 0, x1, y), // room: back and sides
      w(x0, y, a, y), w(a, y, a, y2), w(b, y, x1, y), w(b, y, b, y2), // cabinet fronts and the gap sides
      w(0, y2, a, y2), w(b, y2, BEHIND_W, y2), w(x0, y, x0, y2), w(x1, y, x1, y2), // cabinet backs = start of the area behind
    ],
    exits: [{ x: 0, y: end, w: BEHIND_W, h: 1.5 }],
    spawns: [{ x: x0 + 0.2, y: y - 0.1 - 7, w: ROOM_W - 0.4, h: 7, count: PEOPLE }],
  };
}
export const LINE = ROOM_D + CAB;

/** One run: passing times of the first 80 people; average time gap = (t80 - t1) / 79, or a jam. */
export function runOnce(width: number, seed: number, adapt: boolean) {
  const s = new Sim(layout(width), PARAMS, seed, { adapt }), t: number[] = [], seen = new Uint8Array(s.n);
  while (t.length < MEASURED && s.time < MAX_T) {
    s.step();
    for (let i = 0; i < s.n; i++) if (!seen[i] && s.y[i] >= LINE) { seen[i] = 1; t.push(s.time); }
  }
  return t.length < MEASURED ? { jam: true, passed: t.length, placed: s.n } : { jam: false, gap: (t[MEASURED - 1] - t[0]) / (MEASURED - 1), placed: s.n };
}

if (!isMainThread) parentPort!.postMessage(workerData.map((j: any) => ({ ...j, r: runOnce(j.width, j.seed, j.adapt) })));
else if (process.argv[1].endsWith('kretz.ts')) {
  const { values: o } = parseArgs({ options: { check: { type: 'boolean', default: false }, workers: { type: 'string', default: '10' } } });
  if (o.check) {
    for (const wd of WIDTHS) { const s = new Sim(layout(wd), PARAMS, SEEDS[0], { adapt: true }); console.log(`width ${wd} m: placed ${s.n} of ${PEOPLE}, no way out: ${s.stranded}`); }
    process.exit(0);
  }
  const git = gitState(); if (git.warning || git.uncommittedChanges) { console.error('Run only from a clean commit.'); process.exit(1); }
  const jobs = WIDTHS.flatMap(width => [true, false].flatMap(adapt => SEEDS.map(seed => ({ width, adapt, seed })))), W = +o.workers, t0 = Date.now();
  const parts = await Promise.all(Array.from({ length: W }, (_, k) => new Promise<any[]>((ok, no) => {
    const w = new Worker(new URL(import.meta.url), { workerData: jobs.filter((_, i) => i % W === k) });
    w.on('message', ok); w.on('error', no);
  })));
  const all = parts.flat(), rows: any[] = [];
  for (const width of WIDTHS) for (const adapt of [true, false]) {
    const rs = all.filter(q => q.width === width && q.adapt === adapt), ok = rs.filter(q => !q.r.jam), gaps = ok.map(q => q.r.gap);
    const mean = gaps.reduce((a, b) => a + b, 0) / Math.max(1, gaps.length), real = REAL[String(width)];
    rows.push({ width, habit: adapt ? 'avoidQueues' : 'shortestWay', real, simMean: +mean.toFixed(3), simLowest: +Math.min(...gaps).toFixed(3), simHighest: +Math.max(...gaps).toFixed(3),
      errorPct: +((mean - real) / real * 100).toFixed(1), realFlow: +(1 / real).toFixed(2), simFlow: +(1 / mean).toFixed(2), crowds: rs.length, jams: rs.length - ok.length, perCrowd: rs.map(q => ({ seed: q.seed, ...q.r })) });
  }
  const headline = +(rows.reduce((a, r) => a + Math.abs(r.errorPct), 0) / rows.length).toFixed(1);
  console.table(rows.map(({ perCrowd, ...r }) => r));
  console.log(`Mean absolute error over the 4 cases: ${headline}% (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  console.log(`Saved ${saveNew('results', `kretz-after-engine-fixes-${stamp(new Date())}`, json({
    what: 'Second real-people test: simulated average time gap between people passing, against Kretz, Grünebohm and Schreckenberg (2006), Table 3. Only two gap widths (1.0 m and 1.2 m).',
    rules: 'docs/kretz-test-rules.md', source: 'J. Stat. Mech. (2006) P10014, arXiv:physics/0610077, Table 3', git, node: process.version, params: PARAMS,
    seeds: `${SEEDS[0]} to ${SEEDS.at(-1)}`, people: PEOPLE, measured: `first ${MEASURED} people`, maxTimeSec: MAX_T,
    error: 'Error = (simulated mean - real) / real x 100, per width and habit. Headline: mean of the 4 absolute errors.',
    headline: { meanAbsErrorPct: headline }, warning: 'The paper says the flow at 120 cm was held back by a tailback behind the gap, which our layout does not have.', rows,
  }))}`);
}
