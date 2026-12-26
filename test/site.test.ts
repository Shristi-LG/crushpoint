import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { MAPS, CHECKS } from '../src/site/proof.js';
import { VENUES } from '../src/site/venues.js';

const read = (f: string) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const pages = ['index.html', 'app.html', 'evidence.html'], page = read('index.html');
/** Where the browser is sent when the front door opens with this hash. */
const sentTo = (hash: string) => { let to = ''; vm.runInNewContext(read('public/old-links.js'), { location: { hash, replace: (u: string) => { to = u; } } }); return to; };

test('old plan links and printed QR codes still open their plan', () => {
  assert.equal(sentTo('#z=abc-_1'), 'app.html#z=abc-_1'); assert.equal(sentTo('#v=abc'), 'app.html#v=abc');
  for (const h of ['', '#temple', '#guide', '#evidence']) assert.equal(sentTo(h), '');
});
test('every page is built, and the new page obeys the security header', () => {
  for (const p of pages) assert.ok(read('vite.config.ts').includes(`'${p}'`), p);
  assert.doesNotMatch(page, /\sstyle="|<style|\son[a-z]+="|<script(?![^>]*\ssrc=)/); assert.doesNotMatch(read('src/site/app.js') + read('src/site/pages.js'), /\sstyle="/);
  assert.doesNotMatch(page, /<(?:script|link|img)[^>]+(?:src|href)="https?:/);
});
test('links and pictures on the landing page lead somewhere', () => {
  const views = ['home', 'guide', 'evidence', 'temple', 'stage', 'market', 'fest', 'own'];
  for (const [, h] of page.matchAll(/href="#([a-z]+)"/g)) assert.ok(views.includes(h), h);
  for (const [, f] of page.matchAll(/<img src="\.\/([^"]+)"/g)) assert.ok(existsSync(new URL('../' + f, import.meta.url)), f);
});
test('the 200 squares match the saved result file', () => {
  const file = JSON.parse(read('results/desk-check-after-engine-fixes-20261225-032322.json')), K: Record<string, number> = { noProblem: 0, borderline: 1, clash: 2 };
  assert.deepEqual(CHECKS.map((c: any[]) => c.slice(0, 4)), file.cases.map((c: any) => [c.id, c.venue, K[c.app], K[c.truth]]));
  assert.equal(CHECKS.filter((c: any[]) => c[2] === c[3]).length, 198); assert.equal(CHECKS.filter((c: any[]) => c[3] === 2).length, 56); assert.equal(CHECKS.filter((c: any[]) => c[3] === 2 && c[2] !== 2).length, 1);
});
test('the 13 maps add up to the numbers we quote', () => {
  const sum = (k: string) => MAPS.reduce((n: number, m: any) => n + m[k], 0); assert.equal(MAPS.length, 13); assert.equal(sum('pairs'), 4431); assert.equal(sum('found'), 46); assert.equal(MAPS.filter((m: any) => m.found).length, 8);
});
test('the example venues show the numbers in the saved result files', () => {
  const saved = JSON.parse(read('results/site-examples-after-engine-fixes-20261226-192043.json')).steps, screen = JSON.parse(read('results/temple-example-browser-edge-20261226-121012.json')).onScreen;
  const sha = (l: unknown) => createHash('sha256').update(JSON.stringify(l)).digest('hex'), WORDS: Record<string, string> = { noProblem: 'No problem found', borderline: 'Borderline', clash: 'Clash' };
  const shown = (VENUES as any[]).flatMap(v => v.steps.map((s: any, i: number) => ({ v, s, i }))).filter(q => q.s.pct !== undefined);
  assert.equal(shown.length, 12); assert.equal(saved.length, 12);
  for (const { v, s, i } of shown) {
    const at = `${v.name}, ${s.name}`, r = saved.find((q: any) => q.venue === v.id && q.step === i); assert.ok(r, at);
    assert.equal(sha(v.steps[0].lay), r.plan1Sha, at); assert.equal(sha(s.lay), r.layoutSha, at); assert.equal(s.verdict, r.result.verdict, at);
    // Temple lane steps 1 and 2 show what the app shows in a browser, about one point away from Node.
    const b = v.id === 'temple' && i < 3 ? screen[`step${i}`] : null;
    if (b) { assert.equal(`${s.pct}% worse than Plan 1`, b.shown, at); assert.equal(WORDS[s.verdict], b.verdict, at); }
    else assert.equal(Math.round(s.pct), Math.round(r.result.worsePct), at);
  }
});
test('the page never promises safety', () => { assert.doesNotMatch(page + read('src/site/pages.js'), /prevents stampedes|\bis safe\b(?<!mean the venue is safe)|certified/i); });
