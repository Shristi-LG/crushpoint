// The navbar, the guide and the evidence page. The 3D scene lives in app.js.
import { Sim } from '../sim/sim.ts';
import { DensityMap, DENSE } from '../sim/risk.ts';
import { PARAMS } from '../sim/params.ts';
import { VENUES } from './venues.js';
import { CHECKS, MAPS } from './proof.js';
const $ = id => document.getElementById(id), all = (s, r = document) => [...r.querySelectorAll(s)], still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const press = (list, on) => list.forEach(b => b.setAttribute('aria-pressed', b === on)), smooth = { behavior: still ? 'auto' : 'smooth', block: 'start' };

// ---------- the real tool, inside the home page ----------
{
  const box = $('tool'), frame = $('toolFrame'), phone = matchMedia('(max-width:860px)');
  for (const b of document.querySelectorAll('[data-tool]')) b.onclick = () => { box.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); box.focus({ preventScroll: true }); };
  // On a phone the tool is as tall as its content, so there is one scroll, not two. The printable sheet gets one screen of its own.
  let sheetOpen = false;
  const fit = () => { const page = frame.contentDocument?.body; if (page && !$('view-home').hidden) frame.style.height = !phone.matches ? '' : sheetOpen ? innerHeight - 84 + 'px' : page.offsetHeight + 2 + 'px'; };
  const ready = () => { const page = frame.contentDocument?.body; if (!page?.querySelector('main')) return; new ResizeObserver(fit).observe(page); fit();
    new MutationObserver(() => { const on = page.classList.contains('planning'); if (on === sheetOpen) return; sheetOpen = on; fit(); if (phone.matches) (on ? frame : box).scrollIntoView({ block: 'start', behavior: 'instant' }); }).observe(page, { attributes: true, attributeFilter: ['class'] }); };
  frame.addEventListener('load', ready); ready(); phone.addEventListener('change', fit);
}

// ---------- navbar ----------
document.querySelector('.skip').onclick = () => document.querySelector('main').focus();
{
  const head = document.querySelector('header'), places = $('places'), panel = $('panel'), menu = $('menu'), burger = $('burger');
  const drop = on => { panel.hidden = !on; places.setAttribute('aria-expanded', on); paint(); }, sheet = on => { menu.classList.toggle('open', on); head.classList.toggle('menu', on); burger.setAttribute('aria-expanded', on); burger.setAttribute('aria-label', on ? 'Close menu' : 'Open menu'); document.body.style.overflow = on ? 'hidden' : ''; paint(); };
  function paint() { const home = !$('view-home').hidden, film = document.querySelector('.film'); head.classList.toggle('over', home && panel.hidden && !menu.classList.contains('open') && scrollY < film.offsetHeight - 70); const room = document.documentElement.scrollHeight - innerHeight; $('bar').style.transform = `scaleX(${!home && room > 200 ? Math.min(1, scrollY / room) : 0})`; }
  places.onclick = () => drop(panel.hidden); burger.onclick = () => sheet(!menu.classList.contains('open'));
  addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (!panel.hidden) { drop(false); places.focus(); } if (menu.classList.contains('open')) { sheet(false); burger.focus(); } });
  document.addEventListener('pointerdown', e => { if (!panel.hidden && !head.contains(e.target)) drop(false); }); head.addEventListener('focusout', e => { if (!panel.hidden && e.relatedTarget && !head.contains(e.relatedTarget)) drop(false); });
  head.addEventListener('click', e => { if (e.target.closest('a')) { drop(false); sheet(false); } }); addEventListener('scroll', paint, { passive: true }); addEventListener('resize', paint); addEventListener('hashchange', () => { drop(false); sheet(false); setTimeout(paint); }); new MutationObserver(paint).observe($('view-home'), { attributes: true, attributeFilter: ['hidden'] }); paint();
}
new IntersectionObserver((q, o) => { if (q[0].isIntersecting) { q[0].target.classList.add('sum-on'); o.disconnect(); } }, { threshold: .4 }).observe(document.querySelector('.sum dl'));

