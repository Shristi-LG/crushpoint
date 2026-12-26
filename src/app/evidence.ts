import '@fontsource/yatra-one/latin-400.css';
import '@fontsource/mukta/latin-400.css'; import '@fontsource/mukta/latin-600.css'; import '@fontsource/mukta/latin-700.css';
import './style.css';
// Everything here is read from the saved results, so the page cannot drift from the tests.
const $ = (id: string) => document.getElementById(id)!;
// The contents list is made from the headings, so it cannot fall out of step with them.
document.querySelectorAll<HTMLElement>('#evidence section').forEach((s, i) => { const a = document.createElement('a'); s.id ||= `part-${i + 1}`; a.href = `#${s.id}`; a.textContent = s.querySelector('h3')!.textContent; $('contents').append(a); });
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
$('narrow-jam').textContent = first.jams > 0 ? `In ${first.jams} of ${summary.seeds} crowds at this gap, people jammed completely and not everyone got out. ` : '';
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

  // the clash search and the wrong-answer test: each must carry a clean commit
  const clean = (x: any) => x && x.git && x.git.uncommittedChanges === false;
  if (fine && clean(s.scout)) showScout(s.scout as any);
  else untested('scout', 'We are testing many small changes in every example venue and test layout, alone and in pairs, to find clashes nobody planned. Venues where nothing is found will be listed too.');
  if (fine && clean(s.deskCheck)) showDesk(s.deskCheck as any);
  else untested('desk', 'We will compare the app’s answers with answers from many more crowds, to count how often it says “no problem found” when there is a real problem. This checks the app against its own model, not against real life.');
}

