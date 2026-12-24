import type { Wall } from '../sim/types.ts';
/** Letters, because "Move barricade 1 1 m down" is hard to read. */
export function nextName(walls: Wall[], kind: 'barricade' | 'gate'): string {
  const used = new Set(walls.map(w => w.name?.toLowerCase()));
  for (let i = 0; ; i++) { const n = `${kind} ${String.fromCharCode(65 + i % 26)}${i < 26 ? '' : Math.floor(i / 26) + 1}`; if (!used.has(n.toLowerCase())) return n; }
}
