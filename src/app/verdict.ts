import type { Found, Result } from '../sim/search.ts';
/** Below this many person-minutes there is too little crowding for a percentage to mean anything. Our own cut-off, not a safety limit. */
export const CALM = 5;
/** In our ten-layout test on 20 crowds, three fixes failed to hold up. Two were gains under 10%: Exhibition stalls (8%) and
 *  Market street (7%). The third, Subway corner (17%), started with under 5 person-minutes of crowding, which CALM covers.
 *  See results/challenge-after-engine-fixes-20261225-105316.json. */
export const small = (r: Result) => r.change > -0.1;
/** What the search found, so the app never shows a big percentage for a tiny change.
 *  calm: little crowding whichever way people go. spread: little only if people spread out. weak: the safest change barely helps. */
export function verdict(f: Found): 'calm' | 'spread' | 'none' | 'weak' | 'good' {
  if (!f.base.left && f.base.exposure < CALM) return f.base.shortest < CALM ? 'calm' : 'spread';
  if (!f.best.length) return 'none';
  return small(f.best[0]) && f.best[0].left >= f.base.left ? 'weak' : 'good';
}
/** Letters, because "Move barricade 1 1 m down" is hard to read. */
export function nextName(named: { name?: string }[], kind: 'barricade' | 'gate' | 'stall'): string {
  const used = new Set(named.map(w => w.name?.toLowerCase()));
  for (let i = 0; ; i++) { const n = `${kind} ${String.fromCharCode(65 + i % 26)}${i < 26 ? '' : Math.floor(i / 26) + 1}`; if (!used.has(n.toLowerCase())) return n; }
}
