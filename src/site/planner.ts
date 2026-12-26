// The planner in the side panel of the 3D map: approve a plan, test changes, find repairs, look for clashes, print and save.
// The answers come from the change desk and the engine (src/app, src/sim). This file only puts them next to the map.
import './sheet.css';
import './planner.css';
import type { Layout } from '../sim/types.ts';
import { cleanLayout, problems } from '../sim/check.ts';
import { approvalProblems, approve, current, dayFile, dayFileName, load, loadSaved, lossWarning, measurable, ownedItems, ownersIn, parse, planKey, readDayFile, savedLine, scaleCheck, store, storeSaved, version, type Approved, type Measure } from '../app/approval.ts';
import { crowdBox, crowdFor, deskBox, deskChoose, deskCompare, deskFree, deskGhost, deskHint, deskItem, deskPlace, deskPlacing, deskTry, prepareDesk, resetDesk } from '../app/desk-panel.ts';
import { clashBox, syncClashes } from '../app/clash-panel.ts';
import { EXAMPLE, READY, openReady, stepAt } from '../app/ready-events.ts';
import { Cancelled, Finder, FULL, type Found, type Result } from '../app/finder.ts';
import { needsGuiding } from '../sim/search.ts';
import { small, verdict } from '../app/verdict.ts';
import { packed, sheet } from '../app/sheet.ts';
import { volunteerSheet } from '../app/volunteer-sheet.ts';
import { packPlan, unpackPlan } from '../app/plan-link.ts';
import { VENUES } from './venues.js';

/** What the 3D page does for the planner. */
export interface Host {
  /** Puts a crowd on the map, or two side by side when there is something to compare. */
  show(now: Layout, other?: { layout: Layout; from: string; label: string } | null): void;
  /** Opens a layout for drawing. */
  draw(l: Layout): void;
  /** Remembers the drawing in this browser. */
  keep(l: Layout): void;
  go(hash: string): void;
  pause(): void;
  /** The crowd on the map now, before any test. */
  crowd(): { requested: number; placed: number; stranded: number };
}
type Tab = 'change' | 'check' | 'share' | 'approve' | 'fix';
interface Site { id: string; name: string; plan: Approved | null; layout: Layout; /** opened from a link: nothing here is saved until it is approved */ linked: boolean }

const $ = (id: string) => document.getElementById(id)!, OWN = 'own', KEEP = 'crushpoint-example-';
let host: Host, site: Site | null = null, aside: Approved | null = null, tab: Tab = 'change', note = '', sure = false, warmUp = 0;
let finder: Finder | null = null, found: Found | null = null, picked: Result | null = null, printing = false;
const noMeasure = (): Measure => ({ item: '', drawn: 0, real: NaN });
let measures: Measure[] = [noMeasure(), noMeasure()];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '', ...kids: Node[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; e.append(...kids); return e;
}
function btn(text: string, cls: string, on: () => void, id = '') { const b = el('button', cls, text); b.onclick = on; if (id) b.id = id; return b; }
const mins = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const pct = (r: Result) => `${Math.round(r.change * 100)}%`.replace('-', '−');
const when = (iso: string) => new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const lay = () => site!.plan ? current(site!.plan) : site!.layout;
const ready = () => READY.find(r => r.venue === site?.id);

