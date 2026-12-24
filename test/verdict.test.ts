import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verdict, nextName } from '../src/app/verdict.ts';
import type { Found, Result } from '../src/sim/search.ts';
const res = (exposure: number, shortest: number, change = 0, left = 0): Result => ({ fix: { label: 'x', effort: 1, layout: { width: 10, height: 10, walls: [], exits: [], spawns: [] } }, exposure, shortest, clearTime: 60, left, change, unguided: change });
const found = (base: Result, ...best: Result[]): Found => ({ base, best, tried: 5 });
test('a tiny crowding score is never sold as a big gain', () => { assert.equal(verdict(found(res(2, 3), res(1, 2, -0.44))), 'calm'); });
test('low crowding only counts as calm if the shortest way is calm too', () => { assert.equal(verdict(found(res(4.7, 34.9), res(4, 34, -0.15))), 'spread'); });
test('people who cannot get out are never called calm', () => { assert.equal(verdict(found(res(1, 1, 0, 40))), 'none'); assert.equal(verdict(found(res(1, 1, 0, 40), res(1, 1, 0, 0))), 'good'); });
test('weak and strong fixes are told apart', () => {
  assert.equal(verdict(found(res(359, 360), res(335, 330, -0.07))), 'weak'); assert.equal(verdict(found(res(309, 328), res(70, 75, -0.77))), 'good'); assert.equal(verdict(found(res(60, 63))), 'none');
});
test('new barricades get the next free letter', () => {
  const w = (name: string) => ({ x1: 0, y1: 0, x2: 1, y2: 0, kind: 'barricade' as const, name });
  assert.equal(nextName([], 'gate'), 'gate A'); assert.equal(nextName([w('barricade A'), w('Barricade B')], 'barricade'), 'barricade C');
  assert.equal(nextName(Array.from({ length: 26 }, (_, i) => w('barricade ' + String.fromCharCode(65 + i))), 'barricade'), 'barricade A2');
});
