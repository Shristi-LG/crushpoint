# CrushPoint

**Two small changes to an event layout can each look fine and still pack a crowd together. CrushPoint tests them together, before people arrive.**

**[See CrushPoint](https://crushpoint.kiwi61472.workers.dev/)** · [Try it now](https://crushpoint.kiwi61472.workers.dev/#temple) · [How to use it](https://crushpoint.kiwi61472.workers.dev/#guide) · [Does it work?](https://crushpoint.kiwi61472.workers.dev/#evidence) · [Evidence](#the-evidence) · [Weak points](#where-it-is-weak) · [Run it yourself](#run-it-yourself)

![The Temple lane story at its third step. The traffic police ask to move the shoe-stall barrier 3 m along. The card reads 97% more crowding than Plan 1: Clash. A line down the 3D scene compares the crowd with the stall only, on the left, and with both changes, on the right.](docs/images/clash.jpg)

*The website on 26 December 2026. A flower stall was already accepted. Now the police want to move a barrier 3 m. The scene shows one crowd; the 97% comes from 20.*

A planning aid, not a safety certificate. When CrushPoint finds nothing, we say "no problem found in our tests compared with the approved plan".

## The clash in four pictures

A made-up temple lane, 450 people, the same moment in each picture (90 seconds in). People in red are packed at 4 or more per square metre. From picture 2 on, the line compares before (left) with after (right).

| 1. Approved plan | 2. A vendor adds a stall |
|---|---|
| ![Plan 1: the crowd leaves the temple hall through one lane, with a packed spot before the barrier](docs/images/1-approved.jpg) | ![With the flower stall: 11% more crowding than Plan 1, no problem found](docs/images/2-stall.jpg) |
| The starting point. It already has a packed area. | **11% worse: no problem found** |

| 3. The police also move a barrier 3 m | 4. The repair CrushPoint suggests |
|---|---|
| ![With both changes: the packed area fills much more of the lane, 97% more crowding than Plan 1, clash](docs/images/3-both.jpg) | ![With the repair: the barrier is moved 2 m up and the packed area is smaller again](docs/images/4-repair.jpg) |
| **97% worse: clash.** It names both owners to talk to. | **Move the barrier 2 m up: no problem found, little change from the approved plan** |

## Try it yourself

| Page | What you do there |
|---|---|
| **1. The story** | Open a venue and four short steps play by themselves: the approved plan, two changes and the repair. Drag the line to compare before and after |
| **2. Draw your own layout** | Add walls, barriers, gates, stalls, the crowd and the way out, or trace a floor plan (PDF or image). Then press **Run the crowd in 3D** |
| **3. Test a change yourself** | The full planner, beside the 3D scene: test each change, find a repair, look for clashes and print the volunteer sheet. Your own layout opens here too, to be approved first |

There are four example venues: [Temple lane](https://crushpoint.kiwi61472.workers.dev/#temple), [Open-air stage](https://crushpoint.kiwi61472.workers.dev/#stage), [Market street](https://crushpoint.kiwi61472.workers.dev/#market) and [College fest exit](https://crushpoint.kiwi61472.workers.dev/#fest). Or start with [your own layout](https://crushpoint.kiwi61472.workers.dev/#own).

**To run the clash yourself:** open [Temple lane](https://crushpoint.kiwi61472.workers.dev/#temple/test) and press **Test this request**. Accept the stall, test the second request, then press **Find a repair**. On our laptop each test took about 45 seconds and the repair about 70.

![The drawing page: a venue seen from above on a 1 metre grid, with tools for walls, barriers, gates, stalls, crowd and way out, and a button to run the crowd in 3D](docs/images/draw.jpg)

## The evidence

Every number comes from a saved file in [`results/`](results/) that records the code version it was made with. The last column is where each result is weak.

| Question | What we measured | Where it is weak |
|---|---|---|
| **Can two fine changes clash?** | Alone: at most 9.3% worse. Together: **89.4% and 97.3% worse**, over 30% on all 20 crowds. [File](results/temple-clash-b-after-engine-fixes-20261224-200835.json) | A made-up venue, and we chose this example by hand |
| **Is it only our settings?** | We moved six model numbers 20% up and down. The clash stayed over 30% worse in **12 of 12 cases**. [File](results/temple-settings-after-engine-fixes-20261224-200952.json) | In 4 of the 12, on [another set of 20 crowds](results/temple-strength-chosen-after-engine-fixes-20261225-163348.json), the stall alone was already 15% or more worse, so it is not a clean clash there |
| **Is it only one venue?** | 4,431 pairs of changes on 13 maps. **46 of 53 suspected clashes confirmed**, on 8 maps. [First run](results/scout-after-engine-fixes-20261224-225834.json), [re-check](results/recheck-after-engine-fixes-20261225-113554.json) | 19 of the 46 leave a gap under 0.9 m, where the model is less reliable |
| **Does the model match real people?** | **5.3% average error** on 7 gap widths not used for tuning. [File](results/validation-after-engine-fixes-20261225-105104.json) | At 0.9 m it lets through about 14% fewer people. In a [second study](results/kretz-after-engine-fixes-20261225-135540.json) it was 6.6% to 8.9% too fast |
| **Does the app miss clashes?** | It **missed 1 of 56**, with 0 false alarms in 135 cases. [File](results/desk-check-after-engine-fixes-20261225-032322.json) | Compared with a longer run of our own model, not with real crowds |
| **Do its single fixes hold up?** | Ten layouts, pass rules written first: **4 of 7 fixes held up**. [File](results/challenge-after-engine-fixes-20261225-105316.json) | 3 did not, and we improved the tool after an earlier run |

### Every crowd, not only the average

![Dot chart of 20 crowds. Each change alone averages at most 9.3% worse than the approved plan. Both together average 89.4% and 97.3% worse, and every crowd is over 30%. Sliding the stall 2.5 m brings it to 3.4% and 10.9%.](docs/images/chart-clash.svg)

### The same clash with other model settings

![Twelve cases, each with one model number moved 20% up or down. Both changes together stay more than 30% worse in all twelve, from 70% to 149%.](docs/images/chart-settings.svg)

### Simulated people against real people

![Real and simulated people per second for ten gap widths. The averages are within 9% of the real ones at every width except 0.9 m, where the model is about 14% too slow.](docs/images/chart-real-people.svg)

Real data: Pedestrian Dynamics Data Archive, Forschungszentrum Jülich, CC BY 4.0, DOI 10.34735/ped.2006.2.

## How an answer is made

```mermaid
flowchart LR
  A["Approved plan<br/>(Plan 1)"] --> C["Same 20<br/>random crowds"]
  B["New change + every<br/>change accepted today"] --> C
  C --> D["Two ways of walking:<br/>avoid queues,<br/>shortest way"]
  D --> E["Crowding score:<br/>minutes packed at<br/>4+ people per m²"]
  E --> F{"Worse of the two,<br/>against Plan 1"}
  F -->|up to 15%| G["No problem found"]
  F -->|15 to 30%| H["Borderline: stop,<br/>safety officer decides"]
  F -->|over 30%, or people<br/>left inside| I["Clash: stop,<br/>look for a repair"]
```

In the calculation each person is a circle on a flat map; the 3D scene shows the same people walking. Many times a second, each one walks towards the nearest exit along the shortest path, slows down if someone is close ahead, and keeps a little space from neighbours and walls. When people avoid queues, they may switch to a less jammed exit every 2 seconds. This is the collision-free speed model (Tordeux, Chraibi and Seyfried, 2016), tuned on recordings of real people walking through gaps.

A rise too small to count is also "no problem found", even if its percentage is high.

## What you can do with it

| Step | On the website |
|---|---|
| **Before the event** | Draw the venue or trace a floor plan, watch the crowd, and let it look for the single change that helps most |
| **Approve** | Lock the layout as Plan 1, with an owner's name or role for every stall, gate and barrier |
| **Search ahead** | Look for pairs of changes that are fine alone but clash together, and for the largest crowd the plan takes before it is clearly worse. The clash search can take several minutes |
| **On the day** | Enter a change before it is made. CrushPoint tests it with all earlier changes and gives the answer, the owners to talk to and the smallest repair it finds |
| **Hand over** | Print one A4 page for volunteers: the map, the spots to watch, who owns what, and a QR code that opens the plan. You can also copy a link to the plan, or save the day as a file |

<img src="docs/images/volunteer-sheet.png" width="380" alt="The printed volunteer sheet: a map with three numbered spots to watch, a table of owners, the rules for changes, warning signs and a QR code">

All of this happens beside the live 3D scene, on a computer or a phone-size screen. Everything runs in your browser. Nothing you draw leaves your device. All example venues are made up.

## Where it is weak

- **The repair is close to its limit.** When the model's numbers were changed, the 2.5 m repair stayed under 15% in only 9 of 12 cases (it failed with faster walking, more space per person, and a shorter push range). Slides of 3, 3.5 and 4 m passed 11 of 12. No slide we tried passed all 12.
- **More space per person.** If each person takes up 20% more space, the stall alone is already 19.6% worse when people take the shortest way, so it is no longer fine on its own.
- **The approved plan already has packed areas.** Its crowding score is about 206 (avoid queues) and 218 (shortest way). We only say "no problem found", which means no more than 15% worse in our tests.
- **A fallen person** (a fixed block, 0.5 m by 0.7 m, in the narrow gap) makes the approved plan 103.9% and 114.4% worse (`results/temple-fallen-after-engine-fixes-20261224-205036.json`). It is a fixed obstacle in one spot; we do not model people helping, tripping or falling, so the real danger can be higher.

- **Not a clean clash in every case.** In a later test on other crowds, the stall alone was already 15% or more worse in 4 of the 12 model-number cases: faster walking (17.4%), a longer time gap kept (15.3%), more space per person (20.4%) and a shorter push range (15.7%). In the same test, the app's other repair (move the barrier 2 m up) stayed under 12% worse in all 15 cases we tried (`results/temple-strength-chosen-after-engine-fixes-20261225-163348.json`).

## What it cannot do

- It compares layouts. It does not predict injuries or deaths.
- It is a planning aid, not a safety certificate. Agree your plan with security staff or the police.
- The real recordings cover about 180 people walking calmly through one gap. Larger crowds go beyond what we checked.
- Pushing, falling, panic and fights are not modelled, so real danger can be higher.
- Two crowds walking into each other is not covered. There are no stairs, slopes or fire.
- All venues are made up. No real place has been tested yet.
- Above about 5 people per square metre it has not been checked, so the app only says "over 5".
- How people choose a way out is an assumption, not measured.
- With 20 crowds the app can miss rare problems, for example one person not getting out in 1 crowd out of 50.
- Numbers can differ by a few points between browsers and our saved results, because of tiny differences in how each one does its arithmetic.

## The full record

All numbers come from saved result files in [`results/`](results/), each with the code version it was made with. Only results from the model after the engine fixes of 24 December are quoted here (20 crowds each, both ways of walking), except one line on how we chose the Temple lane example, which is marked as old.

<details>
<summary><strong>The Temple lane clash: all tests, the repairs, and how we chose the example</strong></summary>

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
- **The guided example in the app goes stall first, then barrier**, so the app suggests "move the shoe-stall barrier 2 m up". The 2.5 m stall slide is what it suggests for the other order, barrier first.
- **In the browser, the app shows 11% and 97%**: 11% worse for the stall alone (18 of 20 crowds give the same answer) and 97% worse for both (20 of 20), then "move the shoe-stall barrier 2 m up". The app uses its own 20 crowds, not the ones in the table (`results/temple-example-browser-edge-20261226-121012.json`, a browser result: Microsoft Edge 159 on the live site, code version `375b16e`, 26 December).
- **How we chose this example:** by hand. An earlier version had the stall 1 m to the left and the barrier moved 2 m instead of 3 m. On the engine before the fixes, its stall alone was already 15.4% worse and its repair (a 2 m slide) 15.2% worse, so only borderline (`results/temple-clash-before-engine-fixes-20261224-190248.json`, old, before the engine fixes). Later, the clash search found this example's two changes by itself.
- **The repair rule changed once:** on 24 December, from "smallest slide under 15%" to "smallest slide under 12%, else close to the limit" (the app's rule). We changed it after we had seen results on the old engine, and before every run we quote now.

</details>

<details>
<summary><strong>Against real crowds: two studies</strong></summary>

The model was tuned on recordings of real people walking through gaps of 3 widths (0.9, 1.4 and 2.0 m), then checked on 7 other widths from the same experiment (Jülich), with 20 crowds each (`results/validation-after-engine-fixes-20261225-105104.json`, code version `7dfe379`). On those 7 widths it was off by **5.3%** on average for how fast people get through, and **5.2%** for how tightly they pack.

**Weak point: the narrowest gap, 0.9 m.** There the model lets through about 14% fewer people than in reality (1.36 against 1.58 people per second), and in 1 of the 20 crowds people jammed completely and not everyone got out. Results for gaps this narrow are less reliable. That width was used for tuning, so it is not part of the average above.

**A second study.** In a second study with different people (Kretz and others, 2006), our time gaps were 6.6% to 8.9% shorter than real ones. Our model let people through faster than in real life. This covers only two gap widths, 1.0 m and 1.2 m. (`results/kretz-after-engine-fixes-20261225-135540.json`, 20 crowds, both ways of walking; rules written before the run in `docs/kretz-test-rules.md`.)

</details>

<details>
<summary><strong>Ten layouts we did not design it around: 4 fixes held up, 3 did not</strong></summary>

The ten layouts and their pass rules were written before the first run, on 20 December, before we had the idea of clashes. A fix holds up only if it beats no change on all 20 fresh crowds (`results/challenge-after-engine-fixes-20261225-105316.json`, code version `7dfe379`).

- Everyone got out in all ten layouts.
- The app recommended a fix in 7. **4 held up and 3 did not.** Held up: Hall with four doors, Zigzag queue, Stadium funnel, and Two crowds, one gate (each won on 20 of 20 crowds).
- **The 3 that failed:** Subway corner won on 19 of 20 crowds (17% less crowding on average, but there was very little crowding to begin with); Exhibition stalls won on 18 of 20 (8% less); Market street won on 19 of 20 (7% less). The app already warns about both kinds: Exhibition stalls and Market street are gains under 10%, which it marks as possibly chance, and Subway corner starts with under 5 person-minutes of crowding, where it shows no percentages.
- In the other 3 (Open ground, One door, no options, and Footbridge) it said no single change helps.
- We improved the tool after an earlier run on these layouts, so this is not a fully blind test.

</details>

<details>
<summary><strong>Looking for more clashes: 4,431 pairs on 13 maps</strong></summary>

We tried many small changes in every example venue and test layout (moving a barrier 1 to 3 m, adding a 1 m by 2 m stall, opening a shut gate, locking an exit), first each alone, then in pairs of changes that were each fine alone (`results/scout-after-engine-fixes-20261224-225834.json`, code version `574ee91`).

**4,431 pairs tested on 13 maps. All 53 suspected clashes were re-checked on 20 new crowds. 46 were confirmed, on 8 of the 13 maps, and 7 failed.**

- The first run re-checked at most 5 suspected clashes per map (28 of 53). The other 25 were re-checked later with the same rule and the same 20 crowds (`results/recheck-after-engine-fixes-20261225-113554.json`).
- **Why 7 failed:** 4 were just under the 30% line together (28.8% to 29.9% in at least one way of walking); 2 failed because one of the two changes was already 15% or more worse on its own (15.5% and 16.5%), so it is a problem alone, not a clash; and 1 left people inside, which is a blockage, not a clash. Two of the four under the line also had a change that was 15.5% worse alone.
- Confirmed means more than 30% worse in both ways of walking on the 20 new crowds, everyone still gets out, and each change alone is less than 15% worse. 22 other pairs left people inside; they are listed apart and were not re-checked.
- **No clash found on:** Open-air stage, Subway corner, Open ground, Two crowds, one gate, and Exhibition stalls. Open ground had no spot busy enough for a stall, so only barrier and gate changes were tried there.
- The search found our Temple lane example again by itself. The biggest clash was two stalls on the Footbridge, +184.7% and +188.5%. On the College fest exit, moving the front barricade 1 m down and adding a stall 4.6 m away is +75.0% and +75.3% together, while each alone stays under 10%.
- **Repairs:** 43 of the 46 have a repair under 12% (sliding a stall or moving a barrier a little further). The other 3 have only a repair "close to the limit" (12% to 15% worse in one way of walking) (`results/recheck-repairs-after-engine-fixes-20261225-130000.json`).
- **Narrow gaps, less reliable:** our model is less reliable in gaps under 0.9 m (it let 14% fewer people through a 0.9 m gap than the real crowd did). **19 of the 46 confirmed clashes leave a gap under 0.9 m, in the clash or after its repair: 12 in the clash, 19 after the repair.** In 7 of them the gap is between the two changed items. The narrow gaps are 0.5 m to 0.86 m; our College fest exit example leaves 0.54 m, and 0.86 m after its 0.5 m repair. In 27 clashes every gap is at least 1 m, before and after the repair. The Temple lane example keeps every gap at least 1 m (`results/gaps-after-engine-fixes-20261225-135259.json`; gaps are straight-line distances between walls, barriers and stalls; touching is not a gap).
- The rule for picking stall spots was changed once, after a failed first test on the Temple lane; the change and the failed test are recorded in the results file.

</details>

<details>
<summary><strong>How often the app misses a problem: 200 random cases</strong></summary>

We made 200 random cases (one or two small changes to an example venue). The app gave its usual answer from 20 crowds; then we ran each case on 50 different crowds and took that as the right answer (`results/desk-check-after-engine-fixes-20261225-032322.json`, code version `56e1356`).

**This compares the app with a longer run of its own model, not with real crowds.** It shows when 20 crowds are too few. It cannot show whether the model matches real people.

**The app missed 1 of 56 real clashes, with 0 false alarms in 135 cases.** (The 135 are the cases where the right answer was "no problem found".)

- **The missed clash** (case 121, College fest exit, two new stalls): the app said "no problem found", only 1.2% and 3.0% worse, with nobody left inside. In the 50-crowd run, 1 person in 1 of the 50 crowds was still inside at the end. Our rule calls any extra person left inside a clash, even though the crowding score was only 1.2% worse. Something that rare is easy to miss with 20 crowds.
- **The borderline mistake** (case 198, Market street, police barricade removed plus a new stall): the app said 14.1% worse, so "no problem found"; the 50-crowd run said 15.0% worse, so "borderline". The line is at 15%, and this case sits right on it.
- Of 9 real borderline cases, the app got 8 right. We did not change the app or its rules because of these cases.

</details>

**Next step:** test a real, measured venue.

## Run it yourself

Node 24 or later (Node 22.19 also works for us). `npm install`, then `npm run dev` for the website, or `npm run build` for a static site in `dist`.

| Command | What it does |
|---|---|
| `npm test` | Automated checks |
| `npm run build` | Static site in `dist` |
| `npm run validate` | Compare with real crowd recordings; writes `data/validation.json` (add `-- --crowds 20 --tag <name>` to save a dated file in `results/` instead) |
| `npm run results:all -- --tag <name>` | Re-run every Temple lane result set on 20 crowds and save dated files in `results/` |
| `node scripts/results.ts <set>` | Re-run one result set (sets are listed in `scripts/result-sets.ts`) |
| `node scripts/summarise.ts --tag <name>` | Make the small summary file the evidence page reads (run `npm run results:all -- --tag <name>` first: it makes the index file this reads) |
| `node scripts/readme-charts.ts` | Redraw the charts on this page from the saved result files |
| `node scripts/challenge.ts` | Test on ten layouts; writes `data/challenge.json` (same `--crowds` and `--tag` options) |
| `node scripts/scout.ts --tag <name> --workers 10` | Clash search on every map (about 4 hours on 10 cores; `--resume <runId>` continues a stopped run) |
| `node scripts/desk-check.ts --cases-file results/desk-check-cases-20261225.json --count 200 --tag <name> --workers 10` | Wrong-answer test (about 1.5 hours on 10 cores; rules in `scripts/desk-check-rules.md`) |

Result files are never overwritten; each records the code version and whether there were uncommitted changes.

**Host it:** any static host works. On Cloudflare Pages: build command `npm run build`, output folder `dist`. Security headers come from `public/_headers`.

| Folder | What is in it |
|---|---|
| `src/sim` | The crowd model, scoring, clash search and repairs |
| `src/site` | The website: the 3D scene, the venue stories, the drawing tools, the planner panel and the guide |
| `src/app` | What the planner panel uses: testing a change, approvals, clash search and the printed sheet |
| `scripts` | Everything that makes a result file |
| `results` | Every saved result, including the old and failed runs we mention |
| `docs` | Test rules, and the pictures on this page |
| `test` | Automated checks |

## Tools we used

- TypeScript and Vite; Node.js for tests and result scripts.
- Barlow, Barlow Condensed and B612 fonts (Fontsource).
- three.js (MIT licence), for the 3D venues on the website.
- PDF.js, `pdfjs-dist` (Apache 2.0 licence), to open a floor plan saved as a PDF.
- qrcode-generator (MIT licence), for the QR code on the printed sheet.
- Cloudflare Workers for hosting.
- GitHub for code and pull requests.
- **Claude (Anthropic), through Claude Code**, helped write code, tests, result scripts and text. Every number we quote comes from a saved result file, not from an AI. CrushPoint itself uses no AI service: every answer comes from the crowd simulation.

## Credits

- Team: Shristi Choudhary, Krishna Kumari and Suraj Kumar.
- Crowd recordings: Pedestrian Dynamics Data Archive, Forschungszentrum Jülich, CC BY 4.0, DOI 10.34735/ped.2006.2 (DFG KL 1873/1-1, SE 1789/1-1).
- Second study: T. Kretz, A. Grünebohm and M. Schreckenberg, "Experimental study of pedestrian flow through a bottleneck", J. Stat. Mech. (2006) P10014.
- Model: collision-free speed model, Tordeux, Chraibi and Seyfried (2016).
- **Projects that inspired us** (we did not copy their code): ExitLab, Bottleneck, Way Out, Nikaas, NorthStar, Breathing Room, CrowdPulse, Pulse and Redline. They simulate crowds in the browser and test one change at a time; CrushPoint looks at clashes between different people's changes.

CrushPoint is under the [Apache License 2.0](LICENSE). Copyright and data credits are in [NOTICE](NOTICE).
