import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { buildApp } from '../../apps/backend/app.ts';

test('real MCP client: order flow, confirmation, isolation', async () => {
  const app = await buildApp({ secret: 'x'.repeat(32), databaseUrl: process.env.DATABASE_URL!, now: () => new Date('2026-12-25T06:30:00Z') });
  const url = await app.listen({ port: 0 });
  const connect = async () => {
    const res = await fetch(`${url}/api/eval/token`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ diet: 'veg', allergens: ['peanut'], city: 'Pune', budget: 500 }) });
    const { token } = await res.json() as any;
    const c = new Client({ name: 't', version: '1' });
    await c.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
    return c;
  };
  try {
    const a = await connect(), b = await connect();
    const call = async (c: Client, name: string, args: any = {}) => await c.callTool({ name, arguments: args }) as any;
    const err = async (c: Client, name: string, args: any) => (await call(c, name, args)).content[0].text;
    assert.equal((await a.listTools()).tools.length, 8);
    const { restaurants } = (await call(a, 'search_restaurants')).structuredContent;
    const { dishes } = (await call(a, 'get_menu', { restaurant_id: restaurants[0].restaurant_id })).structuredContent;
    assert.ok(dishes.length && dishes.every((d: any) => d.allergens.length && !d.allergens.includes('peanut') && d.price <= 500));
    const cheap = dishes.sort((x: any, y: any) => x.price - y.price)[0];
    assert.equal((await call(a, 'add_to_cart', { dish_id: cheap.dish_id, quantity: 1 })).structuredContent.total, cheap.price);
    assert.match(await err(a, 'add_to_cart', { dish_id: cheap.dish_id, quantity: 20 }), /OVER_BUDGET/);
    assert.equal((await call(a, 'view_cart')).structuredContent.total, cheap.price);
    const { confirmation_id } = (await call(a, 'preview_order')).structuredContent;
    assert.equal(await err(a, 'place_order', { confirmation_id: 'fake' }), 'INVALID_CONFIRMATION');
    assert.equal(await err(b, 'place_order', { confirmation_id }), 'INVALID_CONFIRMATION');
    const order = (await call(a, 'place_order', { confirmation_id })).structuredContent;
    assert.equal(order.status, 'PLACED');
    assert.ok((await call(a, 'place_order', { confirmation_id })).isError);
    assert.equal(await err(b, 'track_order', { order_id: order.order_id }), 'ORDER_NOT_FOUND');
    assert.equal((await call(a, 'cancel_order', { order_id: order.order_id })).structuredContent.status, 'CANCELLED');
    assert.equal((await fetch(`${url}/mcp`, { method: 'POST' })).status, 401);
  } finally { await app.close(); }
});
