// Small pure helpers for scripts/results.ts, kept apart so tests can use them without starting workers.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

/** More than this much worse than the reference on the same crowd counts as "held" (the brief's clash line). */
export const CLASH_PCT = 30;

/** How much worse than the reference, in %. A reference of 0 gives Infinity for any crowding, 0 for none. */
export function worsePct(score: number, ref: number): number {
  if (ref > 0) return (score - ref) / ref * 100;
  return score > 0 ? Infinity : 0;
}
/** Crowds (same seed, same habit) on which this layout scored more than CLASH_PCT % worse than the reference. */
export function heldOn(scores: number[], ref: number[]): number {
  if (scores.length !== ref.length) throw new Error('Scores and reference must cover the same crowds');
  return scores.filter((s, i) => worsePct(s, ref[i]) > CLASH_PCT).length;
}
export function summary(a: number[]) {
  return { mean: a.reduce((s, q) => s + q, 0) / a.length, lowest: Math.min(...a), highest: Math.max(...a) };
}
/** "401-405" or "7,9,12" or a mix. */
export function parseSeeds(s: string): number[] {
  const out = s.split(',').flatMap(p => {
    const [a, b] = p.trim().split('-').map(Number);
    if (!Number.isInteger(a) || (b !== undefined && (!Number.isInteger(b) || b < a))) throw new Error(`Bad seed list "${s}"`);
    return b === undefined ? [a] : Array.from({ length: b - a + 1 }, (_, k) => a + k);
  });
  if (new Set(out).size !== out.length) throw new Error(`Seed list "${s}" repeats a seed`);
  return out;
}
export function stamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
/** Writes a new file and never replaces an old one: if the name is taken, adds -2, -3, ... */
export function saveNew(dir: string, base: string, text: string): string {
  mkdirSync(dir, { recursive: true });
  for (let k = 1; ; k++) {
    const file = join(dir, `${base}${k > 1 ? `-${k}` : ''}.json`);
    try { writeFileSync(file, text, { flag: 'wx' }); return file; }
    catch (e: any) { if (e.code !== 'EEXIST') throw e; }
  }
}
/** Smallest option whose worse % is below the line under every habit, or null. Options are tried smallest first. */
export function smallestUnder<T extends { size: number; worse: number[] }>(options: T[], line: number): T | null {
  return [...options].sort((a, b) => a.size - b.size).find(o => o.worse.every(w => w < line)) ?? null;
}
/** JSON cannot hold Infinity; write it as null and say so in the file. */
export const json = (o: unknown) => JSON.stringify(o, (_, v) => typeof v === 'number' && !Number.isFinite(v) ? null : v, 1) + '\n';
