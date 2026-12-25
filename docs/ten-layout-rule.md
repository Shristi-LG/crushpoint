# Ten-layout test: the rule for the re-run (decided 25 December, before the run)

The ten layouts in `data/test-layouts.ts` are run again on the model after the engine fixes of 24 December.

- Crowds: **20** fresh crowds (seeds 301 to 320), from merged `main`, with the commit saved:
  `node scripts/challenge.ts --crowds 20 --tag after-engine-fixes`
- Pass rules, **unchanged** from the first run:
  - *finishes*: everyone reaches an exit in every unchanged run;
  - *holds*: the recommended fix beats no change **on all fresh crowds**, now all 20 (nobody more is left inside, and the crowding score is lower, on each crowd);
  - *best*: no other shortlisted fix is more than 5% better on the fresh crowds.
- For each layout the file also shows **on how many of the 20 crowds the fix won** (`wonOn` of `of`) and the **average change** (`averageChangePct`), so a near miss is clear. A fix that wins on 19 of 20 crowds does **not** hold up.
- We publish whatever comes out. The rule is not changed after seeing the results.
