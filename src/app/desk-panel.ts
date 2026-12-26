// The change desk screen. The control room enters a change, the desk tests it against Plan 1,
// and an accepted change makes the next plan version. Screens call `desk` only (see desk.ts).
import { desk, oneTest } from './desk.ts';
import { applyChanges, ChangeError, weatherText, type Change, type CrowdNumber, type RepairAnswer, type TestResult } from '../sim/changes.ts';
import { crowdText } from '../sim/crowd-number.ts';
import { CALM } from './verdict.ts';
import { gapsAfter, gapText } from './narrow-gap.ts';
import { accept, current, planAfter, planKey, undoLast, version, type Approved } from './approval.ts';
import { blankForm, DIRS, EVENTS, headline, habitLine, heldLine, itemsFor, KINDS, placeAt, talkTo, toChange, VERDICT, type Dir, type Form, type Kind } from './desk-text.ts';
import type { Layout, Rect } from '../sim/types.ts';
/** findRepair's extra-room option ("3 m if you have space"). Optional, so this works before and after a/repair is merged. */
type Roomier = { roomier?: { repair: Change; result: TestResult } };

/** What each verdict means, in the words of the printed volunteer sheet: always compared with Plan 1, never a safety rating. */
const MEANS = {
  noProblem: 'Compared with Plan 1: at most 15% worse in our tests, or too small a rise to count. It says nothing about crowding that Plan 1 already had.',
  borderline: 'Compared with Plan 1: 15 to 30% worse in our tests. Stop until the safety officer decides.',
  clash: 'Compared with Plan 1: more than 30% worse in our tests, or some people could not get out. Do not make this change as it is.',
} as const;
type Busy = { what: 'test' | 'repair' | 'crowd'; ctrl: AbortController; progress: number; quick?: TestResult };
/** The crowd number, and the plan it was found for. */
let crowd: { plan: string; result: CrowdNumber } | null = null;
let form: Form = blankForm(), busy: Busy | null = null, error = '', tested: { change: Change; result: TestResult } | null = null, repair: RepairAnswer | null = null;

