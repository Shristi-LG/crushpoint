# Rules: the Temple lane example with the app's own repair (25 December, written before running)

**The example:** on Temple lane, the police move the shoe-stall barrier 3 m right, and a vendor adds a 1 x 2 m stall at x 28.5 to 29.5, y 12 to 14. This is the clash on the trust page and in the README.

**Step 1: what the app says.** `node scripts/temple-app-repair.ts` runs the app's own `testChange` (each change alone, and both) and `findRepair`, unchanged. It uses the app's normal 20 crowds (seeds 7001 to 7020) and both walking habits, and it tries both orders: barrier then stall, and stall then barrier. The app looks at the newest change first, so the order can change its answer. Everything is saved to `results/temple-app-repair-after-engine-fixes-*.json`.

- We expect the app to suggest **moving the shoe-stall barrier 2 m up**: that is what it showed in the browser.
- The strength run uses the first order in which the app gives that repair.
- If neither order gives it, the strength run does not start and we report what the app said.
- The app chose its repair on crowds 7001 to 7020, the same crowds as the "engine as it is" case below. So that case is not an independent check. The 50 new crowds are.

**Step 2: how strong is it.** The same cases as the College fest strength checks:

- each of the 6 engine settings (v0, T, l, a, D, tau) 20% up and 20% down;
- rain (our assumption: 30% slower, 10% more space);
- the engine as it is, on crowds 7001 to 7020;
- the engine as it is on 50 new crowds, 9001 to 9050.

All cases use both habits and the app's own `applyChanges`, `judge` and `under`. Command: `node scripts/fest-strength.ts --venue temple --clash results/temple-app-repair-clash-after-engine-fixes-*.json --rules docs/temple-app-repair-rules.md --run-id <id>`. Results go to `results/temple-strength-chosen-after-engine-fixes-*.json`.

For each case we report whether the clash holds and whether the repair:

- **works:** under 12% worse in both habits;
- **is close to the limit:** under 15%;
- **does not work:** 15% or more, or people left inside.

Every case is reported. Nothing in the engine, the app or these rules is changed after seeing the results.
