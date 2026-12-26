import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGenie, parseGemini } from '../../packages/agent/genie.ts';
import { cartReply } from '../../apps/backend/chat.ts';

test('orders only after yes; a changed request withdraws the preview; large orders need two', async () => {
  const placed: any[] = [];
  const genie = createGenie(async (name, args: any) => {
    if (name === 'place_order') placed.push(args);
    const data: any = { view_cart: { items: [{ dish_id: 'D1' }] }, place_order: { order_id: 'o', status: 'PLACED' },
      preview_order: { confirmation_id: 'c', needs_high_value_approval: true, items: [], total: 2500 } }[name as string] ?? {};
    return { ok: true, data, error: '' };
  });

  test('Gemini parser ignores generic meal phrases as dish names', async () => {
    const originalFetch = globalThis.fetch, originalModel = process.env.MODEL_NAME, originalKey = process.env.GOOGLE_API_KEY;
    globalThis.fetch = async () => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ dish: 'vegetarian dinner' }) }] } }]
    }), { status: 200, headers: { 'content-type': 'application/json' } });
    process.env.MODEL_NAME = 'test';
    process.env.GOOGLE_API_KEY = 'test';
    try {
      const want = await parseGemini('a vegetarian dinner without dairy under 350');
      assert.equal(want.dish, undefined);
      assert.equal(want.budget, 350);
      assert.deepEqual(want.exclude_allergens, ['dairy']);
    } finally {
      globalThis.fetch = originalFetch;
      if (originalModel === undefined) delete process.env.MODEL_NAME; else process.env.MODEL_NAME = originalModel;
      if (originalKey === undefined) delete process.env.GOOGLE_API_KEY; else process.env.GOOGLE_API_KEY = originalKey;
    }
  });

  test('show-cart reply uses the latest server cart snapshot', () => {
    const cart = { items: [{ quantity: 1, name: 'Chole Bhature (Special)' }], total: 286 };
    assert.equal(cartReply('show my cart', 'Your cart is empty.', cart),
      'Your cart: 1 x Chole Bhature (Special). Total ₹286.');
    assert.equal(cartReply('something spicy under 300', 'This would replace your cart.', cart),
      'This would replace your cart.');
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
