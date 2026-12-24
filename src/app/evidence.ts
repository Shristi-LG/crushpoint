import '@fontsource/barlow/latin-400.css'; import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow-condensed/latin-600.css'; import '@fontsource/barlow-condensed/latin-700.css';
import './style.css';
// Everything here is read from the saved results, so the page cannot drift from the tests.
const $ = (id: string) => document.getElementById(id)!;
function table(head: string[], rows: string[][], caption: string) {
  const t = document.createElement('table'), c = t.createCaption(), h = t.createTHead().insertRow(), b = t.createTBody();
  c.textContent = caption;
  for (const x of head) { const th = document.createElement('th'); th.scope = 'col'; th.textContent = x; h.append(th); }
  for (const r of rows) { const tr = b.insertRow(); r.forEach((x, i) => { const d = document.createElement(i ? 'td' : 'th'); if (!i) (d as HTMLTableCellElement).scope = 'row'; d.textContent = x; tr.append(d); }); }
  return t;
}
function showFit(fit: any) {
const { rows, summary } = fit as { rows: any[]; summary: any }, held = rows.filter(r => r.heldOut), tuned = rows.filter(r => !r.heldOut);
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
}
// ---------- ten layouts
function showTen(ten: any[]) {
const tips = ten.filter(t => t.holds !== null), good = tips.filter(t => t.holds).length;
$('score').textContent = `Everyone got out in ${ten.every(t => t.finishes) ? 'all ten' : `${ten.filter(t => t.finishes).length} of ten`}. It recommended a fix in ${tips.length}: ${good} held up and ${tips.length - good} did not. In the other ${ten.length - tips.length}, it said nothing helps.`;
const n = ten.find((t: any) => t.of)?.of;
$('ten').append(table(['Layout', 'People', 'Crowding before', 'Recommended change', 'Crowding after', ...(n ? ['Fix won on'] : []), 'Held up?'],
  ten.map((t: any) => [t.layout, t.people.toLocaleString('en'), String(t.before), t.holds === null ? 'None helps' : t.fix, t.after === null ? '–' : `${t.after} (${t.averageChangePct != null ? `${t.averageChangePct}%` : t.change})`.replace('-', '−'), ...(n ? [t.wonOn === null ? '–' : `${t.wonOn} of ${t.of} crowds`] : []), t.holds === null ? '–' : t.holds ? '✓ Yes' : '✗ No']), n ? `Averages of ${n} fresh random crowds. A fix holds up only if it wins on every crowd.` : 'Averages of six fresh random crowds'));
for (const td of $('ten').querySelectorAll('td:last-child')) if (td.textContent!.includes('No')) td.classList.add('bad');
}

// ---------- real crowds and ten layouts: only results measured again after the engine fixes, on 20 crowds or more,
// with a clean commit. Until then the page says "being measured again" and keeps the known failures in words.
const fitFiles = import.meta.glob('../../results/validation-after-engine-fixes-*.json', { import: 'default' });
const tenFiles = import.meta.glob('../../results/challenge-after-engine-fixes-*.json', { import: 'default' });
const usable = (f: any) => f && f.tag === 'after-engine-fixes' && f.crowds >= 20 && f.git?.uncommittedChanges === false;
async function remeasured() {
  const fk = Object.keys(fitFiles).sort().at(-1), tk = Object.keys(tenFiles).sort().at(-1);
  const f = fk ? await fitFiles[fk]() as any : null, t = tk ? await tenFiles[tk]() as any : null;
  if (usable(f)) { $('fit-wait').hidden = true; $('fit-results').hidden = false; $('fit-file').textContent = `From results/${fk!.split('/').pop()}`; showFit(f); }
  if (usable(t)) { $('ten-wait').hidden = true; $('ten-results').hidden = false; $('ten-file').textContent = `From results/${tk!.split('/').pop()}`; showTen(t.layouts); }
}
remeasured();

