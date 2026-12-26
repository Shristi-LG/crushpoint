import '@fontsource/b612/latin-400.css';
import '@fontsource/b612/latin-700.css';
import './site.css';
import './pages.css';
import { Sim } from '../sim/sim.ts';
import { DensityMap, DENSE } from '../sim/risk.ts';
import { PARAMS } from '../sim/params.ts';
import { makeScene } from './scene.js';
import { VENUES } from './venues.js';
import { cleanLayout, MAX_PEOPLE, MAX_SIZE, resize } from '../sim/check.ts';
import { keepPlan, keptPlan, openPlan } from './floorplan.js';
import * as planner from './planner.ts';
const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, narrow = matchMedia('(max-width:860px)');
let venue = null, A = null, B = null, cut = 0, aim = 0, sweep = 0, playing = !still, flat = false, hero = false, tour = false, view = '', scene, last = 0, owed = 0, told = 0, tags = [], speed = 2;

// ---------- crowds: each layout is prepared once, kept, and rewound to its busy moment ----------
const kept = new Map(), arrays = s => Object.keys(s).filter(k => ArrayBuffer.isView(s[k]) || typeof s[k] === 'number');
/** Crowd positions at the busy moment are stored with each venue, so a step opens at once. The engine carries on from there. */
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
/** What the crowd feels: the layout without names and owners. */
const shape = lay => JSON.stringify(lay, (k, v) => k === 'name' || k === 'owner' ? undefined : k === 'stalls' && !v?.length ? undefined : v), SNAPS = new Map(VENUES.flatMap(v => v.steps.map(s => [shape(s.lay), s.snap])));
function crowd(lay, at, snap) {
  const id = at + shape(lay), old = kept.get(id); if (old) { old.lay = lay; return rewind(old); } if (kept.size > 14) for (const [k, w] of kept) if (w !== A && w !== B && w !== easy) { kept.delete(k); break; } const sim = new Sim(lay, PARAMS, 7001, { adapt: false }), map = new DensityMap(sim), level = new Uint8Array(sim.n);
  const w = { lay, sim, at, x: sim.x, y: sim.y, v: sim.v, alive: sim.alive, n: sim.n, d: map.d, level, packed: 0, peak: 0, spent: 0, mid: null, saved: null,
    mark() { map.update(); let n = 0, X = 0, Y = 0, top = 0; for (let i = 0; i < sim.n; i++) { const d = sim.alive[i] ? map.at(sim.x[i], sim.y[i]) : 0; if (d > top) top = d; level[i] = d >= DENSE ? 2 : d >= 2.5 ? 1 : 0; if (level[i] === 2) { n++; X += sim.x[i]; Y += sim.y[i]; } } w.packed = n; w.peak = top; w.mid = n > 15 ? [X / n, Y / n] : null; } };
  if (snap) { sim.time = snap.time; sim.exited = snap.exited; sim.alive.set(bytes(snap.alive)); for (const k of ['x', 'y', 'ex', 'ey', 'v']) sim[k].set(new Float32Array(bytes(snap[k]).buffer)); save(w); }
  kept.set(id, w); w.mark(); return w;
}
function save(w) { w.saved = Object.fromEntries(arrays(w.sim).map(k => [k, typeof w.sim[k] === 'number' ? w.sim[k] : w.sim[k].slice()])); }
function rewind(w) { if (w.saved) for (const k in w.saved) typeof w.saved[k] === 'number' ? w.sim[k] = w.saved[k] : w.sim[k].set(w.saved[k]); w.spent = 0; w.mark(); return w; }
function warm(w, until) { while (w.sim.time < w.at && performance.now() < until) w.sim.step(); if (w.sim.time >= w.at && !w.saved) save(w); return !!w.saved; }

// ---------- the divider ----------
const cardW = () => narrow.matches || tour ? 0 : 372, mid = () => { const w = $('stage').clientWidth; return (cardW() + (w - cardW()) * .46) / w; };
function setCut(v) { cut = Math.max(0, Math.min(1, v)); $('divider').setAttribute('aria-valuenow', Math.round(cut * 100)); }
const glide = v => { if (still) setCut(v); else { aim = v; sweep = 2; } };
function compare(l, r) { $('before').textContent = l; $('after').textContent = r; for (const i of ['before', 'after', 'divider']) $(i).hidden = !A; if (A) { setCut(still ? mid() : 1); sweep = still ? 0 : 1; aim = mid(); } else { setCut(0); sweep = 0; } }