/** Changes that need a place on the map. */
const PLACED: Kind[] = ['addStall', 'fallenPerson', 'collapse', 'sittingCrowd'];
/** True while the form is waiting for a place, so a click on the map sets it (and does not test). */
export const deskPlacing = () => PLACED.includes(form.kind) && !busy && !tested;
/** A click on a barricade, gate or stall chooses it in the form, if this kind of change can use it. */
export function deskChoose(item: string, l: Layout): boolean { if (!deskFree() || !itemsFor(form.kind, l).includes(item)) return false; form = { ...form, item }; error = ''; return true; }
/** The item chosen in the form, or changed by the test on screen. */
export const deskItem = () => tested ? 'itemId' in tested.change ? tested.change.itemId : tested.change.kind === 'addStall' ? tested.change.stall.name : '' : form.item;
/** Types a change into the form and tests it at once. */
export function deskTry(a: Approved, f: Partial<Form>, save: (a: Approved) => void, repaint: () => void) { if (deskFree()) { deskFill(f); void run(a, 'test', save, repaint); } }
/** A click or drag on the map, in metres. final: the pointer was let go, so redraw the panel; otherwise only the boxes change. */
export function deskPlace(x: number, y: number, l: Layout, final: boolean, repaint: () => void) {
  form = { ...form, ...placeAt(form.kind === 'fallenPerson' ? { ...form, w: 1, h: 1 } : form, x, y, l) }; error = '';
  if (final) { repaint(); return; }
  for (const [id, v] of [['desk-x', form.x], ['desk-y', form.y]] as const) { const i = document.getElementById(id) as HTMLInputElement | null; if (i) i.value = String(v); }
}
/** The new stall, fall or blocked area to outline on the map, before and while it is tested. */
export function deskGhost(): Rect | null {
  const s = tested?.change.kind === 'addStall' ? tested.change.stall : tested || !PLACED.includes(form.kind) ? null : form.kind === 'fallenPerson' ? { ...form, w: 1, h: 1 } : form;
  return s && [s.x, s.y, s.w, s.h].every(Number.isFinite) && s.w > 0 && s.h > 0 ? { x: s.x, y: s.y, w: s.w, h: s.h } : null;
}
/** The crowd number line for this plan version, if it has been found, for the printed sheet. */
export const crowdFor = (a: Approved) => crowd && crowd.plan === planKey(a) && !crowd.result.fake ? crowdText(crowd.result) : undefined;
/** Types a change into the form and nothing more: the control room still presses Test. */
export function deskFill(f: Partial<Form>) { if (deskFree()) { form = { ...blankForm(), ...f }; error = ''; } }
/** True while the form is on screen: no test is running and no answer is waiting. */
export const deskFree = () => !busy && !tested;
/** After a test, the map shows the plan as it is next to the plan with this change, so the clash is seen and not only read. Once a repair is found: the change without it, next to the change with it. */
export function deskCompare(a: Approved): { before: Layout; from: string; label: string; layout: Layout } | null {
  if (!tested || busy || tested.change.kind === 'rain') return null;
  const fix = repair && 'repair' in repair ? repair.repair : null, soFar = a.changes.map(c => c.change), changed = [...soFar, tested.change], lay = (c: Change[]) => applyChanges(a.plan1, c).layout;
  try { return fix ? { before: lay(changed), from: 'Without the repair', label: 'With the repair', layout: lay([...changed, fix]) } : { before: lay(soFar), from: `Plan ${version(a)} now`, label: 'With this change', layout: lay(changed) }; } catch { return null; }
}
/** What to press next, from what is on the desk now, whatever change it is. Null while the form is free to fill in. */
export function deskHint(): string | null {
  if (busy) return busy.what === 'repair' ? 'Next: wait while the desk looks for a repair.' : busy.what === 'test' ? 'Next: wait for the answer below.' : null;
  if (!tested) return null;
  const v = tested.result.verdict, event = EVENTS.includes(tested.change.kind);
  if (repair) return 'none' in repair ? 'Next: no repair was found. Press “Don’t make this change”.' : 'Next: press “Accept the change with this repair”.';
  if (v === 'noProblem') return event ? 'Next: press “Record it”.' : 'Next: press “Accept” to make this change part of the plan.';
  return v === 'clash' ? 'Next: press “Find a repair”.' : 'Next: press “Find a repair”, or “Don’t make this change”.';
}
/** Call when the approval is cleared, so no old answer is left on screen. */
export function resetDesk() { busy?.ctrl.abort(); busy = null; form = blankForm(); error = ''; tested = null; repair = null; crowd = null; }
/** Call as soon as a plan is approved or reopened: Plan 1 is tested in the background, so the first change is answered sooner. */
export function prepareDesk(a: Approved) { desk.prepare(a.plan1).catch(() => { /* only a head start; the test itself runs Plan 1 if needed */ }); }

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '', ...kids: Node[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; e.append(...kids); return e;
}
function btn(text: string, cls: string, on: () => void, id = '') { const b = el('button', cls, text); b.onclick = on; if (id) b.id = id; return b; }
const row = (label: string, input: HTMLElement, id: string) => { input.id = id; const l = el('label', 'field-label', label); l.htmlFor = id; return el('div', 'field-wrap', '', l, input); };
function num(v: number, set: (n: number) => void, step = 0.5) {
  const i = el('input'); i.type = 'number'; i.step = String(step); i.min = '0'; if (Number.isFinite(v)) i.value = String(v);
  i.oninput = () => set(i.valueAsNumber); return i;
}
function text(v: string, set: (s: string) => void, placeholder = '') { const i = el('input'); i.maxLength = 40; i.value = v; i.placeholder = placeholder; i.oninput = () => set(i.value); return i; }
function pick<T extends string>(options: [T, string][], v: T, set: (t: T) => void) {
  const s = el('select'); for (const [k, t] of options) s.add(new Option(t, k)); s.value = v; s.onchange = () => set(s.value as T); return s;
}

