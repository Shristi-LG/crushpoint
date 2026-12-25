// A small summary of one results-all run, for the trust page. The full files are too big for a web page
// (the settings file is over 22,000 lines), so this keeps only what the page shows, and names the full file for each set.
import { basename } from 'node:path';
import type { Repair } from './result-sets.ts';

const r1 = (n: number | null) => n === null || !Number.isFinite(n) ? null : Math.round(n * 10) / 10;

/** How many cases (other than the engine as it is) a layout stays under a line in both habits. */
export function casesUnder(variants: any[], layoutId: string, line: number) {
  const cases = variants.filter(v => Object.keys(v.scale ?? {}).length > 0), under = cases.filter(v => {
    const l = v.layouts.find((q: any) => q.id === layoutId);
    return l && Object.values(l.habits).every((h: any) => h.worsePctThanReference !== null && h.worsePctThanReference < line);
  });
  return { passed: under.length, of: cases.length, failedIn: cases.filter(v => !under.includes(v)).map(v => v.label) };
}

/** Written without spacing to keep it small. */
export const compact = (o: unknown) => JSON.stringify(o) + '\n';
/** The clash search, cut down for the page. Filled in by scripts/scout.ts results; null until it has run. */
export function scoutSummary(_scout: { path: string; file: any }): any { return null; }
export function summarise(files: { path: string; file: any }[], meta: { tag: string; index: string; repair: Repair; repairRule: string; scout?: { path: string; file: any } | null }) {
  return {
    what: 'Small summary of one results-all run, for the trust page. Every number here is copied from the full file named in "file".',
    tag: meta.tag, index: basename(meta.index), createdAt: new Date().toISOString(),
    git: files[0]?.file.git ?? null,
    score: files[0]?.file.score ?? null,
    heldOnRule: 'Crowds (out of "of") on which the layout scored more than 30% worse than the approved plan of the same case, on the same crowd and habit.',
    repair: meta.repair, repairRule: meta.repairRule,
    scout: meta.scout ? scoutSummary(meta.scout) : null,
    sets: files.map(({ path, file }) => {
      const settings = file.set === 'temple-settings';
      return {
        set: file.set, file: basename(path), venue: file.venue.name, crowds: file.crowds, seeds: `${file.seeds[0]} to ${file.seeds[file.seeds.length - 1]}`, notes: file.notes,
        // What each layout changes, once per set (the same in every case).
        changes: Object.fromEntries(file.variants[0].layouts.map((l: any) => [l.id, l.changes])),
        variants: file.variants.map((v: any) => ({
          id: v.id, label: v.label, settings: v.settings,
          layouts: v.layouts.map((l: any) => ({
            id: l.id, label: l.label,
            habits: Object.fromEntries(Object.entries(l.habits).map(([h, q]: [string, any]) => [h, {
              mean: r1(q.mean), lowest: r1(q.lowest), highest: r1(q.highest), worsePct: r1(q.worsePctThanReference),
              heldOn: q.heldOn, of: q.of, crowdsWithPeopleLeft: q.crowdsWithPeopleLeft,
            }])),
          })),
        })),
        ...(settings ? { settingsCases: Object.fromEntries(file.variants[0].layouts.filter((l: any) => l.id === 'repair' || l.id.startsWith('slide-')).map((l: any) => [l.id, { label: l.label, under15: casesUnder(file.variants, l.id, 15), under12: casesUnder(file.variants, l.id, 12) }])) } : {}),
      };
    }),
  };
}
