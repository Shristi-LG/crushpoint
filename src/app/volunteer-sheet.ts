// The printed volunteer sheet for an approved plan: one A4 page. Words by Person C (docs/printed-sheet-words.md);
// {braces} there are filled in here from the approved plan, or left as blanks to write in.
import qrcode from 'qrcode-generator';
import type { Layout } from '../sim/types.ts';
import { watchSpots, type PackMap } from '../sim/plan.ts';
import { map } from './sheet.ts';
import { plainName } from './map-labels.ts';
import { ownedItems } from './approval.ts';

const NS = 'http://www.w3.org/2000/svg';
function svg(tag: string, at: Record<string, string | number>) { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, String(at[k])); return e; }
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '', ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; e.append(...kids); return e;
}
const b = (t: string) => el('b', '', t);

/** Blanks the organiser fills in: kept in this browser only, so they are there next time. */
const INFO = 'crushpoint-sheet', FIELDS = ['event', 'by', 'control', 'safety'] as const;
type Info = Record<typeof FIELDS[number], string>;
function loadInfo(): Info { try { const s = JSON.parse(localStorage.getItem(INFO) ?? '{}'); return Object.fromEntries(FIELDS.map(k => [k, typeof s[k] === 'string' ? s[k].slice(0, 80) : ''])) as Info; } catch { return { event: '', by: '', control: '', safety: '' }; } }
function saveInfo(i: Info) { try { localStorage.setItem(INFO, JSON.stringify(i)); } catch { /* storage off: the blanks still print */ } }

/** The dark squares of the QR code, as [row, column], and how many squares it has on each side. Null if the text is too long for one. */
export function qrSquares(text: string): { size: number; dark: [number, number][] } | null {
  try {
    // Lowest correction: fewer, larger squares, easier for a phone to read on paper.
    const q = qrcode(0, 'L');
    q.addData(text, 'Byte');
    q.make();
    const size = q.getModuleCount(), dark: [number, number][] = [];
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (q.isDark(r, c)) dark.push([r, c]);
    return dark.length ? { size, dark } : null;
  } catch { return null; }
}
/** The QR code as plain SVG squares, so it prints sharp at any size. */
function qr(text: string): SVGSVGElement | null {
  const q = qrSquares(text);
  if (!q) return null; // the sheet says so instead
  const n = q.size + 8, s = svg('svg', { viewBox: `-4 -4 ${n} ${n}`, role: 'img', 'aria-label': 'QR code that opens this plan', 'shape-rendering': 'crispEdges' }) as SVGSVGElement;
  s.append(svg('rect', { x: -4, y: -4, width: n, height: n, fill: '#fff' }), svg('path', { d: q.dark.map(([r, c]) => `M${c} ${r}h1v1h-1z`).join(''), fill: '#000' }));
  return s;
}