/** a: the approved plan. save: store the new approval (Plan N+1) and show it. repaint: redraw the panel. */
export function deskBox(a: Approved, save: (a: Approved) => void, repaint: () => void): HTMLElement {
  const box = el('section', 'stack desk'), site = current(a);
  box.append(el('h3', '', busy ? 'Testing' : tested ? 'The answer' : 'Test any change'), ...(busy || tested ? [] : [el('p', 'soft', 'Say what someone wants to change. It is tested on top of everything accepted so far, against Plan 1.')]));

  if (busy) {
    const p = el('progress'); p.id = 'desk-prog'; p.max = 1; p.value = busy.progress; p.setAttribute('aria-label', busy.what === 'test' ? 'Testing the change' : busy.what === 'repair' ? 'Looking for a repair' : 'Finding the largest crowd');
    box.append(el('p', '', busy.what === 'test' ? 'Testing this change with 20 crowds and both ways of walking. This can take up to a minute.' : busy.what === 'repair' ? 'Trying small moves to find a repair…' : 'Trying bigger crowds on this plan. This takes about a minute.'), p);
    if (busy.quick) box.append(el('div', `stack result ${busy.quick.verdict}`, '', el('p', 'small soft', 'First look, from 5 crowds. The full answer may differ.'), el('p', 'lead', `${VERDICT[busy.quick.verdict]}: ${headline(busy.quick).replace(/^./, c => c.toLowerCase())}`)));
    box.append(btn('Cancel', 'quiet', () => busy?.ctrl.abort(), 'desk-cancel'));
    return box;
  }
  if (error) box.append(el('p', 'warn', error));
  if (tested) { box.append(resultView(a, tested, save, repaint)); return box; }

  // The form
  const f = form, set = (k: Partial<Form>, redraw = false) => { form = { ...form, ...k }; error = ''; if (redraw) repaint(); };
  box.append(row('What changed?', pick(KINDS, f.kind, k => set({ kind: k as Kind, item: '' }, true)), 'desk-kind'));
  const items = itemsFor(f.kind, site);
  if (['move', 'remove', 'openGate', 'lockGate', 'gateSpeed'].includes(f.kind)) {
    if (!items.length) box.append(el('p', 'soft', f.kind === 'openGate' ? 'Every gate is already open.' : f.kind === 'lockGate' || f.kind === 'gateSpeed' ? 'No gate is standing open.' : 'There are no barricades or stalls on the plan.'));
    else box.append(row(f.kind.endsWith('Gate') ? 'Which gate?' : 'Which one?', pick([['', 'Choose…'], ...items.map((n): [string, string] => [n, n])], items.includes(f.item) ? f.item : '', v => set({ item: v })), 'desk-item'));
  }
  if (f.kind === 'move') box.append(el('div', 'two', '', row('How far, m', num(f.dist, n => set({ dist: n })), 'desk-dist'), row('Which way', pick(DIRS.map((d): [Dir, string] => [d, d]), f.dir, d => set({ dir: d })), 'desk-dir')));
  if (f.kind === 'addStall') box.append(row('Stall name', text(f.name, s => set({ name: s }), 'e.g. tea stall'), 'desk-name'));
  if (f.kind === 'addStall') {
    box.append(el('div', 'two', '', row('Width, m', num(f.w, n => set({ w: n }, true)), 'desk-w'), row('Depth, m', num(f.h, n => set({ h: n }, true)), 'desk-h')),
      btn('Turn it sideways', 'quiet', () => set({ w: f.h, h: f.w }, true), 'desk-turn'),
      el('p', 'soft', Number.isFinite(f.x) ? 'Placed. Drag on the map to adjust, or type exact numbers.' : 'Now click the map where the stall stands. You can drag to adjust.'),
      el('div', 'two', '', row('Metres across', num(f.x, n => set({ x: n }, true)), 'desk-x'), row('Metres down', num(f.y, n => set({ y: n }, true)), 'desk-y')),
      el('p', 'small soft', 'The top-left corner of the stall, from the top-left of the map.'));
  }
  if (f.kind === 'gateSpeed' && items.length) box.append(row('People per minute', num(f.perMinute, n => set({ perMinute: n }), 1), 'desk-rate'));
  if (f.kind === 'fallenPerson' || f.kind === 'collapse' || f.kind === 'sittingCrowd') {
    box.append(el('p', 'small soft', 'Click the map where it is, or type it in metres from the top-left corner.'), el('div', 'two', '', row('Across, m', num(f.x, n => set({ x: n })), 'desk-x'), row('Down, m', num(f.y, n => set({ y: n })), 'desk-y')));
    if (f.kind !== 'fallenPerson') box.append(el('div', 'two', '', row('Width, m', num(f.w, n => set({ w: n })), 'desk-w'), row('Depth, m', num(f.h, n => set({ h: n })), 'desk-h')));
  }
  if (!EVENTS.includes(f.kind)) box.append(row('Who did it (optional)', text(f.owner, s => set({ owner: s }), 'Name or role'), 'desk-owner'));
  box.append(btn('Test this change', 'go', () => run(a, 'test', save, repaint), 'desk-test'));
  if (a.changes.length) box.append(logView(a, save));
  return box;
}

