# Second real-people test: Kretz, Grünebohm and Schreckenberg (2006)

Rules written and committed **before running**. The engine and its settings are not changed, and nothing is adjusted after the result. The result is published as it comes out, good or bad. **It covers only two gap widths, 1.0 m and 1.2 m.**

## The study
T. Kretz, A. Grünebohm, M. Schreckenberg, "Experimental study of pedestrian flow through a bottleneck", J. Stat. Mech. (2006) P10014, arXiv:physics/0610077. Different place and people from our Jülich data (Duisburg-Essen University, 15 May 2006). Checked in the authors' own source text on arXiv (the text of the published PDF), not a web copy:

- "The bottleneck was formed by two cabinets with a height of two meters and a depth of 40 centimeters."
- "The space in front of the bottleneck was about 4 meter wide and 9 meter deep with a slight increase of the width toward the back wall."
- "At the beginning of each run, the participants stood right in front of the bottleneck, there was no noteworthy free space between them and the bottleneck."
- "94 participants ... the idea was to fill the gap by telling the first six persons to walk around the cabinets ... and pass the bottleneck again ... in the following the results considering the first 80 and - where possible - the first 100 persons are given."
- Passage: "when the first frame showed that the head of a participant fully crossed the line" (the line is drawn in their figure 1, at the bottleneck). Instructions: "vigilant and not to dawdle, but ... not ... a competition or an emergency".
- **Table 3, average time gap between people passing: 0.56 s at 100 cm, 0.47 s at 120 cm.** (Table 3 does not say which persons are averaged; we take the first 80, the paper's main data set.)
- The paper itself warns: "The bottleneck stopped being a bottleneck for widths of 120 cm and above", because people could not leave the area behind it fast enough (a tailback). We cannot rebuild that area (it is not described), so **at 1.2 m the real flow was held back by something our layout does not have. We expect our model to be too fast there, and the 1.2 m comparison is not a clean test.** We report it anyway.

## Our layout (assumptions marked)
- Room in front of the gap: 4 m wide, 9 m deep, closed at the back and sides (the "slight increase of the width" is ignored: assumption).
- The gap: two solid cabinets 0.4 m deep, from each side wall to the gap, the gap centred. Widths 1.0 m and 1.2 m only.
- Behind the gap: an open area 12 m wide and 8 m deep, exit along its far side (assumption: nothing holds people back there).
- People: 94, starting right in front of the gap, placed by the engine at random in a box the width of the room (0.2 m from each wall) from 0.1 m to 7.1 m in front of the cabinets (about 3.5 people per m²; assumption). The 6 people who walked round again are not modelled (only the first 80 are measured).
- Passage: a person has passed when their centre crosses the far side of the cabinets. (The average time gap barely depends on where the line is.)

## Measure and error, exactly
- Engine: `new Sim(layout, PARAMS, seed, { adapt })`, the same call as the app's own scoring, PARAMS unchanged; time step 0.05 s; at most 300 s.
- 20 crowds (seeds 8001 to 8020), both habits (adapt = true: people avoid queues; adapt = false: shortest way). Each width x habit x crowd is run once.
- In each run: the passing times of the first 80 people, t1 to t80. **Average time gap = (t80 − t1) / 79**, as in the paper ("the total time is the sum of n−1 time gaps"). If fewer than 80 pass in 300 s, the run is a **jam**: listed, and left out of the average.
- For each width and habit: the mean of the average time gap over the crowds that did not jam.
- **Error = (simulated − real) / real x 100%**, signed, for each width and habit (4 numbers). **Headline: the mean of the 4 absolute errors.** Flow (1 / time gap, people per second) is shown only to make the numbers easier to read.
- Script: `scripts/kretz.ts`. Result: `results/kretz-after-engine-fixes-<time>.json` with the commit.
