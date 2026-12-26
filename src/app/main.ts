import '@fontsource/yatra-one/latin-400.css';
import '@fontsource/mukta/latin-400.css'; import '@fontsource/mukta/latin-600.css'; import '@fontsource/mukta/latin-700.css';
import '@fontsource/barlow/latin-400.css'; import '@fontsource/barlow/latin-600.css'; // the printed sheets
import '@fontsource/barlow-condensed/latin-600.css'; import '@fontsource/barlow-condensed/latin-700.css';
import './style.css';
import type { Layout, Rect } from '../sim/types.ts';
import { cleanLayout, problems, resize, MAX_PEOPLE } from '../sim/check.ts';
import { closestOnWall } from '../sim/field.ts';
import { VENUES } from './venues.ts';
import { World } from './world.ts';
import { density, draw, fit, type Sel, type View } from './render.ts';
import { Finder, Cancelled, FULL, QUIET, type Found, type Result } from './finder.ts';
import { needsGuiding } from '../sim/search.ts';
import { packed, sheet, type Applied } from './sheet.ts';
import { nextName, small, verdict } from './verdict.ts';
import { crowdFor, deskBox, deskCompare, deskFill, deskFree, deskHint, deskGhost, deskPlace, deskPlacing, prepareDesk, resetDesk } from './desk-panel.ts';
import { clashBox, syncClashes } from './clash-panel.ts';
import { volunteerSheet } from './volunteer-sheet.ts';
import { EXAMPLE, READY, openReady, stepAt } from './ready-events.ts';
import { packPlan, unpackPlan } from './plan-link.ts';
import { tellStory } from './story.ts';
import { dayFile, dayFileName, readDayFile, startWith, lossWarning, loadSaved, storeSaved, savedLine } from './approval.ts';
import { approve, version, planKey, current, load, store, approvalProblems, ownersIn, ownedItems, measurable, scaleCheck, type Approved, type Measure } from './approval.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('c'), g = canvas.getContext('2d')!, panel = $('panel'), KEY = 'crushpoint-layout';
type Tool = 'select' | 'wall' | 'barricade' | 'gate' | 'stall' | 'exit' | 'crowd';
const TOOLS: [Tool, string][] = [['select', 'Select'], ['wall', 'Wall'], ['barricade', 'Barricade'], ['gate', 'Closed gate'], ['stall', 'Stall'], ['exit', 'Exit'], ['crowd', 'Crowd']];
const clone = (l: Layout): Layout => structuredClone(l);

