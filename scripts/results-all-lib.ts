// How results-all.ts picks the repair from a temple-clash-b result file. Kept apart so tests can check it.
import { SLIDES, type Repair } from './result-sets.ts';
import { smallestUnder } from './results-lib.ts';

export const BORDERLINE = 15, MARGIN = 12;
export const repairFromSlide = (slide: number, why: string): Repair => ({
  slide, label: `Repair: stall slid ${slide} m along`, note: `Repair = stall slid ${slide} m along the lane (${why}).`,
});

/** Reads the slides from a temple-clash-b file and applies the rule: smallest slide less than 15% worse under both habits. */
export function chooseRepair(file: any) {
  const v = file.variants[0], habits = Object.keys(v.layouts[0].habits);
  const options = SLIDES.map(size => {
    const l = v.layouts.find((q: any) => q.id === `slide-${size}`);
    // null in the file means Infinity (reference scored 0): never under any line.
    return { size, worse: habits.map(h => l.habits[h].worsePctThanReference ?? Infinity) as number[] };
  });
  const under15 = smallestUnder(options, BORDERLINE), under12 = smallestUnder(options, MARGIN);
  if (under15) return { options, under15, under12, repair: repairFromSlide(under15.size, `smallest slide under ${BORDERLINE}% worse under both habits in ${file.tag ?? 'untagged'} temple-clash-b`) };
  const best = [...options].sort((a, b) => Math.max(...a.worse) - Math.max(...b.worse))[0];
  return { options, under15, under12, repair: { ...repairFromSlide(best.size, `NO slide was under ${BORDERLINE}% under both habits; this is the least bad one tested, NOT a passing repair`), label: `Least bad slide (${best.size} m), did NOT pass` } };
}
