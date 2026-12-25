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
const pair = (h: any) => [r1(h.avoidQueues?.worsePct ?? null), r1(h.shortestWay?.worsePct ?? null)];
/** The clash search (scripts/scout.ts), cut down for the page. Every number is counted from the file, none typed in. */
export function scoutSummary({ path, file }: { path: string; file: any }) {
  const maps = file.venues.map((v: any) => {
    const re = v.rechecks ?? [], conf = re.filter((x: any) => x.confirmed);
    const best = conf.slice().sort((a: any, b: any) => Math.min(...pair(b.pair)) - Math.min(...pair(a.pair)))[0];
    return {
      venue: v.venue, testLayout: v.testLayout, stallSpots: v.stallSpots?.tested ?? 0, pairsTested: v.pairsTested,
      suspected: v.candidates, rechecked: re.length, confirmed: conf.length, leftPeopleInside: v.blockedPairs,
      notConfirmed: re.filter((x: any) => !x.confirmed).map((x: any) => ({ changes: x.changes, alone: [pair(x.first), pair(x.second)] })),
      best: best ? {
        changes: best.changes, distanceM: best.distanceM, worsePct: pair(best.pair),
        heldOn: [best.pair.avoidQueues.heldOn, best.pair.shortestWay.heldOn], of: best.pair.avoidQueues.of,
        alone: [pair(best.first), pair(best.second)],
        repair: best.repair ? { status: best.repair.status, label: best.repair.label, worsePct: best.repair.worsePct.map(r1) } : null,
      } : null,
      repairs: { under12: conf.filter((x: any) => x.repair?.status === 'under12').length, of: conf.length },
    };
  });
  const sum = (k: string) => maps.reduce((a: number, m: any) => a + m[k], 0);
  return {
    file: basename(path), git: file.git, runId: file.runId, rules: file.rules.inWords, topPerMap: file.rules.topPerVenue,
    recheckCrowds: file.rules.confirmSeeds.length, maps: maps.length,
    pairsTested: sum('pairsTested'), suspected: sum('suspected'), rechecked: sum('rechecked'), confirmed: sum('confirmed'), leftPeopleInside: sum('leftPeopleInside'),
    mapsWithClash: maps.filter((m: any) => m.confirmed > 0).map((m: any) => m.venue),
    mapsWithNone: maps.filter((m: any) => m.confirmed === 0).map((m: any) => m.venue),
    perMap: maps,
  };
}
/** The wrong-answer test (scripts/desk-check.ts), cut down for the page: the counts, and every case the app got wrong. */
export function deskSummary({ path, file }: { path: string; file: any }) {
  const h = (res: any) => Object.fromEntries(res.habits.map((q: any) => [q.habit, { worsePct: r1(q.worsePct), stuck: q.stuck, plan1Stuck: q.plan1Stuck }]));
  return {
    file: basename(path), git: file.git, testChangeCommit: file.testChangeCommit, what: file.what,
    appCrowds: file.appCrowds, truthCrowds: file.truthCrowds, cases: file.report.cases, report: file.report,
    wrong: file.cases.filter((c: any) => c.app !== c.truth).map((c: any) => ({
      id: c.id, venue: c.venue, changes: c.changes, app: c.app, truth: c.truth,
      appHabits: h(c.appResult), truthHabits: h(c.truthResult), truthHeldOn: c.truthResult.heldOn,
    })),
  };
}
export function summarise(files: { path: string; file: any }[], meta: { tag: string; index: string; repair: Repair; repairRule: string; scout?: { path: string; file: any } | null; desk?: { path: string; file: any } | null }) {
  return {
    what: 'Small summary of one results-all run, for the trust page. Every number here is copied from the full file named in "file".',
    tag: meta.tag, index: basename(meta.index), createdAt: new Date().toISOString(),
    git: files[0]?.file.git ?? null,
    score: files[0]?.file.score ?? null,
    heldOnRule: 'Crowds (out of "of") on which the layout scored more than 30% worse than the approved plan of the same case, on the same crowd and habit.',
    repair: meta.repair, repairRule: meta.repairRule,
    scout: meta.scout ? scoutSummary(meta.scout) : null,
    deskCheck: meta.desk ? deskSummary(meta.desk) : null,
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
