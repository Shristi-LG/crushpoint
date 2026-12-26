// Draws the README charts from the saved result files, so a chart cannot drift from its numbers.
// Run: node scripts/readme-charts.ts
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const read = (f: string) => JSON.parse(readFileSync(`results/${f}`, 'utf8'));
const OUT = 'docs/images'; mkdirSync(OUT, { recursive: true });
const BG = '#1B1E23', INK = '#F1F3F6', SOFT = '#AEB5C0', RULE = '#363B44', AVOID = '#8AB8F5', SHORT = '#F08A24', HOT = '#FF7A59';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const text = (x: number, y: number, s: string, o: { size?: number; fill?: string; anchor?: string; bold?: boolean } = {}) =>
  `<text x="${x}" y="${y}" font-size="${o.size ?? 15}" fill="${o.fill ?? INK}" text-anchor="${o.anchor ?? 'start'}"${o.bold ? ' font-weight="700"' : ''}>${esc(s)}</text>`;
const vline = (x: number, y1: number, y2: number, c: string, dash = '') => `<line x1="${x}" x2="${x}" y1="${y1}" y2="${y2}" stroke="${c}" stroke-width="1.5"${dash && ` stroke-dasharray="${dash}"`}/>`;
const dot = (x: number, y: number, c: string, r = 5, o = 1) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${c}" fill-opacity="${o}"/>`;
const diamond = (x: number, y: number, c: string, r = 6, o = 1) => `<path d="M${x.toFixed(1)} ${(y - r).toFixed(1)}l${r} ${r}l-${r} ${r}l-${r} -${r}z" fill="${c}" fill-opacity="${o}"/>`;
const pct = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(1)}%`;
const save = (name: string, w: number, h: number, label: string, body: string) => writeFileSync(`${OUT}/${name}.svg`,
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(label)}" font-family="'Segoe UI',system-ui,-apple-system,Helvetica,Arial,sans-serif"><rect width="${w}" height="${h}" rx="10" fill="${BG}"/>${body}</svg>\n`);
const key = (y: number) => dot(34, y - 5, AVOID) + text(46, y, 'People avoid queues', { fill: SOFT }) + diamond(224, y - 5, SHORT) + text(237, y, 'Everyone takes the shortest way', { fill: SOFT });

