# CrushPoint

**Two people each move one thing, and each thing is fine. Together they trap a crowd.** CrushPoint is a crowd simulation for event planners. It tests changes to an approved event layout, alone and together, and shows when two harmless-looking changes add up to a dangerous squeeze.

Try it: **https://crushpoint.pages.dev**

A planning aid, not a safety certificate. When CrushPoint finds nothing, we say "no problem found in our tests compared with the approved plan".

> Draft README, 24 December. Parts marked *to be added* are waiting for test runs. Parts marked *being built* are not in `main` yet.

## The problem

An event layout gets approved. Then, on the day, different people make small changes: a vendor adds a stall, a policeman moves a barrier, someone keeps a gate locked. Each change looks fine on its own. Nobody checks them together.

## What CrushPoint does

**In `main` now**

- **Draw the place:** walls, barricades, gates, exits, stalls (solid boxes with real size) and crowd areas, or trace over a floor plan. Save to a file or share a link.
- **Watch the crowd:** dots walk out; red marks where people are packed tight (4 or more people per square metre).
- **Find a fix:** tests every single barricade move, removal and gate opening, re-tests the best five on new random crowds, with people avoiding queues and with everyone taking the shortest way, and shows before and after.
- **Printable plan:** one A4 page for volunteers with the map, the spots to watch and what to do.
- **Does it work?** a page with the evidence and the limits.

Everything runs in your browser. Nothing you draw leaves your device. All example venues are made up.

**Being built (not in `main` yet)**

- Approving a plan as Plan 1, with an owner's name or role for every stall, gate and barrier.
- The change desk for the control room: enter a change before it is made, and CrushPoint tests it on the site as it is now, with all earlier changes, against Plan 1. The answer is "no problem found" (up to 15% worse), "borderline" (15 to 30% worse: stop until the safety officer decides) or "clash" (more than 30% worse: stop), with the items and owners involved and the smallest repair.
- A clash finder that searches pairs of changes by itself.

## How it works, in simple words

Each person is a dot. Many times a second, every dot walks towards the nearest exit along the shortest path, slows down if someone is close ahead, and keeps a little space from neighbours and walls. Every 2 seconds people may switch to a less jammed exit. This is the collision-free speed model (Tordeux, Chraibi and Seyfried, 2016), tuned on recordings of real people walking through gaps.

We score a layout by the **crowding score**: the minutes people spend packed at 4 or more people per square metre, added up over everyone. Lower is better. Every change is compared with the approved plan (Plan 1), on the same random crowds, with two ways of walking: people who avoid queues, and people who take the shortest way. The worse of the two decides.

## Results so far

All numbers come from saved result files in [`results/`](results/), each with the code version it was made with. Only results from the model after the engine fixes of 24 December are quoted here (20 crowds each, both ways of walking).

### The Temple lane clash

A vendor adds a 1 m by 2 m stall and the police move a barrier 3 m (`results/temple-clash-b-after-engine-fixes-20261224-200835.json`):

| Change | People avoid queues | Shortest way |
|---|---|---|
| Barrier moved 3 m | 1.5% better | 0.7% better |
| Stall added | 3.5% worse | 9.3% worse |
| **Both together** | **89.4% worse** | **97.3% worse** |

Each change alone stays under 15% worse. Together they are more than 30% worse on all 20 crowds, in both ways of walking.

- **Changing the model's own numbers:** we changed six numbers inside the model, one at a time, 20% up and 20% down. The clash was more than 30% worse on all 20 crowds, in both ways of walking, in all 12 cases (`results/temple-settings-after-engine-fixes-20261224-200952.json`).
- **Rain** (our own assumption: 30% slower walking, 10% more space between people): together the two changes are 91.3% and 100.9% worse than the approved plan in rain (`results/temple-rain-after-engine-fixes-20261224-202041.json`).
- **The smallest repair:** sliding the stall 2.5 m along the lane brings it to 3.4% and 10.9% worse than the approved plan.

### Weak points

