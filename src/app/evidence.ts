import '@fontsource/barlow/latin-400.css'; import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow-condensed/latin-600.css'; import '@fontsource/barlow-condensed/latin-700.css';
import './style.css';
import fit from '../../data/validation.json';
import ten from '../../data/challenge.json';
// Everything here is read from the saved results, so the page cannot drift from the tests.
const $ = (id: string) => document.getElementById(id)!;
function table(head: string[], rows: string[][], caption: string) {
  const t = document.createElement('table'), c = t.createCaption(), h = t.createTHead().insertRow(), b = t.createTBody();
  c.textContent = caption;
  for (const x of head) { const th = document.createElement('th'); th.scope = 'col'; th.textContent = x; h.append(th); }
  for (const r of rows) { const tr = b.insertRow(); r.forEach((x, i) => { const d = document.createElement(i ? 'td' : 'th'); if (!i) (d as HTMLTableCellElement).scope = 'row'; d.textContent = x; tr.append(d); }); }
  return t;
}
const { rows, summary } = fit, held = rows.filter(r => r.heldOut), tuned = rows.filter(r => !r.heldOut);
$('fit').textContent = `We tuned the simulation on ${tuned.length} gap widths, then checked it on ${held.length} others from the same experiment. On those ${held.length}, it was off by ${summary.heldOutFlowErrorPct}% on average for how fast people get through, and ${summary.heldOutDensityErrorPct}% for how tightly they pack.`;
const first = rows[0]; $('narrow').textContent = `${Math.round((1 - first.simFlow / first.realFlow) * 100)}%`;
$('fit-table').append(table(['Gap', 'Used for', 'Real, people/s', 'Simulated, people/s', 'Real, people/m²', 'Simulated, people/m²'],
  rows.map(r => [`${r.width.toFixed(1)} m`, r.heldOut ? 'Checking' : 'Tuning', r.realFlow.toFixed(2), r.simFlow.toFixed(2), r.realDensity.toFixed(1), r.simDensity.toFixed(1)]), `Simulated values are the mean of ${summary.seeds} random crowds`));

// ---------- chart
const NS = 'http://www.w3.org/2000/svg';
function svg(tag: string, a: Record<string, string | number>, text = '') { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, String(a[k])); if (text) e.textContent = text; return e; }
function chart(W: number) {
  const H = 340, L = 34, R = 12, T = 12, B = 52, x = (w: number) => L + (w - 0.8) / 1.8 * (W - L - R), y = (f: number) => H - B - f / 6 * (H - T - B);
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': 'People per second against gap width, real and simulated. The two agree closely at every width except 0.9 m. The numbers are in the table below.' });
  for (let f = 0; f <= 6; f += 2) s.append(svg('line', { x1: L, x2: W - R, y1: y(f), y2: y(f), class: 'grid' }), svg('text', { x: L - 8, y: y(f) + 5, 'text-anchor': 'end' }, String(f)));
  for (const w of [1, 1.4, 1.8, 2.2, 2.5]) s.append(svg('text', { x: x(w), y: H - B + 22, 'text-anchor': 'middle' }, String(w)));
  s.append(svg('text', { x: (L + W - R) / 2, y: H - 6, 'text-anchor': 'middle' }, 'Gap width, metres'));
  const tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true;
  for (const r of rows) {
    const g = svg('g', {}), q = x(r.width);
    g.append(svg('line', { x1: q, x2: q, y1: y(r.simFlowMin), y2: y(r.simFlowMax), class: 'range' }), svg('circle', { cx: q, cy: y(r.simFlow), r: 6, class: r.heldOut ? 'sim' : 'sim tuned' }),
      svg('path', { d: `M${q} ${y(r.realFlow) - 6}l6 6l-6 6l-6 -6z`, class: 'real' }), svg('rect', { x: q - 14, y: T, width: 28, height: H - T - B, fill: 'transparent' }));
    g.addEventListener('pointerenter', () => { tip.textContent = `${r.width.toFixed(1)} m gap: real ${r.realFlow.toFixed(2)}, simulated ${r.simFlow.toFixed(2)} (${r.simFlowMin.toFixed(2)} to ${r.simFlowMax.toFixed(2)})${r.heldOut ? '' : ', used for tuning'}`; tip.hidden = false; tip.style.left = `${Math.max(0, Math.min(W - 210, q - 105))}px`; });
    g.addEventListener('pointerleave', () => { tip.hidden = true; });
    s.append(g);
  }
  $('chart').replaceChildren(s, tip);
}
for (const [c, t] of [['real', 'Real people'], ['sim', 'Simulated, not tuned on'], ['sim tuned', 'Simulated, used for tuning']]) {
  const k = document.createElement('span'), i = svg('svg', { width: 16, height: 16, 'aria-hidden': 'true' });
  i.append(c === 'real' ? svg('path', { d: 'M8 2l6 6l-6 6l-6 -6z', class: c }) : svg('circle', { cx: 8, cy: 8, r: 6, class: c })); k.append(i, t); $('key').append(k);
}
let was = 0; new ResizeObserver(([e]) => { const w = Math.round(e.contentRect.width); if (w && w !== was) chart(was = w); }).observe($('chart'));

// ---------- ten layouts
const tips = ten.filter(t => t.holds !== null), good = tips.filter(t => t.holds).length;
$('score').textContent = `Everyone got out in ${ten.every(t => t.finishes) ? 'all ten' : `${ten.filter(t => t.finishes).length} of ten`}. It recommended a fix in ${tips.length}: ${good} held up and ${tips.length - good} did not. In the other ${ten.length - tips.length}, it said nothing helps.`;
$('ten').append(table(['Layout', 'People', 'Crowding before', 'Recommended change', 'Crowding after', 'Held up?'],
  ten.map(t => [t.layout, t.people.toLocaleString('en'), String(t.before), t.holds === null ? 'None helps' : t.fix, t.after === null ? '–' : `${t.after} (${t.change!.replace('-', '−')})`, t.holds === null ? '–' : t.holds ? '✓ Yes' : '✗ No']), 'Averages of six fresh random crowds'));
for (const td of $('ten').querySelectorAll('td:last-child')) if (td.textContent!.includes('No')) td.classList.add('bad');
