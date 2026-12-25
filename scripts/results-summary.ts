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
const sum2 = (maps: any[], k: string) => maps.reduce((a, m) => a + m.repairs[k], 0);
const pair = (h: any) => [r1(h.avoidQueues?.worsePct ?? null), r1(h.shortestWay?.worsePct ?? null)];
/** The clash search (scripts/scout.ts), cut down for the page. Every number is counted from the file, none typed in. */
/** Why a re-checked pair was not confirmed, from its numbers: people left inside first, then under the 30% line together,
 *  then a change that was 15% or more worse alone. */
function failure(x: any) {
  const p = pair(x.pair), alone = [pair(x.first), pair(x.second)];
  const left = (x.pair.avoidQueues.peopleLeft ?? 0) + (x.pair.shortestWay.peopleLeft ?? 0);
  const reason = left > 0 || p.some(v => v === null) ? 'leftInside' : p.some(v => v! <= 30) ? 'underLine' : 'aloneTooBig';
  return { changes: x.changes, together: p, alone, reason, aloneTooBig: alone.flat().some(v => v !== null && v >= 15) };
}
export function scoutSummary({ path, file }: { path: string; file: any }, recheck?: { path: string; file: any } | null, gaps?: { path: string; file: any } | null) {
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
      repairs: { under12: conf.filter((x: any) => x.repair?.status === 'under12').length, close: conf.filter((x: any) => x.repair?.status === 'close').length, of: conf.length },
      failed: re.filter((x: any) => !x.confirmed).map(failure),
    };
  });
  // --recheck results: the suspected clashes the first run did not re-check, with the same rule and crowds (and repairs)
  if (recheck) for (const rv of recheck.file.venues) {
    const m = maps.find((q: any) => q.venue === rv.venue); if (!m) continue;
    const re = rv.rechecks ?? [], conf = re.filter((x: any) => x.confirmed);
    m.rechecked += re.length; m.confirmed += conf.length;
    m.repairs.under12 += conf.filter((x: any) => x.repair?.status === 'under12').length; m.repairs.close += conf.filter((x: any) => x.repair?.status === 'close').length; m.repairs.of += conf.length;
    m.failed.push(...re.filter((x: any) => !x.confirmed).map(failure));
    for (const x of conf) if (!m.best || Math.min(...pair(x.pair) as number[]) > Math.min(...m.best.worsePct)) m.best = { changes: x.changes, distanceM: x.distanceM, worsePct: pair(x.pair), heldOn: [x.pair.avoidQueues.heldOn, x.pair.shortestWay.heldOn], of: x.pair.avoidQueues.of, alone: [pair(x.first), pair(x.second)], repair: x.repair ? { status: x.repair.status, label: x.repair.label, worsePct: (x.repair.worsePct ?? []).map(r1) } : null };
  }
  const g = gaps?.file.counts?.all46;
  const sum = (k: string) => maps.reduce((a: number, m: any) => a + m[k], 0);
  return {
    file: basename(path), git: file.git, runId: file.runId, rules: file.rules.inWords, topPerMap: file.rules.topPerVenue,
    recheckCrowds: file.rules.confirmSeeds.length, maps: maps.length,
    pairsTested: sum('pairsTested'), suspected: sum('suspected'), rechecked: sum('rechecked'), confirmed: sum('confirmed'), leftPeopleInside: sum('leftPeopleInside'),
    mapsWithClash: maps.filter((m: any) => m.confirmed > 0).map((m: any) => m.venue),
    mapsWithNone: maps.filter((m: any) => m.confirmed === 0).map((m: any) => m.venue),
    perMap: maps,
    repairs: { under12: sum2(maps, 'under12'), close: sum2(maps, 'close'), of: sum2(maps, 'of') },
    failed: maps.flatMap((m: any) => m.failed.map((f: any) => ({ venue: m.venue, ...f }))),
    recheck: recheck ? { file: basename(recheck.path), git: recheck.file.git, runId: recheck.file.runId, rechecked: recheck.file.totals.rechecked, confirmed: recheck.file.totals.confirmed } : null,
    gaps: gaps && g ? { file: basename(gaps.path), git: gaps.file.git, of: g.clashes, under09: g.anyGapUnder09InClashOrRepair, inClash: g.anyGapUnder09InClash, afterRepair: g.anyGapUnder09AfterRepair, betweenItems: g.twoItemsUnder09, allAtLeast1m: g.allGapsAtLeast1mBothWays,
      sizes: [...new Set(gaps.file.clashes.flatMap((c: any) => [...c.clash.under, ...(c.repaired?.under ?? [])].map((u: any) => u.m)))].sort((a: any, b: any) => a - b) } : null,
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
export function summarise(files: { path: string; file: any }[], meta: { tag: string; index: string; repair: Repair; repairRule: string; scout?: { path: string; file: any } | null; desk?: { path: string; file: any } | null; recheck?: { path: string; file: any } | null; gaps?: { path: string; file: any } | null }) {
  return {
    what: 'Small summary of one results-all run, for the trust page. Every number here is copied from the full file named in "file".',
    tag: meta.tag, index: basename(meta.index), createdAt: new Date().toISOString(),
    git: files[0]?.file.git ?? null,
    score: files[0]?.file.score ?? null,
    heldOnRule: 'Crowds (out of "of") on which the layout scored more than 30% worse than the approved plan of the same case, on the same crowd and habit.',
    repair: meta.repair, repairRule: meta.repairRule,
    scout: meta.scout ? scoutSummary(meta.scout, meta.recheck, meta.gaps) : null,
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
