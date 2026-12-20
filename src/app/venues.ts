import type { Layout, Wall } from '../sim/types.ts';
import { festGate } from '../../data/fest-gate.ts';
import { TEN } from '../../data/test-layouts.ts';
const w = (x1: number, y1: number, x2: number, y2: number, kind?: Wall['kind'], name?: string): Wall => ({ x1, y1, x2, y2, ...(kind ? { kind } : {}), ...(name ? { name } : {}) });
/** All of these are fictional. */
export const VENUES: { id: string; name: string; layout: Layout }[] = [
  { id: 'fest', name: 'College fest exit', layout: festGate },
  { id: 'temple', name: 'Temple lane', layout: {
    width: 46, height: 30,
    walls: [w(2, 3, 20, 3), w(2, 27, 20, 27), w(2, 3, 2, 27), w(20, 3, 20, 12), w(20, 18, 20, 27), w(20, 12, 42, 12), w(20, 18, 28, 18), w(32, 18, 42, 18),
      w(28, 18, 32, 18, 'gate', 'the side lane gate'), w(24, 14, 24, 18, 'barricade', 'the shoe-stall barrier'), w(17, 11, 17, 16, 'barricade', 'the queue barrier')],
    exits: [{ x: 43, y: 10, w: 3, h: 10 }, { x: 26, y: 27, w: 8, h: 3 }], spawns: [{ x: 3, y: 5, w: 13, h: 20, count: 450 }] } },
  { id: 'stage', name: 'Open-air stage', layout: {
    width: 50, height: 34,
    walls: [w(4, 3, 46, 3), w(4, 3, 4, 30), w(46, 3, 46, 30), w(4, 30, 13, 30), w(17, 30, 33, 30), w(37, 30, 46, 30), w(33, 30, 37, 30, 'gate', 'the east gate'),
      w(16, 8, 34, 8), w(16, 3, 16, 8), w(34, 3, 34, 8), w(11, 27, 17, 27, 'barricade', 'the ticket barrier'), w(25, 15, 25, 24, 'barricade', 'the centre divider')],
    exits: [{ x: 0, y: 32, w: 50, h: 2 }], spawns: [{ x: 8, y: 9.5, w: 34, h: 11, count: 800 }] } },
  { id: 'market', name: 'Market street', layout: TEN.find(t => t.name === 'Market street')!.layout },
];
