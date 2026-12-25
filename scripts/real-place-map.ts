// The map for job 3, 25 December: a simple layout from the published sizes of the Golden Temple entrance in Amritsar.
// Based on published sizes. Not measured or visited by us, and not checked by the temple. The objects and changes are invented examples.
// Every size other than the arch opening and the bridge is our assumption: see docs/jobs-25-dec-rules.md.
import type { Layout } from '../src/sim/types.ts';

export const NAME = 'Temple entrance from published sizes';
const FT = 0.3048;
/** Published (source page): arch doorframe 8 ft 6 in broad; bridge 202 ft long and 21 ft wide. Everything else is our assumption. */
export const ARCH = +(8.5 * FT).toFixed(2), BRIDGE_L = +(202 * FT).toFixed(1), BRIDGE_W = +(21 * FT).toFixed(1);
export const SEEDS = Array.from({ length: 20 }, (_, i) => 6001 + i);

export function layout(count: number): Layout {
  const W = 40, mid = W / 2, front = 30, archDepth = 3, a1 = +(mid - ARCH / 2).toFixed(2), a2 = +(mid + ARCH / 2).toFixed(2);
  const b1 = +(mid - BRIDGE_W / 2).toFixed(2), b2 = +(mid + BRIDGE_W / 2).toFixed(2), bridgeStart = front + archDepth, bridgeEnd = +(bridgeStart + BRIDGE_L).toFixed(1);
  return {
    width: W, height: +(bridgeEnd + 3.4).toFixed(1),
    walls: [
      // open area in front of the arch (assumed 38 m by 29 m), closed on three sides
      { x1: 1, y1: 1, x2: W - 1, y2: 1 }, { x1: 1, y1: 1, x2: 1, y2: front }, { x1: W - 1, y1: 1, x2: W - 1, y2: front },
      // front wall with the arch opening (published breadth), and the arch passage (assumed 3 m deep)
      { x1: 1, y1: front, x2: a1, y2: front }, { x1: a2, y1: front, x2: W - 1, y2: front },
      { x1: a1, y1: front, x2: a1, y2: bridgeStart }, { x1: a2, y1: front, x2: a2, y2: bridgeStart },
      // the bridge (published length and width)
      { x1: b1, y1: bridgeStart, x2: a1, y2: bridgeStart }, { x1: a2, y1: bridgeStart, x2: b2, y2: bridgeStart },
      { x1: b1, y1: bridgeStart, x2: b1, y2: bridgeEnd }, { x1: b2, y1: bridgeStart, x2: b2, y2: bridgeEnd },
      // two queue rails in front of the arch (invented example objects), 6 m apart, 5 m long, ending 1 m before the wall
      { x1: mid - 3, y1: front - 6, x2: mid - 3, y2: front - 1, kind: 'barricade', name: 'queue rail 1', owner: 'volunteers' },
      { x1: mid + 3, y1: front - 6, x2: mid + 3, y2: front - 1, kind: 'barricade', name: 'queue rail 2', owner: 'volunteers' },
    ],
    // the crowd leaves at the far end of the bridge
    exits: [{ x: b1, y: bridgeEnd, w: BRIDGE_W, h: 3 }],
    // the crowd starts in the open area, away from the wall
    spawns: [{ x: 3, y: 3, w: W - 6, h: 20, count }],
    // a small water table (invented example object) at the side of the open area
    stalls: [{ x: 8, y: 25, w: 1.2, h: 0.6, name: 'water table', owner: 'volunteers' }],
  };
}