let layout: Layout, worlds: World[] = [], mode: 'run' | 'edit' = 'run', playing = true, tool: Tool = 'select', sel: Sel = null;
let found: Found | null = null, picked: Result | null = null, finder: Finder | null = null, undo: string[] = [], image: HTMLImageElement | null = null, note = '';
let applied: Applied | null = null, planning = false, intro = false;
/** One line about an example venue, from its own numbers, shown when it is opened from the venue menu. */
let story = '';
const venueStory = (l: Layout, name: string) => {
  const people = l.spawns.reduce((s, q) => s + q.count, 0), exits = l.exits.length;
  return `${name}: ${people} people leave through ${exits === 1 ? 'one exit' : `${exits} exits`}. Watch where they get packed tight, then press "Find a fix", or change the layout in Edit layout.`;
};
const BLANK: Layout = { width: 40, height: 30, walls: [], exits: [], spawns: [] };
let ahead: Finder | null = null, aheadTimer = 0; // a search started before anyone asked for it
// Approval: Plan 1 is frozen once approved; changes on the day are compared with it.
// aside: the approved plan saved in this browser while a shared link is open. Never set together with `approved`.
let approved: Approved | null = null, aside: Approved | null = null, approving = false, unlockAsk = false, venueShown = '';
/** The planner's panel is read one chapter at a time. Every chapter stays in the page, so nothing half-filled is lost. */
type Chapter = 'watch' | 'desk' | 'clash' | 'plan';
let chapter: Chapter = 'watch', telling = false; // telling: the opening story covers the planner, which waits
const noMeasure = (): Measure => ({ item: '', drawn: 0, real: NaN });
let measures: Measure[] = [noMeasure(), noMeasure()];
const LOCKED = 'This plan is approved. Make changes through the change desk, so they are tested against Plan 1.';
const when = (iso: string) => new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// ---------- saving and sharing
const encode = (l: Layout) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(l)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function decode(s: string): Layout | null {
  try { return cleanLayout(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))))); } catch { return null; }
}
function stored(): Layout | null { try { return cleanLayout(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return null; } }
function save() { try { localStorage.setItem(KEY, JSON.stringify(layout)); } catch { /* storage off: the app still works */ } }

// ---------- state changes
let compareKey = ''; // which change desk result the map is showing side by side, if any
function makeWorlds(): World[] {
  const cmp = approved && mode === 'run' ? deskCompare(approved) : null; compareKey = cmp?.key ?? '';
  if (cmp && approved) return [new World(layout, `Plan ${version(approved)} now`), new World(cmp.layout, cmp.label)];
  return picked ? [new World(layout, 'Before'), new World(picked.fix.layout, 'After')] : [new World(layout)];
}
function restart() {
  worlds = makeWorlds();
  if (mode === 'run') playing = true;
  paint();
}
function setLayout(l: Layout, own = true) {
  story = ''; // a venue's one-line story is set again by the venue menu
  finder?.cancel(); finder = null; stopAhead(); intro = false; layout = l; found = picked = null; applied = null;
  if (own) { save(); venue.value = 'own'; }
  restart(); headStart();
}
function stopAhead() { clearTimeout(aheadTimer); ahead?.cancel(); ahead = null; }
/** Start testing fixes while the user watches the crowd, so the answer is nearly ready when they ask. */
function headStart() {
  clearTimeout(aheadTimer);
  if (telling || mode !== 'run' || found || finder || ahead || !QUIET() || issues().length) return;
  aheadTimer = window.setTimeout(() => { if (!document.hidden) ahead = new Finder(layout, QUIET()); }, 1200);
}
function remember(s: string) { undo.push(s); if (undo.length > 60) undo.shift(); }
function change(fn: (l: Layout) => void) { remember(JSON.stringify(layout)); const l = clone(layout); fn(l); setLayout(cleanLayout(l)!); }
function size(w: number, h: number) {
  const r = resize(layout, w, h);
  if (r.width > w || r.height > h) note = `Things are drawn out to ${r.width > w ? `${r.width} m across` : `${r.height} m deep`}, so the venue cannot be smaller than that. Move or delete them first.`;
  if (r.width === layout.width && r.height === layout.height) paint(); else change(l => { l.width = r.width; l.height = r.height; });
}
function setMode(m: typeof mode) {
  mode = m; picked = null; sel = null; intro = false;
  if (m === 'edit') { finder?.cancel(); finder = null; stopAhead(); }
  $('m-run').setAttribute('aria-pressed', String(m === 'run')); $('m-edit').setAttribute('aria-pressed', String(m === 'edit'));
  $('tools').hidden = m !== 'edit'; $('bar').hidden = m === 'edit';
  mark(); restart(); headStart();
}

const venue = $<HTMLSelectElement>('venue');
for (const v of [...VENUES, { id: 'own', name: 'My layout' }]) venue.add(new Option(v.name, v.id));
for (const r of READY) venue.add(new Option(r.name, r.id));
venue.onchange = () => {
  if (READY.some(r => r.id === venue.value)) { openExample(venue.value); return; }
  // The ready-made example can be opened again at any time, so leaving it needs no warning. Your own approved plan still asks.
  if (approved && !approved.ready && !confirm(lossWarning(approved, 'Opening another venue'))) { venue.value = venueShown; return; }
  undo = []; image = null; sel = null;
  if (approved) { if (!approved.ready) note = 'The approval was deleted because you opened another venue.'; resetDesk(); approved = null; store(null); approving = false; }
  if (venue.value === 'own') setLayout(stored() ?? clone(BLANK));
  else { setLayout(clone(VENUES.find(v => v.id === venue.value)!.layout), false); story = venueStory(layout, venue.selectedOptions[0]?.text ?? ''); paint(); }
};
$('m-run').onclick = () => setMode('run');
$('m-edit').onclick = () => setMode('edit');
$('play').onclick = () => { if (worlds.every(w => w.done)) restart(); else { playing = !playing; paint(); } };
$('again').onclick = restart;
$('share').onclick = async () => {
  if (!okToShare('link')) return;
  const url = location.href.split('#')[0] + '#v=' + encode(layout);
  try { await navigator.clipboard.writeText(url); $('share').textContent = 'Link copied'; } catch { prompt('Copy this link', url); }
  setTimeout(() => { $('share').textContent = 'Copy link'; }, 2000);
};

// ---------- panel
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '', ...kids: Node[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  e.append(...kids);
  return e;
}
function btn(text: string, cls: string, on: () => void, id = '') { const b = el('button', cls, text); b.onclick = on; if (id) b.id = id; return b; }
const mins = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const pct = (r: Result) => `${Math.round(r.change * 100)}%`.replace('-', '−');
const GUIDE = 'This only works if volunteers send people both ways.';
const issues = () => { const s = worlds[0].sim; return problems(s.requested, s.n, s.stranded, layout.exits.length); };

function paint() {
  syncClashes(approved);
  { const cmp = approved && mode === 'run' ? deskCompare(approved) : null; if ((cmp?.key ?? '') !== compareKey) { worlds = makeWorlds(); playing = true; } }
  $('legend').hidden = mode === 'edit';
  $('legend').classList.toggle('two', worlds.length > 1);
  const p = document.createDocumentFragment(), bad = issues(), alert = note ? el('p', 'warn', note) : null;
  if (alert) { alert.setAttribute('role', 'alert'); p.append(alert); note = ''; }
  if (aside) p.append(el('div', 'stack', '', el('p', 'soft', `This layout is not approved. Your approved plan (Plan ${version(aside)}) is still saved in this browser.`), btn('Go back to my approved plan', '', backToPlan, 'back-to-plan')));
  if (bad.length) p.append(el('div', 'warn', '', ...bad.map(b => el('p', '', b))));
  if (mode === 'edit') editPanel(p); else runPanel(p, bad.length > 0);
  panel.replaceChildren(p); alert?.scrollIntoView({ block: 'nearest' });
  $('play').textContent = worlds.every(w => w.done) ? 'Replay' : playing ? 'Pause' : 'Play';
  $('tools').hidden = mode !== 'edit' || !!approved; // no drawing tools on a locked plan
  venueShown = venue.value; // what the menu goes back to if someone cancels
  const t = $('plantag'); t.hidden = !approved; t.textContent = approved ? `Plan ${version(approved)} approved${approved.ready ? ' · example' : ''}` : '';
  live();
}
const goTo = (c: Chapter) => { chapter = c; paint(); panel.scrollTop = 0; document.getElementById(`ch-${c}`)?.focus(); };
function runPanel(out: DocumentFragment, bad: boolean) {
  const list: [Chapter, string][] = approved ? [['desk', 'Test a change'], ['watch', 'Watch'], ['clash', 'Find clashes'], ['plan', 'Plan and print']] : [['watch', 'Watch and fix'], ['plan', 'Approve and print']];
  if (!list.some(([c]) => c === chapter)) chapter = 'watch';
  const parts = new Map(list.map(([c]) => { const s = el('section', 'chapter'); s.hidden = c !== chapter; return [c, s] as const; })), p = parts.get('watch')!;
  if (!intro) {
    const nav = el('nav', 'chapters'), unsaved = !!approved && savedLine(approved, loadSaved()).behind; nav.setAttribute('aria-label', 'Planner');
    for (const [c, t] of list) { const b = btn(t, '', () => goTo(c), `ch-${c}`); if (c === chapter) b.setAttribute('aria-current', 'page'); if (c === 'plan' && unsaved) b.append(el('i', 'due', ' (not saved)')); nav.append(b); }
    out.append(nav);
  }
  out.append(...parts.values());
  if (picked) {
    p.append(el('h2', '', picked.fix.label), el('div', '', '', el('div', 'big good', pct(picked)), el('p', '', 'change in time people spend packed tight')),
      el('p', 'soft', `${Math.round(found!.base.exposure)} person-minutes before, ${Math.round(picked.exposure)} after. 95% of people are out in ${mins(picked.clearTime)} instead of ${mins(found!.base.clearTime)}.`),
      ...(needsGuiding(picked) ? [el('p', 'warn', GUIDE + (picked.unguided > 0.05 ? ` If everyone takes the shortest way, crowding gets ${Math.round(picked.unguided * 100)}% worse.` : ' If everyone takes the shortest way, it makes little difference.'))] : []),
      ...(small(picked) ? [el('p', 'warn', 'This gain is small and may be chance. Look for a bigger change.')] : []),
      el('div', 'row', '', approved ? el('p', 'soft', LOCKED) : btn('Keep this change', '', () => { const r = picked!, next: Applied = { steps: [...(applied?.steps ?? []), ...steps(r)], before: applied?.before ?? clone(layout) }; remember(JSON.stringify(layout)); setLayout(clone(r.fix.layout)); applied = next; }, 'keep'), btn('Back', 'quiet', () => { picked = null; restart(); })));
  } else {
    if (story && !approved && !intro && !found) p.append(el('p', 'lead', story));
    if (intro) p.append(el('p', 'tagline', 'CrushPoint checks changes to an event layout for dangerous crowding, before people arrive.'), el('div', 'stack', '', el('p', 'lead', `${layout.spawns.reduce((s, q) => s + q.count, 0)} people are leaving a college fest. One gate is shut, and a barricade is in the way.`), el('h2', '', 'Where does it go wrong?')),
      el('div', 'stack', '', btn('Try the example: two small changes, one clash', 'go', () => openExample('ready-temple'), 'try-example'), btn('Find a fix for this venue', '', find, 'find'), btn('Draw my own venue', 'quiet', drawOwn, 'own')));
    const n = el('div', 'big'), list = el('dl'); n.id = 'packed';
    for (const [id, t] of [['left', 'Still inside'], ['peak', 'Tightest spot, people per m²'], ['exp', 'Total time packed tight']]) { const d = el('dd'); d.id = id; list.append(el('dt', '', t), d); }
    p.append(el(intro ? 'h3' : 'h2', '', 'People packed dangerously tight right now'), n, list,
      el('p', 'small soft', 'Packed tight means 4 or more people per m². One person-minute is one person packed tight for one minute.'));
  }
  if (finder) {
    const b = el('progress'); b.id = 'prog'; b.max = 1; b.value = finder.progress; b.setAttribute('aria-label', 'Testing changes');
    p.append(el('p', '', 'Testing every possible change on this crowd…'), b, btn('Stop', 'quiet', () => { finder?.cancel(); finder = null; paint(); }));
  } else if (!found && !intro) { const b = btn('Find a fix', approved ? 'quiet' : 'go', find, 'find'); b.disabled = bad; p.append(b); } // in an approved plan the desk comes first, so this is not the big button
  if (found) {
    const v = verdict(found), lots = `Best of ${found.tried} changes tested, best first, judged by the worse of the two ways of walking`;
    if (v === 'calm') p.append(el('h3', '', 'Very little crowding found'), el('p', 'soft', 'Almost nobody was packed tight, whichever way people went, so there is nothing here worth changing. Try more people to see where it starts to fail.'));
    else if (v === 'spread') p.append(el('h3', '', 'Little crowding, if people spread out'), el('p', 'warn', `If everyone takes the shortest way instead, people spend ${Math.round(found.base.shortest)} person-minutes packed tight. Put volunteers where people choose a way out, and send them every way.`));
    else p.append(el('h3', '', v === 'none' ? `None of the ${found.tried} changes tested helps` : v === 'weak' ? 'No single change helps much here' : lots));
    if (v === 'weak') p.append(el('p', 'soft', `${lots}. Click one to see it. A bigger redesign, or fewer people, may be needed.`));
    if (v === 'none') p.append(el('p', 'soft', found.tried ? 'Every single change left the crowd as packed, or more. Try a bigger redesign in Edit layout, or fewer people.' : 'Add barricades, stalls or closed gates in Edit layout, so there is something to change.'));
    const ul = el('ul', 'fixes');
    if (v === 'weak' || v === 'good') for (const r of found.best) {
      const b = btn('', '', () => { picked = r; restart(); });
      b.append(el('span', '', r.fix.label), el('b', '', pct(r)), el('small', '', `Crowd out in ${mins(r.clearTime)}${needsGuiding(r) ? r.unguided > 0.05 ? `. Only with volunteers: about ${Math.round(r.unguided * 100)}% worse without` : '. Needs people directing the crowd' : ''}${small(r) ? '. Small gain, may be chance' : ''}`));
      b.setAttribute('aria-pressed', String(picked === r)); ul.append(el('li', '', '', b));
    }
    if (ul.childElementCount) p.append(ul);
  }
  if (!intro && !picked) approvalBox(parts);
  const plan = btn(planning ? 'Preparing the plan…' : 'Printable plan for volunteers', 'quiet', openPlan, 'plan'); plan.disabled = bad || planning || !!finder; if (!intro) (picked ? p : parts.get('plan')!).append(plan);
  const proof = el('a', '', 'See the evidence and the limits'); proof.href = 'evidence.html'; proof.target = '_blank'; proof.rel = 'noopener';
  out.append(el('details', '', '', el('summary', '', 'How far to trust this'),
    el('p', 'small', '“Packed tight” means 4 or more people per square metre around someone.'),
    el('p', 'small', 'Tested against recordings of real people walking through gaps: on seven widths it was not tuned on, flow was off by 5.3% on average.'),
    el('p', 'small', 'People here move away from slow queues when another way looks quicker, but they guess the wait too low. Every fix is also tested with everyone taking the shortest way.'),
    el('p', 'small', 'Those crowds were calm and about 180 strong. Pushing, falling and panic are not modelled, so real danger can be higher. This is a planning aid, not a safety certificate. Have a qualified person check your plan.'),
    el('p', 'small', '', proof),
    el('p', 'small soft', 'Crowd data: Forschungszentrum Jülich, CC BY 4.0, DOI 10.34735/ped.2006.2. Example venues are fictional.')));
}
function field(label: string, input: HTMLInputElement, id: string) { input.id = id; return el('label', 'field', label, input); }
function number(v: number, lo: number, hi: number, on: (n: number) => void) {
  const i = el('input'); i.type = 'number'; i.min = String(lo); i.max = String(hi); i.value = String(v);
  i.onchange = () => { const n = i.valueAsNumber; if (Number.isFinite(n)) on(Math.max(lo, Math.min(hi, n))); else i.value = String(v); };
  return i;
}
const HELP: Record<Tool, string> = {
  select: 'Click something to move it, rename it or delete it.', wall: 'Drag to draw a wall or fence that cannot move.',
  barricade: 'Drag to draw a barricade. The fix finder may move or remove it.', gate: 'Drag to draw a closed gate. The fix finder may open it.',
  stall: 'Drag a box for a stall, at its real size. The fix finder may move or remove it.',
  exit: 'Drag a box where people leave.', crowd: 'Drag a box where people start.',
};
function editPanel(p: DocumentFragment) {
  if (approved) {
    p.append(el('h2', '', 'This plan is approved'), el('p', 'soft', `Plan ${version(approved)} is locked, so everyone works from the same layout. Changes on the day go through the change desk.`));
    p.append(unlockAsk
      ? el('div', 'stack', '', el('p', 'warn', 'This throws away the approval and every accepted change. You will need to approve again.'), el('div', 'row', '', btn('Yes, start a new plan', '', unlock, 'unlock-yes'), btn('Cancel', 'quiet', () => { unlockAsk = false; paint(); })))
      : btn('Start a new plan (unlocks editing)', 'quiet', () => { unlockAsk = true; paint(); }, 'unlock'));
    return;
  }
  p.append(el('h2', '', 'Draw your venue'), el('p', 'soft', HELP[tool] + ' One grid square is 1 m.'));
  if (sel) {
    const box = el('div', 'stack'), s = sel;
    if (s.kind === 'wall') {
      const w = layout.walls[s.i];
      box.append(el('h3', '', w.kind === 'barricade' ? 'Barricade' : w.kind === 'gate' ? (w.open ? 'Gate, standing open' : 'Closed gate') : 'Wall'), el('p', 'soft', `${Math.hypot(w.x2 - w.x1, w.y2 - w.y1).toFixed(1)} m long`));
      if (w.kind) { const i = el('input'); i.maxLength = 40; i.value = w.name ?? ''; i.onchange = () => change(l => { const k = l.walls[s.i].kind === 'gate' ? 'gate' : 'barricade'; l.walls[s.i].name = undefined; l.walls[s.i].name = i.value.trim() || nextName(l.walls, k); }); box.append(field('Name', i, 'name'));
        box.append(ownerField(w.owner, v => change(l => { if (v) l.walls[s.i].owner = v; else delete l.walls[s.i].owner; }))); }
      if (w.kind === 'gate') {
        const on = (open: boolean) => { const b = btn(open ? 'Open' : 'Shut', '', () => change(l => { if (open) l.walls[s.i].open = true; else delete l.walls[s.i].open; }), open ? 'gate-open' : 'gate-shut'); b.setAttribute('aria-pressed', String(!!w.open === open)); return b; };
        const seg = el('div', 'gate-switch', '', on(false), on(true)); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Gate is');
        box.append(el('div', 'field', '', el('span', '', 'Gate is'), seg));
      }
    }
    if (s.kind === 'stall') {
      const q = layout.stalls![s.i], i = el('input'); i.maxLength = 40; i.value = q.name ?? '';
      i.onchange = () => change(l => { const t = l.stalls![s.i]; t.name = undefined; t.name = i.value.trim() || nextName(l.stalls!, 'stall'); });
      box.append(el('h3', '', 'Stall'), el('p', 'soft', `${q.w.toFixed(1)} m by ${q.h.toFixed(1)} m`), field('Name', i, 'name'),
        ownerField(q.owner, v => change(l => { const t = l.stalls![s.i]; if (v) t.owner = v; else delete t.owner; })));
    }
    if (s.kind === 'exit') box.append(el('h3', '', 'Exit'));
    if (s.kind === 'spawn') box.append(el('h3', '', 'Crowd'), field('People', number(layout.spawns[s.i].count, 1, MAX_PEOPLE, n => change(l => { l.spawns[s.i].count = Math.round(n); })), 'count'));
    box.append(btn('Delete', 'quiet', remove)); p.append(box);
  }
  const u = btn('Undo', 'quiet', goBack, 'undo'); u.disabled = !undo.length;
  p.append(el('div', 'row', '', u, btn('Clear all', 'quiet', () => { sel = null; change(l => { l.walls = []; l.stalls = []; l.exits = []; l.spawns = []; }); }, 'clear')),
    el('div', 'stack', '', field('Width, m', number(layout.width, 10, 120, n => size(n, layout.height)), 'vw'), field('Depth, m', number(layout.height, 10, 120, n => size(layout.width, n)), 'vh')),
    btn(image ? 'Remove floor plan' : 'Trace over a floor plan', 'quiet', () => { if (image) { image = null; paint(); } else pick('image/*', loadImage); }),
    el('p', 'small soft', 'The picture is stretched to the width and depth above, and stays on your device.'),
    el('div', 'row', '', btn('Save file', 'quiet', saveFile), btn('Open file', 'quiet', () => pick('.json', openFile))));
}
/** Name or role only: never a phone number. */
function ownerField(value: string | undefined, set: (v: string) => void) {
  const o = el('input'); o.maxLength = 40; o.value = value ?? ''; o.placeholder = 'Name or role, e.g. Meena';
  o.onchange = () => set(o.value.trim());
  return field('Owner', o, 'owner');
}
/** Links, files and the printed QR code carry owner names. Ask first, so they only go to the team. */
function okToShare(what: string): boolean {
  const who = ownersIn(layout);
  return !who.length || confirm(`This ${what} includes owner names (${who.slice(0, 3).join(', ')}${who.length > 3 ? ', …' : ''}). Share it only with your team. Continue?`);
}
/** Before a new approval takes the place of the one set aside. */
const okToReplace = (action: string) => !aside || confirm(lossWarning(aside, action));
/** The shared link has been dealt with: forget it, so a reload opens the approved plan. */
function dropLink() { aside = null; if (location.hash) history.replaceState(null, '', location.pathname + location.search); }
function backToPlan() {
  approved = aside; chapter = 'desk'; dropLink(); resetDesk(); approving = false; undo = []; image = null; prepareDesk(approved!);
  setLayout(clone(current(approved!)), false); venue.value = approved!.ready ?? 'own'; setMode('run');
}
/** Opens a ready-made example: Plan 1 approved, everything in it made up. It leaves "My layout" alone.
 *  It takes the place of a plan that is approved or set aside, so it asks before touching anything. */
function openExample(id: string) {
  const ready = READY.find(r => r.id === id)!, kept = approved ?? aside;
  if (kept && !kept.ready && !confirm(lossWarning(kept, 'Opening the example'))) { venue.value = venueShown; return; }
  undo = []; image = null; sel = null;
  dropLink(); resetDesk(); chapter = 'desk'; approved = openReady(ready); store(approved); approving = false; prepareDesk(approved);
  setLayout(clone(current(approved)), false); venue.value = ready.id; setMode('run');
}
/** Says the example is made up, and offers its changes one at a time. The button only fills in the form. */
function exampleBox(a: Approved): HTMLElement {
  const box = el('section', 'example stack', '', el('h3', '', EXAMPLE)), r = READY.find(q => q.id === a.ready);
  box.id = 'example';
  if (!r) return box;
  const i = stepAt(r, a), step = r.steps[i];
  if (!step) { box.append(el('p', '', 'Both changes are in the plan. You can print the plan for volunteers, or choose another venue.')); return box; }
  const fill = btn(`Fill in step ${i + 1}`, '', () => {
    deskFill(step.form); paint();
    const go = document.getElementById('desk-test'); go?.closest('.desk')?.scrollIntoView({ block: 'start' }); go?.scrollIntoView({ block: 'nearest' }); go?.focus({ preventScroll: true });
  }, 'example-fill');
  fill.disabled = !deskFree();
  const next = deskHint(); if (next) box.append(el('p', 'next', next)); // what to press now, in any step order
  box.append(...(i ? [] : [el('p', '', r.story)]), el('p', '', '', el('b', '', `Step ${i + 1} of ${r.steps.length}: `), document.createTextNode(step.text)), fill,
    el('p', 'small soft', 'This only fills in the change desk form. Then press “Test this change”.'));
  return box;
}
function drawOwn() { venue.value = 'own'; undo = []; setLayout(stored() ?? clone(BLANK)); setMode('edit'); }
function unlock() { resetDesk(); approved = null; store(null); unlockAsk = false; approving = false; paint(); }
/** Approve the layout as Plan 1: every barricade and gate needs an owner, and two real measurements must match the map. */
function approvalBox(parts: Map<Chapter, HTMLElement>) {
  const box = el('section', 'stack approval'); parts.get('plan')!.append(box);
  if (approved) {
    const n = version(approved), ul = el('ul', 'owners');
    box.append(el('h3', '', `Plan ${n} approved`), el('p', 'soft', `Plan 1 approved ${when(approved.at)}. ${n > 1 ? `${n - 1} change${n > 2 ? 's' : ''} accepted since.` : 'No changes since.'} Every change is compared with Plan 1.`));
    for (const i of ownedItems(current(approved))) ul.append(el('li', '', '', el('span', '', (i.name ?? '').replace(/^the /, '')), el('b', '', i.owner ?? '')));
    if (ul.childElementCount) box.append(el('details', '', '', el('summary', '', 'Who owns what'), ul));
    const s = savedLine(approved, loadSaved());
    box.append(el('div', 'stack dayfile', '', el('p', s.behind ? 'warn' : 'soft', s.text), btn('Save day file', s.behind ? '' : 'quiet', saveDay, 'save-day'),
      el('p', 'small soft', 'A day file is one file with Plan 1 and every change accepted today, so the day can carry on on another computer.')));
    parts.get('clash')!.append(clashBox(approved, paint));
    if (approved.ready) parts.get('desk')!.append(exampleBox(approved));
    parts.get('desk')!.append(deskBox(approved, a => { approved = a; store(a); setLayout(clone(current(a)), !a.ready); if (a.ready) { venue.value = a.ready; document.getElementById('example')?.scrollIntoView({ block: 'start' }); } }, paint));
    return;
  }
  if (!approving) {
    box.append(el('h3', '', 'Happy with this layout?'), el('p', 'soft', 'Approve it as Plan 1. Every change on the day is then compared with it.'), btn('Approve this plan', '', () => { approving = true; paint(); }, 'approve'),
      el('p', 'small soft', 'Carrying on from another computer?'), btn('Open a day file', 'quiet', () => pick('.json', openDay), 'open-day'));
    return;
  }
  const need = approvalProblems(layout), opts = measurable(layout);
  box.append(el('h3', '', 'Approve as Plan 1'));
  if (need.length) {
    const ul = el('ul', 'problems'); for (const t of need) ul.append(el('li', '', t));
    box.append(el('div', 'warn', '', el('p', '', 'Every barricade, gate and stall needs its own name and an owner (a name or role).'), ul), btn('Fix in Edit layout', 'quiet', () => { approving = false; tool = 'select'; setMode('edit'); }, 'add-owners'));
  }
  box.append(el('p', 'soft', 'Measure two things on site, so we know the map is drawn at the right size.'));
  measures.forEach((m, k) => {
    const s = el('select'), i = el('input');
    s.add(new Option('Choose what you measured', ''));
    for (const o of opts) s.add(new Option(`${o.item} (drawn ${o.drawn} m)`, o.item));
    s.value = opts.some(o => o.item === m.item) ? m.item : '';
    s.onchange = () => { const o = opts.find(q => q.item === s.value); measures[k] = { item: s.value, drawn: o?.drawn ?? 0, real: measures[k].real }; paint(); };
    i.type = 'number'; i.min = '0.5'; i.step = '0.1'; i.placeholder = 'measured, m'; if (Number.isFinite(m.real)) i.value = String(m.real);
    i.onchange = () => { measures[k] = { ...measures[k], real: i.valueAsNumber }; paint(); };
    s.id = `measure-item-${k}`; i.id = `measure-real-${k}`; s.setAttribute('aria-label', `Thing measured ${k + 1}`); i.setAttribute('aria-label', `Measured length ${k + 1}, metres`);
    box.append(el('div', 'measure', '', s, i));
  });
  const chk = scaleCheck(measures), filled = measures.filter(m => m.item && Number.isFinite(m.real)).length;
  if (filled >= 2) box.append(el('p', chk.ok ? 'soft' : 'warn', chk.message));
  const go = btn('Approve as Plan 1', 'go', () => { if (!okToReplace('Approving this layout')) return; dropLink(); approved = approve(layout, measures.map(m => ({ ...m }))); store(approved); prepareDesk(approved); approving = false; measures = [noMeasure(), noMeasure()]; goTo('desk'); }, 'approve-go');
  go.disabled = need.length > 0 || !chk.ok || issues().length > 0;
  box.append(go, btn('Cancel', 'quiet', () => { approving = false; paint(); }));
}
function loadImage(f: File) {
  const i = new Image(), url = URL.createObjectURL(f);
  i.onload = () => { image = i; URL.revokeObjectURL(url); paint(); };
  i.onerror = () => { URL.revokeObjectURL(url); note = 'That file is not an image this browser can open.'; paint(); };
  i.src = url;
}
function saveFile() {
  if (!okToShare('file')) return;
  const a = el('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(layout)], { type: 'application/json' }));
  a.download = 'crushpoint-layout.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
async function openFile(f: File) {
  let l: Layout | null = null, raw: any = null;
  try { raw = JSON.parse(await f.text()); l = cleanLayout(raw); } catch { /* reported below */ }
  if (l) { remember(JSON.stringify(layout)); sel = null; setLayout(l); }
  else { note = raw?.kind === 'day' ? 'That is a day file. Open it with "Open a day file" in Watch crowd.' : 'That is not a CrushPoint layout file.'; paint(); }
}
/** Downloads Plan 1 and every accepted change, so the day can carry on elsewhere. */
function saveDay() {
  if (!approved || !okToShare('day file')) return;
  const now = new Date(), a = el('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(dayFile(approved, now), null, 1)], { type: 'application/json' }));
  a.download = dayFileName(approved, now); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  storeSaved({ plan: version(approved), at: now.toISOString(), approvedAt: approved.at, holds: planKey(approved) }); paint();
}
async function openDay(f: File) {
  let a: Approved | null = null;
  try { a = readDayFile(JSON.parse(await f.text())); } catch { /* reported below */ }
  if (!a) { note = 'That is not a CrushPoint day file, or it is damaged.'; paint(); return; }
  if (!okToReplace('Opening this day file')) return;
  dropLink(); resetDesk(); chapter = 'desk'; approved = a; store(a); approving = false; undo = []; prepareDesk(a);
  storeSaved({ plan: version(a), at: new Date().toISOString(), approvedAt: a.at, holds: planKey(a) }); // the file just opened holds this plan
  setLayout(clone(current(a))); note = `Day file opened: Plan ${version(a)}, first approved ${when(a.at)}.`; paint();
}
function pick(accept: string, on: (f: File) => void) { const f = $<HTMLInputElement>('file'); f.accept = accept; f.value = ''; f.onchange = () => { if (f.files?.[0]) on(f.files[0]); }; f.click(); }
function live() {
  const w = worlds[0], set = (id: string, t: string) => { const e = document.getElementById(id); if (e && e.textContent !== t) e.textContent = t; };
  set('packed', String(w.packed)); document.getElementById('packed')?.classList.toggle('hot', w.packed > 0);
  set('left', `${w.sim.n - w.sim.exited} of ${w.sim.n}`); set('peak', density(w.peak));
  set('exp', `${Math.round(w.exposure)} person-min`); set('clock', mins(Math.max(...worlds.map(q => q.sim.time))));
}
async function find() {
  clearTimeout(aheadTimer);
  intro = false; chapter = 'watch';
  const f = finder = ahead ?? new Finder(layout, FULL()); ahead = null; f.grow(FULL());
  f.onprogress = v => { const b = document.getElementById('prog') as HTMLProgressElement | null; if (b) b.value = v; };
  paint();
  try {
    const r = await f.result;
    if (finder !== f) return;
    finder = null; found = r; picked = verdict(r) === 'good' ? r.best[0] : null;
    if (picked) restart(); else paint();
  } catch (e) {
    if (finder === f) finder = null;
    if (!(e instanceof Cancelled)) { note = 'The test stopped unexpectedly. Try again, or use a smaller crowd.'; paint(); }
  }
}

const steps = (r: Result) => [r.fix.label, ...(needsGuiding(r) ? ['Put volunteers where people choose a way out, and send them both ways'] : [])];
/** Plans the fix on screen if there is one, otherwise the layout as it stands. */
async function openPlan() {
  const l = picked ? picked.fix.layout : layout, a: Applied | null = picked ? { steps: [...(applied?.steps ?? []), ...steps(picked)], before: applied?.before ?? layout } : applied;
  planning = true; paint();
  try {
    const m = await packed(l), box = $('sheet');
    const close = () => { box.hidden = true; box.replaceChildren(); document.body.classList.remove('planning'); document.getElementById('plan')?.focus(); };
    // An approved plan gets the volunteer sheet: owners, the change rules and a QR code that opens the plan.
    const page = approved && !picked
      ? volunteerSheet({ layout: l, version: version(approved), approvedAt: approved.at, link: location.href.split('#')[0] + '#z=' + await packPlan(l), crowd: crowdFor(approved), example: approved.ready && EXAMPLE }, m, close)
      : sheet(l, m, a, close);
    playing = false; box.replaceChildren(page); box.hidden = false; box.scrollTop = 0; document.body.classList.add('planning'); $('print').focus();
    box.onkeydown = e => { if (e.key === 'Escape') close(); };
  } catch { note = 'The plan could not be made. Try again.'; }
  planning = false; paint();
}

// ---------- editing
for (const [t, name] of TOOLS) { const b = btn(name, '', () => { tool = t; sel = null; mark(); paint(); }); b.dataset.t = t; $('tools').append(b); }
function mark() {
  for (const b of $('tools').children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.t === tool));
  canvas.style.cursor = mode === 'edit' && tool !== 'select' ? 'crosshair' : '';
}
function remove() { if (!sel) return; const s = sel; sel = null; change(l => { (s.kind === 'wall' ? l.walls : rects(l, s.kind)).splice(s.i, 1); }); }
function rects(l: Layout, kind: 'exit' | 'spawn' | 'stall'): Rect[] { return kind === 'exit' ? l.exits : kind === 'spawn' ? l.spawns : l.stalls ??= []; }
function goBack() { const s = undo.pop(); if (s) { sel = null; setLayout(JSON.parse(s)); } }
addEventListener('keydown', e => {
  if (mode !== 'edit' || approved || (e.target as HTMLElement).closest('input,select')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); goBack(); }
  else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); }
  else if (e.key === 'Escape') { sel = null; paint(); }
});
type Part = 'new' | 'move' | 'a' | 'b' | 'size';
let view: View = { x: 0, y: 0, s: 1 }, drag: { base: Layout; x: number; y: number; part: Part; moved: boolean } | null = null;
const at = (e: PointerEvent): [number, number] => { const b = canvas.getBoundingClientRect(); return [(e.clientX - b.left - view.x) / view.s, (e.clientY - b.top - view.y) / view.s]; };
const snap = (v: number) => Math.round(v * 2) / 2, inside = (v: number, hi: number) => Math.max(0, Math.min(hi, v));
function hitRect(kind: 'exit' | 'spawn' | 'stall', a: Rect[], x: number, y: number, r: number): { sel: Sel; part: Part } | null {
  for (let i = a.length - 1; i >= 0; i--) {
    const q = a[i];
    if (Math.hypot(x - q.x - q.w, y - q.y - q.h) < r) return { sel: { kind, i }, part: 'size' };
    if (x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h) return { sel: { kind, i }, part: 'move' };
  }
  return null;
}
function hit(x: number, y: number): { sel: Sel; part: Part } | null {
  const r = 12 / view.s;
  if (sel?.kind === 'wall') { const w = layout.walls[sel.i]; if (Math.hypot(x - w.x1, y - w.y1) < r) return { sel, part: 'a' }; if (Math.hypot(x - w.x2, y - w.y2) < r) return { sel, part: 'b' }; }
  let best = -1, d = r;
  layout.walls.forEach((w, i) => { const [a, b] = closestOnWall(w, x, y), q = Math.hypot(x - a, y - b); if (q < d || (q === d && w.kind)) { d = q; best = i; } });
  return best >= 0 ? { sel: { kind: 'wall', i: best }, part: 'move' } : hitRect('stall', layout.stalls ?? [], x, y, r) ?? hitRect('exit', layout.exits, x, y, r) ?? hitRect('spawn', layout.spawns, x, y, r);
}
// Change desk: while a new stall waits for its place, a click (or drag) on the crowd map places it. It never starts a test.
let placing = false;
const deskPlaceAt = (e: PointerEvent, final: boolean) => { const [x, y] = at(e); deskPlace(x, y, layout, final, paint); };
canvas.onpointerdown = e => {
  if (mode === 'run' && approved && !e.button && deskPlacing()) { placing = true; canvas.setPointerCapture(e.pointerId); deskPlaceAt(e, false); return; }
  if (mode !== 'edit' || e.button || approved) return;
  canvas.setPointerCapture(e.pointerId);
  const [rx, ry] = at(e), x = inside(snap(rx), layout.width), y = inside(snap(ry), layout.height), base = clone(layout);
  if (tool === 'select') { const h = hit(rx, ry); sel = h?.sel ?? null; if (h) drag = { base, x, y, part: h.part, moved: false }; paint(); return; }
  drag = { base, x, y, part: 'new', moved: false };
};
canvas.onpointermove = e => {
  if (placing) { deskPlaceAt(e, false); return; }
  if (!drag) return;
  const [rx, ry] = at(e), { base, part } = drag, x = inside(snap(rx), base.width), y = inside(snap(ry), base.height), l = clone(base);
  if (x === drag.x && y === drag.y && !drag.moved) return;
  drag.moved = true;
  const dx = x - drag.x, dy = y - drag.y;
  if (part === 'new') {
    if (tool === 'stall') {
      (l.stalls ??= []).push({ x: Math.min(x, drag.x), y: Math.min(y, drag.y), w: Math.abs(dx), h: Math.abs(dy), name: nextName(l.stalls, 'stall') }); sel = { kind: 'stall', i: l.stalls.length - 1 };
    } else if (tool === 'exit' || tool === 'crowd') {
      const r = { x: Math.min(x, drag.x), y: Math.min(y, drag.y), w: Math.max(1, Math.abs(dx)), h: Math.max(1, Math.abs(dy)) };
      if (tool === 'exit') { l.exits.push(r); sel = { kind: 'exit', i: l.exits.length - 1 }; }
      else { l.spawns.push({ ...r, count: Math.max(1, Math.round(r.w * r.h * 1.5)) }); sel = { kind: 'spawn', i: l.spawns.length - 1 }; }
    } else {
      const ends = { x1: drag.x, y1: drag.y, x2: x, y2: y };
      l.walls.push(tool === 'barricade' || tool === 'gate' ? { ...ends, kind: tool, name: nextName(l.walls, tool) } : ends);
      sel = { kind: 'wall', i: l.walls.length - 1 };
    }
  } else if (sel?.kind === 'wall') {
    const w = l.walls[sel.i];
    if (part === 'a') { w.x1 = x; w.y1 = y; } else if (part === 'b') { w.x2 = x; w.y2 = y; }
    else {
      const mx = Math.max(-Math.min(w.x1, w.x2), Math.min(l.width - Math.max(w.x1, w.x2), dx)), my = Math.max(-Math.min(w.y1, w.y2), Math.min(l.height - Math.max(w.y1, w.y2), dy));
      w.x1 += mx; w.x2 += mx; w.y1 += my; w.y2 += my;
    }
  } else if (sel) {
    const r = rects(l, sel.kind)[sel.i], least = sel.kind === 'stall' ? 0.5 : 1;
    if (part === 'size') { r.w = Math.max(least, x - r.x); r.h = Math.max(least, y - r.y); }
    else { r.x = Math.max(0, Math.min(l.width - r.w, r.x + dx)); r.y = Math.max(0, Math.min(l.height - r.h, r.y + dy)); }
  }
  layout = l; worlds[0].layout = l;
};
function endDrag() {
  if (!drag) return;
  const d = drag; drag = null;
  if (!d.moved) return;
  const w = sel?.kind === 'wall' ? layout.walls[sel.i] : null, s = d.part === 'new' && sel?.kind === 'stall' ? layout.stalls![sel.i] : null;
  if ((w && Math.hypot(w.x2 - w.x1, w.y2 - w.y1) < 0.5) || (s && Math.min(s.w, s.h) < 0.5)) { sel = null; layout = d.base; } else remember(JSON.stringify(d.base));
  setLayout(cleanLayout(layout)!);
}
canvas.onpointerup = e => { if (placing) { placing = false; deskPlaceAt(e, true); } else endDrag(); };
canvas.onpointercancel = () => { if (placing) { placing = false; paint(); } else endDrag(); };