export interface SheetPlan { layout: Layout; version: number; approvedAt: string; link: string; crowd?: string; /** a line saying this is a made-up example */ example?: string }
export function volunteerSheet(p: SheetPlan, m: PackMap, close: () => void): HTMLElement {
  const info = loadInfo(), when = new Date(p.approvedAt).toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const blank = (k: keyof Info, label: string, wide = false) => {
    const i = el('input'); i.id = `vs-${k}`; i.maxLength = 80; i.autocomplete = 'off'; i.value = info[k]; i.setAttribute('aria-label', label);
    i.oninput = () => { info[k] = i.value; saveInfo(info); };
    return el('span', `fill${wide ? ' wide' : ''}`, '', i);
  };
  const print = el('button', '', 'Print or save as PDF'); print.id = 'print'; print.onclick = () => window.print();
  const back = el('button', 'quiet', 'Close'); back.id = 'close-sheet'; back.onclick = close;

  const spots = watchSpots(p.layout, m), code = qr(p.link);
  const items = ownedItems(p.layout).map(i => [plainName(i), 'kind' in i ? i.kind === 'gate' ? (i.open ? 'gate (open)' : 'gate (shut)') : 'barrier' : 'stall', i.owner ?? ''] as const);
  const table = el('table', 'owners-table', '', el('thead', '', '', el('tr', '', '', el('th', '', 'On the map'), el('th', '', 'What it is'), el('th', '', 'Owner (name or role)'))),
    el('tbody', '', '', ...items.map(([n, k, o]) => el('tr', '', '', el('td', '', n), el('td', '', k), el('td', '', o)))));

  const page = el('article', 'page vsheet', '',
    el('header', 'vhead', '',
      el('div', '', '',
        el('h2', '', '', blank('event', 'Event name', true), ': volunteer sheet'),
        el('p', '', '', b(`Approved plan: Plan ${p.version}, approved ${when} by `), blank('by', 'Approved by'), b('.')),
        el('p', '', 'Set everything out exactly as on the map. QR code: opens this plan.'),
        ...(p.example ? [el('p', '', '', b(`${p.example}.`))] : [])),
      code ? el('figure', 'qr', '', code) : el('p', 'small soft', 'This plan is too big for a QR code. Use the saved day file instead.')),
    map(p.layout, m, spots),
    el('p', 'small soft', `Red shows where people get packed tight in our tests${spots.length ? '; numbers mark the spots to watch' : ''}.${p.crowd ? ` Largest crowd with no problem found: ${p.crowd}` : ''}`),
    el('div', 'cols', '',
      el('section', '', '',
        el('h3', '', 'Who owns what'), items.length ? table : el('p', '', 'There are no barriers, gates or stalls on this plan.'),
        el('h3', '', 'Before you move anything, ask first'),
        el('p', '', 'Do not move, add or remove a barrier, gate or stall yourself, even a little.'),
        el('p', '', 'Ask the control room first: ', blank('control', 'Control room: name, radio channel or phone', true), '.'),
        el('p', '', 'The control room tests the change on the whole site, together with every change made earlier today, against the approved plan. Wait for the answer.'),
        el('h3', '', 'What the answer means'),
        el('ul', '', '',
          el('li', '', '', b('No problem found.'), ` In our tests the change was no more than 15% worse than the approved plan, or the rise was too small to count. You may make it when the control room says so. The plan number goes up (Plan ${p.version + 1}).`),
          el('li', '', '', b('Borderline.'), ' 15 to 30% worse. ', b('Stop. Do not make the change'), ' until the safety officer decides.'),
          el('li', '', '', b('Clash.'), ' More than 30% worse, or some people could not get out who could get out with the approved plan. ', b('Stop. Do not make the change.'),
            ' The control room will talk to the owners it names, and may give you a small change that passes instead (if it only just passes, they will say "close to the limit"). If no repair passes, the answer is: "No repair found in our tests. Do not make this change. The safety officer decides."'))),
      el('section', '', '',
        el('h3', '', 'If something has already changed'),
        el('p', '', 'If you see a change that nobody asked about, do not undo it yourself. Tell the control room what and where. They will test it the same way.'),
        el('p', '', '', b('Emergency'), ' (for example an ambulance needs a barrier moved now): move it, then tell the control room straight away. They will note who and when, and test the site again straight after.'),
        el('h3', '', 'Act early if you see'),
        el('ul', '', '', ...['People shoulder to shoulder who cannot turn or lift their arms', 'The crowd stops moving, or sways together', 'Pushing from the back, shouting, or anyone falling'].map(t => el('li', '', t))),
        el('p', '', 'Tell the person in charge at once. If anyone is hurt or cannot breathe, call emergency services.'),
        el('h3', '', 'Who to talk to'),
        el('ul', 'talk', '',
          el('li', '', 'Control room: ', el('b', 'echo', info.control || '')),
          el('li', '', 'Safety officer: ', blank('safety', 'Safety officer: name or role')),
          el('li', '', 'Owner of an item: see the table.')))),
    el('footer', 'limits', '', el('h3', '', 'What this tool cannot tell you'),
      el('p', '', 'CrushPoint compares layouts in a computer model of calm walking. It does not predict injuries. It does not model pushing, panic, falling, fights, stairs or fire, or two crowds walking into each other, so real crowds can be more dangerous. "No problem found" means only that, in our tests, the change was at most 15% worse than the approved plan, or the rise was too small to count. This is a planning aid, not a safety certificate. Agree this plan with your security team or the police.')));
  // The control room is written once and shown twice; keep the second copy in step.
  const control = page.querySelector<HTMLInputElement>('#vs-control'), echo = page.querySelector('.echo');
  control?.addEventListener('input', () => { if (echo) echo.textContent = control.value || '(as above)'; });
  if (echo && !info.control) echo.textContent = '(as above)';
  return el('div', '', '', el('div', 'sheetbar', '', print, back, el('span', '', 'Fill in the blanks here, or by hand after printing. The QR code includes owner names: share the sheet only with your team.')), page);
}
