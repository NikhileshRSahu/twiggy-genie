import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { buildApp } from '../../apps/backend/app.ts';

test('registered account: login, persistence across restart, web approval, no duplicate orders', async () => {
  const opts = { secret: 'y'.repeat(32), databaseUrl: process.env.DATABASE_URL!, now: () => new Date('2026-12-25T06:30:00Z') };
  let app = await buildApp(opts), url = await app.listen({ port: 0 });
  const post = (path: string, body: object, cookie = '') => fetch(url + path, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) });
  const creds = { email: `t${Date.now()}@example.com`, password: 'correct-horse-9' };
  const signup = await post('/api/auth/signup', { ...creds, diet: 'nonveg', allergens: [], city: 'Mumbai', budget: 1000, address: '1 Test Road' });
  assert.equal(signup.status, 200);
  assert.equal((await post('/api/auth/login', { ...creds, password: 'wrong-password' })).status, 401);
  const cookie = (await post('/api/auth/login', creds)).headers.get('set-cookie')!.split(';')[0];
  const { token } = await (await post('/api/auth/mcp-token', {}, cookie)).json() as any;
  const connect = async () => { const c = new Client({ name: 't', version: '1' });
    await c.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } })); return c; };
  const call = async (c: Client, name: string, args: any = {}) => await c.callTool({ name, arguments: args }) as any;
  try {
    let c = await connect();
    const { restaurants } = (await call(c, 'search_restaurants')).structuredContent;
    const { dishes } = (await call(c, 'get_menu', { restaurant_id: restaurants[0].restaurant_id })).structuredContent;
    await call(c, 'add_to_cart', { dish_id: dishes[0].dish_id, quantity: 1 });
    const { confirmation_id } = (await call(c, 'preview_order')).structuredContent;
    assert.equal((await call(c, 'place_order', { confirmation_id })).content[0].text, 'APPROVAL_REQUIRED');
    await app.close(); app = await buildApp(opts); url = await app.listen({ port: 0 }); c = await connect();
    const pending = await (await fetch(`${url}/api/orders/pending`, { headers: { cookie } })).json() as any;
    assert.equal((await post('/api/orders/approve', { id: pending.id }, `session=${token}`)).status, 401);
    assert.equal((await post('/api/orders/approve', { id: pending.id }, cookie)).status, 200);
    const both = await Promise.all([call(c, 'place_order', { confirmation_id }), call(c, 'place_order', { confirmation_id })]);
    assert.equal(both.filter((r) => !r.isError).length, 1);
  } finally { await app.close(); }
});
