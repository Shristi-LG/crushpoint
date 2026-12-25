// "Check this plan before the event": looks for two changes that are fine alone and a clash together.
import { applyChanges, ChangeError, type Clash } from '../sim/changes.ts';
import { MOST_CLASHES, type ClashSearch } from '../sim/clashes.ts';
import { version, type Approved } from './approval.ts';
import { aloneLine, foundLine, habitLines, heldText, HOW_LONG, ownerOf, testedLine, togetherLine } from './clash-text.ts';
import { oneTest, searchPlan } from './desk.ts';
import { DESK_RUNNING } from './one-test.ts';

let key = '', note = '', search: { ctrl: AbortController; progress: number } | null = null, found: ClashSearch | null = null;

/** Call on every redraw. If the approval or the plan version is no longer the one searched, the search stops and its answer goes. */
export function syncClashes(a: Approved | null) {
  const now = a ? JSON.stringify([a.at, a.changes]) : '';
  if (now === key) return;
  note = a && (search || found) ? 'The plan changed, so the last clash search no longer applies.' : '';
  search?.ctrl.abort(); search = null; found = null; key = now;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '', ...kids: Node[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; e.append(...kids); return e;
}
function btn(text: string, cls: string, on: () => void, id: string) { const b = el('button', cls, text); b.onclick = on; b.id = id; return b; }

/** The desk starts and stops without redrawing this part, so the button follows it here. */
function followDesk() {
  const b = document.getElementById('clash-find') as HTMLButtonElement | null, w = document.getElementById('clash-wait');
  if (b) b.disabled = oneTest.deskBusy; if (w) w.hidden = !oneTest.deskBusy;
}
oneTest.onChange = followDesk;

export function clashBox(a: Approved, repaint: () => void): HTMLElement {
  const box = el('section', 'stack desk clashes'), n = version(a);
  box.append(el('h3', '', 'Check this plan before the event'), el('p', 'soft', `Looks for two small changes that are fine alone and a clash together, on Plan ${n} as it stands now.`));
  if (note) box.append(el('p', 'warn', note));
  if (search) {
    const p = el('progress'); p.id = 'clash-prog'; p.max = 1; p.value = search.progress; p.setAttribute('aria-label', 'Looking for clashes');
    box.append(el('p', '', `Looking for clashes… ${HOW_LONG} The change desk waits until this ends.`), p, btn('Cancel', 'quiet', () => { search?.ctrl.abort(); search = null; note = 'Search cancelled. There is no result.'; repaint(); }, 'clash-cancel'));
    return box;
  }
  if (found) {
    box.append(el('p', 'lead', foundLine(found)), ...found.clashes.map(c => clashView(c, n)));
    if (found.clashes.length) box.append(el('p', 'small soft', `Each figure is for the worse of the two ways of walking. The search stops after ${MOST_CLASHES} clashes, so there may be more.`));
    box.append(el('p', 'small soft', testedLine(found)));
  } else box.append(el('p', 'small soft', HOW_LONG));
  const wait = el('p', 'small soft', DESK_RUNNING); wait.id = 'clash-wait'; wait.hidden = !oneTest.deskBusy;
  const go = btn(found ? 'Search again' : 'Find clashes', found ? 'quiet' : '', () => start(a, repaint), 'clash-find'); go.disabled = oneTest.deskBusy;
  box.append(wait, go);
  return box;
}
function clashView(c: Clash, plan: number): HTMLElement {
  const each = c.pair.map((p, i) => el('li', '', '', el('b', '', p.label), el('div', '', `Owner: ${ownerOf(p)}`), el('div', 'small soft', aloneLine(c.alone[i], plan))));
  return el('div', 'stack result clash repair', '', el('ul', 'problems', '', ...each), el('p', 'lead', togetherLine(c.together, plan)), el('p', 'small', heldText(c.together)),
    el('details', '', '', el('summary', '', 'Together, in both ways of walking'), ...habitLines(c.together, plan).map(t => el('p', 'small', t))));
}

async function start(a: Approved, repaint: () => void) {
  const mine = search = { ctrl: new AbortController(), progress: 0 }; found = null; note = ''; repaint();
  let got: ClashSearch | null = null, why = '';
  try {
    const { layout, rain } = applyChanges(a.plan1, a.changes.map(c => c.change));
    got = await searchPlan(layout, { rain, signal: mine.ctrl.signal, onProgress: v => { mine.progress = v; const b = document.getElementById('clash-prog') as HTMLProgressElement | null; if (b && search === mine) b.value = v; } });
  } catch (e) {
    if (e instanceof ChangeError) why = e.message;
    else if (!mine.ctrl.signal.aborted) { why = 'The search stopped with an error. Try again.'; console.error(e); }
  }
  if (search !== mine) return; // cancelled, or the plan changed: never show a late answer
  search = null; found = got; note = why; repaint();
}
