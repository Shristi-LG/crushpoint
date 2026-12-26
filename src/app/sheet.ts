import type { Layout, Wall } from '../sim/types.ts';
import { merge, watchSpots, type PackMap, type Spot } from '../sim/plan.ts';
import { nameSize, namedItems, placeLabels, plainName, wallBox } from './map-labels.ts';
export interface Applied { steps: string[]; before: Layout }

const NS = 'http://www.w3.org/2000/svg';
function svg(tag: string, at: Record<string, string | number>, text = '') { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, String(at[k])); if (text) e.textContent = text; return e; }
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '', ...kids: Node[]): HTMLElementTagNameMap[K] { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; e.append(...kids); return e; }
const mins = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Three random crowds, one worker each. */
export async function packed(layout: Layout): Promise<PackMap> {
  return merge(await Promise.all([21, 22, 23].map(seed => new Promise<PackMap>((ok, no) => {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = e => { w.terminate(); ok(e.data); }; w.onerror = e => { w.terminate(); no(new Error(e.message)); };
    w.postMessage({ task: 'pack', layout, seed });
  }))));
}
export function map(l: Layout, m: PackMap, spots: Spot[], before?: Layout) {
  const fs = Math.max(l.width, l.height) / 34, pad = fs * 2.6;
  const s = svg('svg', { viewBox: `${-pad} ${-pad} ${l.width + pad + 0.5} ${l.height + pad + 0.5}`, role: 'img', 'aria-label': 'Map of the venue with the places to watch' });
  s.append(svg('rect', { x: 0, y: 0, width: l.width, height: l.height, fill: '#fff', stroke: '#b8c2bc', 'stroke-width': 0.08 }));
  // A faint 1 m grid and a ruler along the top and left, so sizes can be read off the paper.
  if (Math.max(l.width, l.height) <= 90) { let d = ''; for (let x = 1; x < l.width; x++) d += `M${x} 0V${l.height}`; for (let y = 1; y < l.height; y++) d += `M0 ${y}H${l.width}`; s.append(svg('path', { d, stroke: '#14231d', 'stroke-opacity': 0.07, 'stroke-width': 0.04, fill: 'none' })); }
  const every = Math.max(l.width, l.height) > 60 ? 10 : 5; let tick = '';
  for (let x = 0; x <= l.width + 0.01; x += every) { tick += `M${x} ${-fs * 0.5}V0`; s.append(svg('text', { x, y: -fs * 0.8, 'font-size': fs * 0.8, 'text-anchor': 'middle', fill: '#4d5f57' }, `${x}${x + every > l.width ? ' m' : ''}`)); }
  for (let y = every; y <= l.height + 0.01; y += every) { tick += `M${-fs * 0.5} ${y}H0`; s.append(svg('text', { x: -fs * 0.8, y, 'font-size': fs * 0.8, 'text-anchor': 'end', 'dominant-baseline': 'central', fill: '#4d5f57' }, String(y))); }
  s.append(svg('path', { d: tick, stroke: '#4d5f57', 'stroke-width': 0.08, fill: 'none' }));
  const top = m.minutes.reduce((a, b) => Math.max(a, b), 0) || 1;
  m.minutes.forEach((v, k) => { if (v / top > 0.04) s.append(svg('rect', { x: (k % m.nx) * 0.5, y: Math.floor(k / m.nx) * 0.5, width: 0.5, height: 0.5, fill: '#e8472b', 'fill-opacity': (0.15 + 0.5 * Math.min(1, v / top)).toFixed(2) })); });
  for (const e of l.exits) {
    const cx = e.x + e.w / 2, cy = e.y + e.h / 2;
    s.append(svg('rect', { x: e.x, y: e.y, width: e.w, height: e.h, fill: '#d9eff8' }), svg('text', { x: cx, y: cy, 'font-size': fs, 'text-anchor': 'middle', 'dominant-baseline': 'central', fill: '#0b4a63', 'font-weight': 600, ...(e.h > e.w ? { transform: `rotate(90 ${cx} ${cy})` } : {}) }, 'Exit'));
  }
  const line = (w: Wall, o: Record<string, string | number>) => svg('line', { x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2, ...o });
  const has = (a: Layout, w: Wall) => a.walls.some(q => JSON.stringify(q) === JSON.stringify(w));
  if (before) for (const w of before.walls) if (w.kind && !has(l, w)) s.append(line(w, { stroke: '#6b7a72', 'stroke-width': 0.18, 'stroke-dasharray': '.5 .4' }));
  const same = (a: object, b: object) => JSON.stringify(a) === JSON.stringify(b);
  if (before) for (const b of before.stalls ?? []) if (!l.stalls?.some(q => same(q, b))) s.append(svg('rect', { x: b.x, y: b.y, width: b.w, height: b.h, fill: 'none', stroke: '#6b7a72', 'stroke-width': 0.18, 'stroke-dasharray': '.5 .4' }));
  for (const b of l.stalls ?? []) s.append(svg('rect', { x: b.x, y: b.y, width: b.w, height: b.h, fill: '#ffd23f', stroke: '#14231d', 'stroke-width': 0.2 }));
  for (const w of l.walls) {
    if (w.kind === 'barricade') s.append(line(w, { stroke: '#14231d', 'stroke-width': 0.55 }), line(w, { stroke: '#ffd23f', 'stroke-width': 0.35, 'stroke-dasharray': '.6 .45' }));
    else if (w.kind === 'gate') s.append(line(w, { stroke: '#0b4a63', 'stroke-width': w.open ? 0.15 : 0.4, ...(w.open ? { 'stroke-dasharray': '.3 .4' } : {}) }));
    else s.append(line(w, { stroke: '#14231d', 'stroke-width': 0.25 }));
  }
  spots.forEach((p, i) => s.append(svg('circle', { cx: p.x, cy: p.y, r: fs * 0.95, fill: '#14231d', stroke: '#fff', 'stroke-width': 0.15 }), svg('text', { x: p.x, y: p.y, 'font-size': fs * 1.25, 'text-anchor': 'middle', 'dominant-baseline': 'central', fill: '#fff', 'font-weight': 700 }, String(i + 1))));
  // Every name on the map is placed together, so none covers a spot, a stall or another name. A gate the fix opened is no longer in the layout.
  const opened = (before?.walls ?? []).filter(w => w.kind === 'gate' && w.name && !l.walls.some(q => q.name === w.name)).map(w => ({ text: `${plainName(w)}: open`, at: wallBox(w) }));
  for (const n of placeLabels(l, spots, [...sized(l), ...opened])) {
    if (n.line) s.append(svg('line', { x1: n.line[0], y1: n.line[1], x2: n.line[2], y2: n.line[3], stroke: '#14231d', 'stroke-width': 0.1 }));
    s.append(svg('text', { class: 'name', x: n.cx, y: n.cy, 'font-size': nameSize(l), 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-weight': 600, stroke: '#fff', 'stroke-width': fs * 0.22, 'paint-order': 'stroke', fill: '#14231d' }, n.text));
  }
  return s;
}
const metres = (v: number) => `${+v.toFixed(1)} m`, length = (w: Wall) => Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
/** How big each named thing is, as checked on site: a barrier or gate by its length, a stall by its two sides. */
export const sizeOf = (i: Wall | { w: number; h: number }) => 'x1' in i ? metres(length(i)) : `${metres(i.w)} × ${metres(i.h)}`;
/** The names on the map, each with its size. */
const sized = (l: Layout) => namedItems(l).map((n, k) => { const items = [...l.walls.filter(w => w.name && w.kind), ...(l.stalls ?? []).filter(q => q.name)]; return { ...n, text: `${n.text}, ${sizeOf(items[k])}` }; });
/** One A4 page. Blank lines are left for names and numbers only the organiser knows. */
export function sheet(l: Layout, m: PackMap, applied: Applied | null, close: () => void): HTMLElement {
  const spots = watchSpots(l, m);
  const blank = (label: string, id: string) => { const i = el('input'); i.id = id; i.maxLength = 60; i.autocomplete = 'off'; return el('label', 'blank', label, i); };
  const print = el('button', '', 'Print or save as PDF'); print.id = 'print-sheet'; print.onclick = () => window.print();
  const back = el('button', 'quiet', 'Close'); back.id = 'close-sheet'; back.onclick = close;
  const setup = applied ? el('ol', '', '', ...applied.steps.map(t => el('li', '', t))) : el('p', '', 'No changes. Set everything out exactly as on the map.');
  const watch = spots.length ? el('ol', 'spots', '', ...spots.map(p => el('li', '', '', el('b', '', p.where), el('span', '', `Expect it packed from about ${mins(p.from)} to ${mins(p.to)}`), blank('Volunteer', '')))) : el('p', '', 'The simulation found no tightly packed spots. Still keep a volunteer at every exit.');
  watch.querySelectorAll('input').forEach((i, k) => { i.id = `vol-${k + 1}`; });
  const page = el('article', 'page', '',
    el('div', 'top', '', el('h2', '', 'Crowd plan'), blank('Event', 'p-event'), blank('Date', 'p-date')),
    map(l, m, spots, applied?.before),
    el('p', 'small soft', `Red shows where people get packed tight. Times count from when all ${m.people} people start leaving at once. Most are out by ${mins(m.clearTime)}.`),
    el('div', 'cols', '',
      el('section', '', '', el('h3', '', 'Before people arrive'), setup, el('h3', '', 'Watch these spots'), ...(spots.length ? [el('p', '', 'Stand to the side where you can see the spot and get out. Never stand inside the crowd.')] : []), watch),
      el('section', '', '', el('h3', '', 'Act early if you see'),
        el('ul', '', '', ...['People shoulder to shoulder who cannot turn or lift their arms', 'The crowd stops moving, or sways together', 'Pushing from the back, shouting, or anyone falling'].map(t => el('li', '', t))),
        el('h3', '', 'What to do'),
        el('ol', '', '', ...['Tell the person in charge at once.', 'Stop more people joining from the back.', 'Open any spare gate and guide people to it.', 'If anyone is hurt or cannot breathe, call emergency services.'].map(t => el('li', '', t))),
        blank('In charge', 'p-lead'), blank('Phone', 'p-phone'), blank('Emergency', 'p-emergency'))),
    el('p', 'small soft', 'Made with CrushPoint, a planning aid and not a safety certificate. It models calm walking, not pushing or panic, so real crowds can be more dangerous. Agree this plan with your security team or the police.'));
  return el('div', '', '', el('div', 'sheetbar', '', print, back, el('span', '', 'Fill in the blanks here, or by hand after printing.')), page);
}