// ---------- the 200 checks ----------
const NAME = { fest: 'College fest exit', temple: 'Temple lane', stage: 'Open-air stage', market: 'Market street' }, ANSWER = ['No problem found', 'Borderline', 'Clash'], amount = v => Math.abs(v) < .5 ? 'about the same crowding' : `${Math.abs(v)}% ${v > 0 ? 'more' : 'less'} crowding`;
{
  const order = [...CHECKS].sort((a, b) => a[3] - b[3] || (a[2] !== a[3]) - (b[2] !== b[3]) || a[0] - b[0]);
  $('mini').innerHTML = order.map(c => `<i class="k${c[3]}${c[2] !== c[3] ? ' miss' : ''}"></i>`).join('');
  $('waffle').innerHTML = order.map((c, i) => `<button class="k${c[3]}${c[2] !== c[3] ? ' miss' : ''}" data-i="${i}" tabindex="${i ? -1 : 0}" aria-label="Case ${c[0]}, ${NAME[c[1]]}. App: ${ANSWER[c[2]]}. Longer run: ${ANSWER[c[3]]}.">${c[2] !== c[3] ? '×' : ''}</button>`).join('');
  const cells = [...$('waffle').children]; let picked = null;
  const tell = b => { const c = order[b.dataset.i], ok = c[2] === c[3]; picked?.classList.remove('picked'); picked = b; b.classList.add('picked'); $('wsay').innerHTML = `<b>${ok ? 'Same answer' : 'The app got this one wrong'}: ${NAME[c[1]]}, case ${c[0]}</b>The app said “${ANSWER[c[2]]}” (${amount(c[4])}). The longer run said “${ANSWER[c[3]]}” (${amount(c[5])}).${c[0] === 121 ? ' One person, across 50 crowds, never got out.' : ''}`; };
  $('waffle').onpointerover = e => { if (e.target.dataset.i) tell(e.target); }; $('waffle').onfocusin = e => { cells.forEach(b => { b.tabIndex = b === e.target ? 0 : -1; }); tell(e.target); };
  $('waffle').onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 20, ArrowUp: -20 }[e.key], n = cells[+e.target.dataset.i + d]; if (d) { e.preventDefault(); n?.focus(); } }; tell(cells.find(b => order[b.dataset.i][0] === 121));
}

