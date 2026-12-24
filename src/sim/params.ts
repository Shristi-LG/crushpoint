import type { Params } from './types.ts';
/** Fitted by scripts/calibrate.ts on gap widths 0.9, 1.4 and 2.0 m only. */
export const PARAMS: Params = {"v0":1.34,"v0sd":0.2,"T":0.632,"l":0.314,"a":5.004,"D":0.14,"wallGap":0.115,"tau":0.273};
/** Rain: 30% slower and 10% more space between people. Our own assumption, not measured. */
export const rainy = (p: Params): Params => ({ ...p, v0: +(p.v0 * 0.7).toPrecision(12), l: +(p.l * 1.1).toPrecision(12) });
