// Random search over model parameters using ONLY the three training widths.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import { rng } from '../src/sim/rng.ts';
import type { Params } from '../src/sim/types.ts';
import { runBottleneck } from './bottleneck.ts';
export const TRAIN = [0.9, 1.4, 2.0];
const runs = JSON.parse(readFileSync(new URL('../data/bottleneck.json', import.meta.url), 'utf8')).runs.filter((r: any) => TRAIN.includes(r.width));
if (isMainThread) {
  const W = 8, secs = Number(process.argv[2] ?? 50);
  const all = (await Promise.all(Array.from({ length: W }, (_, i) => new Promise<any[]>((ok, no) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { seed: 100 + i, secs } }); w.on('message', ok); w.on('error', no);
  })))).flat().sort((a, b) => a.loss - b.loss);
  console.log('tried', all.length);
  for (const r of all.slice(0, 6)) console.log(r.loss.toFixed(4), JSON.stringify(r.p), r.out.map((o: any) => `${o.flow.toFixed(2)}/${o.density.toFixed(1)}`).join(' '));
} else {
  const r = rng(workerData.seed), u = (a: number, b: number) => +(a + r() * (b - a)).toFixed(3), res: any[] = [], end = Date.now() + workerData.secs * 1000;
  let best: any = null;
  while (Date.now() < end) {
    const near = best && r() < 0.6, q = (k: keyof Params, a: number, b: number) => near ? +Math.min(b, Math.max(a, best.p[k] + (r() - 0.5) * (b - a) * 0.25)).toFixed(3) : u(a, b);
    const p: Params = { v0: 1.34, v0sd: 0.2, T: q('T', 0.2, 1.2), l: q('l', 0.25, 0.5), a: q('a', 0.5, 8), D: q('D', 0.02, 0.2), wallGap: q('wallGap', 0.1, 0.25), tau: q('tau', 0.05, 0.5) };
    const out: any[] = []; let loss = 0;
    for (const t of runs) {
      const o = runBottleneck(p, t.width, t.length, t.n, 1); out.push(o);
      loss += ((o.flow - t.flow) / t.flow) ** 2 + 0.5 * ((o.density - t.density) / t.density) ** 2 + (o.done ? 0 : 1);
      if (loss > 1.5) break;
    }
    if (out.length < runs.length) continue;
    const e = { loss, p, out }; res.push(e); if (!best || loss < best.loss) best = e;
  }
  parentPort!.postMessage(res.sort((a, b) => a.loss - b.loss).slice(0, 20));
}
