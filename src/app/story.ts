// The opening story: the Temple lane example told one page at a time. Every crowd on it is simulated live, and every
// answer comes from the real change test, run while the reader turns the pages. Nothing here is a saved or typed-in result.
import { desk } from './desk.ts';
import { applyChanges, type Change, type RepairAnswer, type TestResult } from '../sim/changes.ts';
import type { Layout } from '../sim/types.ts';
import { blankForm, headline, heldLine, talkTo, toChange, VERDICT } from './desk-text.ts';
import { READY, openReady } from './ready-events.ts';
import { draw } from './render.ts';
import { World } from './world.ts';

export type Leave = 'planner' | 'example' | 'own';
type Job<T> = { progress: number; result?: T; failed?: boolean };
type Shot = { caption: string; layout: Layout; before?: Layout };
interface Page { id: string; build(): Node[]; shots?: () => Shot[]; next: string }

const SPEED = 4, HEAD = 8; // the crowd plays at 4x, from 8 seconds in, so the page does not open on people standing still
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '', ...kids: Node[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; e.append(...kids); return e;
}
function btn(text: string, cls: string, on: () => void, id = '') { const b = el('button', cls, text); b.onclick = on; if (id) b.id = id; return b; }
const time = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** root: the story's section. leave: the reader is done, or wants something else. */
export function tellStory(root: HTMLElement, leave: (to: Leave) => void): { open(): void } {
  const plan1 = openReady(READY[0]).plan1, [stall, barrier] = READY[0].steps.map((s, i) => toChange({ ...blankForm(), ...s.form }, plan1, `story-${i}`));
  const withThese = (...c: Change[]) => applyChanges(plan1, c).layout;
  const people = plan1.spawns.reduce((s, q) => s + q.count, 0);
  const job = <T>(): Job<T> => ({ progress: 0 });
  let tests = { stall: job<TestResult>(), barrier: job<TestResult>(), both: job<TestResult>(), repair: job<RepairAnswer>() };
  let at = 0, guess = '', worlds: { world: World; canvas: HTMLCanvasElement; count: HTMLElement; before?: Layout }[] = [], playing = true, on = false, stop = new AbortController();

  // ---------- the real tests, one after another
  async function run<T>(j: Job<T>, go: (o: { onProgress: (v: number) => void; signal: AbortSignal }) => Promise<T>) {
    const signal = stop.signal; if (signal.aborted) return;
    j.failed = false; j.progress = 0;
    try { j.result = await go({ signal, onProgress: v => { j.progress = v; root.querySelectorAll('progress').forEach(b => { if (b.dataset.job === key(j)) b.value = v; }); } }); }
    catch (e) { if (signal.aborted) return; j.failed = true; console.error(e); } // the reader left: not a failure
    refresh();
  }
  const key = (j: Job<any>) => Object.entries(tests).find(([, v]) => v === j)?.[0] ?? '';
  async function runAll() {
    const t = tests;
    if (!t.stall.result) await run(t.stall, o => desk.testChange(plan1, [], stall, o));
    if (!t.barrier.result) await run(t.barrier, o => desk.testChange(plan1, [], barrier, o));
    if (!t.both.result) await run(t.both, o => desk.testChange(plan1, [stall], barrier, o));
    if (!t.repair.result) await run(t.repair, o => desk.findRepair(plan1, [stall, barrier], o));
  }
  /** An answer, or how far its test has got. */
  function answer(j: Job<TestResult>): HTMLElement {
    const box = el('div', 'answer'); box.dataset.answer = key(j); box.setAttribute('role', 'status');
    if (j.failed) box.append(el('p', '', 'This test stopped with an error.'), btn('Run it again', '', () => { void runAll(); refresh(); }));
    else if (!j.result) box.append(...waiting(j, 'Testing this now on 20 random crowds'));
    else box.append(el('p', `verdict ${j.result.verdict}`, VERDICT[j.result.verdict]), el('p', 'lead', headline(j.result)), el('p', 'small', heldLine(j.result)));
    return box;
  }
  function waiting(j: Job<any>, text: string) {
    const b = el('progress'); b.max = 1; b.value = j.progress; b.dataset.job = key(j); b.setAttribute('aria-label', text);
    return [el('p', '', `${text}. You can read on; the answer will wait for you.`), b];
  }
  /** Redraws the words of the page that is open, and leaves its running crowd alone. */
  function refresh() {
    if (!on) return;
    const open = root.querySelector<HTMLElement>('.leaf:last-child'); if (!open) return;
    const p = pages[at], had = open.dataset.shots, want = JSON.stringify(p.shots?.().map(s => s.layout) ?? []);
    if (had !== want) { show(at, false); return; } // the repair has been found, so its map can be drawn
    const focus = document.activeElement?.id; open.querySelector('.words')!.replaceChildren(...p.build()); if (focus) document.getElementById(focus)?.focus();
  }

  // ---------- the pages
  const h = (t: string) => { const e = el('h2', '', t); e.tabIndex = -1; return e; };
  const fine = (j: Job<TestResult>) => j.result?.verdict === 'noProblem';
  const repairText = () => { const r = tests.repair.result; return r && 'repair' in r ? r : null; };
  const pages: Page[] = [
    { id: 'cover', next: 'Start the story', shots: () => [{ caption: 'Temple lane, a made-up venue', layout: plan1 }], build: () => [
      h('Two small changes, one packed lane'),
      el('p', 'lead', 'Meena wants to sell flowers. The police want to move a barrier. Each one sounds fine, and nobody checks them together.'),
      el('p', '', 'CrushPoint does, before people arrive. This short story shows how. Its crowds and its answers are worked out in your browser while you read.')] },
    { id: 'plan', next: 'Meena arrives', shots: () => [{ caption: 'Plan 1, as approved', layout: plan1 }], build: () => [
      h('Everyone agreed on this plan'),
      el('p', 'lead', `${people} people leave a temple yard through one narrow lane. The barriers and the gate each have an owner. This is Plan 1.`),
      el('p', '', 'Each dot is a person. Red means packed tight: four or more people in one square metre. This plan already has a crowded spot, so the question is whether a change makes it worse.')] },
    { id: 'meena', next: 'The police arrive', shots: () => [{ caption: 'Plan 1 with the flower stall', layout: withThese(stall), before: plan1 }], build: () => [
      h('Meena adds a flower stall'),
      el('p', 'lead', 'It is small, 1 m by 2 m, and stands against the wall of the lane.'), answer(tests.stall)] },
    { id: 'police', next: 'Make a guess', shots: () => [{ caption: 'Plan 1 with the barrier moved', layout: withThese(barrier), before: plan1 }], build: () => [
      h('The police move a barrier'),
      el('p', 'lead', 'They shift the shoe-stall barrier 3 m along the lane. Meena’s stall is left out here, so this is the barrier on its own.'), answer(tests.barrier)] },
    { id: 'guess', next: 'Put them together', shots: () => [{ caption: 'Only the stall', layout: withThese(stall), before: plan1 }, { caption: 'Only the barrier', layout: withThese(barrier), before: plan1 }], build: () => {
      const pick = el('div', 'guesses'); pick.setAttribute('role', 'group'); pick.setAttribute('aria-label', 'Your guess');
      for (const [k, t] of [['stall', 'The stall'], ['barrier', 'The barrier'], ['neither', 'Neither, on its own']]) { const b = btn(t, '', () => { guess = k; refresh(); }, `guess-${k}`); b.setAttribute('aria-pressed', String(guess === k)); pick.append(b); }
      const done = tests.stall.result && tests.barrier.result, truth = done ? fine(tests.stall) && fine(tests.barrier) ? 'neither' : !fine(tests.stall) && !fine(tests.barrier) ? 'both' : fine(tests.stall) ? 'barrier' : 'stall' : '';
      const says = el('div', 'answer'); says.setAttribute('role', 'status');
      if (guess && !done) says.append(el('p', '', 'The tests are still running. Your guess is kept.'));
      else if (guess) says.append(el('p', 'verdict', guess === truth ? 'You are right.' : 'The tests disagree.'), el('p', '', `The stall: ${VERDICT[tests.stall.result!.verdict].toLowerCase()}, ${headline(tests.stall.result!).toLowerCase().replace('plan', 'Plan')}. The barrier: ${VERDICT[tests.barrier.result!.verdict].toLowerCase()}, ${headline(tests.barrier.result!).toLowerCase().replace('plan', 'Plan')}.`));
      return [h('Which one is the problem?'), el('p', 'lead', 'The same people walk in both maps. Watch them, then choose.'), pick, ...(guess ? [says] : [])]; } },
    { id: 'both', next: 'Find a way out', shots: () => [{ caption: 'Only the stall', layout: withThese(stall) }, { caption: 'Only the barrier', layout: withThese(barrier) }, { caption: 'Both', layout: withThese(stall, barrier) }], build: () => {
      const r = tests.both.result, who = r ? talkTo(r) : [], a = answer(tests.both);
      if (who.length) a.append(el('p', '', `Who needs to talk: ${who.join(' and ')}.`));
      return [el('div', '', '', h('Now both, on the same day'), el('p', 'lead', 'Same lane, same people, same moment. Now the stall and the barrier pinch the lane from both sides.')), a]; } },
    { id: 'repair', next: 'Your turn', shots: () => { const r = repairText(); return [{ caption: 'Both changes', layout: withThese(stall, barrier) }, ...(r ? [{ caption: 'With the repair', layout: withThese(stall, barrier, r.repair), before: withThese(stall, barrier) }] : [])]; }, build: () => {
      const j = tests.repair, r = repairText(), box = el('div', 'answer'); box.setAttribute('role', 'status');
      if (j.failed) box.append(el('p', '', 'The search stopped with an error.'), btn('Run it again', '', () => { void runAll(); refresh(); }));
      else if (!j.result) box.append(...waiting(j, 'Trying small moves to find one that works'));
      else if (r) box.append(el('p', 'verdict', r.repair.label), el('p', 'lead', `With it: ${VERDICT[r.result.verdict].toLowerCase()}, ${headline(r.result).replace(/^./, c => c.toLowerCase())}.`), ...(r.closeToLimit ? [el('p', '', 'It passes, but it is close to the limit.')] : []));
      else box.append(el('p', 'verdict', 'No repair found'), el('p', '', 'Don’t make the second change.'));
      return [h('Nobody has to pack up and leave'), el('p', 'lead', 'CrushPoint tries many small moves on the whole lane, and keeps the smallest one that passes.'), box]; } },
    { id: 'end', next: '', build: () => [
      h('Now check a plan of your own'),
      el('div', 'ways', '',
        way('Try it at the change desk', 'You enter Meena’s stall and the barrier yourself, and accept the repair.', () => close('example'), 'story-example'),
        way('Draw my own venue', 'Walls, gates, stalls and crowds, or trace over a floor plan.', () => close('own'), 'story-own'),
        way('Look around the planner', 'Four made-up venues to watch and fix.', () => close('planner'), 'story-planner')),
      el('p', '', 'A planning aid, not a safety certificate. It models calm walking, not pushing or panic, so real crowds can be more dangerous.'), proof()] },
  ];
  function way(title: string, text: string, go: () => void, id: string) { const b = btn('', 'way', go, id); b.append(el('b', '', title), el('span', '', text)); return b; }
  function proof() { const a = el('a', '', 'Does it work? See the evidence and the limits'); a.href = 'evidence.html'; a.target = '_blank'; a.rel = 'noopener'; return el('p', '', '', a); }

  // ---------- turning pages
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  function show(i: number, turn = true) {
    const back = i < at; at = i;
    const p = pages[i], shots = p.shots?.() ?? [], leaf = el('article', `leaf ${p.id}`), sheets = el('div', `sheets n${shots.length}`);
    leaf.dataset.shots = JSON.stringify(shots.map(s => s.layout));
    worlds = shots.map(s => {
      const canvas = el('canvas'), count = el('b'), world = new World(s.layout);
      while (world.sim.time < HEAD) world.step();
      canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', `${s.caption}, seen from above, with the crowd moving`);
      sheets.append(el('figure', '', '', el('figcaption', '', s.caption), canvas, el('p', 'count', '', count, document.createTextNode(' packed tight right now'))));
      return { world, canvas, count, before: s.before };
    });
    playing = true;
    leaf.append(el('div', 'words', '', ...p.build())); if (shots.length) { sheets.append(controls()); leaf.append(sheets); }
    const old = [...stage.children]; stage.append(leaf); leaf.scrollTop = 0;
    if (turn && !still() && old.length) { leaf.classList.add(back ? 'turn-back' : 'turn'); leaf.onanimationend = e => { if (e.target === leaf) { old.forEach(o => o.remove()); leaf.classList.remove('turn', 'turn-back'); } }; }
    else old.forEach(o => o.remove());
    foot(); root.dataset.page = p.id;
    if (turn) leaf.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  }
  function controls() {
    const c = el('div', 'controls'), pause = btn('Pause', 'quiet', () => { if (worlds.every(w => w.world.done)) show(at, false); else { playing = !playing; pause.textContent = playing ? 'Pause' : 'Play'; } }, 'story-pause');
    const clock = el('span', 'clock'); clock.id = 'story-clock';
    c.append(pause, clock); return c;
  }
  const stage = el('div', 'book'), nav = el('nav', 'turns'); nav.setAttribute('aria-label', 'Pages of the story');
  function foot() {
    const p = pages[at], back = btn('Back', 'quiet', () => show(at - 1), 'story-back'), dots = el('ol', 'dots');
    back.disabled = at === 0;
    pages.forEach((q, i) => { const b = btn('', '', () => { if (i !== at) show(i); }); b.setAttribute('aria-label', `Page ${i + 1} of ${pages.length}`); if (i === at) b.setAttribute('aria-current', 'page'); if (i <= at) b.className = 'read'; dots.append(el('li', '', '', b)); });
    nav.replaceChildren(back, dots, p.next ? btn(p.next, 'go', () => show(at + 1), 'story-next') : btn('Read it again', 'quiet', () => { guess = ''; show(0); }, 'story-again'));
  }
  const top = el('div', 'story-top', '', el('h1', '', 'CrushPoint'), btn('Skip to the planner', 'quiet', () => close('planner'), 'story-skip'));
  root.append(top, stage, nav);
  root.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowRight' && at < pages.length - 1) show(at + 1); else if (e.key === 'ArrowLeft' && at) show(at - 1);
  });

  // ---------- the running crowds
  let last = 0, owed = 0, said = 0;
  function frame(now: number) {
    if (!on) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (playing) {
      owed += dt * SPEED; const t0 = performance.now();
      while (owed >= 0.05 && performance.now() - t0 < 14) { for (const w of worlds) w.world.step(); owed -= 0.05; } // all crowds advance together, so the maps stay comparable
      if (owed > 0.1) owed = 0.1;
    }
    for (const { world, canvas, before } of worlds) {
      const w = canvas.clientWidth, hh = canvas.clientHeight, q = Math.min(2, devicePixelRatio || 1); if (!w || !hh) continue;
      if (canvas.width !== Math.round(w * q) || canvas.height !== Math.round(hh * q)) { canvas.width = Math.round(w * q); canvas.height = Math.round(hh * q); }
      const g = canvas.getContext('2d')!; g.setTransform(q, 0, 0, q, 0, 0); draw(g, w, hh, world, { before, small: worlds.length > 1 });
    }
    if (now - said > 200) {
      said = now; for (const w of worlds) w.count.textContent = String(w.world.packed);
      const c = document.getElementById('story-clock'), b = document.getElementById('story-pause');
      if (c && worlds.length) c.textContent = `${time(Math.max(...worlds.map(w => w.world.sim.time)))} after people start to leave`;
      if (b && worlds.every(w => w.world.done)) b.textContent = 'Play again';
    }
    requestAnimationFrame(frame);
  }
  function close(to: Leave) { on = false; stop.abort(); root.hidden = true; worlds = []; stage.replaceChildren(); leave(to); }
  return { open() {
    on = true; root.hidden = false; last = performance.now(); show(0, false); requestAnimationFrame(frame);
    stop = new AbortController(); void runAll(); // answers already found are kept
  } };
}
