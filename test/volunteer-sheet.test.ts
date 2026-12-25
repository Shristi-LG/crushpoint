import { test } from 'node:test';
import assert from 'node:assert/strict';
import { qrSquares } from '../src/app/volunteer-sheet.ts';
import { packPlan } from '../src/app/plan-link.ts';
import { READY, openReady } from '../src/app/ready-events.ts';
test('the QR code on the printed sheet is not empty, and changes with the plan', async () => {
  const codes: string[] = [];
  for (const r of READY) {
    const link = 'https://crushpoint.example/#z=' + await packPlan(openReady(r).plan1), q = qrSquares(link);
    assert.ok(q, `${r.id}: no QR code`);
    // Even the largest code of size n holds under n * n bits, so a code smaller than this cannot hold the link.
    assert.ok(q.size ** 2 > link.length * 8, `${r.id}: ${q.size} squares a side is too small for ${link.length} characters`);
    const share = q.dark.length / q.size ** 2;
    assert.ok(share > 0.35 && share < 0.65, `${r.id}: ${Math.round(share * 100)}% of the squares are dark`);
    // The three corner marks a phone looks for: a 7 x 7 ring with a solid middle.
    const dark = new Set(q.dark.map(([y, x]) => `${y},${x}`));
    for (const [y, x] of [[0, 0], [0, q.size - 7], [q.size - 7, 0]]) for (let i = 0; i < 7; i++) {
      assert.ok(dark.has(`${y},${x + i}`) && dark.has(`${y + 6},${x + i}`) && dark.has(`${y + i},${x}`) && dark.has(`${y + 3},${x + 3}`), `${r.id}: corner mark missing`);
    }
    codes.push(JSON.stringify(q.dark));
  }
  assert.equal(new Set(codes).size, READY.length);
});
test('a plan too big for a QR code gives none, so the sheet can say so', () => {
  assert.equal(qrSquares('x'.repeat(5000)), null);
});
