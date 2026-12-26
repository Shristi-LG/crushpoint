import '@fontsource/b612/latin-400.css';
import '@fontsource/b612/latin-700.css';
import './site.css';
import './pages.css';
import { Sim } from '../sim/sim.ts';
import { DensityMap, DENSE } from '../sim/risk.ts';
import { PARAMS } from '../sim/params.ts';
import { makeScene } from './scene.js';
import { VENUES } from './venues.js';
const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, narrow = matchMedia('(max-width:860px)'), APP = 'app.html';
const ICON = { noProblem: '<circle cx="12" cy="12" r="10"/><path d="M7 12l4 4 7-8"/>', borderline: '<circle cx="12" cy="12" r="10"/><path d="M12 6v7M12 16v2"/>', clash: '<path d="M12 2 23 21H1zM12 9v6M12 17v2"/>' }, WORDS = { noProblem: 'No problem found', borderline: 'Borderline', clash: 'Clash' };
let venue = null, step = 0, A = null, B = null, cut = 0, aim = 0, sweep = 0, playing = !still, flat = false, hero = false, view = '', scene, last = 0, owed = 0, told = 0, tags = [];

// ---------- crowds: each layout is prepared once, kept, and rewound to its busy moment ----------
const kept = new Map(), arrays = s => Object.keys(s).filter(k => ArrayBuffer.isView(s[k]) || typeof s[k] === 'number');
/** Crowd positions at the busy moment are stored with each venue, so a step opens at once. The engine carries on from there. */
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
function crowd(lay, at, snap) {
  if (kept.has(lay)) return rewind(kept.get(lay)); const sim = new Sim(lay, PARAMS, 7001, { adapt: false }), map = new DensityMap(sim), level = new Uint8Array(sim.n);
  const w = { lay, sim, at, x: sim.x, y: sim.y, v: sim.v, alive: sim.alive, n: sim.n, d: map.d, level, packed: 0, mid: null, saved: null,
    mark() { map.update(); let n = 0, X = 0, Y = 0; for (let i = 0; i < sim.n; i++) { const d = sim.alive[i] ? map.at(sim.x[i], sim.y[i]) : 0; level[i] = d >= DENSE ? 2 : d >= 2.5 ? 1 : 0; if (level[i] === 2) { n++; X += sim.x[i]; Y += sim.y[i]; } } w.packed = n; w.mid = n > 15 ? [X / n, Y / n] : null; } };
  if (snap) { sim.time = snap.time; sim.exited = snap.exited; sim.alive.set(bytes(snap.alive)); for (const k of ['x', 'y', 'ex', 'ey', 'v']) sim[k].set(new Float32Array(bytes(snap[k]).buffer)); save(w); }
  kept.set(lay, w); w.mark(); return w;
}
function save(w) { w.saved = Object.fromEntries(arrays(w.sim).map(k => [k, typeof w.sim[k] === 'number' ? w.sim[k] : w.sim[k].slice()])); }
function rewind(w) { if (w.saved) for (const k in w.saved) typeof w.saved[k] === 'number' ? w.sim[k] = w.saved[k] : w.sim[k].set(w.saved[k]); w.mark(); return w; }
function warm(w, until) { while (w.sim.time < w.at && performance.now() < until) w.sim.step(); if (w.sim.time >= w.at && !w.saved) save(w); return !!w.saved; }

// ---------- the divider ----------
const cardW = () => narrow.matches ? 0 : hero ? $('stage').clientWidth * .4 : 336, mid = () => { const w = $('stage').clientWidth; return (cardW() + (w - cardW()) * .46) / w; };
function setCut(v) { cut = Math.max(0, Math.min(1, v)); $('divider').setAttribute('aria-valuenow', Math.round(cut * 100)); }
const glide = v => { if (still) setCut(v); else { aim = v; sweep = 2; } };
function compare(l, r) { $('before').textContent = l; $('after').textContent = r; for (const i of ['before', 'after', 'divider']) $(i).hidden = !A; if (A) { setCut(still ? mid() : 1); sweep = still ? 0 : 1; aim = mid(); } else { setCut(0); sweep = 0; } }

