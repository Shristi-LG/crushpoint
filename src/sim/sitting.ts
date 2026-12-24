// Sitting crowds: people sitting or waiting in the way (a family on a mat, a queue that has sat down).
// They are drawn as a solid area, using the existing change that applyChanges turns into a solid box in Layout.stalls.
// No engine change, and off unless used.
// On screen it must always read "Sitting crowd": the label below always starts with those words, and screens should show
// the label (and SITTING_LIMIT), never the word "collapse" or "blocked area".
import type { Rect } from './types.ts';
import type { Change } from './changes.ts';

/** The limit, to show wherever a sitting crowd is shown. */
export const SITTING_LIMIT = 'The sitting people are treated as a solid area and are not counted as part of the crowd.';
const m = (n: number) => `${+n.toFixed(2)} m`;

/** A sitting crowd covering `at` (metres; at least 0.5 m each way, inside the map). `where` is plain words, e.g. "by the side gate". */
export function sittingCrowd(id: string, at: Rect, where = '', owner?: string): Change {
  const label = `Sitting crowd, ${m(at.w)} by ${m(at.h)}${where ? `, ${where}` : ''}`;
  return { id, kind: 'collapse', at: { x: at.x, y: at.y, w: at.w, h: at.h }, label, ...(owner ? { owner } : {}) };
}