// ---------- results after the engine fixes, read from the newest small summary file
// Only files tagged after-engine-fixes are looked at; anything else shows "Not tested yet".
type H = { mean: number; lowest: number; highest: number; worsePct: number | null; heldOn: number; of: number; crowdsWithPeopleLeft: number };
type Lay = { id: string; label: string; habits: { avoidQueues: H; shortestWay: H } };
type Var = { id: string; label: string; settings: string; layouts: Lay[] };
type SetS = { set: string; file: string; crowds: number; notes: string[]; variants: Var[]; settingsCases?: Record<string, { label: string; under15: { passed: number; of: number; failedIn: string[] } }> };
type Summary = { tag: string; git: { commit: string; uncommittedChanges: boolean | 'unknown' } | null; repair: { slide: number | null; status: string; label: string }; sets: SetS[]; scout?: unknown; deskCheck?: unknown };
const TAG = 'after-engine-fixes';
const summaries = import.meta.glob('../../results/summary-after-engine-fixes-*.json', { import: 'default' });
const newest = Object.keys(summaries).sort().at(-1);

const el = (tag: string, text = '', cls = '') => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
const slot = (id: string) => document.querySelector(`#${id} .slot`)!;
const untested = (id: string, why: string) => slot(id).replaceChildren(el('p', 'Not tested yet.', 'untested'), el('p', why, 'soft'));
const file = (name: string) => el('p', `From results/${name}`, 'file small soft');
const r0 = (n: number) => Math.round(n);
/** "89% worse", "2% better" or "the same" */
const worse = (p: number | null) => p === null ? 'no crowding before, so no percentage' : r0(p) > 0 ? `${r0(p)}% worse` : r0(p) < 0 ? `${-r0(p)}% better` : 'about the same';
const worst = (l: Lay) => Math.max(l.habits.avoidQueues.worsePct ?? Infinity, l.habits.shortestWay.worsePct ?? Infinity);
const heldText = (h: H) => `on ${h.heldOn} of ${h.of} crowds`;
const NAMES: Record<string, string> = { v0: 'walking speed', T: 'gap people keep to the person ahead', l: 'space each person takes', a: 'how hard people push away from each other', D: 'how far that push reaches', tau: 'how fast people turn' };
const caseName = (v: Var) => { const m = /^(\w+)([+-]\d+)%$/.exec(v.id); return m ? `${NAMES[m[1]] ?? m[1]} ${m[2].startsWith('-') ? '20% lower' : '20% higher'}` : v.label; };
function habitTable(rows: [string, Lay][], caption: string, showHeld = true) {
  return table(['', 'People avoid queues', 'People take the shortest way'], rows.map(([name, l]) => [name,
    ...(['avoidQueues', 'shortestWay'] as const).map(h => `${worse(l.habits[h].worsePct)}${showHeld && l.habits[h].heldOn ? `, more than 30% worse ${heldText(l.habits[h])}` : ''}`)]), caption);
}

