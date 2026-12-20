# CrushPoint

Draw an event layout, see where the crowd becomes dangerous, and find the smallest change that fixes it.

Runs entirely in the browser. Nothing you draw or upload leaves your device.

- **Watch crowd:** a live simulation showing where people get packed tight.
- **Find a fix:** tests every single barricade move, removal and gate opening, re-tests the best five on new random crowds, and shows before and after side by side.
- **Printable plan:** one A4 page for volunteers with the map, the change to make, the spots to watch and when, and what to do.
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
| `node scripts/noise.ts` | Check the fixes over 12 random crowds |

## How it was checked

Fitted on gaps of 0.9, 1.4 and 2.0 m, then tested on seven other widths from the same experiment: mean error 5.2% for flow, 3.0% for density.

## Limits

- Real data covers about 180 people (soldiers) walking calmly through one gap. Larger crowds are extrapolation.
- The model does not simulate pushing, falling, panic or counter-flow, so real danger can be higher.
- Densities above about 5 people/m² are outside the checked range. Use them to compare layouts, not as predictions.
- People walk to the nearest open exit and do not react to queues.

## Credits

- Crowd recordings: Pedestrian Dynamics Data Archive, Forschungszentrum Jülich, CC BY 4.0, DOI 10.34735/ped.2006.2 (DFG KL 1873/1-1, SE 1789/1-1).
- Model: collision-free speed model, Tordeux, Chraibi and Seyfried (2016).
- Built with AI assistance (Claude Code).
