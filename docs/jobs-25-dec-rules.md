# Rules for the jobs of 25 December, written before running them

All three jobs run from one fixed code version: `main` at `7dfe379` plus the clash search scripts from pull request #16 (commit `cbe1bc2`), plus these job scripts and rules. Nothing in `src/` is changed: the app, its engine and its rules are used as they are. Every result file records the commit it ran on. Crowds: 20, both walking habits (people avoid queues; everyone takes the shortest way), unless a rule below says otherwise. Results are reported whatever they show.

## Job 1: how strong is the College fest exit clash?

- **Changes, in this order:** first a 1 m by 2 m stall at x 29 to 30, y 19.5 to 21.5; then the front barricade moved 1 m down. **Repair:** the front barricade moved 0.5 m left after both.
- **Layouts on the same crowds:** the approved plan, the stall alone, the barricade move alone, both (the clash), and both plus the repair.
- **Cases:** the engine as it is; each of the six engine settings (walking speed v0, following gap T, body space l, push strength a, push range D, turning time tau) 20% lower and 20% higher, one at a time (12 cases, as for the Temple lane); and rain (our own assumption: 30% slower walking and 10% more space). Each case is compared with the approved plan in the same case. Crowd seeds 7001 to 7020 (the app's own).
- **50 new crowds:** the engine as it is, seeds 9001 to 9050, the same five layouts.
- **Verdicts come from the app's own `judge`:** "the clash holds" means the app calls both together a clash. "The repair works" means both plus the repair is under 12% worse than the approved plan in both habits, with nobody left inside (the app's repair rule); under 15% is "close to the limit"; otherwise it does not work. We also report each change alone, the percentages, and on how many crowds both together were more than 30% worse.
- Script: `node scripts/fest-strength.ts --run-id <id> --workers 10 --tag after-engine-fixes`.

## Job 2: the suspected clashes that were not re-checked

- The overnight clash search (`results/scout-after-engine-fixes-20261224-225834.json`) found 53 suspected clashes and re-checked only the best 5 per map (28). This job re-checks the other 25.
- **Same rule as the search:** on the same 20 confirm crowds (seeds 6001 to 6020), each pair is **confirmed** if together it is more than 30% and at least 30 person-minutes worse than the approved plan in both habits, nobody is left inside, and each change alone is less than 15% worse in both habits. Otherwise it **failed**, and we say why. These 20 crowds were never used on these 25 pairs.
- The changes are rebuilt from the same map, walkway runs (seed 4999) and labels as in the search; a pair that cannot be rebuilt is listed as such, not dropped. No repairs are searched in this job.
- Script: `node scripts/scout.ts --recheck results/scout-after-engine-fixes-20261224-225834.json --tag after-engine-fixes --workers 10 --cache results/recheck-runs-cache.jsonl`.

## Job 3: a real place, from published sizes

**Wording for every result:** "Based on published sizes. Not measured or visited by us, and not checked by the temple. The objects and changes are invented examples." We never say the real place is unsafe.