function resultView(a: Approved, t: { change: Change; result: TestResult }, save: (a: Approved) => void, repaint: () => void): HTMLElement {
  const r = t.result, v = r.verdict, event = EVENTS.includes(t.change.kind), out = el('div', `stack result ${v}`);
  if (r.fake) out.append(el('p', 'fake', 'Test data: made-up numbers while the real test is being built. Do not save, share or quote them.'));
  // The answer and what to do come first; how it was reached comes under the buttons.
  const why: HTMLElement[] = [el('p', 'small soft', heldLine(r)), el('p', 'small', MEANS[v])];
  out.append(el('p', 'soft label', t.change.label), el('p', 'lead', headline(r)), el('div', 'verdict', VERDICT[v]));
  why.push(el('details', '', '', el('summary', '', 'Both ways of walking'), el('p', 'small soft', 'Every change is tested twice: once with people avoiding queues, once with everyone taking the shortest way. The worse one decides.'), ...r.habits.map(h => el('p', 'small', habitLine(h)))));
  // Every verdict compares with Plan 1. If Plan 1 itself has real crowding (more than the "very little crowding" limit), say so.
  const base = Math.max(...r.habits.map(h => h.plan1Score));
  if (base >= CALM) why.push(el('p', 'warn', `Plan 1 already has crowding here (${Math.round(base)} person-minutes packed tight in our tests). This answer only compares with Plan 1. Check that crowding with your safety officer.`));
  if (r.weather) out.append(el('p', 'warn', weatherText(r.weather)));
  const who = talkTo(r);
  if (who.length) out.append(el('p', '', `Talk to: ${who.join(', ')}.`));
  // Only a message: it never blocks Accept.
  const gapNote = (...now: Change[]) => { const text = gapText(gapsAfter(a.plan1, a.changes.map(c => c.change), now)); return text ? [el('p', 'warn gap', text)] : []; };
  out.append(...gapNote(t.change));

  const done = (changes: Change[]) => { let next = accept(a, changes[0]); if (changes[1]) next = accept(next, changes[1], new Date(), changes[0].id); tested = null; repair = null; form = blankForm(); save(next); };
  const back = btn(event ? 'Back' : 'Don’t make this change', 'quiet', () => { tested = null; repair = null; repaint(); }, 'desk-reject');
  const n = version(a) + 1;
  // Something that has happened is recorded, not approved, even when no problem is found.
  if (v === 'noProblem') out.append(el('div', 'row', '', event ? btn(`Record it: Plan ${n}`, '', () => done([t.change]), 'desk-record') : btn(`Accept: this becomes Plan ${n}`, '', () => done([t.change]), 'desk-accept'), back));
  else {
    if (event) out.append(el('p', 'soft', 'This has happened, so record it. Then look for a repair, or follow the rules on the printed sheet.'));
    if (repair && 'none' in repair) out.append(el('p', 'warn', event ? 'No repair found. Follow the rules on the printed sheet.' : 'No repair found. Don’t make this change.'));
    else if (repair) {
      // Two options at most: the smallest repair, and the same move 0.5 m further. Save one, never both, or the stall moves twice.
      const fix = repair, roomier = (fix as Roomier).roomier;
      const option = (c: Change, rr: TestResult, id: string, title: string) => el('div', 'stack repair', '', el('h4', '', title), el('p', 'lead', c.label),
        el('p', '', `With it: ${VERDICT[rr.verdict].toLowerCase()}, ${headline(rr).replace(/^./, ch => ch.toLowerCase())}.`),
        ...gapNote(t.change, c),
        ...(rr.fake ? [el('p', 'fake', 'Test data: made-up repair.')] : []),
        btn(`Accept the change with this repair: Plan ${n}`, '', () => done([t.change, c]), id));
      out.append(option(fix.repair, fix.result, 'desk-accept-repair', 'Smallest repair found'));
      if (fix.closeToLimit) out.append(el('p', 'warn', 'This passes, but it is close to the limit.'));
      if (roomier) out.append(option(roomier.repair, roomier.result, 'desk-accept-roomier', 'Or, if you have space'));
    } else out.append(btn('Find a repair', 'go', () => run(a, 'repair', save, repaint), 'desk-repair'));
    const rows = [back];
    if (event) rows.unshift(btn(`Record it: Plan ${n}`, '', () => done([t.change]), 'desk-record'));
    else if (v === 'borderline') rows.unshift(btn(`Accept anyway: Plan ${n}`, 'quiet', () => done([t.change]), 'desk-accept'));
    out.append(el('div', 'row', '', ...rows));
  }
  out.append(...why); return out;
}