function label(text, at, right = true, hot = false) { const t = document.createElement('span'); t.className = 'tag' + (hot ? ' hot' : ''); t.textContent = text; $('stage').append(t); tags.push({ t, at, right, hot }); }
function labels() {
  tags.forEach(q => q.t.remove()); tags = []; const l = B.lay; if (editing) { for (const q of l.spawns) label(`Crowd: ${q.count}`, () => [q.x + q.w / 2, q.y + q.h / 2, 0]); for (const q of l.exits) label('Way out', () => [q.x + q.w / 2, q.y + q.h / 2, 0]); return; } const s = venue.steps?.[step];
  for (const n of s?.show ?? []) { const w = l.walls.find(q => q.name === n), q = l.stalls?.find(q => q.name === n), p = w ? [(w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2, 1.2] : q && [q.x + q.w / 2, q.y + q.h / 2, 2.8]; if (p) label(n[0].toUpperCase() + n.slice(1), () => p); }
  label('Packed tight here', () => B.mid && [...B.mid, 1.7], true, true); if (A) label('Packed tight here', () => A.mid && [...A.mid, 1.7], false, true);
}
const pct = v => v < 2 ? 'Little change' : Math.round(v) + '%';
function open(id, n = 0, now) {
  venue = [...VENUES, OWN].find(v => v.id === id) ?? VENUES[0]; [...$('venues').children].forEach(b => b.dataset.id === venue.id ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  $('own').hidden = $('steps').hidden = true; if (venue === OWN) return openOwn(now);
  $('stage').classList.remove('edit'); editing = false; scene.setEdit(false); $('steps').hidden = false; $('steps').innerHTML = venue.steps.map((s, i) => `<button>${esc(s.name)}</button>`).join(''); [...$('steps').children].forEach((b, i) => { b.onclick = () => go(i); });
  scene.setPlace(venue.id, venue.steps[0].lay); go(Math.min(n, venue.steps.length - 1)); scene.setFlat(flat, now || still);
}
function go(n) {
  step = n; const s = venue.steps[n], p = n ? venue.steps[s.from ?? n - 1] : null; A = p ? crowd(p.lay, venue.at, p.snap) : null; B = crowd(s.lay, venue.at, s.snap); owed = 0; scene.focus(n ? venue.focus : null);
  $('card').className = s.verdict ?? ''; $('say').innerHTML = (s.who ? `<b>${esc(s.who)}</b>` : '') + esc(s.say);
  const words = s.head; $('big').className = words ? 'words' : ''; $('big').innerHTML = words ? esc(words) : `${pct(s.pct)}<small>more crowding<br>than Plan 1</small>`;
  $('verdict').hidden = !s.verdict; $('verdict').innerHTML = s.verdict ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true">${ICON[s.verdict]}</svg>${WORDS[s.verdict]}` : '';
  $('note').textContent = s.note ?? ''; $('note').hidden = !s.note; const more = n + 1 < venue.steps.length; $('next').hidden = false; $('next').textContent = more ? s.next : 'Draw your own layout'; $('next').onclick = () => { if (more) go(n + 1); else location.hash = 'own'; };
  [...$('steps').children].forEach((b, i) => { b.className = i < n ? 'done' : ''; i === n ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'); });
  compare(s.l ?? '', s.r ?? ''); labels(); count();
}
function count() {
  if (hero) { $('heroLive').innerHTML = `<b${B.packed > 100 ? ' class="hot"' : ''}>${B.packed}</b> people packed tight right now`; return; }
  if (editing) return; const w = [A, B].filter(Boolean), ready = w.every(q => q.saved); $('live').hidden = false;
  $('live').innerHTML = !ready && venue !== OWN ? 'Fast-forwarding to the busy moment' : `<b>${B.packed}</b> packed tight now` + (A ? `, <b>${A.packed}</b> on the left` : '') + (venue === OWN ? `. <b>${B.sim.exited}</b> of ${B.n} are out after ${Math.round(B.sim.time)} s` : '');
}

// ---------- your own layout ----------
const OWN = { id: 'own', name: 'Your own layout' }, TOOLS = [['wall', 'Wall'], ['barricade', 'Barrier'], ['gate', 'Gate'], ['stall', 'Stall'], ['crowd', 'Crowd'], ['exit', 'Way out'], ['erase', 'Erase'], ['undo', 'Undo']];
const HELP = { wall: 'Drag to draw a wall.', barricade: 'Drag to draw a crowd barrier.', gate: 'Drag to draw a shut gate.', stall: 'Click to place a 1 × 2 m stall.', crowd: 'Drag a box where people stand. It holds 2 people per m².', exit: 'Drag a box where people leave.', erase: 'Click anything to remove it.' };
const W = (x1, y1, x2, y2, kind, name) => ({ x1, y1, x2, y2, ...(kind ? { kind, name } : {}) });
const START = { width: 40, height: 28, walls: [W(3, 3, 27, 3), W(3, 25, 27, 25), W(3, 3, 3, 25), W(27, 3, 27, 11), W(27, 15, 27, 25), W(24, 10, 24, 14, 'barricade', 'barrier 1')], exits: [{ x: 35, y: 4, w: 4, h: 20 }], spawns: [{ x: 5, y: 6, w: 13, h: 16, count: 350 }], stalls: [] };
let own = structuredClone(START), plan1 = null, tool = 'wall', editing = false, undo = [], base = null, from = null;
try { const s = JSON.parse(localStorage.getItem('crushpoint-own')); if (s?.walls && s.exits && s.spawns) own = { ...s, stalls: s.stalls ?? [] }; } catch { /* storage may be off */ }
const keep = () => { try { localStorage.setItem('crushpoint-own', JSON.stringify(own)); } catch { /* storage may be off */ } }, people = l => l.spawns.reduce((s, q) => s + q.count, 0);
const nextName = (l, kind) => { for (let i = 1; ; i++) { const n = `${{ barricade: 'barrier', gate: 'gate', stall: 'stall' }[kind]} ${i}`; if (![...l.walls, ...l.stalls].some(q => q.name === n)) return n; } };
function openOwn(now) { edit(now); }
function edit(now) {
  editing = true; scene.focus(null); $('stage').classList.add('edit'); scene.setPlace('own', own); scene.setEdit(true); scene.setFlat(true, now || still); show(); $('card').className = '';
  $('say').innerHTML = plan1 ? '<b>Plan 1 is kept.</b>Change something, then run the crowd to compare.' : '<b>Draw your venue from above.</b>One grid square is 1 metre.'; for (const i of ['big', 'verdict', 'live', 'note']) $(i).hidden = true; $('own').hidden = false; $('next').hidden = false; $('next').textContent = 'Run the crowd in 3D'; $('next').onclick = run;
  $('own').innerHTML = `<div id="tools" role="group" aria-label="Drawing tools">${TOOLS.map(([t, n]) => `<button data-t="${t}"${t === 'undo' ? '' : ` aria-pressed="${t === tool}"`}>${n}</button>`).join('')}</div><p id="help" class="note">${HELP[tool]}</p><label>People <input id="ppl" type="number" min="10" max="2000" step="10" value="${people(own)}"></label><label>Start from <select id="tmpl"><option value="">This drawing</option><option value="blank">Empty ground</option><option value="start">Simple yard</option>${VENUES.map(v => `<option value="${v.id}">${esc(v.name)}</option>`).join('')}</select></label><p id="bad" class="bad" role="status"></p>`;
  for (const b of $('tools').children) b.onclick = () => { if (b.dataset.t === 'undo') { if (undo.length) { own = undo.pop(); keep(); show(); $('ppl').value = people(own); } return; } tool = b.dataset.t; for (const q of $('tools').children) if (q.dataset.t !== 'undo') q.setAttribute('aria-pressed', q === b); $('help').textContent = HELP[tool]; };
  $('ppl').onchange = e => { const n = Math.max(10, Math.min(2000, Math.round(+e.target.value) || 10)), t = people(own); e.target.value = n; if (!t) return; push(); let left = n; own.spawns.forEach((s, i) => { s.count = i === own.spawns.length - 1 ? left : Math.round(s.count / t * n); left -= s.count; }); keep(); show(); };
  $('tmpl').onchange = e => { const v = e.target.value; if (!v) return; push(); plan1 = null; own = v === 'blank' ? { width: 40, height: 28, walls: [], exits: [], spawns: [], stalls: [] } : v === 'start' ? structuredClone(START) : { stalls: [], ...structuredClone(VENUES.find(q => q.id === v).steps[0].lay) }; keep(); edit(); };
}
const push = () => { undo.push(structuredClone(own)); if (undo.length > 40) undo.shift(); };
/** While drawing, the plan is shown without a moving crowd. */
function show(l = own) { A = null; compare('', ''); B = { lay: l, n: 0, x: [], y: [], v: [], alive: [], level: [], d: [], packed: 0, mid: null, saved: 1, mark() {}, sim: { step() {}, time: 0, exited: 0 } }; labels(); }
function run() {
  const l = structuredClone(own), w = l.exits.length && people(l) ? crowd(l, 0) : null, bad = !l.exits.length ? 'Draw a way out first.' : !people(l) ? 'Draw a crowd first.' : w.n < people(l) ? `Only ${w.n} of ${people(l)} people fit. Make the crowd area bigger.` : w.sim.stranded ? `${w.sim.stranded} people cannot reach a way out.` : '';
  if (bad) { $('bad').textContent = bad; return; } keep(); save(w); editing = false; $('stage').classList.remove('edit'); scene.setEdit(false); scene.focus(null); scene.setFlat(flat, still); B = w; A = plan1 ? crowd(plan1, 0) : null; if (A && !A.saved) save(A); playing = true; $('pause').textContent = 'Pause';
  compare('Plan 1', 'Your change'); labels(); $('note').hidden = false; $('say').innerHTML = A ? '<b>Your change against Plan 1.</b>The same people start in the same places.' : '<b>Your crowd is on the move.</b>Watch where it packs tight.'; $('note').textContent = 'This is one crowd. For a verdict, open the layout in CrushPoint, which tests 20.';
  $('own').innerHTML = `<div class="row"><button id="back">Edit</button><button id="again">Restart</button></div>${plan1 ? '<button id="drop">Forget Plan 1</button>' : ''}<a class="btn" id="full" href="${APP}" target="_blank" rel="noopener">Full test in CrushPoint</a>`;
  $('back').onclick = () => edit(); $('again').onclick = () => { rewind(B); if (A) rewind(A); }; if (plan1) $('drop').onclick = () => { plan1 = null; run(); };
  $('next').textContent = plan1 ? 'Try another change' : 'Keep as Plan 1, then change it'; $('next').onclick = () => { if (!plan1) plan1 = l; edit(); }; count(); pack(l).then(z => { const a = $('full'); if (a) a.href = APP + '#z=' + z; }).catch(() => {});
}
/** The same short link the app itself makes, so a drawing opens there ready to test. */
async function pack(l) { const { stalls, ...rest } = l, b = new Uint8Array(await new Response(new Blob([JSON.stringify(stalls.length ? l : rest)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
const half = v => Math.round(v * 2) / 2, clampTo = ([x, y]) => [Math.max(0, Math.min(own.width, half(x))), Math.max(0, Math.min(own.height, half(y)))], near = (w, x, y) => { const dx = w.x2 - w.x1, dy = w.y2 - w.y1, t = Math.max(0, Math.min(1, ((x - w.x1) * dx + (y - w.y1) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - w.x1 - t * dx, y - w.y1 - t * dy); };
function draw(e) {
  const p = scene.ground(e); if (!p || !from) return; let [x, y] = clampTo(p), [a, b] = from, l = structuredClone(base);
  if (tool === 'crowd' || tool === 'exit') { const q = { x: Math.min(a, x), y: Math.min(b, y), w: Math.abs(x - a), h: Math.abs(y - b) }; if (q.w < 1 || q.h < 1) { own = base; return show(); } if (tool === 'exit') l.exits.push(q); else { const n = Math.min(2000 - people(l), Math.round(q.w * q.h / 5) * 10); if (n > 0) l.spawns.push({ ...q, count: n }); } }
  else { if (Math.abs(x - a) < Math.abs(y - b) * .18) x = a; if (Math.abs(y - b) < Math.abs(x - a) * .18) y = b; if (Math.hypot(x - a, y - b) < 1) { own = base; return show(); } l.walls.push(tool === 'wall' ? W(a, b, x, y) : W(a, b, x, y, tool, nextName(l, tool))); }
  own = l; show();
}
function bindDrawing() {
  const el = scene.el; el.addEventListener('pointerdown', e => {
    if (!editing || e.button) return; const p = scene.ground(e); if (!p || p[0] < -1 || p[1] < -1 || p[0] > own.width + 1 || p[1] > own.height + 1) return; $('bad').textContent = ''; push();
    if (tool === 'erase') { const [x, y] = p, inside = q => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h, l = structuredClone(own), cutAt = (arr, i) => i >= 0 && !!arr.splice(i, 1); cutAt(l.stalls, l.stalls.findIndex(inside)) || cutAt(l.walls, l.walls.findIndex(w => near(w, x, y) < .7)) || cutAt(l.spawns, l.spawns.findIndex(inside)) || cutAt(l.exits, l.exits.findIndex(inside)); own = l; end(); return show(); }
    if (tool === 'stall') { const l = structuredClone(own); l.stalls.push({ x: Math.max(0, Math.min(l.width - 1, half(p[0] - .5))), y: Math.max(0, Math.min(l.height - 2, half(p[1] - 1))), w: 1, h: 2, name: nextName(l, 'stall') }); own = l; end(); return show(); }
    base = own; from = clampTo(p); el.setPointerCapture(e.pointerId);
  }); const end = () => { from = null; keep(); if ($('ppl')) $('ppl').value = people(own); };
  el.addEventListener('pointermove', e => { if (from) draw(e); }); for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, () => { if (from) end(); });
}

// ---------- pages ----------
const TITLES = { home: 'CrushPoint', guide: 'How to use CrushPoint', evidence: 'Does CrushPoint work?' };
let seen = false; new IntersectionObserver(q => { seen = q.at(-1).isIntersecting; }).observe($('stage'));
/** The landing page tells the temple story with the same live scene. Each moment: [left plan, right plan, labels, how close]. */
const MOMENTS = [['Start', 0, 2, 'Approved plan', 'After two changes', .6], ['Plan 1', null, 0, '', '', .74], ['Stall', 0, 1, 'Plan 1', 'With stall', .56], ['Barrier', 1, 2, 'Stall only', 'Both changes', .5], ['Repair', 2, 3, 'Both changes', 'Repaired', .56]]; let moment = -1;
function openHero() {
  hero = true; editing = false; venue = VENUES.find(v => v.id === 'temple'); $('stage').className = 'hero'; $('heroSlot').prepend($('stage')); scene.setHero(true); scene.setEdit(false); scene.setPlace('temple', venue.steps[0].lay); scene.setFlat(false, true); moment = -1; toMoment(0);
}
function toMoment(n) {
  if (!hero || n === moment) return; moment = n; const [, a, b, l, r, z] = MOMENTS[n], at = i => crowd(venue.steps[i].lay, venue.at, venue.steps[i].snap); A = a === null ? null : at(a); B = at(b); step = b; owed = 0; scene.focus([22.8, 14.4, narrow.matches ? z * .8 : z]); compare(l, r); labels(); count();
  document.querySelectorAll('.hold').forEach((q, i) => q.classList.toggle('on', i === n));
  [...$('reel').children].forEach((q, i) => i === n ? q.setAttribute('aria-current', 'step') : q.removeAttribute('aria-current'));
}
function bindMoments() {
  const m = [...document.querySelectorAll('.moment')], to = i => scrollTo({ top: i ? m[i].getBoundingClientRect().top + scrollY + innerHeight * .2 : 0, behavior: still ? 'auto' : 'smooth' }); document.querySelector('.film').classList.add('live'); m.forEach(q => $('reel').before(q.firstElementChild)); $('reel').innerHTML = MOMENTS.map(q => `<button>${q[0]}</button>`).join(''); [...$('reel').children].forEach((b, i) => { b.onclick = () => to(i); }); $('play').onclick = () => to(1);
  const eye = new IntersectionObserver(q => q.forEach(e => { if (e.isIntersecting) toMoment(m.indexOf(e.target)); }), { rootMargin: '-55% 0px -44% 0px' }); m.forEach(q => eye.observe(q));
}
function route(saved) {
  const h = location.hash.slice(1), isVenue = [...VENUES, OWN].some(v => v.id === h), next = isVenue ? 'venue' : TITLES[h] ? h : 'home';
  for (const q of ['home', 'guide', 'evidence', 'venue']) $('view-' + q).hidden = q !== next; for (const a of document.querySelectorAll('#menu > [data-v]')) a.dataset.v === next ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  view = next; document.querySelector('footer').hidden = next === 'venue'; scrollTo(0, 0); document.title = isVenue ? `${[...VENUES, OWN].find(v => v.id === h).name} | CrushPoint` : TITLES[next];
  if (isVenue) { const was = hero; hero = false; $('stage').classList.remove('hero'); $('venueSlot').append($('stage')); scene.setHero(false); open(h, saved?.id === h ? saved.step : 0, true); if (was) scene.size(); $('venues').querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); } else if (next === 'home') openHero();
}

// ---------- every frame ----------
function frame(now) {
  requestAnimationFrame(frame); if (!seen || !B) { last = now; return; } const ms = now - last, real = Math.min(.25, ms / 1000 || 0), dt = Math.min(.05, real); last = now; if (ms < 400) scene.pace(ms);
  const pair = [A, B].filter(Boolean), cold = pair.find(w => !w.saved); let moved = 0;
  if (cold) { if (warm(cold, performance.now() + 22)) rewind(cold); else cold.mark(); moved = dt; }
  else { if (playing) { owed = Math.min(.4, owed + dt * 2); while (owed > .05) { for (const w of pair) w.sim.step(); owed -= .05; } for (const w of pair) w.mark(); moved = dt * 2; if (!editing && pair.every(w => w.sim.time > w.at + 40 || w.sim.exited >= w.n - w.sim.stranded) && venue !== OWN) pair.forEach(rewind); } }
  if (cold) { /* the divider waits for both crowds */ } else if (sweep === 1) { setCut(cut - real * .62); if (cut <= (hero && !narrow.matches ? .44 : .02)) sweep = 2; } else if (sweep) { setCut(cut + (aim - cut) * Math.min(1, real * 5)); if (Math.abs(aim - cut) < .003) sweep = 0; }
  scene.draw(A ?? B, B, A ? cut : 0, moved, real);
  const w = $('stage').clientWidth, x = cut * w, m = mid() * w; $('divider').style.left = x + 'px'; $('before').style.left = Math.max(8, m - $('before').offsetWidth - 14) + 'px'; $('after').style.left = m + 14 + 'px';
  for (const q of tags) { const p = q.at(); let ok = !!p; if (ok) { const [X, Y] = scene.at(...p), k = q.t.offsetWidth / 2; ok = (!A || (q.right ? X - k > x + 3 : X + k < x - 3)) && X - k > 4 && X + k < w - 4; q.t.style.transform = `translate(${Math.round(X - k)}px,${Math.round(Y - q.t.offsetHeight - (q.hot ? 62 : 26))}px)`; } q.t.style.visibility = ok ? '' : 'hidden'; }
  if (now - told > 400) { told = now; count(); }
}
function start(saved) {
  try { scene = makeScene($('stage'), () => hero ? narrow.matches ? { l: 0, r: 0, t: 90, b: $('stage').clientHeight * .42 } : { l: $('stage').clientWidth * .38, r: 0, t: 68, b: 40 } : narrow.matches ? { l: 0, r: 0, t: 50, b: 34 } : { l: 336, r: 0, t: 56, b: 24 }); } catch (e) { $('say').textContent = 'The 3D view needs WebGL, which this browser has turned off.'; $('next').hidden = true; console.warn(e); const show = () => { const h = location.hash.slice(1), n = TITLES[h] ? h : h ? 'venue' : 'home'; for (const q of ['home', 'guide', 'evidence', 'venue']) $('view-' + q).hidden = q !== n; scrollTo(0, 0); }; show(); addEventListener('hashchange', show); return; }
  $('venues').innerHTML = [...VENUES, OWN].map(v => `<button data-id="${v.id}">${esc(v.name)}</button>`).join(''); for (const b of $('venues').children) b.onclick = () => { location.hash = b.dataset.id; };
  $('pause').onclick = () => { playing = !playing; $('pause').textContent = playing ? 'Pause' : 'Play'; }; if (still) $('pause').textContent = 'Play';
  $('flat').onclick = () => { flat = !flat; $('flat').setAttribute('aria-pressed', flat); $('flat').textContent = flat ? '3D view' : 'Plan view'; if (!editing) scene.setFlat(flat, still); };
  $('before').onclick = () => glide(1); $('after').onclick = () => glide(0); const c = $('divider'); let held = false; c.onpointerdown = e => { c.setPointerCapture(e.pointerId); sweep = 0; held = true; }; c.onpointermove = e => { if (held) setCut((e.clientX - $('stage').getBoundingClientRect().left) / $('stage').clientWidth); }; c.onpointerup = c.onpointercancel = () => { held = false; }; c.onkeydown = e => { const d = { ArrowLeft: -.03, ArrowRight: .03 }[e.key]; if (d) { sweep = 0; setCut(cut + d); e.preventDefault(); } };
  bindDrawing(); bindMoments(); route(saved); addEventListener('hashchange', () => route()); new ResizeObserver(() => { scene.size(); if (A && !sweep) setCut(mid()); }).observe($('stage')); requestAnimationFrame(frame);
}
start();