// ---------- opening a place ----------
export function setHost(h: Host) { host = h; }
/** Is there an approved plan for your own venue? Then its page opens on the plan, not on the drawing. */
export const ownPlan = () => { const a = load(); return a && !a.ready ? a : null; };
function sessionPlan(id: string): Approved | null { try { return parse(JSON.parse(sessionStorage.getItem(KEEP + id) ?? 'null')); } catch { return null; } }
function open(s: Site, first: Tab) {
  if (site?.id !== s.id || site.plan?.at !== s.plan?.at || site.linked !== s.linked) { leave(); resetDesk(); note = ''; }
  site = s; tab = first; sure = false; found = picked = null; measures = [noMeasure(), noMeasure()]; warm(); paint();
  $('card').scrollTop = 0;
}
/** Plan 1 is tested in the background once someone stays on a page, so the first answer comes sooner. */
function warm() { clearTimeout(warmUp); const a = site?.plan; if (a) warmUp = window.setTimeout(() => { if (site?.plan?.at === a.at) prepareDesk(a); }, 1500); }
export function openVenue(id: string) {
  if (site?.id === id && site.plan) { paint(); return; }
  const r = READY.find(q => q.venue === id)!, plan = sessionPlan(id) ?? openReady(r);
  open({ id, name: VENUES.find(v => v.id === id)!.name, plan, layout: plan.plan1, linked: false }, 'change');
}
/** Your own drawing, before it is approved. */
export function openDrawing(l: Layout, linked = false) {
  if (linked) aside = ownPlan();
  open({ id: OWN, name: linked ? 'A shared plan' : 'Your own layout', plan: null, layout: l, linked }, 'approve');
}
export function openOwnPlan(a: Approved) { aside = null; if (site?.id === OWN && site.plan?.at === a.at) { paint(); return; } open({ id: OWN, name: 'Your own layout', plan: a, layout: a.plan1, linked: false }, 'change'); }
/** Stops the work that belongs to the page being left. */
export function leave() { clearTimeout(warmUp); finder?.cancel(); finder = null; found = picked = null; closeSheet(); if (site) { syncClashes(null); resetDesk(); } site = null; }
export const isOpen = () => !!site;
/** The layout in a copied link (#v=) or a printed code (#z=), or null if it is damaged. */
export async function fromLink(hash: string): Promise<Layout | null> {
  if (hash.startsWith('#z=')) return unpackPlan(hash.slice(3));
  try { return cleanLayout(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(hash.slice(3).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))))); } catch { return null; }
}

// ---------- the map talks to the form ----------
export const placing = () => !!site?.plan && tab === 'change' && deskPlacing();
export const place = (x: number, y: number, final: boolean) => { deskPlace(x, y, lay(), final, paint); };
export const choose = (item: string) => { if (site?.plan && tab === 'change' && deskChoose(item, lay())) paint(); };
export const ghost = () => site?.plan && tab === 'change' ? deskGhost() : null;
export const chosen = () => site?.plan && tab === 'change' ? deskItem() : '';