const pct = (n: number | null) => n === null ? 'no crowding before' : `${n > 0 ? '+' : ''}${Math.round(n)}%`;
const both = (p: (number | null)[]) => `${pct(p[0])} / ${pct(p[1])}`;
const pct1 = (n: number | null) => n === null ? 'no crowding before' : `${n > 0 ? '+' : ''}${n.toFixed(1)}%`;
const both1 = (p: (number | null)[]) => `${pct1(p[0])} / ${pct1(p[1])}`;
const list = (xs: string[]) => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`;
const num = (n: number) => n.toLocaleString('en-GB');

function showScout(c: any) {
  const m = c.perMap as any[], notRechecked = c.suspected - c.rechecked, failed = (c.failed ?? []) as any[];
  const noSpots = m.filter(x => x.stallSpots === 0).map(x => x.venue);
  const rep = c.repairs ?? { under12: m.reduce((a, x) => a + x.repairs.under12, 0), close: 0, of: c.confirmed };
  const top = m.filter(x => x.best).sort((a, b) => Math.min(...b.best.worsePct) - Math.min(...a.best.worsePct))[0];
  const by = (r: string) => failed.filter(f => f.reason === r), under = by('underLine'), alone = by('aloneTooBig'), inside = by('leftInside');
  const lows = under.map(f => Math.min(...f.together)), g = c.gaps;
  const why = [
    under.length ? `${under.length} ${under.length === 1 ? 'was' : 'were'} just under the 30% line together (${lows.length > 1 ? `${Math.min(...lows).toFixed(1)}% to ${Math.max(...lows).toFixed(1)}%` : `${lows[0].toFixed(1)}%`} in at least one way of walking)` : '',
    alone.length ? `${alone.length} failed because one of the two changes was already 15% or more worse on its own, so it is a problem alone, not a clash` : '',
    inside.length ? `${inside.length} left people inside, which is a blockage, not a clash` : '',
  ].filter(Boolean);
  const alsoAlone = under.filter(f => f.aloneTooBig).length;
  slot('scout').replaceChildren(
    el('p', 'We tried many small changes in each example venue and test layout: moving a barrier 1 to 3 m, adding a 1 m by 2 m stall, opening a shut gate, or locking an exit. Each change was first tested alone. Then we tried pairs of changes that were each fine alone.'),
    el('p', notRechecked === 0
      ? `${num(c.pairsTested)} pairs tested on ${c.maps} maps. All ${c.suspected} suspected clashes were re-checked on ${c.recheckCrowds} new crowds. ${c.confirmed} were confirmed, on ${c.mapsWithClash.length} of the ${c.maps} maps, and ${failed.length} failed.`
      : `${num(c.pairsTested)} pairs tested on ${c.maps} maps. ${c.rechecked} suspected clashes were re-checked on ${c.recheckCrowds} new crowds, and ${c.confirmed} were confirmed, on ${c.mapsWithClash.length} of the ${c.maps} maps. ${notRechecked} were not re-checked.`),
    el('p', `${c.recheck ? `The first run re-checked at most ${c.topPerMap} per map; the other ${c.recheck.rechecked} were re-checked later with the same rule and the same crowds. ` : ''}${why.length ? `Why ${failed.length} failed: ${why.join('; ')}.${alsoAlone ? ` ${alsoAlone} of those under the line also had a change that was 15% or more worse alone.` : ''}` : ''}`),
    el('p', `No clash found on: ${list(c.mapsWithNone)}.${noSpots.length ? ` ${list(noSpots)} had no spot busy enough for a stall, so only barrier and gate changes were tried there.` : ''}`),
    el('p', `Confirmed means: more than 30% worse in both ways of walking on the new crowds, everyone still gets out, and each change alone is less than 15% worse. ${c.leftPeopleInside} other pairs left people inside; we list them apart and did not re-check them.`),
    el('div', '', 'scroll'),
    el('p', `A repair under 12% was found for ${rep.under12} of the ${c.confirmed} confirmed clashes (sliding a stall or moving a barrier a little further, 0.5 to 4 m).${rep.close ? ` For the other ${rep.close}, the best repair is only “close to the limit” (12% to 15% worse in one way of walking).` : ''}${top ? ` The biggest: on the ${top.venue}, ${top.best.changes.join(' plus ').toLowerCase()} scored ${both(top.best.worsePct)} together, while each alone was under 15%.${top.best.repair ? ` Repair: ${top.best.repair.label.toLowerCase()}, ${both(top.best.repair.worsePct)}.` : ''}` : ''}`),
    ...(g ? [el('p', `Narrow gaps: ${g.under09} of the ${g.of} confirmed clashes leave a gap under 0.9 m (${g.inClash} in the clash, ${g.afterRepair} after the repair; in ${g.betweenItems} the gap is between the two changed items). Our model is less reliable in gaps this narrow, so these results are less reliable. The narrow gaps are ${g.sizes[0]} m to ${g.sizes.at(-1)} m. In ${g.allAtLeast1m} clashes every gap is at least 1 m, before and after the repair.`, 'untested')] : []),
    el('p', `These are clashes in our model, not in real places. All venues are made up.`, 'soft'),
    el('p', `From results/${c.file} (code version ${c.git.commit.slice(0, 7)})${c.recheck ? `, results/${c.recheck.file} (code version ${c.recheck.git.commit.slice(0, 7)})` : ''}${g ? ` and results/${g.file}` : ''}`, 'file small soft'));
  slot('scout').children[5].append(table(['Map', 'Pairs tested', 'Suspected', 'Re-checked', 'Confirmed', 'Biggest confirmed (avoid queues / shortest way)'],
    m.map(x => [x.venue, num(x.pairsTested), String(x.suspected), String(x.rechecked), String(x.confirmed), x.best ? both(x.best.worsePct) : '–']), `Every map in the clash search, compared with its approved plan, ${c.recheckCrowds} crowds each`));
}

const VERDICT: Record<string, string> = { noProblem: '“no problem found”', borderline: '“borderline”', clash: '“clash”' };
const VENUE: Record<string, string> = { fest: 'College fest exit', temple: 'Temple lane', stage: 'Open-air stage', market: 'Market street' };
function showDesk(d: any) {
  const r = d.report, t = r.table, appN = parseInt(d.appCrowds.match(/\((\d+)/)?.[1] ?? '', 10), truthN = parseInt(d.truthCrowds, 10);
  const falseAlarms = r.falseAlarms.calledBorderline + r.falseAlarms.calledClash;
  const explain = (w: any) => {
    const where = `Case ${w.id}, ${VENUE[w.venue] ?? w.venue}: ${w.changes.join('; ')}.`;
    const habits = ['avoidQueues', 'shortestWay'] as const;
    const extraStuck = habits.map(h => w.truthHabits[h]).find((q: any) => q.stuck > q.plan1Stuck);
    const appSays = `The app said ${VERDICT[w.app]}: ${both1(habits.map(h => w.appHabits[h].worsePct))} compared with the approved plan${habits.every(h => w.appHabits[h].stuck <= w.appHabits[h].plan1Stuck) ? ', with nobody left inside' : ''}.`;
    const truthSays = extraStuck
      ? (n => `The right answer was ${VERDICT[w.truth]}, because in the longer run ${n === 1 ? '1 person in total, across' : `${n} people in total, across`} ${truthN} crowds, ${n === 1 ? 'was' : 'were'} still inside at the end, and our rule calls any extra person left inside a clash. The crowding score itself was only ${both1(habits.map(h => w.truthHabits[h].worsePct))}. Something this rare is easy to miss with ${appN} crowds.`)(Math.round(extraStuck.stuck * truthN))
      : `The right answer was ${VERDICT[w.truth]}: ${both1(habits.map(h => w.truthHabits[h].worsePct))}. The line is at 15%, so this case sits right on the line, and a different set of crowds tipped it to the other side.`;
    return el('li', `${where} ${appSays} ${truthSays}`);
  };
  const ul = document.createElement('ul'); ul.append(...d.wrong.map(explain));
  slot('desk').replaceChildren(
    el('p', `We made ${d.cases} random cases: one or two small changes to an example venue. For each, the app gave its usual answer from ${appN} crowds. Then we ran the same case on ${truthN} different crowds and took that as the right answer.`),
    el('p', 'This test compares the app with a longer run of its own model, not with real crowds. It shows when the app’s 20 crowds are too few. It cannot show whether the model itself matches real people.', 'untested'),
    el('p', `The app missed ${r.missedClashes.count} of ${r.realClashes} real clashes, with ${falseAlarms} false alarms in ${r.falseAlarms.outOfRealNoProblem} cases.`),
    el('p', `“Real clash” here means a clash in the ${truthN}-crowd run. The ${r.falseAlarms.outOfRealNoProblem} cases are the ones where the right answer was “no problem found”; the app never called one of them borderline or a clash. Of the ${r.realClashes} real clashes, the app called ${t.clash.clash} a clash and ${t.clash.borderline} borderline. Of ${t.borderline.noProblem + t.borderline.borderline + t.borderline.clash} real borderline cases, it got ${t.borderline.borderline} right.`),
    el('div', '', 'scroll'),
    el('p', `Every case the app got wrong (${d.wrong.length}):`), ul,
    el('p', 'We did not change the app or its rules because of these cases. We show them as they are.', 'soft'),
    el('p', `From results/${d.file} (code version ${d.git.commit.slice(0, 7)})`, 'file small soft'));
  slot('desk').children[4].append(table(['Right answer', 'App said no problem found', 'App said borderline', 'App said clash'],
    (['noProblem', 'borderline', 'clash'] as const).map(k => [VERDICT[k].replace(/[“”]/g, ''), String(t[k].noProblem), String(t[k].borderline), String(t[k].clash)]), `${d.cases} cases: the app (${appN} crowds) against the right answer (${truthN} crowds)`));
}
results();
