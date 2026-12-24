import type { Found, Result } from '../sim/search.ts';
import type { Wall } from '../sim/types.ts';
/** Below this many person-minutes there is too little crowding for a percentage to mean anything. Our own cut-off, not a safety limit. */
export const CALM = 5;
/** In our ten-layout test, the only fixes that failed to hold up were gains under 10%. */
export const small = (r: Result) => r.change > -0.1;
/** What the search found, so the app never shows a big percentage for a tiny change.
 *  calm: little crowding whichever way people go. spread: little only if people spread out. weak: the safest change barely helps. */
export function verdict(f: Found): 'calm' | 'spread' | 'none' | 'weak' | 'good' {
  if (!f.base.left && f.base.exposure < CALM) return f.base.shortest < CALM ? 'calm' : 'spread';
  if (!f.best.length) return 'none';
  return small(f.best[0]) && f.best[0].left >= f.base.left ? 'weak' : 'good';
}
/** Letters, because "Move barricade 1 1 m down" is hard to read. */
export function nextName(walls: Wall[], kind: 'barricade' | 'gate'): string {
  const used = new Set(walls.map(w => w.name?.toLowerCase()));
  for (let i = 0; ; i++) { const n = `${kind} ${String.fromCharCode(65 + i % 26)}${i < 26 ? '' : Math.floor(i / 26) + 1}`; if (!used.has(n.toLowerCase())) return n; }
}