// ---------- saving ----------
function save(a: Approved) {
  site!.plan = a; found = picked = null;
  if (site!.id === OWN) store(a); else try { sessionStorage.setItem(KEEP + site!.id, JSON.stringify(a)); } catch { /* storage may be off */ }
  paint(); $('card').scrollTop = 0;
}
function download(name: string, data: unknown) {
  const a = el('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
/** Links, files and the printed code carry owner names. Ask first, so they only go to the team. */
function okToShare(what: string, l = lay()): boolean {
  const who = ownersIn(l);
  return !who.length || !!ready() || confirm(`This ${what} includes owner names (${who.slice(0, 3).join(', ')}${who.length > 3 ? ', …' : ''}). Share it only with your team. Continue?`);
}
const linkTo = async (l: Layout) => location.href.split('#')[0] + '#z=' + await packPlan(l);
async function copyLink() {
  if (!okToShare('link')) return;
  const url = await linkTo(lay());
  try { await navigator.clipboard.writeText(url); note = 'Link copied. It opens this plan in 3D.'; } catch { prompt('Copy this link', url); }
  paint();
}
function saveDay(a: Approved) {
  if (!okToShare('day file')) return;
  const now = new Date(); download(dayFileName(a, now), dayFile(a, now));
  storeSaved({ plan: version(a), at: now.toISOString(), approvedAt: a.at, holds: planKey(a) }); paint();
}
export function saveLayout(l: Layout) { if (okToShare('file', l)) download('crushpoint-layout.json', l); }
/** Opens a layout file or a day file, whichever was chosen. Says what is wrong with anything else. */
export function openFile(tell: (problem: string) => void) {
  const i = el('input'); i.type = 'file'; i.accept = '.json,application/json';
  i.onchange = async () => {
    const f = i.files?.[0]; if (!f) return;
    let raw: any = null; try { raw = JSON.parse(await f.text()); } catch { /* reported below */ }
    const day = readDayFile(raw), l = day ? null : cleanLayout(raw), mine = ownPlan();
    if (!day && !l) return tell(raw?.kind === 'day' ? 'That day file is damaged.' : 'That is not a CrushPoint file.');
    const r = day?.ready && READY.find(q => q.id === day.ready);
    if (r) { try { sessionStorage.setItem(KEEP + r.venue, JSON.stringify(day)); } catch { /* storage may be off */ } leave(); return host.go(r.venue); }
    if (mine && !confirm(lossWarning(mine, 'Opening this file'))) return;
    if (day) { store(day); storeSaved({ plan: version(day), at: new Date().toISOString(), approvedAt: day.at, holds: planKey(day) }); leave(); openOwnPlan(day); note = `Day file opened: Plan ${version(day)}, first approved ${when(day.at)}.`; paint(); }
    else { store(null); leave(); host.draw({ stalls: [], ...l! }); }
    host.go(OWN);
  };
  i.click();
}

// ---------- drawing the panel ----------
const TABS: Record<Tab, string> = { change: 'Test a change', check: 'Check the plan', share: 'Print and save', approve: 'Approve', fix: 'Find a fix' };
export function paint() {
  if (!site) return;
  const a = site.plan, tabs: Tab[] = a ? ['change', 'check', 'share'] : ['approve', 'fix', 'share'], box = $('desk'), card = $('card'), top = card.scrollTop, focus = document.activeElement?.closest('#desk,#steps') ? document.activeElement.id : '';
  if (!tabs.includes(tab)) tab = tabs[0];
  syncClashes(a);
  $('say').replaceChildren(el('b', '', site.name), el('span', 'pill', a ? `Plan ${version(a)} approved` : 'Not approved yet'));
  $('steps').replaceChildren(...tabs.map(t => { const b = btn(TABS[t], '', () => { tab = t; sure = false; picked = null; paint(); $('card').scrollTop = 0; }, `tab-${t}`); if (t === tab) b.setAttribute('aria-current', 'page'); return b; }));
  const p = document.createDocumentFragment();
  if (note) { const n = el('p', 'notice', note); n.setAttribute('role', 'alert'); p.append(n); note = ''; }
  const cmp = a && tab === 'change' ? deskCompare(a) : null;
  host.show(cmp?.before ?? lay(), cmp ?? (picked ? { layout: picked.fix.layout, from: 'Before', label: 'After' } : null));
  const c = host.crowd(), bad = problems(c.requested, c.placed, c.stranded, lay().exits.length);
  if (bad.length) p.append(el('div', 'warn', '', ...bad.map(t => el('p', '', t))));
  if (tab === 'change') changeTab(p, a!); else if (tab === 'check') checkTab(p, a!, bad.length > 0); else if (tab === 'share') shareTab(p, a, bad.length > 0); else if (tab === 'fix') fixBox(p, bad.length > 0); else approveTab(p, bad.length > 0);
  box.replaceChildren(p); card.scrollTop = top; if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
  const hint = deskHint() ?? ''; if ($('told').textContent !== hint) $('told').textContent = hint;
}

/** The example's next request, in the words of the person asking. One press tests it for real. */
function changeTab(p: DocumentFragment, a: Approved) {
  const r = ready();
  if (r && deskFree()) {
    const i = stepAt(r, a), step = r.steps[i], ask = VENUES.find(v => v.id === site!.id)!.steps[i + 1];
    if (step) p.append(el('section', 'ask', '', el('p', 'soft small', `Request ${i + 1} of ${r.steps.length}`), el('h3', '', ask.who ?? ''), el('p', 'lead', ask.say), btn('Test this request', 'go', () => deskTry(a, step.form, save, paint), 'ask-test')));
    else p.append(el('section', 'ask', '', el('h3', '', 'Both requests are in the plan'), el('p', '', `Plan ${version(a)} is ready for your volunteers. You can also test any other change below.`), btn('Make the volunteer sheet', 'go', () => { tab = 'share'; paint(); }, 'ask-print')));
  } else if (!deskFree()) { const next = deskHint(); if (next) p.append(el('p', 'next', next)); }
  p.append(deskBox(a, save, paint));
  if (r) p.append(el('p', 'small soft', `${EXAMPLE}.`));
}
function checkTab(p: DocumentFragment, a: Approved, bad: boolean) { p.append(clashBox(a, paint), crowdBox(a, paint)); fixBox(p, bad); }

/** Tries every single change to the layout and shows the best on the map. */
function fixBox(p: DocumentFragment, bad: boolean) {
  const box = el('section', 'stack desk'), l = lay(); p.append(box);
  box.append(el('h3', '', 'Find a fix for this venue'));
  if (finder) {
    const b = el('progress'); b.id = 'fix-prog'; b.max = 1; b.value = finder.progress; b.setAttribute('aria-label', 'Testing fixes');
    box.append(el('p', '', 'Testing every possible change on this crowd…'), b, btn('Stop', 'quiet', () => { finder?.cancel(); finder = null; paint(); }, 'fix-stop')); return;
  }
  if (!found) { const b = btn('Find a fix', site!.plan ? '' : 'go', () => void find(l), 'fix-find'); b.disabled = bad; box.append(el('p', 'soft', 'Tries moving, removing or opening one thing at a time, and shows what cuts crowding most.'), b); return; }
  if (picked) {
    const r = picked;
    box.append(el('p', 'lead', r.fix.label), el('p', 'num good', pct(r)), el('p', '', 'change in time people spend packed tight'),
      el('p', 'soft', `${Math.round(found.base.exposure)} person-minutes before, ${Math.round(r.exposure)} after. 95% of people are out in ${mins(r.clearTime)} instead of ${mins(found.base.clearTime)}.`));
    if (needsGuiding(r)) box.append(el('p', 'warn', `This only works if volunteers send people both ways.${r.unguided > 0.05 ? ` If everyone takes the shortest way, crowding gets ${Math.round(r.unguided * 100)}% worse.` : ' If everyone takes the shortest way, it makes little difference.'}`));
    if (small(r)) box.append(el('p', 'warn', 'This gain is small and may be chance. Look for a bigger change.'));
    box.append(el('div', 'row', '', site!.plan ? btn('Copy to your own layout', '', () => copyOut(r.fix.layout), 'fix-copy') : btn('Keep this change', '', () => { const n = r.fix.layout; site!.layout = n; if (!site!.linked) host.keep(n); found = picked = null; note = `Done: ${r.fix.label}.`; paint(); }, 'fix-keep'), btn('Back', 'quiet', () => { picked = null; paint(); }, 'fix-back')));
    if (site!.plan) box.append(el('p', 'small soft', 'This plan is approved, so changes to it go through Test a change.')); return;
  }
  const v = verdict(found), lots = `Best of ${found.tried} changes tested, best first, judged by the worse of the two ways of walking`;
  if (v === 'calm') box.append(el('p', 'lead', 'Very little crowding found'), el('p', 'soft', 'Almost nobody was packed tight, whichever way people went. Try more people to see where it starts to fail.'));
  else if (v === 'spread') box.append(el('p', 'lead', 'Little crowding, if people spread out'), el('p', 'warn', `If everyone takes the shortest way instead, people spend ${Math.round(found.base.shortest)} person-minutes packed tight. Put volunteers where people choose a way out, and send them every way.`));
  else if (v === 'none') box.append(el('p', 'lead', `None of the ${found.tried} changes tested helps`), el('p', 'soft', found.tried ? 'Every single change left the crowd as packed, or more. Try a bigger redesign, or fewer people.' : 'Draw barriers, stalls or closed gates, so there is something to change.'));
  else {
    box.append(el('p', 'soft', v === 'weak' ? `No single change helps much here. ${lots}.` : `${lots}. Press one to see it on the map.`));
    box.append(el('ul', 'fixes', '', ...found.best.map((r, i) => { const b = btn('', '', () => { picked = r; paint(); }, `fix-${i}`); b.append(el('span', '', r.fix.label), el('b', '', pct(r)), el('small', '', `Crowd out in ${mins(r.clearTime)}${needsGuiding(r) ? '. Needs people directing the crowd' : ''}${small(r) ? '. Small gain, may be chance' : ''}`)); return el('li', '', '', b); })));
  }
  box.append(btn('Search again', 'quiet', () => { found = null; paint(); }, 'fix-again'));
}
async function find(l: Layout) {
  const f = finder = new Finder(l, FULL()), at = site;
  f.onprogress = v => { const b = document.getElementById('fix-prog') as HTMLProgressElement | null; if (b) b.value = v; }; paint();
  try { const r = await f.result; if (finder !== f || site !== at) return; finder = null; found = r; picked = verdict(r) === 'good' ? r.best[0] : null; paint(); }
  catch (e) { if (finder === f) finder = null; if (!(e instanceof Cancelled) && site === at) { note = 'The test stopped unexpectedly. Try again, or use a smaller crowd.'; paint(); } }
}
function copyOut(l: Layout) { const mine = ownPlan(); if (mine && !confirm(lossWarning(mine, 'Copying this layout'))) return; store(null); leave(); host.draw({ stalls: [], ...structuredClone(l) }); host.go(OWN); }

/** Every barrier, gate and stall needs a name and an owner, and two real measurements must match the map. */
function approveTab(p: DocumentFragment, bad: boolean) {
  if (aside && site!.linked) p.append(el('div', 'stack notice', '', el('p', '', `This came from a link and is not approved. Your own approved plan (Plan ${version(aside)}) is still saved here.`), btn('Back to my plan', '', () => openOwnPlan(aside!), 'back-to-plan')));
  const l = site!.layout, set = (fn: (l: Layout) => void) => { const n = structuredClone(l); fn(n); site!.layout = n; if (!site!.linked) host.keep(n); paint(); };
  const items = ownedItems(l), box = el('section', 'stack'); p.append(box);
  box.append(el('h3', '', 'Approve this as Plan 1'), el('p', 'soft', 'Every change on the day is then tested against it.'));
  if (items.length) {
    box.append(el('h4', '', 'Who owns what'), el('p', 'small soft', 'A name or a role is enough. Never a phone number.'));
    items.forEach((it, i) => {
      const field = (key: 'name' | 'owner', label: string) => { const f = el('input'); f.maxLength = 40; f.value = it[key] ?? ''; f.id = `item-${key}-${i}`; f.setAttribute('aria-label', label); f.placeholder = key === 'owner' ? 'Owner' : 'Name'; f.onchange = () => set(n => { const q = ownedItems(n)[i], v = f.value.trim(); if (v) q[key] = v; else delete q[key]; }); return f; };
      box.append(el('div', 'two', '', field('name', `Name of item ${i + 1}`), field('owner', `Owner of ${it.name ?? `item ${i + 1}`}`)));
    });
  }
  const need = approvalProblems(l), opts = measurable(l);
  box.append(el('h4', '', 'Measure two things on site'), el('p', 'small soft', 'So we know the map is drawn at the right size.'));
  measures.forEach((m, k) => {
    const s = el('select'), i = el('input'); s.add(new Option('What you measured', '')); for (const o of opts) s.add(new Option(`${o.item} (drawn ${o.drawn} m)`, o.item));
    s.value = opts.some(o => o.item === m.item) ? m.item : ''; s.onchange = () => { measures[k] = { item: s.value, drawn: opts.find(q => q.item === s.value)?.drawn ?? 0, real: measures[k].real }; paint(); };
    i.type = 'number'; i.min = '0.5'; i.step = '0.1'; i.placeholder = 'metres'; if (Number.isFinite(m.real)) i.value = String(m.real); i.onchange = () => { measures[k] = { ...measures[k], real: i.valueAsNumber }; paint(); };
    s.id = `measure-item-${k}`; i.id = `measure-real-${k}`; s.setAttribute('aria-label', `Thing measured ${k + 1}`); i.setAttribute('aria-label', `Measured length ${k + 1}, metres`);
    box.append(el('div', 'measure', '', s, i));
  });
  const chk = scaleCheck(measures), typed = measures.filter(m => m.item && Number.isFinite(m.real)).length > 1;
  if (typed) box.append(el('p', chk.ok ? 'soft' : 'warn', chk.message));
  if (need.length) box.append(el('div', 'todo', '', el('p', '', 'Still needed:'), el('ul', 'problems', '', ...need.map(t => el('li', '', t)))));
  const go = btn('Approve as Plan 1', 'go', () => {
    const old = aside ?? ownPlan(); if (old && !confirm(lossWarning(old, 'Approving this layout'))) return;
    const a = approve(l, measures.map(m => ({ ...m }))); store(a); if (site!.linked) host.keep(l); aside = null; openOwnPlan(a);
  }, 'approve-go');
  go.disabled = need.length > 0 || !chk.ok || bad;
  p.append(go, btn('Change the drawing', 'quiet', () => { leave(); host.draw({ stalls: [], ...structuredClone(l) }); }, 'edit-drawing'));
}

function shareTab(p: DocumentFragment, a: Approved | null, bad: boolean) {
  const make = btn(printing ? 'Preparing the sheet…' : a ? 'Open the volunteer sheet' : 'Open the printable plan', 'go', () => void openSheet(), 'make-sheet'); make.disabled = bad || printing;
  p.append(el('section', 'stack', '', el('h3', '', a ? 'Volunteer sheet' : 'Printable plan'), el('p', 'soft', a ? 'One page with the map, the owners, the rules for changes and a code that opens this plan in 3D.' : 'One page with the map and the spots to watch. Approve the plan to get the full volunteer sheet.'), make));
  p.append(el('section', 'stack desk', '', el('h3', '', 'Share it'), el('p', 'soft', 'The link opens this plan in 3D on any device.'), btn('Copy link', '', () => void copyLink(), 'share')));
  if (a) {
    const s = savedLine(a, loadSaved()), ul = el('ul', 'owners', '', ...ownedItems(current(a)).map(i => el('li', '', '', el('span', '', (i.name ?? '').replace(/^the /, '')), el('b', '', i.owner ?? ''))));
    p.append(el('section', 'stack desk', '', el('h3', '', 'Save the day'), el('p', 'soft', s.text), btn('Save day file', '', () => saveDay(a), 'save-day'), btn('Open a file', 'quiet', () => openFile(t => { note = t; paint(); }), 'open-file'), el('p', 'small soft', 'A day file holds Plan 1 and every accepted change, so you can carry on at another computer.')));
    p.append(el('details', '', '', el('summary', '', 'Who owns what'), ul));
    const own = site!.id === OWN;
    p.append(el('section', 'stack desk', '', ...(sure ? [el('p', 'warn', own ? 'This deletes the approval and every accepted change. You will need to approve again.' : 'This takes the example back to Plan 1.'), el('div', 'row', '', btn('Yes, start again', '', restart, 'again-yes'), btn('Cancel', 'quiet', () => { sure = false; paint(); }, 'again-no'))] : [btn(own ? 'Start a new plan' : 'Start this example again', 'quiet', () => { sure = true; paint(); }, 'again-ask')])));
  } else p.append(el('section', 'stack desk', '', el('h3', '', 'Files'), el('div', 'row', '', btn('Save layout file', '', () => saveLayout(site!.layout), 'save-file'), btn('Open a file', 'quiet', () => openFile(t => { note = t; paint(); }), 'open-file'))));
}
function restart() {
  const id = site!.id, l = lay();
  if (id === OWN) { store(null); leave(); host.keep(l); host.draw({ stalls: [], ...structuredClone(l) }); return; }
  try { sessionStorage.removeItem(KEEP + id); } catch { /* storage may be off */ } leave(); openVenue(id);
}

// ---------- the printed sheet ----------
function closeSheet() { const box = document.getElementById('sheet'); if (!box || box.hidden) return; box.hidden = true; box.replaceChildren(); document.body.classList.remove('planning'); document.getElementById('make-sheet')?.focus(); }
async function openSheet() {
  const at = site!, a = at.plan, l = lay(); printing = true; paint();
  try {
    const m = await packed(l); if (site !== at) return;
    const page = a ? volunteerSheet({ layout: l, version: version(a), approvedAt: a.at, link: await linkTo(l), crowd: crowdFor(a), ...(ready() ? { example: EXAMPLE } : {}) }, m, closeSheet) : sheet(l, m, null, closeSheet), box = $('sheet');
    host.pause(); box.replaceChildren(page); box.hidden = false; box.scrollTop = 0; document.body.classList.add('planning'); $('print-sheet')?.focus(); box.onkeydown = e => { if (e.key === 'Escape') closeSheet(); };
  } catch (e) { console.error(e); note = 'The sheet could not be made. Try again.'; }
  finally { printing = false; if (site === at) paint(); }
}
