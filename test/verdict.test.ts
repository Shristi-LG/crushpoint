import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextName } from '../src/app/verdict.ts';
test('new barricades get the next free letter', () => {
  const w = (name: string) => ({ x1: 0, y1: 0, x2: 1, y2: 0, kind: 'barricade' as const, name });
  assert.equal(nextName([], 'gate'), 'gate A'); assert.equal(nextName([w('barricade A'), w('Barricade B')], 'barricade'), 'barricade C');
  assert.equal(nextName(Array.from({ length: 26 }, (_, i) => w('barricade ' + String.fromCharCode(65 + i))), 'barricade'), 'barricade A2');
});
