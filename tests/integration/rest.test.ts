import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sql } from 'drizzle-orm';
import { buildApp } from '../../apps/backend/app.ts';
import { openDb } from '../../packages/database/db.ts';

test('seed is complete and repeatable', async () => {
  for (let i = 0; i < 2; i++) {
    const store = await openDb(process.env.DATABASE_URL!);
    const { rows } = await store.db.execute(sql`select (select count(*) from restaurants)::int r, (select count(*) from dishes)::int d,
      (select count(*) from dishes where allergen_status = 'UNKNOWN')::int u, (select count(*) from dishes where spice_level = 0)::int z`);
    assert.deepEqual(rows[0], { r: 120, d: 3000, u: 875, z: 430 });
    await store.close();
  }
});
test('REST: search, cart edits, order flow, validation, isolation', async () => {
  const app = await buildApp({ secret: 'z'.repeat(32), databaseUrl: process.env.DATABASE_URL!, now: () => new Date('2026-12-25T06:30:00Z') });
  const user = async () => (await app.inject({ method: 'POST', url: '/api/eval/token', payload: { diet: 'nonveg', allergens: [], city: 'Mumbai', budget: 1500 } })).json().token;
  const a = await user(), b = await user();
  const req = async (method: any, url: string, payload?: object, token = a) => {
    const r = await app.inject({ method, url, payload, headers: { authorization: `Bearer ${token}` } }); return { code: r.statusCode, body: r.json() }; };
  try {
    const place = (await req('GET', '/api/restaurants?max_price=300')).body.restaurants[0].restaurant_id;
    assert.equal((await req('GET', `/api/restaurants/${place}`)).code, 200);
    assert.equal((await req('GET', `/api/restaurants/${place}/menu?veg=true&max_price=300`)).code, 200);
    assert.equal((await req('GET', `/api/restaurants/${place}/menu?veg=false&max_price=300`)).code, 200);
    const dish = (await req('GET', `/api/restaurants/${place}/menu?max_price=300`)).body.dishes[0].dish_id;
    assert.equal((await req('POST', '/api/cart/items', { dish_id: dish, quantity: 1 })).code, 200);
    assert.equal((await req('POST', '/api/cart/items', { dish_id: dish, quantity: 1, price: 1 })).code, 400);
    assert.equal((await req('PATCH', `/api/cart/items/${dish}`, { quantity: 2 })).body.items[0].quantity, 2);
    assert.equal((await req('DELETE', `/api/cart/items/${dish}`)).body.items.length, 0);
    await req('POST', '/api/cart/items', { dish_id: dish, quantity: 1 });
    const { confirmation_id } = (await req('POST', '/api/orders/preview')).body;
    const order = (await req('POST', '/api/orders/place', { confirmation_id })).body;
    assert.equal((await req('GET', '/api/orders')).body.orders.length, 1);
    assert.equal((await req('GET', `/api/orders/${order.order_id}`, undefined, b)).code, 404);
    assert.equal((await req('POST', `/api/orders/${order.order_id}/cancel`)).body.status, 'CANCELLED');
    assert.equal((await req('GET', '/api/cart', undefined, 'nope')).code, 401);
  } finally { await app.close(); }
});
