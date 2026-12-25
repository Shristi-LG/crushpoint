# Rules: the College fest exit event with the app's own repair (25 December, written before running)

**The event:** on College fest exit, stall A (1 x 2 m at x 30 to 31, y 12 to 14) is added first, then stall B (1 x 2 m at x 30 to 31, y 16 to 18). These are the two changes in `data/fest-chosen-clash.json`.

**Step 1: what the app says.** `node scripts/fest-app-repair.ts` runs the app's own `testChange` (A alone, B alone, A then B) and `findRepair` on [A, B], unchanged, with the app's normal 20 crowds (seeds 7001 to 7020) and both walking habits. The answer, and the app's "more room" suggestion if it gives one, are saved to `results/fest-app-repair-after-engine-fixes-*.json`.

- We expect the app to suggest **moving stall B 1 m down**: that is what it showed in the browser. If it suggests anything else, the strength run does not start and we report what it said.
- The app chose this repair on crowds 7001 to 7020, the same crowds as the strength check's "engine as it is" case below. So that case is not an independent check of the repair. The 50 new crowds are.

**Step 2: how strong is it.** Exactly the same 15 cases and 50 new crowds as the earlier fest strength checks (see `docs/jobs-25-dec-rules.md`), with the app's repair in place of ours:

- each of the 6 engine settings (v0, T, l, a, D, tau) 20% up and 20% down;
- rain (our assumption: 30% slower, 10% more space);
- the engine as it is, on crowds 7001 to 7020;
- then the engine as it is on 50 new crowds, 9001 to 9050.

All cases use both habits and the app's own `applyChanges`, `judge` and `under`. Command: `node scripts/fest-strength.ts --clash results/fest-app-repair-clash-after-engine-fixes-*.json --run-id <id>`. Results go to `results/fest-strength-chosen-after-engine-fixes-*.json`.

For each case we report whether the clash holds and whether the repair:

- **works:** under 12% worse in both habits;
- **is close to the limit:** under 15%;
- **does not work:** 15% or more, or people left inside.

Every case is reported, including failures. Nothing in the engine, the app or these rules is changed after seeing the results.