- **The repair is close to its limit.** When the model's numbers were changed, the 2.5 m repair stayed under 15% in only 9 of 12 cases (it failed with faster walking, more space per person, and a shorter push range). Slides of 3, 3.5 and 4 m passed 11 of 12. No slide we tried passed all 12.
- **More space per person.** If each person takes up 20% more space, the stall alone is already 19.6% worse when people take the shortest way, so it is no longer fine on its own.
- **The approved plan already has packed areas.** Its crowding score is about 206 (avoid queues) and 218 (shortest way). So we only say a change is "no worse than the approved plan" in our tests.
- **A fallen person** (a fixed block, 0.5 m by 0.7 m, in the narrow gap) makes the approved plan 103.9% and 114.4% worse (`results/temple-fallen-after-engine-fixes-20261224-205036.json`). It is a fixed obstacle in one spot; we do not model people helping, tripping or falling, so the real danger can be higher.

### Against real crowds: being measured again

The model was tuned on recordings of real people walking through gaps of 3 widths, then checked on 7 other widths from the same experiment (Jülich). That check was made before the engine fixes of 24 December, so it is being measured again on the fixed model, with 20 crowds. Known weak point from the first check: at the narrowest gap (0.9 m) the model let fewer people through than in reality.

### Ten layouts we did not design it around: being measured again

The ten layouts and their pass rules were written before the first run, on 20 December, before we had the idea of clashes. The first run was made before the engine fixes, so it is being measured again on the fixed model, with 20 crowds. Known failures from the first run: two of the seven recommended fixes did not hold up (Exhibition stalls and Market street); both were small gains, so the app now marks gains that small as possibly chance.

### To be added

- Real-crowd check and ten-layout test on the fixed model, 20 crowds: *being measured again*.
- Clash search on every example venue and test layout: *to be added*.
- How often the app says "no problem found" when there is a real problem (its answer against the same case on 50 more crowds): *to be added*.
- A real place, measured and traced: *to be added*.

## What it cannot do

- It compares layouts. It does not predict injuries or deaths.
- It is a planning aid, not a safety certificate. Agree your plan with security staff or the police.
- The real recordings cover about 180 people walking calmly through one gap. Larger crowds go beyond what we checked.
- Pushing, falling, panic and fights are not modelled, so real danger can be higher.
- Two crowds walking into each other is not covered. There are no stairs, slopes or fire.
- All venues are made up. No real place has been tested yet.
- Above about 5 people per square metre it has not been checked, so the app only says "over 5".
- How people choose a way out is an assumption, not measured.
- 82 people per metre per minute is a careful UK planning limit. We use it to size a crowd, not to test the model.

## Run it yourself

Node 24 or later (Node 22.19 also works for us). `npm install`, then `npm run dev` for the app, or `npm run build` for a static site in `dist`.

| Command | What it does |
|---|---|
| `npm test` | Automated checks |
| `npm run build` | Static site in `dist` |
| `npm run validate` | Compare with real crowd recordings; writes `data/validation.json` (add `-- --crowds 20 --tag <name>` to save a dated file in `results/` instead, once `c/remeasure` is merged) |
| `npm run results:all -- --tag <name>` | Re-run every Temple lane result set on 20 crowds and save dated files in `results/` |
| `node scripts/results.ts <set>` | Re-run one result set (sets are listed in `scripts/result-sets.ts`) |
| `node scripts/summarise.ts --tag <name>` | Make the small summary file the evidence page reads |
| `node scripts/challenge.ts` | Test on ten layouts; writes `data/challenge.json` (same `--crowds` and `--tag` options) |

Result files are never overwritten; each records the code version and whether there were uncommitted changes.

**Host it:** any static host works. On Cloudflare Pages: build command `npm run build`, output folder `dist`. Security headers come from `public/_headers`.

## Tools we used

- TypeScript and Vite; Node.js for tests and result scripts.
- Barlow and Barlow Condensed fonts (Fontsource).
- Cloudflare Pages for hosting.
- GitHub for code and pull requests.
- **Claude (Anthropic), through Claude Code**, helped write code, tests, result scripts and text. Every number we quote comes from a saved result file, not from an AI. CrushPoint itself uses no AI service: every answer comes from the crowd simulation.

## Credits

- Crowd recordings: Pedestrian Dynamics Data Archive, Forschungszentrum Jülich, CC BY 4.0, DOI 10.34735/ped.2006.2 (DFG KL 1873/1-1, SE 1789/1-1).
- Model: collision-free speed model, Tordeux, Chraibi and Seyfried (2016).
- **Projects that inspired us** (we did not copy their code): ExitLab, Bottleneck, Way Out, Nikaas, NorthStar, Breathing Room, CrowdPulse, Pulse and Redline. They simulate crowds in the browser and test one change at a time; CrushPoint looks at clashes between different people's changes.
