# Wrong-answer test: rules (written and committed before any run)

Question: how often does the app say "no problem found" when there is a real problem?

This checks the app against **its own model** (the same crowd simulation with more crowds), not against real life.

## What is tested

- **The app's answer:** `testChange` from `main` at commit `7dfe379` (testChange last changed in `788baac`; the commit is also recorded in every result file), used without changes, with its normal 20 crowds (seeds 7001 to 7020, both habits; 3 crowds when the map itself traps people, as testChange does).
- **The "right answer":** the same case on **50 different fresh crowds** (seeds 8001 to 8050), both habits, judged with the same rules as the app: Person A's `judge()` in `src/sim/changes.ts` (more than 15% worse: borderline; more than 30% worse: clash; a rise under 5 person-minutes counts as no problem; more people stuck than in Plan 1 counts as a clash; the worse habit decides).
  - If part of the crowd area has no way to any exit at all (`traps()`, a fact of the map, the same for every crowd), the right answer is "clash" without running crowds, because then people are stuck on every crowd.

## The cases

- 300 cases, made by `scripts/desk-check-cases.ts` with the fixed seed 20261225, across the 4 example venues (College fest exit, Temple lane, Open-air stage, Market street), one venue picked at random for each case.
- Each case has 0, 1 or 2 earlier changes (picked at random) and one new change. All changes in a case are to different items.
- Realistic changes, picked at random:
  - a barricade moved 1, 2 or 3 m in one of four directions;
  - a barricade removed;
  - a shut gate opened;
  - a new stall, 1 x 2 m either way round, on a 0.5 m grid, where at least 20% of the crowd walks through its spot in the approved plan (one walkway run per habit, seed 4999), not on a wall, stall, exit or the crowd area (touching is allowed).
- A change that the app refuses (for example a barricade moved through a wall) is drawn again. Nothing is picked by hand.
- The list is saved to `results/` and committed before any case is run.
- The trial (5 cases) only measures time. It does not show any answers.
- **Decided before seeing any results:** if the trial says the full run would take more than 2 hours, the run uses the first 200 cases of the list instead of 300. The list is in random order, so the first 200 are still a random sample.

## What is reported

- **Main result: missed clashes** = cases where the right answer is "clash" (more than 30% worse) but the app said "no problem found". Reported **out of all real clashes** (right answer "clash"), not out of all cases.
- Reported separately:
  - real clashes the app called "borderline";
  - other problems missed: right answer "borderline", app said "no problem found";
  - false alarms: right answer "no problem found", app said "borderline" or "clash" (each counted);
  - close cases: right answer within 3 percentage points of the 15% or 30% line (in the habit that decides), and how many of them the app answered differently;
  - the full 3 x 3 table of app answer against right answer.
- If there are fewer than 30 real clashes, the number is reported as it is and called a small sample. No extra cases are picked by hand.
- These rules are not changed after seeing results. Every case and both answers are saved.
- Progress is saved after every case (one line per case), so a stopped run continues where it stopped.

## Decision after the trial (made before seeing any answers; the trial prints only timing)

- Trial on 24 Dec: 5 cases took 15.4 minutes on 2 workers while the scout used the other 10 cores, which is 6.14 worker-minutes a case.
- Full run estimate, as the rule says: 300 cases x 6.14 / 10 workers = about 184 minutes, which is more than 2 hours.
- So the run uses the **first 200 cases** of the list (cases 0 to 199). The real run may be faster (the trial includes one-time Plan 1 runs and shared the processor), but the rule is applied as written.
