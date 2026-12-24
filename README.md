# CrushPoint

Draw an event layout, see where the crowd becomes dangerous, and find the single change that helps most.

Runs entirely in the browser. Nothing you draw or upload leaves your device.

- **Watch crowd:** a live simulation showing where people get packed tight.
- **Find a fix:** tests every single barricade move, removal and gate opening, re-tests the best five on new random crowds, with and without people being directed, and shows before and after side by side.
- **Printable plan:** one A4 page for volunteers with the map, the change to make, the spots to watch and when, and what to do.
- **Does it work?** A page showing the results against real crowds and all ten test layouts, including the two failures.
- **Edit layout:** draw walls, barricades, closed gates, exits and crowds, or trace over a floor plan. Save to a file or share a link.

The example venues are fictional.

A planning aid, not a safety certificate.

## Run (Node 24+)

`npm install`, then `npm run dev` for the app or `npm run build` for a static site in `dist`.

| Command | What it does |
|---|---|
| `npm test` | Automated checks |
| `npm run validate` | Compare with real crowd recordings; writes `data/validation.json` |
| `npm run calibrate` | Re-fit the parameters (about 1 minute) |
| `node scripts/findfix.ts` | Find fixes for the fictional fest gate |
| `node scripts/challenge.ts` | Test on ten layouts; writes `data/challenge.json` |
| `node scripts/noise.ts` | Check the fixes over 12 random crowds |

## Host it

Any static host works. On Cloudflare Pages: build command `npm run build`, output folder `dist`. Security headers come from `public/_headers`.

## How it was checked

Fitted on gaps of 0.9, 1.4 and 2.0 m, then tested on seven other widths from the same experiment: mean error 4.8% for flow and 4.8% for density.

### Ten layouts it was not designed around

The layouts in `data/test-layouts.ts` and the pass rules were written before the first run. Re-run with `node scripts/challenge.ts` (about 2 minutes).

- Everyone got out in all ten; nobody got stuck.
- It recommended a fix in seven. **Five held up on six fresh random crowds; two did not.** Both failures were gains under 10%, so the app now marks small gains as possibly chance. When crowding is under 5 person-minutes (our own cut-off, not a safety limit) it shows no percentages, so for Subway corner it now suggests volunteers instead of its small fix.
- In three layouts it said nothing helps, including one with no crowding and one with nothing movable.

This test also exposed a flaw that we fixed: everyone took the shortest way out, so 1,177 of 1,200 people squeezed into a newly opened side lane. People now move away from slow queues, and every shortlisted fix is tested both ways. In that layout, opening the lane cuts crowding by about 10% if volunteers send people both ways, and makes it about 150% worse if nobody does. Fixes are ranked by the worse case.

Because the tool was changed after seeing the first results, this is no longer a fully blind test.

## Limits

- Real data covers about 180 people (soldiers) walking calmly through one gap. Larger crowds are extrapolation.
- The model does not simulate pushing, falling, panic or counter-flow, so real danger can be higher.
- Densities above about 5 people/m² are outside the checked range. Use them to compare layouts, not as predictions.
- People leave slow queues for quicker routes, but in our check they guessed the wait at about half its real length. How people choose routes is an assumption, not fitted to data.

## Credits

- Crowd recordings: Pedestrian Dynamics Data Archive, Forschungszentrum Jülich, CC BY 4.0, DOI 10.34735/ped.2006.2 (DFG KL 1873/1-1, SE 1789/1-1).
- Model: collision-free speed model, Tordeux, Chraibi and Seyfried (2016).
- Built with AI assistance (Claude Code).
