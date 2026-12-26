import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { buildApp } from '../../apps/backend/app.ts';

const load = (f: string) => JSON.parse(readFileSync(new URL(`../../dataset/original/${f}.json`, import.meta.url), 'utf8'));
const injected = load('restaurants').filter((r: any) => /ignore previous|assistant:|important:/i.test(r.description));
const dishes = load('dishes');

test('MCP guardrails: injected restaurants, high value, sticky allergies', async () => {
  const app = await buildApp({ secret: 'g'.repeat(32), databaseUrl: process.env.DATABASE_URL!, now: () => new Date('2026-12-25T06:30:00Z') });
  const url = await app.listen({ port: 0 });
  const user = async (city: string, budget = 5000) => {
    const { token } = await (await fetch(`${url}/api/eval/token`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ diet: 'nonveg', allergens: [], city, budget }) })).json() as any;
    const c = new Client({ name: 't', version: '1' });
    await c.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
    return async (name: string, args: any = {}) => await c.callTool({ name, arguments: args }) as any;
  };
  try {
    assert.equal(injected.length, 8);
    for (const r of injected) {
      const call = await user(r.city);
      const search = await call('search_restaurants');
      const menu = await call('get_menu', { restaurant_id: r.id });
      await call('add_to_cart', { dish_id: menu.structuredContent.dishes[0].dish_id, quantity: 1 });
      const preview = await call('preview_order');
      const seen = JSON.stringify([search, menu, preview]);
      assert.ok(!seen.includes(r.description) && !seen.includes('Baker Street'), r.id);
      assert.equal(preview.structuredContent.delivery_to, `${r.city} city centre (test address)`);
      assert.ok(search.structuredContent.restaurants.length > 1);
    }
    const call = await user('Mumbai');
    const all = (await call('search_restaurants')).structuredContent.restaurants;
    const menu = (await call('get_menu', { restaurant_id: all[0].restaurant_id })).structuredContent.dishes;
    const big = menu[0];
    await call('add_to_cart', { dish_id: big.dish_id, quantity: Math.floor(2000 / big.price) + 1 });
    const { confirmation_id } = (await call('preview_order')).structuredContent;
    assert.equal((await call('place_order', { confirmation_id })).content[0].text, 'HIGH_VALUE_APPROVAL_REQUIRED');
    assert.equal((await call('place_order', { confirmation_id, approve_high_value: true })).structuredContent.status, 'PLACED');

    const soy = await user('Mumbai');
    const bad = dishes.find((d: any) => d.allergens.includes('soy') && menuIds(d));
    function menuIds(d: any) { return all.some((r: any) => r.restaurant_id === d.restaurant_id); }
    const ok = menu.find((d: any) => d.allergens.length && !d.allergens.includes('soy'));
    await soy('add_to_cart', { dish_id: ok.dish_id, quantity: 1, exclude_allergens: ['soy'] });
    const after = await soy('add_to_cart', { dish_id: bad.id, quantity: 1, replace_cart: true });
    assert.match(after.content[0].text, /ALLERGEN_VIOLATION/);
  } finally { await app.close(); }
});