/** "Largest crowd with no problem found" for the plan as it stands now. Never called a safe number. */
export function crowdBox(a: Approved, repaint: () => void): HTMLElement {
  const box = el('div', 'stack crowd'), n = version(a), known = crowd?.plan === planKey(a) ? crowd : null;
  box.append(el('h4', '', 'Largest crowd with no problem found'));
  if (busy?.what === 'crowd') { const p = el('progress'); p.id = 'desk-prog'; p.max = 1; p.value = busy.progress; p.setAttribute('aria-label', 'Finding the largest crowd'); box.append(el('p', '', 'Trying bigger crowds on this plan. This takes about a minute.'), p, btn('Cancel', 'quiet', () => busy?.ctrl.abort(), 'desk-cancel')); return box; }
  if (busy || oneTest.searchBusy) { box.append(el('p', 'small soft', 'Another test is running. This can start when it ends.')); return box; }
  if (error) box.append(el('p', 'warn', error));
  if (known) box.append(el('p', '', crowdText(known.result)), ...(known.result.fake ? [el('p', 'fake', 'Test data: made-up number.')] : []));
  else box.append(el('p', 'small soft', `How many people Plan ${n} takes before it is clearly worse than planned, in our tests.`));
  box.append(btn(known ? 'Find it again' : 'Find the largest crowd', 'quiet', () => runCrowd(a, repaint), 'desk-crowd'));
  return box;
}
async function runCrowd(a: Approved, repaint: () => void) {
  const ctrl = new AbortController(), plan = planKey(a);
  busy = { what: 'crowd', ctrl, progress: 0 }; error = ''; repaint();
  try { crowd = { plan, result: await desk.safeNumber(current(a), { signal: ctrl.signal, onProgress: p => progress(p) }) }; }
  catch (e) {
    if (e instanceof ChangeError) error = e.message;
    else if ((e as Error)?.name === 'AbortError' || ctrl.signal.aborted) error = 'Cancelled.';
    else { error = 'The crowd test stopped with an error. Try again.'; console.error(e); }
  } finally { if (busy?.ctrl === ctrl) busy = null; repaint(); }
}
function progress(p: number) { if (busy) busy.progress = p; const b = document.getElementById('desk-prog') as HTMLProgressElement | null; if (b) b.value = p; }
function logView(a: Approved, save: (a: Approved) => void): HTMLElement {
  const ol = el('ol', 'log');
  a.changes.forEach((c, i) => ol.append(el('li', '', '', el('span', '', c.change.label + (c.repairs ? ' (repair)' : '')), el('small', 'soft', ` Plan ${planAfter(a, i + 1)}, ${new Date(c.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`))));
  return el('details', '', '', el('summary', '', `Changes today (${version(a) - 1})`), ol,
    btn(a.changes[a.changes.length - 1]?.repairs ? 'Undo the last change and its repair' : 'Undo the last change', 'quiet', () => save(undoLast(a)), 'desk-undo'));
}

async function run(a: Approved, what: Busy['what'], save: (a: Approved) => void, repaint: () => void) {
  let change: Change | undefined;
  try { change = what === 'test' ? toChange(form, current(a)) : tested!.change; }
  catch (e) { error = e instanceof ChangeError ? e.message : 'Something went wrong with that change.'; repaint(); return; }
  const ctrl = new AbortController(), soFar = a.changes.map(c => c.change);
  busy = { what, ctrl, progress: 0 }; error = ''; repaint();
  const o = { signal: ctrl.signal, onProgress: progress, onQuick: (r: TestResult) => { if (busy?.ctrl === ctrl) { busy.quick = r; repaint(); } } };
  try {
    if (what === 'test') { tested = { change, result: await desk.testChange(a.plan1, soFar, change, o) }; repair = null; }
    else repair = await desk.findRepair(a.plan1, [...soFar, change], o);
  } catch (e) {
    if (e instanceof ChangeError) error = e.message; // shown exactly as the desk words it
    else if ((e as Error)?.name === 'AbortError' || ctrl.signal.aborted) error = what === 'test' ? 'Cancelled. Nothing was changed.' : 'Repair search cancelled.';
    else { error = 'The test stopped with an error. Try again.'; console.error(e); }
  } finally { if (busy?.ctrl === ctrl) busy = null; repaint(); }
}