// ---------- frame loop
let last = performance.now(), owed = 0, shown = 0;
function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (telling) { requestAnimationFrame(frame); return; }
  const w = canvas.clientWidth, h = canvas.clientHeight, q = Math.min(2, devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * q) || canvas.height !== Math.round(h * q)) { canvas.width = Math.round(w * q); canvas.height = Math.round(h * q); }
  if (mode === 'run' && playing) {
    owed += dt * Number($<HTMLSelectElement>('speed').value);
    const t0 = performance.now();
    // Both crowds always advance together, so the comparison stays fair on slow machines.
    while (owed >= 0.05 && performance.now() - t0 < 14) { for (const s of worlds) s.step(); owed -= 0.05; }
    if (owed > 0.1) owed = 0.1;
    if (worlds.every(s => s.done)) { playing = false; $('play').textContent = 'Replay'; }
  }
  g.setTransform(q, 0, 0, q, 0, 0);
  const H = h - (mode === 'run' ? 62 : 0);
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  if (worlds.length === 1) {
    const top = mode === 'edit' ? 62 : 0;
    g.save(); g.translate(0, top); view = draw(g, w, H - top, worlds[0], { edit: mode === 'edit', sel, image, owners: true }); g.restore();
    view = { ...view, y: view.y + top };
    const ghost = mode === 'run' && approved ? deskGhost() : null; // the new stall, outlined until it is accepted
    if (ghost) { g.fillStyle = 'rgba(255,183,27,.55)'; g.strokeStyle = '#1D2752'; g.lineWidth = 2; g.setLineDash([6, 4]); g.fillRect(view.x + ghost.x * view.s, view.y + ghost.y * view.s, ghost.w * view.s, ghost.h * view.s); g.strokeRect(view.x + ghost.x * view.s, view.y + ghost.y * view.s, ghost.w * view.s, ghost.h * view.s); g.setLineDash([]); }
    if (mode === 'run') canvas.style.cursor = approved && deskPlacing() ? 'crosshair' : '';
  } else {
    const side = fit(layout, w / 2, H).s > fit(layout, w, H / 2).s; // side by side or stacked, whichever is larger
    worlds.forEach((s, i) => {
      const pw = side ? w / 2 : w, ph = side ? H : H / 2;
      g.save(); g.translate(side ? i * pw : 0, side ? 0 : i * ph); g.beginPath(); g.rect(0, 0, pw, ph); g.clip();
      draw(g, pw, ph, s, { image, before: i ? layout : undefined, owners: !compareKey }); g.restore(); // two small maps: owners stay in the panel's "Talk to" line
    });
    g.fillStyle = '#1D2752'; if (side) g.fillRect(w / 2 - 1.5, 0, 3, H); else g.fillRect(0, H / 2 - 1.5, w, 3);
  }
  if (now - shown > 200) { shown = now; live(); }
  requestAnimationFrame(frame);
}
mark();
// #v= is a copied link, #z= the printed sheet's QR code (compressed). Both are read before anything is shown, and treated alike from here on:
// the layout opens as not approved, and a plan saved in this browser is set aside.
const link = /^#[vz]=/.test(location.hash) ? location.hash : '', shared = link.startsWith('#z=') ? await unpackPlan(link.slice(3)) : link ? decode(link.slice(3)) : null;
({ approved, aside } = startWith(shared, load()));
if (shared) { layout = shared; venue.value = 'own'; } else { layout = clone(VENUES[0].layout); venue.value = 'fest'; intro = !link; if (link) note = `That link is damaged, so here is ${approved ? 'your approved plan' : 'an example venue'}.`; }
if (approved) { layout = clone(current(approved)); venue.value = approved.ready ?? 'own'; intro = false; chapter = 'desk'; }
const planner = document.querySelector<HTMLElement>('main')!, head = document.querySelector<HTMLElement>('body > header')!;
const cover = (yes: boolean) => { telling = yes; planner.hidden = head.hidden = yes; };
const story1 = tellStory($('story'), to => { cover(false); if (to === 'example') openExample('ready-temple'); else if (to === 'own') { if (!approved || approved.ready) { if (approved) { resetDesk(); approved = null; store(null); } drawOwn(); } } restart(); headStart(); $('m-run').focus({ preventScroll: true }); });
$('to-story').onclick = () => { stopAhead(); finder?.cancel(); finder = null; cover(true); story1.open(); };
// A shared link or your own saved plan opens the planner at once. Everyone else starts with the story.
if (link || (approved && !approved.ready)) { if (approved) prepareDesk(approved); } else { cover(true); story1.open(); }
restart(); headStart(); requestAnimationFrame(frame);
