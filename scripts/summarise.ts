// Makes a new small summary file for the trust page from the NEWEST saved file of each set with one tag,
// so re-running one set does not mean re-running them all. Never changes an old file.
//
// Usage: node scripts/summarise.ts --tag after-engine-fixes [--out results]
import { parseArgs } from 'node:util';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sets } from './result-sets.ts';
import { saveNew, stamp } from './results-lib.ts';
import { compact, summarise } from './results-summary.ts';
import { BORDERLINE, MARGIN } from './results-all-lib.ts';

const { values: o } = parseArgs({ options: { tag: { type: 'string' }, out: { type: 'string', default: 'results' } } });
if (!o.tag) { console.error('Give --tag, for example --tag after-engine-fixes'); process.exit(1); }
const dir = o.out!, names = readdirSync(dir);
// File names are <set>-<tag>-<yyyymmdd-hhmmss>[-n].json, so the newest sorts last.
const newest = (prefix: string) => names.filter(n => n.endsWith(".json") && n.startsWith(`${prefix}-${o.tag}-`) && /^\d{8}-\d{6}/.test(n.slice(prefix.length + o.tag!.length + 2))).sort().at(-1);
const index = newest('all');
if (!index) { console.error(`No index file all-${o.tag}-*.json in ${dir}`); process.exit(1); }
const files = sets().map(s => newest(s.id)).filter((n): n is string => !!n).map(n => ({ path: join(dir, n), file: JSON.parse(readFileSync(join(dir, n), 'utf8')) }));
const repair = JSON.parse(readFileSync(join(dir, index), 'utf8')).repair;
const scoutName = newest('scout'), scout = scoutName ? { path: join(dir, scoutName), file: JSON.parse(readFileSync(join(dir, scoutName), 'utf8')) } : null;
// The re-check of the suspected clashes the first run left out (with repairs), and the narrow-gap count: the totals files
// only, not the per-map files (those have the map's name before the time).
const load = (n: string | undefined) => n ? { path: join(dir, n), file: JSON.parse(readFileSync(join(dir, n), 'utf8')) } : null;
const recheck = load(newest('recheck-repairs')), gaps = load(newest('gaps'));
const deskName = newest('desk-check'), desk = deskName ? { path: join(dir, deskName), file: JSON.parse(readFileSync(join(dir, deskName), 'utf8')) } : null;
const path = saveNew(dir, ['summary', o.tag, stamp(new Date())].join('-'), compact(summarise(files, {
  tag: o.tag, index: join(dir, index), repair, repairRule: `Smallest slide under ${MARGIN}% in both habits; else under ${BORDERLINE}% (close to the limit); else none.`, scout, desk, recheck, gaps,
})));
console.log(`Used: ${[index, ...files.map(f => f.path), ...(scout ? [scout.path] : []), ...(desk ? [desk.path] : []), ...(recheck ? [recheck.path] : []), ...(gaps ? [gaps.path] : [])].join(', ')}\nSaved ${path}`);
