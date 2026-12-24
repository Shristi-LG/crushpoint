// Sitting crowds: people sitting or waiting in the way (a family on a mat, a queue that has sat down).
// They are drawn as a solid block, exactly like the existing "collapse" change: an area nobody can walk through.
// No engine change: applyChanges already turns such an area into a solid box in Layout.stalls. Off unless used.
// Limits: the sitting people are an obstacle only; they are not counted in the crowd and do not get up and leave.
import type { Rect } from './types.ts';
import type { Change } from './changes.ts';

/** A sitting crowd covering `at` (metres; at least 0.5 m each way, inside the map). */
export function sittingCrowd(id: string, at: Rect, label = 'Sitting crowd', owner?: string): Change {
  return { id, kind: 'collapse', at: { x: at.x, y: at.y, w: at.w, h: at.h }, label, ...(owner ? { owner } : {}) };
}