- **Published sizes** (source: http://www.bharatonline.com/punjab/golden-temple/architecture.html, read on 25 December 2026): "The doorframe of the arch is about 10ft in height and 8ft 6inches in breadth." We take the doorframe breadth, 8 ft 6 in (2.59 m), as the width of the arch opening. The bridge "is 202 feet in length and 21 feet in width" (61.6 m by 6.4 m).
- **Our assumptions** (not from the source):
  - One-way crowd: from an open area in front of the arch, through the arch, along the bridge, leaving at the far end of the bridge.
  - Open area: 38 m wide and 29 m deep, closed on the other three sides. The map is 40 m wide.
  - Arch passage: 3 m deep, as wide as the opening, centred on the bridge.
  - The crowd starts in a 34 m by 20 m area in the open area, 7 m back from the wall with the arch.
  - Neutral example objects only: two queue rails (movable barriers, 5 m long, 6 m apart, at right angles to the wall, ending 1 m before it, centred on the arch) and a small water table (1.2 m by 0.6 m, at x 8 to 9.2, y 25 to 25.6, at the side of the open area).
  - The rest of the temple (the circular path, the tank, the shrine) is not in the map.
- **Crowd number, fixed before the clash search:** find the largest crowd that the starting plan clears in time (everyone out within the usual 10 minutes, and everyone placed) on all 20 crowds, seeds 6001 to 6020, in both habits. Search: 200, 400, 800 and so on until one fails, then halve the gap down to steps of 100. **Use 80% of that number, rounded down to the nearest 100**, because at its exact limit almost any small change would look like a clash. The number is written to `docs/real-place-crowd.md` and committed before the clash search runs, and is not changed afterwards, even if no clash is found.
- **Clash search:** exactly the same as for the other maps (`scripts/scout.ts`, same rules, crowds and repair search), on this map only: `node scripts/scout.ts --map data/real-place.json --tag after-engine-fixes --workers 10 --cache results/real-place-runs-cache.jsonl`. The layout is not adjusted to create a clash.
- **Expected to run long:** a test before the run found about 1,950 stall spots on this map, almost all on the long bridge, where everyone walks, so the search may not finish within the time limit. We do not shorten the search, change its rules or shorten the bridge to make it fit. If it is stopped, it is reported as incomplete. The search keeps every finished crowd run in a cache file (`--cache`), so a closed window loses no finished work; the results are the same with or without the cache.
- The real place is not put on the trust page yet.

## Time limits

The jobs run one after another (1, 2, 3). No job starts more than 3 hours after the first one started. A job still running at 3 hours may finish, up to 4 hours in total; then it is stopped, whatever is complete is saved and marked incomplete, and the scheduled task is removed. If a job fails, the reason is saved and the next job runs.

## Added 25 Dec, about 13:30: repairs for the 20 newly confirmed clashes

Written before running. The re-check (job 2) gave no repairs. To say whether all 46 confirmed clashes have a repair under 12%, the 20 newly confirmed ones get a repair search with **exactly the same rule as the first overnight run** (`node scripts/scout.ts --recheck <overnight summary> --repairs`). The repair code was moved into one function, `repairOf`, used by both, so the rule cannot differ:

- Slide a stall of the pair, or move a moved barrier further, 0.5 to 4 m in four directions. A slid stall must stay where at least 1% of the crowd walks.
- Screen on crowds 5001 to 5003; the 3 smallest that are under 15% there are checked on crowds 6001 to 6020, both habits.
- The smallest under 12% worse in both habits is the repair; else the smallest under 15% ("close to the limit"); else "no repair found".

The confirm runs come from the job 2 cache, so the confirmed/failed result is the same. Results: `results/recheck-repairs-after-engine-fixes-*.json`.

## Added 25 Dec, about 13:20: narrow gaps, and choosing the best College fest exit clash

Written before running. Script: `scripts/gaps.ts` (geometry only, no crowd runs).

- **Gap**: the straight-line distance between two solid things (walls, barricades and shut gates are lines; stalls are boxes). Open gates, exits and the crowd area are not solid. For each changed item (a moved barrier, a new or slid stall) we measure its distance to the other changed item and to every other solid thing. Touching (0 m) is no passage and is not counted. This reproduces Person A's 0.54 m (fest clash) and 0.86 m (its 0.5 m repair).
- **Narrow**: under 0.9 m, where our model is less reliable. Gaps under 0.23 m (no body centre fits in the engine) count as narrow too and are listed.
- Done for all 46 confirmed clashes, for the clash and after its repair, and for the Temple lane demo and the fest clash.
- **Best College fest exit clash** (Person C's rule): every gap at least 1 m in the clash and after its repair; each change alone under 12% worse and both together over 30% worse, in both habits, on the 20 re-check crowds; the repair under 12%. If several qualify, the one with the widest narrowest gap; if still tied, the stronger clash (the higher of its lower habit). If none qualifies: the current clash with the repair "barricade 1 m left".
- The chosen clash then gets the same 15 strength cases (12 settings, rain, engine as it is) on crowds 7001 to 7020 and 50 new crowds 9001 to 9050, with the app's own judge (`scripts/fest-strength.ts --clash <file>`).

## Added 25 Dec, about 13:35: strength of the chosen College fest exit clash

Written before running. The clash chosen by the rule (see the c/unchecked-clashes rules, "choosing the best College fest exit clash") is in `data/fest-chosen-clash.json`: two 1 x 2 m stalls against the outside of the exit wall, at x 30 to 31, y 12 to 14 and y 16 to 18. Repair: stall A slid 1.5 m right. The same 15 cases as job 1 (12 settings, rain, engine as it is on 7001 to 7020) and 50 new crowds (9001 to 9050), with the app's own applyChanges, judge and under: `node scripts/fest-strength.ts --clash data/fest-chosen-clash.json --run-id <id>`. Results: `results/fest-strength-chosen-after-engine-fixes-*.json`.