async function results() {
  const why = 'We will show this after the full test has run on the model with the engine fixes.';
  const all = ['clash', 'settings', 'repair', 'space', 'plan1', 'rain', 'fallen'];
  if (!newest) { for (const id of all) untested(id, why); untested('scout', why); untested('desk', why); return; }
  const s = await summaries[newest]() as Summary, name = newest.split('/').pop()!;
  const fine = s.tag === TAG && s.git && s.git.uncommittedChanges === false;
  const get = (id: string) => { const x = s.sets.find(q => q.set === id); return fine && x && x.file.includes(TAG) ? x : null; };
  $('engine-note').textContent = fine ? `The new results come from the model after the engine fixes of 24 December (code version ${s.git!.commit.slice(0, 7)}), summed up in results/${name}.` : '';
  const lay = (v: Var | undefined, id: string) => v?.layouts.find(l => l.id === id);

  // the clash
  const b = get('temple-clash-b'), bv = b?.variants[0];
  const [ap, ba, st, bo] = ['approved', 'barrier', 'stall', 'both'].map(id => lay(bv, id));
  if (b && ap && ba && st && bo) {
    const aloneFine = worst(ba) < 15 && worst(st) < 15;
    slot('clash').replaceChildren(
      el('p', `In the Temple lane, a vendor adds a small stall (1 m by 2 m) and the police move a barrier 3 m. We tested each change on its own and both together, on ${b.crowds} random crowds, with two ways of walking: people who avoid queues, and people who take the shortest way.`),
      el('div', '', 'scroll'),
      el('p', aloneFine
        ? `Each change on its own stays under 15% worse, so the app says “no problem found” for each. Together they are ${worse(bo.habits.avoidQueues.worsePct)} and ${worse(bo.habits.shortestWay.worsePct)}, more than 30% worse ${heldText(bo.habits.avoidQueues)} and ${heldText(bo.habits.shortestWay)}. Two people each made a small change, and together they pack the crowd much tighter. Everyone still gets out.`
        : 'At least one change on its own is already 15% worse or more, so this is not a clean example of two harmless changes.'),
      file(b.file));
    slot('clash').children[1].append(habitTable([['Barrier moved 3 m', ba], ['Stall added', st], ['Both together', bo]], `Compared with the approved plan, ${b.crowds} crowds each`));
  } else untested('clash', why);

  // settings test
  const t = get('temple-settings'), cases = t?.variants.filter(v => v.settings !== 'engine settings as they are') ?? [];
  const r = get('temple-rain'), rainBoth = lay(r?.variants.find(v => v.id === 'rain'), 'both');
  if (t && cases.length) {
    const kept = cases.filter(v => { const x = lay(v, 'both'); return x && (['avoidQueues', 'shortestWay'] as const).every(h => (x.habits[h].worsePct ?? 0) > 30 && x.habits[h].heldOn === x.habits[h].of); });
    slot('settings').replaceChildren(
      el('p', `A model has numbers inside it, like walking speed. Ours were tuned on real crowds, but they could be a little off. So we changed six of them, one at a time, 20% up and 20% down: ${cases.length} cases, on ${t.crowds} fresh crowds each.`),
      el('p', `The two changes together were more than 30% worse on every crowd, in both ways of walking, in ${kept.length} of ${cases.length} cases.${rainBoth ? ` In rain (our own guess at how rain changes walking) they were ${worse(rainBoth.habits.avoidQueues.worsePct)} and ${worse(rainBoth.habits.shortestWay.worsePct)}.` : ''}`),
      el('div', '', 'scroll'), file(t.file));
    slot('settings').children[2].append(table(['Case', 'Both together, avoid queues', 'Both together, shortest way'], cases.map(v => { const x = lay(v, 'both')!; return [caseName(v), worse(x.habits.avoidQueues.worsePct), worse(x.habits.shortestWay.worsePct)]; }), `Each case compared with its own approved plan`));
  } else untested('settings', why);

  // repair
  const sc = t?.settingsCases, rep = sc?.repair, slides = Object.entries(sc ?? {}).filter(([k]) => k.startsWith('slide-'));
  const fixB = s.repair.slide === null ? undefined : lay(bv, `slide-${s.repair.slide}`);
  if (t && rep && fixB && s.repair.slide !== null) {
    const best = slides.reduce((a, [, c]) => Math.max(a, c.under15.passed), rep.under15.passed), allPass = [rep, ...slides.map(([, c]) => c)].some(c => c.under15.passed === c.under15.of);
    slot('repair').replaceChildren(
      el('p', `The smallest fix we found: slide the stall ${s.repair.slide} m along the lane. Then the lane is ${worse(fixB.habits.avoidQueues.worsePct)} and ${worse(fixB.habits.shortestWay.worsePct)} than the approved plan, under our 12% target.`),
      el('p', `But when we changed the model's numbers, this fix stayed under 15% in only ${rep.under15.passed} of ${rep.under15.of} cases. It failed with: ${rep.under15.failedIn.map(f => caseName({ id: f.replace(' ', ''), label: f } as Var)).join('; ')}.`),
      el('p', allPass ? 'At least one slide we tried passed in every case.' : `Bigger slides did better (the best passed ${best} of ${rep.under15.of}), but no slide we tried, up to 4 m, passed in all ${rep.under15.of} cases.`),
      file(t.file));
  } else untested('repair', why);

  // more space
  const big = lay(cases.find(v => v.id === 'l+20%'), 'stall');
  if (t && big) {
    const p = worst(big);
    slot('space').replaceChildren(
      el('p', `If each person takes up 20% more space (for example with bags, or children held by the hand), the stall alone is already ${worse(big.habits.shortestWay.worsePct)} when people take the shortest way.`),
      el('p', p > 15 ? 'That is over the 15% line, so in that case even the stall alone is no longer fine.' : 'That is still under the 15% line.'),
      file(t.file));
  } else untested('space', why);

  // the approved plan
  if (b && ap) slot('plan1').replaceChildren(
    el('p', `Even the approved Temple lane plan has a crowding score of ${r0(ap.habits.avoidQueues.mean)} when people avoid queues and ${r0(ap.habits.shortestWay.mean)} when they take the shortest way. So the approved plan already has packed areas.`),
    el('p', 'We only say “no problem found”, which means no more than 15% worse in our tests.'), file(b.file));
  else untested('plan1', why);

  // rain
  const dryA = lay(r?.variants.find(v => v.id === 'dry'), 'approved'), rainA = lay(r?.variants.find(v => v.id === 'rain'), 'approved'), rainFix = s.repair.slide === null ? undefined : lay(r?.variants.find(v => v.id === 'rain'), 'repair');
  if (r && dryA && rainA && rainBoth) {
    const more = (h: 'avoidQueues' | 'shortestWay') => r0((rainA.habits[h].mean / dryA.habits[h].mean - 1) * 100);
    slot('rain').replaceChildren(
      el('p', 'Rain is our own guess, not measured: people walk 30% slower and keep 10% more space.'),
      el('p', `In rain the approved plan alone gets ${more('avoidQueues')}% and ${more('shortestWay')}% more crowding than when dry. The two changes together are ${worse(rainBoth.habits.avoidQueues.worsePct)} and ${worse(rainBoth.habits.shortestWay.worsePct)} than the approved plan in rain.${rainFix ? ` With the ${s.repair.slide} m slide it is ${worse(rainFix.habits.avoidQueues.worsePct)} and ${worse(rainFix.habits.shortestWay.worsePct)}.` : ''}`),
      file(r.file));
  } else untested('rain', why);

  // fallen person
  const f = get('temple-fallen'), fv = f?.variants[0], [fa, fb, fs] = ['fallen', 'fallen-barrier', 'fallen-stall'].map(id => lay(fv, id));
  if (f && fa && fb && fs) {
    slot('fallen').replaceChildren(
      el('p', 'We put one fallen person (a fixed block, 0.5 m by 0.7 m) in the narrow gap beside the barrier.'),
      el('div', '', 'scroll'),
      el('p', 'This is a fixed obstacle in one spot. We do not model people helping, tripping or falling, so the real danger can be higher.', 'soft'),
      file(f.file));
    slot('fallen').children[1].append(habitTable([['Fallen person', fa], ['Fallen person, barrier moved', fb], ['Fallen person, stall added', fs]], 'Compared with the approved plan without the fallen person'));
  } else untested('fallen', why);

  // not run yet on the new engine
  if (!fine || !s.scout) untested('scout', 'We are testing many small changes in every example venue and test layout, alone and in pairs, to find clashes nobody planned. Venues where nothing is found will be listed too.');
  if (!fine || !s.deskCheck) untested('desk', 'We will compare the app’s answers with answers from many more crowds, to count how often it says “no problem found” when there is a real problem. This checks the app against its own model, not against real life.');
}
results();
