import type { Layout } from '../src/sim/types.ts';
/** Fictional college-fest exit: one open gate with a barricade parked in front of it, one gate left shut. */
export const festGate: Layout = {
  width: 40, height: 30,
  walls: [
    { x1: 2, y1: 2, x2: 30, y2: 2 }, { x1: 2, y1: 28, x2: 30, y2: 28 }, { x1: 2, y1: 2, x2: 2, y2: 28 },
    { x1: 30, y1: 2, x2: 30, y2: 5 }, { x1: 30, y1: 8, x2: 30, y2: 13 }, { x1: 30, y1: 17, x2: 30, y2: 28 },
    { x1: 30, y1: 5, x2: 30, y2: 8, kind: 'gate', name: 'Gate B' },
    { x1: 28.8, y1: 12, x2: 28.8, y2: 18, kind: 'barricade', name: 'the front barricade' },
  ],
  exits: [{ x: 37, y: 0, w: 3, h: 30 }],
  spawns: [{ x: 4, y: 5, w: 18, h: 20, count: 600 }],
};