// ---------- guide: the plan ----------
const temple = VENUES.find(v => v.id === 'temple'), raw = s => new Float32Array(Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer);
{
  /** Where people stood at the busy moment, straight from the stored crowd. Red means packed tight. */
  const people = temple.steps.map(s => { const x = raw(s.snap.x), y = raw(s.snap.y), on = atob(s.snap.alive), sim = new Sim(s.lay, PARAMS, 7001, { adapt: false }), map = new DensityMap(sim); for (const k of ['x', 'y']) sim[k].set(raw(s.snap[k])); for (let i = 0; i < sim.n; i++) sim.alive[i] = on.charCodeAt(i); map.update(); const out = []; for (let i = 0; i < x.length; i++) if (on.charCodeAt(i)) out.push([x[i] * 10, y[i] * 10, map.at(x[i], y[i]) >= DENSE]); return out; });
  const most = Math.max(...people.map(p => p.length)), l = temple.steps[0].lay, tag = (x, y, t, w, dark = 1) => `<g transform="translate(${x} ${y})"><rect x="${-w / 2}" y="-10" width="${w}" height="20" rx="4" fill="${dark ? '#15202b' : '#fff'}" stroke="#15202b"/><text text-anchor="middle" y="4" fill="${dark ? '#fff' : '#15202b'}">${t}</text></g>`, dim = (x1, y1, x2, y2, t, tx, ty) => `<g stroke="#2453c4" stroke-width="2"><path d="M${x1} ${y1}L${x2} ${y2}" marker-start="url(#tip)" marker-end="url(#tip)"/></g><rect x="${tx - 14}" y="${ty - 12}" width="28" height="17" rx="3" fill="#fff"/><text x="${tx}" y="${ty}" fill="#2453c4" text-anchor="middle">${t}</text>`;
  $('plan').innerHTML = `<defs><pattern id="sq" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M10 0H0V10" fill="none" stroke="#15202b" stroke-opacity=".09" stroke-width=".7"/></pattern><marker id="tip" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M0 0L8 4L0 8z" fill="#2453c4"/></marker></defs><rect width="460" height="300" fill="url(#sq)"/>
<g class="layer" id="g0"><rect x="30" y="50" width="130" height="200" fill="#2453c4" fill-opacity=".1" stroke="#2453c4" stroke-dasharray="5 5"/><text x="95" y="154" fill="#2453c4" text-anchor="middle">450 people</text></g>
${l.exits.map(q => `<rect x="${q.x * 10}" y="${q.y * 10}" width="${q.w * 10}" height="${q.h * 10}" fill="#1d8a5a" fill-opacity=".24"/>`).join('')}<text transform="translate(449 150) rotate(90)" text-anchor="middle" fill="#0f5a39">Way out</text><text x="300" y="289" text-anchor="middle" fill="#0f5a39">Way out</text>
<g id="gDots">${Array.from({ length: most }, () => '<circle r="2.5"/>').join('')}</g>
<g id="gWalls">${l.walls.filter(w => !w.kind).map(w => `<path class="wall" d="M${w.x1 * 10} ${w.y1 * 10}L${w.x2 * 10} ${w.y2 * 10}"/>`).join('')}<path d="M280 180H320" stroke="#51606e" stroke-width="6" stroke-dasharray="3 3"/><path d="M170 110V160" stroke="#b77900" stroke-width="6"/></g>
<path class="layer" id="gGhost" d="M240 140V180" stroke="#b77900" stroke-width="4" stroke-dasharray="4 5"/><g id="gBar"><path d="M240 140V180" stroke="#b77900" stroke-width="6"/></g><g class="layer" id="gStall"><rect x="285" y="120" width="10" height="20" fill="#2453c4" stroke="#fff"/></g>
<g class="layer" id="g1">${tag(128, 98, 'Queue marshal', 96)}${tag(240, 104, 'Traffic police', 92)}${tag(322, 206, 'Gate team lead', 98)}<path d="M240 114V138M300 196V184" stroke="#15202b" stroke-width="1.5"/></g>
<g class="layer" id="g2">${dim(385, 122, 385, 178, '6 m', 403, 154)}${dim(282, 192, 318, 192, '4 m', 300, 208)}</g>
<g class="layer" id="g3">${tag(330, 98, 'Flower stall', 82, 0)}<path d="M244 192H266" stroke="#15202b" stroke-width="2" marker-end="url(#tip)"/>${tag(226, 208, 'Barrier moved 3 m', 116)}</g>
<g class="layer" id="g4">${tag(236, 98, 'Barrier 2 m up', 100)}</g>`;
  const dots = [...$('gDots').children], boxes = all('.stepbox'), rail = $('rail'), STATE = ['Drawing', 'Owners added', 'Plan 1 approved', 'Clash: 97% more', 'Repair: little change', 'Ready to print']; let at = -1;
  rail.innerHTML = ['Draw', 'Owners', 'Approve', 'Test', 'Repair', 'Print'].map(t => `<button>${t}</button>`).join(''); [...rail.children].forEach((b, i) => { b.onclick = () => boxes[i].scrollIntoView({ ...smooth, block: matchMedia('(max-width:860px)').matches ? 'start' : 'center' }); });
  const set = n => {
    if (n === at) return; at = n; boxes.forEach((b, i) => b.classList.toggle('on', i === n)); [...rail.children].forEach((b, i) => i === n ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'));
    const on = { g0: n < 2, g1: n === 1, g2: n === 2, g3: n === 3, g4: n === 4, gStall: n > 2, gGhost: n === 3 }; for (const k in on) $(k).classList.toggle('show', on[k]); $('gWalls').classList.toggle('draw', n === 0); $('gBar').style.transform = n < 3 ? '' : n === 3 ? 'translate(30px,0)' : 'translate(30px,-20px)'; $('print').classList.toggle('show', n === 5);
    const p = n < 2 ? [] : people[n === 2 ? 0 : n === 3 ? 2 : 3]; dots.forEach((d, i) => { const q = p[i]; d.setAttribute('opacity', q ? 1 : 0); if (q) { d.setAttribute('cx', q[0].toFixed(1)); d.setAttribute('cy', q[1].toFixed(1)); d.setAttribute('fill', q[2] ? '#c3201c' : '#6d7c8a'); } }); $('gState').textContent = STATE[n]; $('gState').className = n === 3 ? 'clash' : '';
  };
  set(0); const eye = new IntersectionObserver(q => q.forEach(e => { if (e.isIntersecting) set(boxes.indexOf(e.target)); }), { rootMargin: matchMedia('(max-width:860px)').matches ? '-68% 0px -30% 0px' : '-50% 0px -49% 0px' }); boxes.forEach(b => eye.observe(b));
}

// ---------- guide: reading the answer, and the checklist ----------
{
  const DO = ['Our tests did not find a problem. That does not mean the venue is safe. Keep watching the crowd.', 'Stop. Do not make the change until your safety officer decides.', 'Do not go ahead as it is. Find a repair, or refuse the change.'];
  const show = () => { const v = +$('more').value, stuck = $('stuck').checked, k = stuck || v > 30 ? 2 : v >= 15 ? 1 : 0; $('read').dataset.v = k; $('pc').textContent = v + '%'; $('word').textContent = ANSWER[k]; $('do').textContent = DO[k]; $('more').setAttribute('aria-valuetext', `${v}% more crowding: ${ANSWER[k]}`); }; $('more').oninput = $('stuck').onchange = show; show();
  const LIST = [['Before the event', ['Draw the venue and give every item an owner', 'Measure two things on site', 'Test with the largest crowd you expect', 'Agree the plan with security staff or the police', 'Print a sheet for every gate and barrier']], ['During the event', ['Test every change, even one that looks tiny', 'Ask the owner before anything moves', 'Record what moved, so the plan stays true', 'Take extra care with gaps under 1 metre']], ['After the event', ['Write down what changed and when', 'Delete owners’ names', 'Note where the crowd was tighter than you expected']]];
  let done = []; try { done = JSON.parse(localStorage.getItem('crushpoint-ticks')) ?? []; } catch { /* storage may be off */ }
  let i = 0; $('list').innerHTML = LIST.map(([h, q]) => `<div><h3>${h}</h3>${q.map(t => `<label><input type="checkbox" id="tick${i}"${done.includes(i++) ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div>`).join('');
  const boxes = all('input', $('list')), tally = () => { $('tally').innerHTML = `<b>${boxes.filter(b => b.checked).length}</b> of ${boxes.length} done`; }; $('list').onchange = () => { tally(); try { localStorage.setItem('crushpoint-ticks', JSON.stringify(boxes.flatMap((b, j) => b.checked ? [j] : []))); } catch { /* storage may be off */ } }; tally();
}

// ---------- evidence: a live gap ----------
{
  // [width in m, real people per second, simulated, used for tuning]
  const FLOW = [[.9, 1.58, 1.36, 1], [1, 1.84, 1.72], [1.1, 2.01, 1.94], [1.2, 2.33, 2.15], [1.4, 2.63, 2.56, 1], [1.6, 2.85, 3.04], [1.8, 3.62, 3.42], [2, 3.56, 3.86, 1], [2.2, 4.25, 4.33], [2.5, 5.19, 4.93]], cv = $('gap'), g = cv.getContext('2d'); let sim, map, wide = 1.2, seen = false, last = 0, owed = 0, wait = 0;
  $('widths').innerHTML = FLOW.map(f => `<button data-w="${f[0]}">${f[0].toFixed(1)}</button>`).join('');
  const build = () => { sim = new Sim({ width: 18, height: 11, walls: [[0, 0, 12, 0], [0, 11, 12, 11], [0, 0, 0, 11], [12, 0, 12, 5.5 - wide / 2], [12, 5.5 + wide / 2, 12, 11]].map(([x1, y1, x2, y2]) => ({ x1, y1, x2, y2 })), exits: [{ x: 16, y: 0, w: 2, h: 11 }], spawns: [{ x: .5, y: .7, w: 10, h: 9.6, count: 180 }] }, PARAMS, 7001, { adapt: false }); map = new DensityMap(sim); for (let i = 0; i < 120; i++) sim.step(); wait = 0; };
  function pick(w) { wide = w; const f = FLOW.find(q => q[0] === w); press([...$('widths').children], [...$('widths').children].find(b => +b.dataset.w === w)); $('vr').textContent = f[1].toFixed(2); $('vs').textContent = f[2].toFixed(2); $('br').style.transform = `scaleX(${f[1] / 5.3})`; $('bs').style.transform = `scaleX(${f[2] / 5.3})`; const p = Math.round((f[2] / f[1] - 1) * 100); $('labsay').textContent = `At ${w.toFixed(1)} m, the simulation lets through ${Math.abs(p)}% ${p < 0 ? 'fewer' : 'more'} people than in reality. ${f[3] ? 'We tuned on this width, so it is not part of the 5.3% average.' : 'We never tuned on this width.'}${w === .9 ? ' It is our weakest result: 1 of 20 crowds jammed.' : ''}`; build(); paint(); }
  function paint() { const r = Math.min(devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight; if (!w) return; if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); } const k = Math.min(w / 18, h / 11.6); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); g.translate((w - 18 * k) / 2, (h - 11 * k) / 2); g.scale(k, k); map.update();
    for (let i = 0; i < sim.n; i++) if (sim.alive[i]) { const d = map.at(sim.x[i], sim.y[i]); g.fillStyle = d >= DENSE ? '#c3201c' : d >= 2.5 ? '#d9881a' : '#5b6d7e'; g.beginPath(); g.arc(sim.x[i], sim.y[i], .19, 0, 7); g.fill(); }
    g.strokeStyle = '#15202b'; g.lineWidth = .26; g.lineCap = 'butt'; g.beginPath(); g.moveTo(12, 5.5 - wide / 2); g.lineTo(12, 0); g.lineTo(0, 0); g.lineTo(0, 11); g.lineTo(12, 11); g.lineTo(12, 5.5 + wide / 2); g.stroke(); g.fillStyle = '#15202b'; g.font = '700 .62px B612, sans-serif'; g.fillText(wide.toFixed(1) + ' m', 12.5, 1.2); }
  function tick(t) { requestAnimationFrame(tick); const dt = Math.min(.05, (t - last) / 1000 || 0); last = t; if (!seen || still) return; owed = Math.min(.3, owed + dt * 1.5); while (owed > .05) { sim.step(); owed -= .05; } if (sim.exited >= sim.n || sim.time > 220) { if ((wait += dt) > 1.5) build(); } paint(); }
  $('widths').onclick = e => { if (e.target.dataset.w) pick(+e.target.dataset.w); }; new IntersectionObserver(q => { seen = q.at(-1).isIntersecting; if (seen) paint(); }).observe(cv); new ResizeObserver(paint).observe(cv); pick(1.2); requestAnimationFrame(tick);
}

// ---------- evidence: turning the model's own settings ----------
{
  // [setting, 20% lower: avoid queues / shortest way, 20% higher: the same]
  const SET = [['Walking speed', [82, 91], [98, 104]], ['Gap to the person ahead', [86, 93], [94, 99]], ['Space each person takes', [70, 75], [147, 149]], ['How hard people push away', [86, 98], [94, 99]], ['How far that push reaches', [87, 93], [97, 102]], ['How fast people turn', [89, 96], [86, 94]]]; let k = 2, hi = 2;
  $('set').innerHTML = SET.map(s => `<button>${s[0]}</button>`).join(''); const S = [...$('set').children], L = [...$('lohi').children];
  function draw() {
    const v = hi === 1 ? [89, 97] : SET[k][hi ? 2 : 1]; press(S, S[k]); press(L, L[hi]); $('q1').textContent = v[0] + '%'; $('q2').textContent = v[1] + '%'; const w = $('strip').clientWidth, x = p => 8 + p / 160 * (w - 16); if (!w) return;
    const dot = (p, i, big) => `<circle cx="${x(p)}" cy="${big ? 70 : 70 + (i % 5 - 2) * 13}" r="${big ? 13 : 6}" fill="${big ? '#c3201c' : '#c3201c40'}"${big ? ' stroke="#fff" stroke-width="3"' : ''}/>`;
    $('strip').innerHTML = `<rect x="${x(0)}" y="18" width="${x(15) - x(0)}" height="104" fill="#dfe5ea"/><rect x="${x(15)}" y="18" width="${x(30) - x(15)}" height="104" fill="#f3d9ae"/><rect x="${x(30)}" y="18" width="${x(160) - x(30)}" height="104" fill="#fbe9e7"/>${SET.flatMap(s => [...s[1], ...s[2]]).map((p, i) => dot(p, i)).join('')}${v.map(p => dot(p, 0, 1)).join('')}<text x="${x(30) + 8}" y="12">Clash begins at 30%</text>${[0, 30, 60, 90, 120, 150].map(p => `<text x="${x(p)}" y="146" text-anchor="${p ? 'middle' : 'start'}">${p}%</text>`).join('')}`;
  }
  S.forEach((b, i) => { b.onclick = () => { k = i; if (hi === 1) hi = 2; draw(); }; }); L.forEach((b, i) => { b.onclick = () => { hi = i; draw(); }; }); new ResizeObserver(draw).observe($('strip')); draw();
}

// ---------- evidence: 13 maps ----------
{
  const FIX = { 'Subway corner': 'Fix failed: won on 19 of 20', 'Hall with four doors': 'Fix held: 48% less crowding', 'Zigzag queue': 'Fix held: 46.3% less crowding', 'Stadium funnel': 'Fix held: 10.1% less crowding', 'Open ground': 'No fix helps', 'One door, no options': 'No fix helps', 'Two crowds, one gate': 'Fix held: 70.4% less crowding', 'Footbridge': 'No fix helps', 'Exhibition stalls': 'Fix failed: won on 18 of 20', 'Market street': 'Fix failed: won on 19 of 20' };
  const r = (q, f) => `<rect x="${q[0]}" y="${q[1]}" width="${q[2]}" height="${q[3]}" fill="${f}"/>`, art = m => `<svg viewBox="-1 -1 ${m.w + 2} ${m.h + 2}" aria-hidden="true">${m.crowds.map(q => r(q, '#7f9dff40')).join('')}${m.exits.map(q => r(q, '#4cc08a80')).join('')}${m.walls.map(w => `<path d="M${w[0]} ${w[1]}L${w[2]} ${w[3]}" stroke="${['#fff', '#f0a12e', '#8499ac'][w[4]]}" stroke-width="${Math.max(m.w, m.h) / 60}" stroke-linecap="round"/>`).join('')}${m.stalls.map(q => r(q, '#f0a12e')).join('')}</svg>`;
  $('maps').insertAdjacentHTML('beforeend', [...MAPS].sort((a, b) => b.found - a.found).map(m => `<li>${art(m)}<b>${m.name}</b><span class="c" aria-hidden="true">${'<i class="k2"></i>'.repeat(m.found)}</span><small>${m.found ? `${m.found} ${m.found > 1 ? 'clashes' : 'clash'} in ${m.pairs} pairs` : `No clash in ${m.pairs} ${m.pairs > 1 ? 'pairs' : 'pair'}`}${FIX[m.name] ? `<br>${FIX[m.name]}` : ''}</small></li>`).join(''));
}
{
  const J = all('.jump button'), P = J.map(b => $(b.dataset.to)); J.forEach((b, i) => { b.onclick = () => P[i].scrollIntoView(smooth); });
  const o = new IntersectionObserver(q => { for (const e of q) if (e.isIntersecting) J.forEach((b, i) => { if (P[i] !== e.target) return b.removeAttribute('aria-current'); b.setAttribute('aria-current', 'true'); const w = b.parentElement; w.scrollTo({ left: b.offsetLeft - w.clientWidth / 2 + b.offsetWidth / 2, behavior: smooth.behavior }); }); }, { rootMargin: '-40% 0px -58% 0px' }); P.forEach(p => o.observe(p));
}
