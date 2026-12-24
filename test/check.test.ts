import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanLayout, problems, resize, MAX_PEOPLE } from '../src/sim/check.ts';
import { VENUES } from '../src/app/venues.ts';
test('example venues survive cleaning unchanged', () => { for (const v of VENUES) assert.deepEqual(cleanLayout(JSON.parse(JSON.stringify(v.layout))), v.layout); });
test('junk is rejected', () => { for (const j of [null, 5, 'x', {}, { walls: [] }]) assert.equal(cleanLayout(j), null); });
test('hostile values are clamped', () => {
  const l = cleanLayout({ width: 1e9, height: NaN, walls: [{ x1: -5, y1: 'a', x2: 1e9, y2: 3, kind: 'evil', name: 7 }, null], exits: [{ x: 1e9, y: 0, w: 9e9, h: -4 }], spawns: [{ x: 0, y: 0, w: 5, h: 5, count: 1e9 }, { x: 0, y: 0, w: 5, h: 5, count: 50 }] })!;
  assert.equal(l.width, 120); assert.equal(l.height, 30); assert.deepEqual(l.walls, [{ x1: 0, y1: 0, x2: 120, y2: 3 }]);
  assert.ok(l.exits[0].x + l.exits[0].w <= 120 && l.exits[0].h === 1);
  assert.equal(l.spawns.reduce((s, q) => s + q.count, 0), MAX_PEOPLE);
});
test('problems are explained', () => {
  assert.equal(problems(100, 100, 0, 1).length, 0); assert.equal(problems(100, 80, 80, 1).length, 2); assert.match(problems(10, 10, 10, 0)[0], /exit/);
});
test('resizing never moves or squashes anything drawn', () => {
  for (const { layout: l } of VENUES) for (const [w, h] of [[10, 10], [l.width - 5, l.height], [l.width, l.height - 5], [120, 120]]) {
    const r = resize(l, w, h);
    assert.deepEqual([r.walls, r.exits, r.spawns], [l.walls, l.exits, l.spawns]); assert.deepEqual(cleanLayout(r), r);
  }
});
test('resizing shrinks to what is drawn, grows freely and keeps the size limits', () => {
  const l = { width: 40, height: 30, walls: [{ x1: 2, y1: 2, x2: 20.5, y2: 12 }], exits: [], spawns: [] };
  assert.equal(resize(l, 25, 30).width, 25); assert.equal(resize(l, 15, 30).width, 21); assert.equal(resize(l, 40, 5).height, 12);
  assert.equal(resize(l, 60, 30).width, 60); assert.equal(resize(l, 999, 30).width, 120); assert.equal(resize({ ...l, walls: [] }, 1, 1).height, 10);
});
