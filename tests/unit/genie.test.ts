import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGenie } from '../../packages/agent/genie.ts';

test('orders only after yes; a changed request withdraws the preview; large orders need two', async () => {
  const placed: any[] = [];
  const genie = createGenie(async (name, args: any) => {
    if (name === 'place_order') placed.push(args);
    const data: any = { view_cart: { items: [{ dish_id: 'D1' }] }, place_order: { order_id: 'o', status: 'PLACED' },
      preview_order: { confirmation_id: 'c', needs_high_value_approval: true, items: [], total: 2500 } }[name as string] ?? {};
    return { ok: true, data, error: '' };
  });
  await genie('make it two');
  await genie('something nice');
  await genie('yes');
  assert.equal(placed.length, 0);
  await genie('make it two');
  await genie('yes');
  assert.equal(placed.length, 0);
  await genie('yes');
  assert.deepEqual(placed, [{ confirmation_id: 'c', approve_high_value: true }]);
});