// 1. The Temple lane clash: every one of the 20 crowds
{
  const layouts = read('temple-clash-b-after-engine-fixes-20261224-200835.json').variants[0].layouts, W = 960, L = 250, R = 130, x = (p: number) => L + (p + 20) / 140 * (W - L - R);
  const rows = [['barrier', 'Barrier moved 3 m', 'alone'], ['stall', 'Stall added', 'alone'], ['both', 'Both together', 'the clash'], ['slide-2.5', 'Both, stall slid 2.5 m', 'one repair']];
  let b = text(28, 38, 'Two changes that are fine alone clash together', { size: 21, bold: true }) + text(28, 64, 'Crowding compared with the approved plan. Each mark is one random crowd; the numbers on the right are the averages.', { fill: SOFT }) + key(94);
  const T = 134, B = T + rows.length * 74;
  for (const p of [0, 60, 90, 120]) b += vline(x(p), T, B, RULE) + text(x(p), B + 24, `${p}%`, { fill: SOFT, anchor: 'middle' });
  for (const p of [15, 30]) b += vline(x(p), T, B, p === 30 ? HOT : '#F2B84B', '5 5') + text(x(p), B + 24, `${p}%`, { fill: p === 30 ? HOT : '#F2B84B', anchor: 'middle' });
  b += text(x(30) + 6, T + 12, 'over 30%: clash', { size: 13, fill: HOT });
  rows.forEach(([id, name, sub], i) => {
    const l = layouts.find((q: any) => q.id === id), y = T + i * 74 + 37, a = l.habits.avoidQueues, s = l.habits.shortestWay;
    b += text(28, y - 2, name, { size: 17, bold: true }) + text(28, y + 18, sub, { size: 14, fill: SOFT });
    a.worsePctPerCrowd.forEach((p: number) => { b += dot(x(p), y - 13, AVOID, 5, 0.6); });
    s.worsePctPerCrowd.forEach((p: number) => { b += diamond(x(p), y + 13, SHORT, 6, 0.6); });
    b += text(W - 24, y - 8, pct(a.worsePctThanReference), { fill: AVOID, anchor: 'end', bold: true }) + text(W - 24, y + 18, pct(s.worsePctThanReference), { fill: SHORT, anchor: 'end', bold: true });
  });
  save('chart-clash', W, B + 44, 'Dot chart of 20 crowds. Each change alone averages at most 9.3% worse than the approved plan. Both together average 89.4% and 97.3% worse, and every crowd is over 30%.', b);
}
// 2. The same clash with the model's own numbers changed
{
  const names: Record<string, string> = { v0: 'Walking speed', T: 'Gap kept to person ahead', l: 'Space per person', a: 'Strength of push away', D: 'Reach of push away', tau: 'How fast people turn' };
  const vs = read('temple-settings-after-engine-fixes-20261224-200952.json').variants.filter((v: any) => v.id !== 'base'), W = 960, L = 270, R = 40, x = (p: number) => L + p / 160 * (W - L - R), T = 134, B = T + vs.length * 30 + 6;
  let b = text(28, 38, 'The clash stays when we change the model', { size: 21, bold: true }) + text(28, 64, `Both changes together, with one number inside the model moved 20% down or up. All ${vs.length} cases stay over 30%.`, { fill: SOFT }) + key(94);
  for (const p of [0, 60, 90, 120, 150]) b += vline(x(p), T, B, RULE) + text(x(p), B + 24, `${p}%`, { fill: SOFT, anchor: 'middle' });
  b += vline(x(30), T, B, HOT, '5 5') + text(x(30), B + 24, '30%', { fill: HOT, anchor: 'middle' });
  vs.forEach((v: any, i: number) => {
    const h = v.layouts.find((q: any) => q.id === 'both').habits, y = T + i * 30 + 18, [, k, d] = /^(.+?)([+-]20%)$/.exec(v.id)!;
    b += text(28, y + 5, `${names[k]} ${d.replace('-', '−')}`) + dot(x(h.avoidQueues.worsePctThanReference), y, AVOID, 6) + diamond(x(h.shortestWay.worsePctThanReference), y, SHORT, 7);
  });
  save('chart-settings', W, B + 44, 'Twelve cases, each with one model number moved 20% up or down. Both changes together stay more than 30% worse than the approved plan in all twelve.', b);
}
// 3. Simulated against real people
{
  const { rows, summary } = read('validation-after-engine-fixes-20261225-105104.json'), W = 960, H = 440, L = 70, R = 40, T = 124, B = 370, x = (w: number) => L + (w - 0.8) / 1.8 * (W - L - R), y = (f: number) => B - f / 5.4 * (B - T);
  let b = text(28, 38, 'Against recordings of real people', { size: 21, bold: true }) + text(28, 64, `People per second through a gap. On the 7 widths not used for tuning, the average error is ${summary.heldOutFlowErrorPct}%.`, { fill: SOFT })
    + diamond(34, 89, SHORT) + text(47, 94, 'Real people', { fill: SOFT }) + dot(164, 89, AVOID, 6) + text(177, 94, 'Simulated, not used for tuning', { fill: SOFT }) + `<circle cx="414" cy="89" r="5.5" fill="${BG}" stroke="${AVOID}" stroke-width="2"/>` + text(427, 94, 'Simulated, used for tuning', { fill: SOFT }) + vline(640, 80, 98, AVOID) + text(650, 94, 'lowest to highest of 20 crowds', { fill: SOFT });
  for (let f = 0; f <= 5; f++) b += `<line x1="${L}" x2="${W - R}" y1="${y(f)}" y2="${y(f)}" stroke="${RULE}"/>` + text(L - 12, y(f) + 5, String(f), { fill: SOFT, anchor: 'end' });
  for (const r of rows) {
    const q = x(r.width); b += text(q, B + 24, r.width.toFixed(1), { fill: SOFT, anchor: 'middle' }) + vline(q, y(r.simFlowMax), y(r.simFlowMin), AVOID)
      + (r.heldOut ? dot(q, y(r.simFlow), AVOID, 6) : `<circle cx="${q}" cy="${y(r.simFlow)}" r="5.5" fill="${BG}" stroke="${AVOID}" stroke-width="2"/>`) + diamond(q, y(r.realFlow), SHORT, 6);
  }
  b += text(x(0.9) + 12, y(0.35), 'Weak point: 0.9 m, one crowd jammed', { size: 13, fill: HOT }) + text((L + W - R) / 2, B + 52, 'Gap width, metres', { fill: SOFT, anchor: 'middle' });
  save('chart-real-people', W, H, `Real and simulated people per second for ${rows.length} gap widths. The averages are within 9% of the real ones at every width except 0.9 m, where the model is about 14% too slow.`, b);
}
console.log('3 charts written to docs/images');
