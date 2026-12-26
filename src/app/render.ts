import type { Layout, Rect, Wall } from '../sim/types.ts';
import type { World } from './world.ts';
import { DENSE } from '../sim/risk.ts';
export interface View { x: number; y: number; s: number }
export type Sel = { kind: 'wall' | 'exit' | 'spawn' | 'stall'; i: number } | null;
// A white site plan. Stalls are marigold and barriers police indigo, so each owner's item can be told apart; red is kept for packed crowds.
const C = { ground: '#ffffff', line: '#F1F6F8', ink: '#1D2752', calm: '#7A90AD', mid: '#E08600', hot: '#C81E2C', stall: '#FFB71B', police: '#26387E', exit: '#17644A', exitFill: 'rgba(23,100,74,.14)', chip: '#FFE7B0', gateChip: '#D3E8DF', pick: '#0A66C2', was: 'rgba(29,39,82,.6)' };

export function fit(l: Layout, w: number, h: number, pad = 26): View {
  const s = Math.max(1, Math.min((w - pad * 2) / l.width, (h - pad * 2) / l.height));
  return { s, x: (w - l.width * s) / 2, y: (h - l.height * s) / 2 };
}
/** We only checked the model up to about 5 people per m2, so never print a precise figure above that. */
export const density = (d: number) => d > 5 ? 'Over 5' : d.toFixed(1);
const heat = document.createElement('canvas');
export function draw(g: CanvasRenderingContext2D, w: number, h: number, world: World, o: { edit?: boolean; sel?: Sel; image?: HTMLImageElement | null; before?: Layout; owners?: boolean; /** a small map: no names or scale, only what moves */ small?: boolean } = {}): View {
  const l = world.layout, v = fit(l, w, h), X = (x: number) => v.x + x * v.s, Y = (y: number) => v.y + y * v.s, u = Math.max(1, v.s / 16);
  placed.length = 0; // labels drawn on this map so far, so the next one can step aside
  g.fillStyle = C.ground; g.fillRect(0, 0, w, h);
  g.fillStyle = C.line;
  for (let x = 0; x < l.width; x += 10) g.fillRect(X(x), Y(0), Math.min(5, l.width - x) * v.s, l.height * v.s);
  if (o.image) { g.globalAlpha = o.edit ? 0.45 : 0.35; g.drawImage(o.image, X(0), Y(0), l.width * v.s, l.height * v.s); g.globalAlpha = 1; }
  if (o.edit) {
    g.strokeStyle = 'rgba(29,39,82,.13)'; g.lineWidth = 1; g.beginPath();
    for (let x = 0; x <= l.width; x++) { g.moveTo(X(x), Y(0)); g.lineTo(X(x), Y(l.height)); }
    for (let y = 0; y <= l.height; y++) { g.moveTo(X(0), Y(y)); g.lineTo(X(l.width), Y(y)); }
    g.stroke();
  }
  const font = (px: number, b = 600) => `${b} ${px}px Mukta, "Segoe UI", sans-serif`;
  for (const [i, e] of l.exits.entries()) {
    g.fillStyle = C.exitFill; g.fillRect(X(e.x), Y(e.y), e.w * v.s, e.h * v.s);
    g.save(); g.translate(X(e.x + e.w / 2), Y(e.y + e.h / 2)); if (e.h > e.w) g.rotate(Math.PI / 2);
    g.fillStyle = C.exit; g.font = font(Math.max(12, v.s * 0.9)); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Exit', 0, 0); g.restore();
    if (o.sel?.kind === 'exit' && o.sel.i === i) box(g, e, X, Y, v.s);
  }
  if (o.edit) for (const [i, s] of l.spawns.entries()) {
    g.strokeStyle = C.calm; g.setLineDash([5, 5]); g.lineWidth = 1.5; g.strokeRect(X(s.x), Y(s.y), s.w * v.s, s.h * v.s); g.setLineDash([]);
    if (o.sel?.kind === 'spawn' && o.sel.i === i) box(g, s, X, Y, v.s);
  }
  if (!o.edit) { // smooth heat underlay
    const m = world.map; heat.width = m.nx; heat.height = m.ny;
    const c = heat.getContext('2d')!, im = c.createImageData(m.nx, m.ny);
    for (let k = 0; k < m.d.length; k++) { const t = Math.max(0, Math.min(1, (m.d[k] - 2) / 3)); im.data[k * 4] = 240 - 30 * t; im.data[k * 4 + 1] = 130 - 100 * t; im.data[k * 4 + 2] = 60 - 15 * t; im.data[k * 4 + 3] = t * 170; }
    c.putImageData(im, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(heat, X(0), Y(0), m.nx * 0.5 * v.s, m.ny * 0.5 * v.s);
  }
  const s = world.sim, r = Math.max(1.4, 0.19 * v.s);
  let bx = 0, by = 0, bd = 0;
  for (const band of [0, 1, 2]) {
    g.fillStyle = [C.calm, C.mid, '#fff'][band]; g.beginPath();
    for (let i = 0; i < s.n; i++) if (s.alive[i]) {
      const d = o.edit ? 0 : world.map.at(s.x[i], s.y[i]); if (d > bd) { bd = d; bx = s.x[i]; by = s.y[i]; }
      if ((d >= DENSE ? 2 : d >= 2.5 ? 1 : 0) !== band) continue;
      g.moveTo(X(s.x[i]) + r, Y(s.y[i])); g.arc(X(s.x[i]), Y(s.y[i]), r, 0, 7);
    }
    g.fill();
    if (band === 2) { g.strokeStyle = C.hot; g.lineWidth = Math.max(1, r * 0.55); g.stroke(); }
  }
  if (o.before) for (const b of o.before.walls) if (b.kind && !l.walls.some(w => sameWall(w, b))) {
    line(g, b, X, Y, C.was, 2 * u, [5, 6]);
    if (b.kind === 'gate' && !o.small) tag(g, `${b.name ?? 'Gate'} open`.replace(/^the /, ''), X(Math.max(b.x1, b.x2)) + 10, Y((b.y1 + b.y2) / 2) - 24, font(14), C.gateChip, 'left', w);
  }
  if (o.before) for (const b of o.before.stalls ?? []) if (!l.stalls?.some(q => sameBox(q, b))) { g.strokeStyle = C.was; g.lineWidth = 2 * u; g.setLineDash([5, 6]); g.strokeRect(X(b.x), Y(b.y), b.w * v.s, b.h * v.s); g.setLineDash([]); }
  for (const [i, b] of (l.stalls ?? []).entries()) {
    g.fillStyle = C.stall; g.fillRect(X(b.x), Y(b.y), b.w * v.s, b.h * v.s); g.strokeStyle = C.ink; g.lineWidth = 2 * u; g.strokeRect(X(b.x), Y(b.y), b.w * v.s, b.h * v.s);
    if (b.name && !o.small && !(o.edit && o.sel?.kind === 'stall' && o.sel.i === i)) tag(g, b.name.replace(/^the /, '') + (o.owners && b.owner ? ` · ${b.owner}` : ''), X(b.x + b.w / 2), Y(b.y) - 18, font(14), C.chip, 'center', w, C.stall);
    if (o.edit && o.sel?.kind === 'stall' && o.sel.i === i) box(g, b, X, Y, v.s);
  }
  for (const [i, b] of l.walls.entries()) {
    if (o.image) line(g, b, X, Y, '#fff', (b.kind ? 6 : 3) * u + 4); // a white edge, so walls stay clear on any floor plan
    if (b.kind === 'barricade') { line(g, b, X, Y, C.police, 7 * u); line(g, b, X, Y, '#fff', 3 * u, [5 * u, 7 * u]); }
    else if (b.open) line(g, b, X, Y, C.exit, 2 * u, [3 * u, 5 * u]);
    else if (b.kind === 'gate') { line(g, b, X, Y, C.exit, 5 * u); line(g, b, X, Y, C.ground, 1.6 * u, [4 * u, 4 * u]); }
    else line(g, b, X, Y, C.ink, 3 * u);
    if (o.edit && o.sel?.kind === 'wall' && o.sel.i === i) { line(g, b, X, Y, C.pick, 2); for (const [x, y] of [[b.x1, b.y1], [b.x2, b.y2]]) { g.fillStyle = '#fff'; g.strokeStyle = C.pick; g.lineWidth = 2; g.beginPath(); g.arc(X(x), Y(y), 7, 0, 7); g.fill(); g.stroke(); } }
    const who = o.owners && b.owner ? ` · ${b.owner}` : ''; // the owner, once the plan names one
    // above the barricade's top end, so the label never covers the barricade itself
    if (who && b.kind === 'barricade') tag(g, (b.name ?? 'Barricade').replace(/^the /, '') + who, X((b.x1 + b.x2) / 2), Y(Math.min(b.y1, b.y2)) - 18, font(13), '#DDE3F5', 'center', w, C.police);
    if (b.name && b.kind === 'gate' && !o.small) { const left = b.x1 === b.x2; tag(g, b.name.replace(/^the /, '') + (b.open ? ' open' : '') + who, X((b.x1 + b.x2) / 2) + (left ? 10 : 0), Y((b.y1 + b.y2) / 2) + (left ? 0 : 18), font(14), C.gateChip, left ? 'left' : 'center', w); }
  }
  if (!o.edit && !o.small && bd >= DENSE) tag(g, `${density(bd)} people per m²`, X(bx), Y(by) - 30, font(16, 700), C.hot, 'center', w, undefined, '#fff');
  if (world.label) tag(g, world.label, 14, 22, font(16, 700), C.ink, 'left', w, undefined, '#fff');
  if (o.small) return v;
  g.fillStyle = C.ink; g.fillRect(14, h - 12, 5 * v.s, 2); g.font = font(13); g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText('5 m', 14, h - 17);
  return v;
}
type P = (n: number) => number;
/** Compared by place, not by object: a tested plan is a copy, so its unchanged items are equal but not the same objects. */
const sameWall = (a: Wall, b: Wall) => a.x1 === b.x1 && a.y1 === b.y1 && a.x2 === b.x2 && a.y2 === b.y2 && !a.open === !b.open;
const sameBox = (a: Rect, b: Rect) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
function line(g: CanvasRenderingContext2D, w: Wall, X: P, Y: P, c: string, lw: number, dash: number[] = []) { g.strokeStyle = c; g.lineWidth = lw; g.lineCap = 'butt'; g.setLineDash(dash); g.beginPath(); g.moveTo(X(w.x1), Y(w.y1)); g.lineTo(X(w.x2), Y(w.y2)); g.stroke(); g.setLineDash([]); }
function box(g: CanvasRenderingContext2D, r: Rect, X: P, Y: P, s: number) { g.strokeStyle = C.pick; g.lineWidth = 2; g.strokeRect(X(r.x), Y(r.y), r.w * s, r.h * s); g.fillStyle = '#fff'; g.strokeStyle = C.pick; g.beginPath(); g.arc(X(r.x + r.w), Y(r.y + r.h), 7, 0, 7); g.fill(); g.stroke(); }
/** Labels already on the map in this drawing. A new label that would cover one moves down, then up, a label's height at a time. */
const placed: { x: number; y: number; w: number }[] = [];
const covers = (x: number, y: number, w: number) => placed.some(p => x < p.x + p.w + 4 && p.x < x + w + 4 && Math.abs(y - p.y) < 28);
function tag(g: CanvasRenderingContext2D, t: string, x: number, y: number, f: string, c: string, a: 'left' | 'center', max: number, edge?: string, words = C.ink) {
  g.font = f; g.textBaseline = 'middle'; g.textAlign = 'left'; const w = g.measureText(t).width + (edge ? 16 : 14);
  x = Math.max(4, Math.min(max - w - 4, a === 'center' ? x - w / 2 : x)); y = Math.max(16, y);
  for (const step of [0, 28, -28, 56, -56]) if (y + step >= 16 && !covers(x, y + step, w)) { y += step; break; }
  placed.push({ x, y, w });
  g.fillStyle = c; g.beginPath(); g.roundRect(x, y - 13, w, 26, 4); g.fill();
  if (edge) { g.fillStyle = edge; g.beginPath(); g.roundRect(x, y - 13, 5, 26, [4, 0, 0, 4]); g.fill(); }
  g.fillStyle = words; g.fillText(t, x + (edge ? 9 : 7), y + 1);
}
