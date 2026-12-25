// How results-all.ts picks the repair from a temple-clash-b result file. Kept apart so tests can check it.
// The same rule as Person A's findRepair:
//   1. the smallest slide under 12% worse than the approved plan in BOTH habits;
//   2. if none, the smallest under 15% in both habits, labelled "close to the limit";
//   3. if none, "no repair found".
import { SLIDES, type Repair } from './result-sets.ts';
import { smallestUnder } from './results-lib.ts';

export const BORDERLINE = 15, MARGIN = 12;
export function repairFromSlide(slide: number, why: string, status: Repair['status'] = 'under12'): Repair {
  const label = status === 'close' ? `Repair: stall slid ${slide} m along (close to the limit)` : `Repair: stall slid ${slide} m along`;
  return { slide, status, label, note: `Repair = stall slid ${slide} m along the lane (${why}).` };
}
export function chooseRepair(file: any) {
  const v = file.variants[0], habits = Object.keys(v.layouts[0].habits);
  const options = SLIDES.map(size => {
    const l = v.layouts.find((q: any) => q.id === `slide-${size}`);
    // null in the file means Infinity (reference scored 0): never under any line.
    return { size, worse: habits.map(h => l.habits[h].worsePctThanReference ?? Infinity) as number[] };
  });
  const under12 = smallestUnder(options, MARGIN), under15 = smallestUnder(options, BORDERLINE), from = `in ${file.tag ?? 'untagged'} temple-clash-b`;
  const repair: Repair = under12 ? repairFromSlide(under12.size, `smallest slide under ${MARGIN}% worse in both habits ${from}`)
    : under15 ? repairFromSlide(under15.size, `no slide under ${MARGIN}%; smallest under ${BORDERLINE}% in both habits ${from}: close to the limit`, 'close')
    : { slide: null, status: 'none', label: 'No repair found', note: `No repair found: no slide was under ${BORDERLINE}% worse in both habits ${from}.` };
  return { options, under12, under15, repair };
}