function label(text, at, right = true, hot = false) { const t = document.createElement('span'); t.className = 'tag' + (hot ? ' hot' : ''); t.textContent = text; $('stage').append(t); tags.push({ t, at, right, hot }); }
function labels() {
  tags.forEach(q => q.t.remove()); tags = []; if (hero && (!tour || !A)) return; const only = part >= 0 && venue.steps[part].show; const l = B.lay; if (editing) { for (const q of l.spawns) label(`Crowd: ${q.count}`, () => [q.x + q.w / 2, q.y + q.h / 2, 0]); for (const q of l.exits) label('Way out', () => [q.x + q.w / 2, q.y + q.h / 2, 0]); return; }
  // Next to a comparison only what differs is named; otherwise everything a change could be about, if there is room.
  const all = [...l.walls.filter(w => w.kind === 'barricade' || w.kind === 'gate'), ...(l.stalls ?? [])], was = A ? new Set([...A.lay.walls, ...(A.lay.stalls ?? [])].map(q => JSON.stringify(q))) : null;
  if (was || !narrow.matches) for (const q of all) if (q.name && (only ? only.includes(q.name) : !was || !was.has(JSON.stringify(q)))) { const p = 'x1' in q ? [(q.x1 + q.x2) / 2, (q.y1 + q.y2) / 2, 1.2] : [q.x + q.w / 2, q.y + q.h / 2, 2.8], n = q.name.replace(/^the /, ''); label(n[0].toUpperCase() + n.slice(1), () => p); }
  label('Packed tight here', () => B.mid && [...B.mid, 1.7], true, true); if (A) label('Packed tight here', () => A.mid && [...A.mid, 1.7], false, true);
}
/** The planner in the side panel. It decides what the map shows; this file moves the crowd. */
let shown = '';
planner.setHost({
  show(now, other) {
    if (hero || !scene) return; const at = venue === OWN ? 0 : venue.at, get = l => { const w = crowd(l, at, at ? SNAPS.get(shape(l)) : null); if (!at && !w.saved) save(w); return w; }, next = other?.layout ?? now, pair = other && shape(now) !== shape(next), id = venue.id + shape(next) + (pair ? shape(now) + other.label : '');
    if (id === shown) { B.lay = next; if (A) A.lay = now; labels(); return; } shown = id; owed = 0; if (venue === OWN) scene.setPlace('own', next); B = get(next); A = pair ? get(now) : null; scene.focus(A && venue.focus ? venue.focus : null); compare(other?.from ?? '', other?.label ?? ''); labels(); count();
  },
  draw(l) { own = l; undo = []; venue = OWN; keep(); if (location.hash === '#own') edit(); else drawNext = true; },
  keep(l) { own = { stalls: [], ...structuredClone(l) }; keep(); },
  go(h) { if (location.hash.slice(1) === h) route(); else location.hash = h; },
  pause() { setPlaying(false); },
  crowd: () => ({ requested: people(B.lay), placed: B.n, stranded: B.sim.stranded }),
});
const setPlaying = on => { playing = on; $('pause').textContent = on ? 'Pause' : 'Play'; };
// ---------- the story of a venue: four saved steps that play by themselves, before you test anything ----------
const SAYS = { noProblem: ['No problem found', '<circle cx="12" cy="12" r="10"/><path d="M7 12l4 4 7-8"/>'], borderline: ['Borderline', '<circle cx="12" cy="12" r="10"/><path d="M12 6v7M12 16v2"/>'], clash: ['Clash', '<path d="M12 2 23 21H1zM12 9v6M12 17v2"/>'] }, LAP = 8, FOOT = $('foot').textContent;
let part = -1, lap = 0;
function endStory() { part = -1; $('stage').classList.remove('telling', 'clash', 'borderline'); $('tale').hidden = $('remark').hidden = $('self').hidden = true; $('foot').textContent = FOOT; }
function openStory(now) {
  planner.leave(); editing = false; shown = ''; ruler = null; $('stage').classList.remove('edit'); $('stage').classList.add('telling'); scene.setEdit(false); $('desk').replaceChildren(); $('own').hidden = $('desk').hidden = true; for (const i of ['steps', 'live', 'tale', 'next', 'self']) $(i).hidden = false; $('foot').textContent = 'Made-up venues and owners. The crowd moves live with CrushPoint’s own engine. Percentages come from its full 20-crowd test.';
  $('steps').innerHTML = venue.steps.map(s => `<button>${esc(s.name)}</button>`).join(''); [...$('steps').children].forEach((b, i) => { b.onclick = () => toPart(i); });
  $('next').textContent = 'Draw your own layout'; $('next').onclick = () => { drawNext = true; location.hash = 'own'; }; $('self').onclick = () => { location.hash = venue.id + '/test'; }; $('card').scrollTop = 0; scene.setPlace(venue.id, venue.steps[0].lay); toPart(0); scene.setFlat(flat, now || still);
}
function toPart(n) {
  part = n; lap = 0; const s = venue.steps[n], get = q => crowd(q.lay, venue.at, q.snap); owed = 0; A = n ? get(venue.steps[s.from ?? n - 1]) : null; B = get(s); scene.focus(n ? venue.focus : null);
  for (const k of ['clash', 'borderline']) $('stage').classList.toggle(k, s.verdict === k); $('say').innerHTML = (s.who ? `<b>${esc(s.who)}</b>` : '') + esc(s.say); $('big').className = s.head ? 'words' : ''; $('big').innerHTML = s.head ? esc(s.head) : `${Math.round(s.pct)}%<small>more crowding<br>than Plan 1</small>`;
  $('judged').hidden = !s.verdict; $('judged').innerHTML = s.verdict ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true">${SAYS[s.verdict][1]}</svg>${SAYS[s.verdict][0]}` : ''; $('remark').textContent = s.note ?? ''; $('remark').hidden = !s.note;
  [...$('steps').children].forEach((b, i) => { b.className = i < n ? 'done' : ''; i === n ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'); b.style.setProperty('--p', still && i === n ? 1 : 0); }); compare(s.l ?? '', s.r ?? ''); labels(); count();
}
/** Each step stays for a few seconds, then the next one opens. The last one stays. Pausing, or moving the divider, waits. */
function playStory(real) {
  if (part < 0 || !playing || still) return; lap = Math.min(1, lap + real / LAP); if (lap === 1 && part + 1 < venue.steps.length) return toPart(part + 1); $('steps').children[part]?.style.setProperty('--p', lap);
}
/** The planner's side of the panel, with the crowd walking in 3D. */
function plannerView(now) { endStory(); editing = false; shown = ''; $('stage').classList.remove('edit'); scene.setEdit(false); $('own').hidden = $('next').hidden = true; $('desk').hidden = $('steps').hidden = $('live').hidden = false; scene.setFlat(flat, now || still); }
let drawNext = false;
function open(id, now, test) {
  venue = [...VENUES, OWN].find(v => v.id === id) ?? VENUES[0];
  if (venue === OWN) { const a = drawNext ? null : planner.ownPlan(); drawNext = false; if (a) { plannerView(now); planner.openOwnPlan(a); } else edit(now); return; }
  if (!test) return openStory(now); scene.setPlace(venue.id, venue.steps[0].lay); plannerView(now); planner.openVenue(venue.id);
}
const people = l => l.spawns.reduce((s, q) => s + q.count, 0), tight = d => d > 5 ? 'over 5' : d.toFixed(1);
function count() {
  if (hero || editing) return; const w = [A, B].filter(Boolean), ready = w.every(q => q.saved); $('live').hidden = false;
  $('live').innerHTML = !ready ? 'Fast-forwarding to the busy moment' : `<span><b>${B.packed}</b> packed tight now${A ? `, <b>${A.packed}</b> on the left` : ''}</span>` + (part >= 0 ? '' : `<span><b>${B.n - B.sim.exited}</b> of ${B.n} still inside</span><span>Tightest spot: <b>${tight(B.peak)}</b> per m²</span>` + (venue === OWN ? `<span><b>${Math.round(B.spent)}</b> person-minutes packed tight so far</span>` : ''));
}

// ---------- your own layout ----------
const OWN = { id: 'own', name: 'Your own layout' };
/** One row for each thing you can draw: [tool, name, what it is, what to do]. */
const TOOLS = [['plan', 'Floor plan', 'PDF or image to trace', ''], ['wall', 'Wall', 'Fixed in place', 'Drag on the map. The length shows as you draw.'], ['barricade', 'Barrier', 'Can be moved later', 'Drag on the map. The length shows as you draw.'], ['gate', 'Gate', 'Shut or open', 'Drag across the gap it closes.'], ['stall', 'Stall', 'Solid box', 'Pick a size, then click the map.'], ['crowd', 'Crowd', 'Where people stand', 'Drag a box. It holds 2 people per m².'], ['exit', 'Way out', 'Where people leave', 'Drag a box outside the last gate.']];
const SIZES = [[1, 2], [2, 1], [2, 2], [3, 2]];
const W = (x1, y1, x2, y2, kind, name) => ({ x1, y1, x2, y2, ...(kind ? { kind, name } : {}) });
const START = { width: 40, height: 28, walls: [W(3, 3, 27, 3), W(3, 25, 27, 25), W(3, 3, 3, 25), W(27, 3, 27, 11), W(27, 15, 27, 25), W(24, 10, 24, 14, 'barricade', 'barrier 1')], exits: [{ x: 35, y: 4, w: 4, h: 20 }], spawns: [{ x: 5, y: 6, w: 13, h: 16, count: 350 }], stalls: [] };
let own = structuredClone(START), tool = 'wall', gateOpen = false, sel = null, stallSize = SIZES[0], pics = null, ruler = null, plan = null, scaling = false, busy = false, editing = false, undo = [], base = null, from = null;
try { const s = JSON.parse(localStorage.getItem('crushpoint-own') ?? localStorage.getItem('crushpoint-layout')); if (s?.walls && s.exits && s.spawns) own = { ...s, stalls: s.stalls ?? [] }; } catch { /* storage may be off */ }
const keep = () => { try { localStorage.setItem('crushpoint-own', JSON.stringify(own)); } catch { /* storage may be off */ } };
const nextName = (l, kind) => { for (let i = 1; ; i++) { const n = `${{ barricade: 'barrier', gate: 'gate', stall: 'stall' }[kind]} ${i}`; if (![...l.walls, ...l.stalls].some(q => q.name === n)) return n; } };
const sizeOf = () => `<label>Ground, metres <span class="wh"><input id="gw" type="number" min="10" max="${MAX_SIZE}" value="${own.width}" aria-label="Width of the ground, metres"><input id="gh" type="number" min="10" max="${MAX_SIZE}" value="${own.height}" aria-label="Depth of the ground, metres"></span></label>`;
function edit(now) {
  endStory(); planner.leave(); shown = ''; editing = true; sel = null; scene.focus(null); $('stage').classList.add('edit'); ground(); scene.setEdit(true); scene.setFlat(true, now || still); show();
  $('say').innerHTML = '<b>Draw your venue from above.</b>One grid square is 1 metre.'; for (const i of ['live', 'steps', 'desk']) $(i).hidden = true; $('own').hidden = $('next').hidden = false; $('next').textContent = 'Run the crowd in 3D'; $('next').onclick = run;
  ruler = null; pics ??= scene.previews(86, 56, '#dde4ea');
  $('own').innerHTML = `<ul id="tools" aria-label="Things to draw">${TOOLS.map(([t, n, what]) => `<li data-t="${t}"><button><span><b>${n}</b><small>${what}</small></span><em></em></button><div class="opt"></div></li>`).join('')}</ul><div class="row"><button id="select">Select</button><button id="erase">Erase</button><button id="undo">Undo</button></div><div id="picked" hidden></div><p id="bad" class="bad" role="status"></p><details id="more-own"><summary>Size, templates and files</summary><div>${sizeOf()}<label>Start from <select id="tmpl"><option value="">This drawing</option><option value="blank">Empty ground</option><option value="start">Simple yard</option>${VENUES.map(v => `<option value="${v.id}">${esc(v.name)}</option>`).join('')}</select></label><div class="row"><button id="save-own">Save file</button><button id="open-own">Open file</button></div></div></details>`;
  for (const li of $('tools').children) { li.firstChild.append(pics[li.dataset.t]); li.firstChild.onclick = () => choose(li.dataset.t); }
  $('select').onclick = () => choose('select'); $('erase').onclick = () => choose('erase'); $('undo').onclick = () => { if (!undo.length) return; own = undo.pop(); ruler = null; sel = null; pickedBox(); keep(); ground(); show(); }; choose(tool);
  $('tmpl').onchange = e => { const v = e.target.value; if (!v) return; push(); own = v === 'blank' ? { width: 40, height: 28, walls: [], exits: [], spawns: [], stalls: [] } : v === 'start' ? structuredClone(START) : { stalls: [], ...structuredClone(VENUES.find(q => q.id === v).steps[0].lay) }; keep(); edit(); };
  $('gw').onchange = $('gh').onchange = () => { const w = +$('gw').value || own.width, h = +$('gh').value || own.height; push(); own = { stalls: [], ...resize(own, w, h) }; keep(); ground(); show(); $('gw').value = own.width; $('gh').value = own.height; tell(own.width > w || own.height > h ? 'Things already drawn need more room than that. Move or erase them first.' : ''); };
  $('save-own').onclick = () => planner.saveLayout(own); $('open-own').onclick = () => planner.openFile(t => tell(t, true));
}
// ---------- selecting something already drawn ----------
const listOf = (l, k) => k === 'wall' ? l.walls : k === 'stall' ? l.stalls : k === 'exit' ? l.exits : l.spawns;
function hit(l, [x, y]) {
  const inside = q => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h; for (const [k, f] of [['stall', inside], ['wall', w => near(w, x, y) < .7], ['exit', inside], ['spawn', inside]]) { const i = listOf(l, k).findIndex(f); if (i >= 0) return { k, i }; } return null;
}
/** Name, owner, gate, people and Delete for the thing selected. */
function pickedBox() {
  const box = $('picked'); if (!box) return; const q = sel && listOf(own, sel.k)[sel.i]; box.hidden = !q; if (!q) { box.innerHTML = ''; return; } const named = sel.k === 'stall' || q.kind === 'barricade' || q.kind === 'gate', what = { stall: 'Stall', exit: 'Way out', spawn: 'Crowd', wall: q.kind === 'gate' ? 'Gate' : q.kind === 'barricade' ? 'Barrier' : 'Wall' }[sel.k];
  box.innerHTML = `<b>${what}</b><small>Drag it on the map to move it.</small>${named ? `<label>Name <input id="p-name" maxlength="40" value="${esc(q.name ?? '')}"></label><label>Owner <input id="p-owner" maxlength="40" placeholder="Name or role" value="${esc(q.owner ?? '')}"></label>` : ''}${q.kind === 'gate' ? `<div class="choice" role="group" aria-label="Gate is"><button id="p-shut" aria-pressed="${!q.open}">Shut</button><button id="p-open" aria-pressed="${!!q.open}">Open</button></div>` : ''}${sel.k === 'spawn' ? `<label>People <input id="p-count" type="number" min="1" max="${MAX_PEOPLE}" value="${q.count}"></label>` : ''}<button id="p-del">Delete</button>`;
  const put = fn => { push(); const l = structuredClone(own); fn(listOf(l, sel.k)[sel.i]); own = l; keep(); show(); pickedBox(); };
  if (named) { $('p-name').onchange = e => put(w => { w.name = e.target.value.trim() || w.name; }); $('p-owner').onchange = e => put(w => { const v = e.target.value.trim(); if (v) w.owner = v; else delete w.owner; }); }
  if (q.kind === 'gate') { $('p-shut').onclick = () => put(w => { delete w.open; }); $('p-open').onclick = () => put(w => { w.open = true; }); }
  if (sel.k === 'spawn') $('p-count').onchange = e => put(w => { w.count = Math.max(1, Math.min(MAX_PEOPLE - people(own) + q.count, Math.round(+e.target.value) || q.count)); });
  $('p-del').onclick = () => { push(); const l = structuredClone(own); listOf(l, sel.k).splice(sel.i, 1); own = l; sel = null; ruler = null; keep(); show(); pickedBox(); };
}
const outline = () => { const q = sel && listOf(own, sel.k)[sel.i]; ruler = q ? { lines: 'x1' in q ? [[q.x1, q.y1, q.x2, q.y2]] : edges(q), ...('x1' in q ? {} : { from: [q.x + q.w / 2, q.y + q.h / 2] }) } : null; };
/** Picks a tool and opens its options inside its own row. */
function choose(t) {
  tool = t; scaling = false; ruler = null; sel = null; pickedBox(); $('erase').setAttribute('aria-pressed', t === 'erase'); $('select').setAttribute('aria-pressed', t === 'select'); $('bad').textContent = t === 'erase' ? 'Click anything on the map to remove it.' : t === 'select' ? 'Click anything on the map to move it, name it or delete it.' : ''; $('bad').className = t === 'erase' || t === 'select' ? 'note' : 'bad';
  for (const li of $('tools').children) {
    const on = li.dataset.t === t, box = li.lastChild; li.classList.toggle('on', on); li.firstChild.setAttribute('aria-pressed', on); box.hidden = !on; box.innerHTML = ''; if (!on) continue; if (t === 'plan') { planOptions(box); continue; }
    const choice = (name, list) => `<div class="choice" role="group" aria-label="${name}">${list.map(([text, now]) => `<button aria-pressed="${now}">${text}</button>`).join('')}</div>`;
    box.innerHTML = `<p>${TOOLS.find(q => q[0] === t)[3]}</p>` + (t === 'gate' ? choice('New gates are', [['Shut', !gateOpen], ['Open', gateOpen]]) : t === 'stall' ? choice('Stall size in metres', SIZES.map(q => [`${q[0]} × ${q[1]} m`, q === stallSize])) : t === 'crowd' ? '<label>People in total <input id="ppl" type="number" min="10" max="2000" step="10"></label>' : '');
    box.querySelectorAll('.choice button').forEach((b, i, all) => { b.onclick = () => { if (t === 'gate') gateOpen = i === 1; else stallSize = SIZES[i]; all.forEach(q => q.setAttribute('aria-pressed', q === b)); }; });
    if (t === 'crowd') $('ppl').onchange = e => { const n = Math.max(10, Math.min(2000, Math.round(+e.target.value) || 10)), sum = people(own); e.target.value = n; if (!sum) return; push(); let left = n; own.spawns.forEach((s, i) => { s.count = i === own.spawns.length - 1 ? left : Math.round(s.count / sum * n); left -= s.count; }); keep(); show(); };
    if (!narrow.matches) li.scrollIntoView({ block: 'nearest' });
  }
  tally();
}
/** How many of each are on the plan. */
function tally() {
  if (!$('tools')) return; const n = { wall: own.walls.filter(w => !w.kind || w.kind === 'fixed').length, barricade: own.walls.filter(w => w.kind === 'barricade').length, gate: own.walls.filter(w => w.kind === 'gate').length, stall: own.stalls.length, crowd: own.spawns.length, exit: own.exits.length };
  for (const li of $('tools').children) { if (li.dataset.t === 'plan') { li.querySelector('small').textContent = plan ? plan.name : 'PDF or image to trace'; continue; } const k = n[li.dataset.t]; li.querySelector('em').innerHTML = k ? `${k}<span class="sr"> on the plan</span>` : ''; } if ($('ppl') && document.activeElement !== $('ppl')) $('ppl').value = people(own); $('undo').disabled = !undo.length;
}
// ---------- a floor plan to trace ----------
const planHeight = () => plan.width * plan.canvas.height / plan.canvas.width, widest = () => Math.min(MAX_SIZE, MAX_SIZE * plan.canvas.width / plan.canvas.height), tell = (text, bad) => { $('bad').className = bad ? 'bad' : 'note'; $('bad').textContent = text; };
/** The venue is at least as big as the plan and as everything already drawn. */
function ground() { if (plan) own = { stalls: [], ...resize(own, Math.ceil(plan.width), Math.ceil(planHeight())) }; scene.setPlan(plan?.canvas ?? null, plan?.width, plan && planHeight(), plan?.shade); scene.setPlace('own', own); }
/** Sets how wide the whole plan is in real life. Things already drawn stay where they are. */
function setWidth(w, scaled = true) { const most = widest(), least = Math.max(10, 10 * plan.canvas.width / plan.canvas.height); plan.width = Math.round(Math.max(Math.min(least, most), Math.min(most, w)) * 10) / 10; plan.scaled = scaled; keepPlan(plan); ground(); keep(); show(); return w > most + .05 ? `CrushPoint handles venues up to ${MAX_SIZE} m, so the plan stops there. Crop the file to one area.` : ''; }
async function addPlan(file) {
  if (!file || busy) return; busy = true; choose('plan'); tell('Opening the plan…'); try {
    const f = await openPlan(file), canvas = await f.page(1); if (!editing) return; push(); const fresh = [START, ...VENUES.map(v => v.steps[0].lay)].some(l => JSON.stringify({ stalls: [], ...l }) === JSON.stringify({ stalls: [], ...own })) || JSON.stringify(own) === JSON.stringify(START);
    if (fresh) own = { width: 10, height: 10, walls: [], exits: [], spawns: [], stalls: [] }; plan = { name: f.name, file: f, page: 1, canvas, width: 40, shade: .85, scaled: false }; setWidth(40, false); busy = false; choose('plan'); tell('');
  } catch (e) { tell(e.message, true); } finally { busy = false; }
}
function pickPlan() { const i = document.createElement('input'); i.type = 'file'; i.accept = 'application/pdf,image/*'; i.onchange = () => addPlan(i.files[0]); i.click(); }
function planOptions(box) {
  if (!plan) { box.innerHTML = '<p>Upload it, set its size, then draw over it. The file stays in your browser.</p><button id="up" class="main">Upload PDF or image</button>'; $('up').onclick = pickPlan; return; }
  box.innerHTML = `${plan.scaled ? '' : '<p class="todo"><b>Set the real size first.</b> 40 m is only a guess.</p>'}<label>Plan width, metres <input id="pw" type="number" min="10" max="${MAX_SIZE}" step="0.1" value="${plan.width}"></label><button id="known" aria-pressed="false">Or measure a known length</button><div id="knownBox" hidden></div>${plan.file?.pages > 1 ? `<label>Page <select id="pp">${Array.from({ length: plan.file.pages }, (_, i) => `<option${i + 1 === plan.page ? ' selected' : ''}>${i + 1}</option>`).join('')}</select></label>` : ''}<label>Plan visibility <input id="shade" type="range" min="20" max="100" value="${Math.round(plan.shade * 100)}"></label><div class="row"><button id="up">Replace</button><button id="unplan">Remove</button></div>`;
  $('up').onclick = pickPlan; $('unplan').onclick = () => { plan = null; keepPlan(null); ground(); show(); choose('plan'); };
  $('pw').onchange = e => { const v = +e.target.value; if (!(v > 0)) { e.target.value = plan.width; return; } const note = setWidth(v); choose('plan'); tell(note); };
  $('shade').oninput = e => { plan.shade = e.target.value / 100; scene.setPlan(plan.canvas, plan.width, planHeight(), plan.shade); }; $('shade').onchange = () => keepPlan(plan);
  if ($('pp')) $('pp').onchange = async e => { const n = +e.target.value, now = plan; tell('Opening the page…'); try { const canvas = await now.file.page(n); if (plan !== now) return; plan = { ...now, page: n, canvas }; setWidth(plan.width, false); choose('plan'); tell(''); } catch { tell('That page could not be opened.', true); } };
  $('known').onclick = () => { scaling = !scaling; ruler = null; $('known').setAttribute('aria-pressed', scaling); $('knownBox').hidden = !scaling; $('knownBox').innerHTML = '<p>Drag along something you know the length of, such as a wall with its size written on it.</p>'; };
}
/** After a line is dragged along a known length: ask how long it really is. */
function askLength() {
  const [a, b, c, d] = ruler.lines[0], drawn = Math.hypot(c - a, d - b); $('knownBox').innerHTML = '<label>That line is, metres <input id="realLen" type="number" min="0.1" step="0.1"></label><button id="useReal" class="main">Set the size</button>'; $('realLen').focus();
  const go = () => { const v = +$('realLen').value; if (!(v > 0)) { $('realLen').focus(); return; } const note = setWidth(plan.width * v / drawn); choose('plan'); tell(note); }; $('useReal').onclick = go; $('realLen').onkeydown = e => { if (e.key === 'Enter') go(); };
}
const metres = v => `${+v.toFixed(1)} m`, edges = q => [[q.x, q.y, q.x + q.w, q.y], [q.x, q.y, q.x, q.y + q.h]];
const drawing = () => own;
/** The dimension lines for what is being drawn, and the scale of the map. Redrawn every frame, so they follow the drag and the zoom. */
function measure() {
  const own = tour ? B.lay : drawing(), w = $('stage').clientWidth, h = $('stage').clientHeight, left = narrow.matches || tour ? 0 : 360, bottom = narrow.matches ? scene.el.clientHeight : h, mid = scene.at(own.width / 2, own.height / 2, 0), px = Math.abs(scene.at(own.width / 2 + 1, own.height / 2, 0)[0] - mid[0]), f = v => v.toFixed(1); let o = '';
  for (const [x1, y1, x2, y2] of ruler?.lines ?? []) {
    const p = scene.at(x1, y1, 0), q = scene.at(x2, y2, 0), n = Math.hypot(q[0] - p[0], q[1] - p[1]); if (n < 1) continue; const c = ruler.from ? scene.at(...ruler.from, 0) : mid, u = [(q[0] - p[0]) / n, (q[1] - p[1]) / n]; let v = [-u[1], u[0]]; if (((p[0] + q[0]) / 2 - c[0]) * v[0] + ((p[1] + q[1]) / 2 - c[1]) * v[1] < 0) v = v.map(k => -k);
    const L = Math.hypot(x2 - x1, y2 - y1), at = (d, off) => `${f(p[0] + u[0] * d + v[0] * off)} ${f(p[1] + u[1] * d + v[1] * off)}`; let path = `M${at(0, 6)}L${at(0, 32)}M${at(n, 6)}L${at(n, 32)}M${at(0, 26)}L${at(n, 26)}`; if (px > 7) for (let m = 1; m < L - .01; m++) path += `M${at(m / L * n, 26)}L${at(m / L * n, m % 5 ? 21 : 16)}`;
    const text = ruler.text ?? metres(L), W = text.length * 10 + 20, X = Math.max(left + W / 2 + 6, Math.min(w - W / 2 - 6, (p[0] + q[0]) / 2 + v[0] * (32 + W / 2 * Math.abs(v[0]) + 8))), Y = Math.max(20, Math.min(bottom - 20, (p[1] + q[1]) / 2 + v[1] * 50));
    o += `<path class="halo" d="${path}"/><path d="${path}"/><rect x="${f(X - W / 2)}" y="${f(Y - 15)}" width="${W}" height="30" rx="6"/><text x="${f(X)}" y="${f(Y + 6)}">${text}</text>`;
  }
  if (!tour) { const s = px * 5, x = w - 24, y = bottom - 24, bar = `M${f(x - s)} ${y - 8}V${y}H${x}V${y - 8}`; o += `<path class="halo" d="${bar}"/><path d="${bar}"/><text class="scale" x="${f(x - s / 2)}" y="${y - 8}">5 m</text>`; }
  if (measure.last !== o) $('ruler').innerHTML = measure.last = o;
}
const push = () => { undo.push(structuredClone(own)); if (undo.length > 40) undo.shift(); };
/** While drawing, the plan is shown without a moving crowd. */
function show(l = own) { A = null; compare('', ''); B = { lay: l, n: 0, x: [], y: [], v: [], alive: [], level: [], d: [], packed: 0, mid: null, saved: 1, mark() {}, sim: { step() {}, time: 0, exited: 0 } }; labels(); tally(); }
function run() {
  const l = structuredClone(own), w = l.exits.length && people(l) ? crowd(l, 0) : null, bad = !l.exits.length ? 'Draw a way out first.' : !people(l) ? 'Draw a crowd first.' : w.n < people(l) ? `Only ${w.n} of ${people(l)} people fit. Make the crowd area bigger.` : w.sim.stranded ? `${w.sim.stranded} people cannot reach a way out.` : '';
  if (bad) { $('bad').className = 'bad'; $('bad').textContent = bad; return; } keep(); if (!cleanLayout(l)) { $('bad').className = 'bad'; $('bad').textContent = 'This drawing could not be read. Undo the last step and try again.'; return; } plannerView(); setPlaying(true); planner.openDrawing(l); $('stage').scrollIntoView({ block: 'nearest' });
}
const half = v => Math.round(v * 2) / 2, clampTo = ([x, y]) => [Math.max(0, Math.min(own.width, half(x))), Math.max(0, Math.min(own.height, half(y)))], near = (w, x, y) => { const dx = w.x2 - w.x1, dy = w.y2 - w.y1, t = Math.max(0, Math.min(1, ((x - w.x1) * dx + (y - w.y1) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - w.x1 - t * dx, y - w.y1 - t * dy); };
function draw(e) {
  const p = scene.ground(e); if (!p || !from) return; if (tool === 'select') { const [dx, dy] = [half(p[0] - from[0]), half(p[1] - from[1])], l = structuredClone(base), q = listOf(l, sel.k)[sel.i], X = 'x1' in q ? [Math.min(q.x1, q.x2), Math.max(q.x1, q.x2)] : [q.x, q.x + q.w], Y = 'x1' in q ? [Math.min(q.y1, q.y2), Math.max(q.y1, q.y2)] : [q.y, q.y + q.h], a = Math.max(-X[0], Math.min(l.width - X[1], dx)), b = Math.max(-Y[0], Math.min(l.height - Y[1], dy)); if ('x1' in q) { q.x1 += a; q.x2 += a; q.y1 += b; q.y2 += b; } else { q.x += a; q.y += b; } own = l; outline(); return show(); } if (tool === 'plan') { ruler = { lines: [[...from, ...p]], text: 'How long?' }; return; } let [x, y] = clampTo(p), [a, b] = from, l = structuredClone(base);
  if (tool === 'crowd' || tool === 'exit') { const q = { x: Math.min(a, x), y: Math.min(b, y), w: Math.abs(x - a), h: Math.abs(y - b) }; if (q.w < 1 || q.h < 1) { own = base; ruler = null; return show(); } ruler = { lines: edges(q), from: [q.x + q.w / 2, q.y + q.h / 2] }; if (tool === 'exit') l.exits.push(q); else { const n = Math.min(2000 - people(l), Math.round(q.w * q.h / 5) * 10); if (n > 0) l.spawns.push({ ...q, count: n }); } }
  else { if (Math.abs(x - a) < Math.abs(y - b) * .18) x = a; if (Math.abs(y - b) < Math.abs(x - a) * .18) y = b; if (Math.hypot(x - a, y - b) < 1) { own = base; ruler = null; return show(); } ruler = { lines: [[a, b, x, y]] }; l.walls.push(tool === 'wall' ? W(a, b, x, y) : { ...W(a, b, x, y, tool, nextName(l, tool)), ...(tool === 'gate' && gateOpen ? { open: true } : {}) }); }
  own = l; show();
}
function bindDrawing() {
  const el = scene.el; el.addEventListener('pointerdown', e => {
    if (!editing || e.button) return; const p = scene.ground(e); if (!p || p[0] < -1 || p[1] < -1 || p[0] > own.width + 1 || p[1] > own.height + 1) return; if (tool === 'plan') { if (!scaling) return; base = own; from = p.slice(); el.setPointerCapture(e.pointerId); return; } if (tool === 'select') { sel = hit(own, p); outline(); pickedBox(); if (sel) { push(); base = own; from = p.slice(); el.setPointerCapture(e.pointerId); } return; } if (tool !== 'erase') $('bad').textContent = ''; ruler = null; push();
    if (tool === 'erase') { const h = hit(own, p); if (h) { const l = structuredClone(own); listOf(l, h.k).splice(h.i, 1); own = l; } else undo.pop(); end(); return show(); }
    if (tool === 'stall') { const l = structuredClone(own), [w, h] = stallSize, q = { x: Math.max(0, Math.min(l.width - w, half(p[0] - w / 2))), y: Math.max(0, Math.min(l.height - h, half(p[1] - h / 2))), w, h, name: nextName(l, 'stall') }; l.stalls.push(q); own = l; ruler = { lines: edges(q), from: [q.x + w / 2, q.y + h / 2] }; end(); return show(); }
    base = own; from = clampTo(p); el.setPointerCapture(e.pointerId);
  }); const end = () => { from = null; keep(); tally(); };
  el.addEventListener('pointermove', e => { if (from) draw(e); }); for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, () => { if (!from) return; if (tool === 'plan') { from = null; if (ruler && Math.hypot(ruler.lines[0][2] - ruler.lines[0][0], ruler.lines[0][3] - ruler.lines[0][1]) > .5) askLength(); else ruler = null; return; } if (tool === 'select' && JSON.stringify(own) === JSON.stringify(base)) undo.pop(); end(); });
  // While a change is being entered: click the map to place it, or click a barrier, gate or stall to choose it.
  let held = false, down = null; const at = e => { const p = scene.ground(e); return p && p[0] > -1 && p[1] > -1 && p[0] < B.lay.width + 1 && p[1] < B.lay.height + 1 ? p : null; };
  el.addEventListener('pointerdown', e => { if (editing || hero || e.button) return; down = [e.clientX, e.clientY]; const p = planner.placing() && at(e); if (!p) return; e.stopImmediatePropagation(); held = true; el.setPointerCapture(e.pointerId); planner.place(...p, false); }, true);
  el.addEventListener('pointermove', e => { if (!held) return; e.stopImmediatePropagation(); const p = at(e); if (p) planner.place(...p, false); }, true);
  el.addEventListener('pointerup', e => { if (held) { held = false; const p = at(e); if (p) planner.place(...p, true); return; } if (editing || hero || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return; const p = at(e), h = p && hit({ stalls: [], ...B.lay, exits: [], spawns: [] }, p), q = h && listOf(B.lay, h.k)[h.i]; if (q?.name) planner.choose(q.name); }, true); el.addEventListener('pointercancel', () => { held = false; }, true);
  const st = $('stage'), files = e => editing && [...e.dataTransfer?.types ?? []].includes('Files'); st.addEventListener('dragover', e => { if (files(e)) { e.preventDefault(); st.classList.add('drop'); } }); st.addEventListener('dragleave', e => { if (!st.contains(e.relatedTarget)) st.classList.remove('drop'); }); st.addEventListener('drop', e => { st.classList.remove('drop'); if (files(e)) { e.preventDefault(); addPlan(e.dataTransfer.files[0]); } });
}

// ---------- pages ----------
const TITLES = { home: 'CrushPoint', guide: 'How to use CrushPoint', evidence: 'Does CrushPoint work?' };
let seen = false; new IntersectionObserver(q => { seen = q.at(-1).isIntersecting; }).observe($('stage'));
/** The landing page tells the temple story with the same live scene: only people moving, no labels. It opens on the calm approved plan. Each moment: [name, step of the venue, how close]. */
const MOMENTS = [['Start', 0, .72], ['Plan 1', 0, .6], ['Stall', 1, .54], ['Barrier', 2, .54], ['Repair', 3, .54]]; let moment = -1, easy = null;
/** The front page opens on the approved plan 12 seconds after its busy moment, when people simply walk through. */
function calm() {
  if (!easy) { const lay = structuredClone(venue.steps[0].lay), w = crowd(lay, venue.at + 12, venue.steps[0].snap); for (let i = 0; i < 240; i++) w.sim.step(); save(w); easy = w; } return rewind(easy);
}
function openHero() {
  leaveTour(); endStory(); hero = true; editing = false; venue = VENUES.find(v => v.id === 'temple'); $('stage').className = 'hero'; $('heroSlot').prepend($('stage')); scene.setHero(true); scene.setEdit(false); scene.setPlace('temple', venue.steps[0].lay); scene.setFlat(false, true); moment = -1; toMoment(0);
}
function toMoment(n) {
  if (!hero || tour || n === moment) return; moment = n; const [, b, z] = MOMENTS[n], s = venue.steps[b]; A = null; B = n ? crowd(s.lay, venue.at, s.snap) : calm(); owed = 0; $('stage').parentElement.classList.toggle('told', n > 0); scene.focus([22.8, 14.4, narrow.matches ? z * .8 : z]); compare('', ''); labels(); count();
  document.querySelectorAll('.hold').forEach((q, i) => q.classList.toggle('on', i === n));
  [...$('reel').children].forEach((q, i) => i === n ? q.setAttribute('aria-current', 'step') : q.removeAttribute('aria-current'));
}
function bindMoments() {
  const m = [...document.querySelectorAll('.moment')], to = i => scrollTo({ top: i ? m[i].getBoundingClientRect().top + scrollY + innerHeight * .2 : 0, behavior: still ? 'auto' : 'smooth' }); document.querySelector('.film').classList.add('live'); m.forEach(q => $('reel').before(q.firstElementChild)); $('reel').innerHTML = MOMENTS.map(q => `<button aria-label="${q[0]}"></button>`).join(''); [...$('reel').children].forEach((b, i) => { b.onclick = () => to(i); }); $('play').onclick = () => to(1);
  const eye = new IntersectionObserver(q => q.forEach(e => { if (e.isIntersecting) toMoment(m.indexOf(e.target)); }), { rootMargin: '-55% 0px -44% 0px' }); m.forEach(q => eye.observe(q));
}
/** The guide acts out its six steps with the same live scene. Each one: what is on the map, how close, and what is pointed at. */
const OWNERS = [['Queue marshal', 17, 13.5], ['Traffic police', 24, 16], ['Gate team lead', 30, 18]]; let stop = -1;
function openTour() {
  endStory(); hero = tour = true; editing = false; venue = VENUES.find(v => v.id === 'temple'); $('stage').className = 'hero tour'; $('tourSlot').prepend($('stage')); scene.setPlace('temple', venue.steps[0].lay); stop = -1; toStop(0, true);
}
function leaveTour() { if (!tour) return; tour = false; ruler = null; stop = -1; scene.setEdit(false); $('print').classList.remove('show'); }
function toStop(n, now) {
  if (!tour || n === stop) return; stop = n; const step = i => crowd(venue.steps[i].lay, venue.at, venue.steps[i].snap), plan1 = venue.steps[0].lay, close = narrow.matches ? .72 : .62; owed = 0; ruler = null; A = null;
  scene.setEdit(n === 1); scene.setHero(n !== 1); scene.setFlat(n === 1, now || still);
  if (n === 1) { show(plan1); ruler = { lines: [[20, 12, 42, 12]], from: [31, 15] }; } else { B = n === 0 || n === 2 ? calm() : step(n < 4 ? 0 : n === 4 ? 2 : 3); if (n === 4) A = step(0); if (n === 5) A = step(2); compare(n === 4 ? 'Plan 1' : 'Both changes', n === 4 ? 'Both changes' : 'Repaired'); labels(); }
  if (n === 1) for (const q of tags.splice(0)) q.t.remove(); if (n === 1) { label('450 people', () => [9.5, 15, 0]); label('Way out', () => [44.5, 15, 0]); label('Way out', () => [30, 28.5, 0]); } if (n === 2) for (const [t, x, y] of OWNERS) label(t, () => [x, y, 1.3]);
  if (n === 3) ruler = { lines: [[36, 12, 36, 18], [28, 18, 32, 18]], from: [31, 14] };
  scene.focus(n === 1 ? null : n === 2 && narrow.matches ? [23, 15, .5] : [n ? 26 : 22, n ? 15 : 14.4, n ? close : close + .14]); $('print').classList.toggle('show', n === 6); $('stage').classList.toggle('busy', n > 2 && n < 6);
  document.querySelectorAll('.stepbox').forEach((b, i) => b.classList.toggle('on', i === n)); [...$('rail').children].forEach((b, i) => i === n - 1 ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'));
}
function bindTour() {
  const boxes = [...document.querySelectorAll('.stepbox')], small = narrow.matches; $('rail').innerHTML = ['Draw', 'Owners', 'Approve', 'Test', 'Repair', 'Print'].map(t => `<button>${t}</button>`).join(''); [...$('rail').children].forEach((b, i) => { b.onclick = () => boxes[i + 1].scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: narrow.matches ? 'start' : 'center' }); });
  const eye = new IntersectionObserver(q => q.forEach(e => { if (e.isIntersecting) toStop(boxes.indexOf(e.target)); }), { rootMargin: small ? '-70% 0px -29% 0px' : '-54% 0px -45% 0px' }); boxes.forEach(b => eye.observe(b));
}
function route() {
  const [h, test] = location.hash.slice(1).split('/'), isVenue = [...VENUES, OWN].some(v => v.id === h), next = isVenue ? 'venue' : TITLES[h] ? h : 'home';
  for (const q of ['home', 'guide', 'evidence', 'venue']) $('view-' + q).hidden = q !== next; for (const a of document.querySelectorAll('#menu > [data-v]')) a.dataset.v === next ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  document.body.classList.toggle('venue', isVenue); view = next; document.querySelector('footer').hidden = next === 'venue'; scrollTo(0, 0); document.title = isVenue ? `${[...VENUES, OWN].find(v => v.id === h).name} | CrushPoint` : TITLES[next];
  if (isVenue) { const was = hero; leaveTour(); hero = false; $('stage').classList.remove('hero', 'tour', 'busy'); $('venueSlot').append($('stage')); scene.setHero(false); open(h, true, test === 'test'); if (was) scene.size(); } else { planner.leave(); if (next === 'home') openHero(); else if (next === 'guide') openTour(); }
}

// ---------- every frame ----------
function frame(now) {
  requestAnimationFrame(frame); if (!seen || !B) { last = now; return; } const ms = now - last, real = Math.min(.25, ms / 1000 || 0), dt = Math.min(.05, real); last = now; if (ms < 400) scene.pace(ms);
  const pair = [A, B].filter(Boolean), cold = pair.find(w => !w.saved); let moved = 0;
  if (cold) { if (warm(cold, performance.now() + 22)) rewind(cold); else cold.mark(); moved = dt; }
  else { if (playing) { const rate = hero || part >= 0 ? 2 : speed, t0 = performance.now(); let ran = 0; owed = Math.min(.6, owed + dt * rate); while (owed > .05 && performance.now() - t0 < 16) { for (const w of pair) w.sim.step(); owed -= .05; ran += .05; } for (const w of pair) { w.mark(); if (w.sim.exited < w.n) w.spent += w.packed * ran / 60; } moved = dt * rate; if (!editing && pair.every(w => w.sim.time > w.at + 40 || w.sim.exited >= w.n - w.sim.stranded) && venue !== OWN) pair.forEach(rewind); } }
  if (!cold) playStory(real);
  if (cold) { /* the divider waits for both crowds */ } else if (sweep === 1) { setCut(cut - real * .62); if (cut <= .02) sweep = 2; } else if (sweep) { setCut(cut + (aim - cut) * Math.min(1, real * 5)); if (Math.abs(aim - cut) < .003) sweep = 0; }
  scene.draw(A ?? B, B, A ? cut : 0, moved, real);
  const w = $('stage').clientWidth, x = cut * w, m = mid() * w; $('divider').style.left = x + 'px'; $('before').style.left = Math.max(8, m - $('before').offsetWidth - 14) + 'px'; $('after').style.left = m + 14 + 'px';
  for (const q of tags) { const p = q.at(); let ok = !!p; if (ok) { const [X, Y] = scene.at(...p), k = q.t.offsetWidth / 2; ok = (!A || (q.right ? X - k > x + 3 : X + k < x - 3)) && X - k > 4 && X + k < w - 4; q.t.style.transform = `translate(${Math.round(X - k)}px,${Math.round(Y - q.t.offsetHeight - (q.hot ? 92 : 26))}px)`; } q.t.style.visibility = ok ? '' : 'hidden'; }
  if (editing || tour && ruler) measure(); else ghost();
  if (now - told > 400) { told = now; count(); }
}
/** The place chosen for a new stall or an event, drawn on the ground until it is accepted, and the item chosen in the form. */
function ghost() {
  const g = hero ? null : planner.ghost(), l = B.lay, name = !A && !hero && planner.chosen(), it = name && [...l.walls, ...(l.stalls ?? [])].find(q => q.name === name), pt = (x, y, z = .05) => scene.at(x, y, z).map(v => v.toFixed(1)).join(' '), box = (q, z) => `M${pt(q.x, q.y, z)}L${pt(q.x + q.w, q.y, z)}L${pt(q.x + q.w, q.y + q.h, z)}L${pt(q.x, q.y + q.h, z)}Z`;
  let o = ''; if (g && !A) o += `<path class="spot" d="${box(g)}"/>`; if (it) o += `<path class="chosen" d="${'x1' in it ? `M${pt(it.x1, it.y1, .6)}L${pt(it.x2, it.y2, .6)}` : box(it, 1)}"/>`; if (measure.last !== o) $('ruler').innerHTML = measure.last = o;
}
/** Old links and printed codes, and links copied here: the plan opens in 3D as a drawing nobody has approved yet. */
async function openLink() {
  const h = location.hash; if (!/^#[vz]=/.test(h)) return false; const l = await planner.fromLink(h); history.replaceState(null, '', location.pathname + location.search + (l ? '#own' : '#home')); if (!l) { route(); alert('That link is damaged, so the plan could not be opened.'); return true; }
  drawNext = true; route(); own = { stalls: [], ...l }; venue = OWN; plannerView(true); planner.openDrawing(l, true); scene.size(); return true;
}
function start() {
  try { scene = makeScene($('stage'), () => tour ? { l: 0, r: 0, t: 30, b: 20 } : hero ? narrow.matches ? { l: 0, r: 0, t: 90, b: $('stage').clientHeight * .42 } : { l: $('stage').clientWidth * .38, r: 0, t: 68, b: 40 } : narrow.matches ? { l: 0, r: 0, t: 50, b: 34 } : editing ? { l: 360, r: 0, t: 24, b: 24 } : { l: 360, r: 0, t: 56, b: 24 }); } catch (e) { $('say').textContent = 'The 3D view needs WebGL, which this browser has turned off.'; $('next').hidden = true; console.warn(e); const show = () => { const h = location.hash.slice(1).split('/')[0], n = TITLES[h] ? h : h ? 'venue' : 'home'; for (const q of ['home', 'guide', 'evidence', 'venue']) $('view-' + q).hidden = q !== n; scrollTo(0, 0); }; show(); addEventListener('hashchange', show); return; }
  $('pause').onclick = () => setPlaying(!playing); $('again').onclick = () => { for (const w of [A, B]) if (w) rewind(w); setPlaying(true); }; $('speed').onchange = e => { speed = +e.target.value; }; if (still) $('pause').textContent = 'Play';
  $('flat').onclick = () => { flat = !flat; $('flat').setAttribute('aria-pressed', flat); $('flat').textContent = flat ? '3D view' : 'Plan view'; if (!editing) scene.setFlat(flat, still); };
  $('before').onclick = () => glide(1); $('after').onclick = () => glide(0); const c = $('divider'); let held = false; c.onpointerdown = e => { c.setPointerCapture(e.pointerId); sweep = 0; held = true; }; c.onpointermove = e => { if (held) { lap = 0; setCut((e.clientX - $('stage').getBoundingClientRect().left) / $('stage').clientWidth); } }; c.onpointerup = c.onpointercancel = () => { held = false; }; c.onkeydown = e => { const d = { ArrowLeft: -.03, ArrowRight: .03 }[e.key]; if (d) { sweep = lap = 0; setCut(cut + d); e.preventDefault(); } };
  bindDrawing(); keptPlan().then(p => { if (!p || plan) return; plan = p; if (editing) edit(true); }); bindMoments(); bindTour(); void openLink().then(done => { if (!done) route(); }); addEventListener('hashchange', async () => { if (!await openLink()) route(); }); new ResizeObserver(() => { scene.size(); if (A && !sweep) setCut(mid()); }).observe($('stage')); requestAnimationFrame(frame);
}
start();
