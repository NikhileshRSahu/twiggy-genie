import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { buildApp } from '../../apps/backend/app.ts';
import { createGenie } from '../../packages/agent/genie.ts';

test('multi-turn over MCP: add, make it two, swap for less spicy, remove, no order', async () => {
  const app = await buildApp({ secret: 'm'.repeat(32), databaseUrl: process.env.DATABASE_URL!, now: () => new Date('2026-12-25T06:30:00Z') });
  const url = await app.listen({ port: 0 });
  try {
    const { token } = await (await fetch(`${url}/api/eval/token`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ diet: 'veg', allergens: [], city: 'Mumbai', budget: 2000 }) })).json() as any;
    const client = new Client({ name: 't', version: '1' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
    const calls: string[] = [];
    const call = async (name: string, args: object = {}) => { calls.push(name);
      const r = await client.callTool({ name, arguments: args as any }) as any;
      return { ok: !r.isError, data: r.structuredContent, error: r.isError ? r.content[0].text : '' }; };
    const genie = createGenie(call), cart = async () => (await call('view_cart')).data;
    assert.match(await genie('spicy paneer biryani'), /^Preview:/);
    assert.match(await genie('make it two'), /^Preview: 2 x/);
    assert.match(await genie('swap the paneer for something less spicy'), /Reply with a number/);
    assert.match(await genie('1'), /^Preview: 2 x/);
    const after = await cart();
    assert.equal(after.items.length, 1);
    assert.doesNotMatch(after.items[0].name, /^Paneer Biryani$/);
    assert.match(await genie('show my cart'), /Your cart: 2 x/);
    assert.match(await genie('spicy paneer biryani'), /Replace it\?/);
    assert.match(await genie('no'), /unchanged/);
    assert.equal((await cart()).items[0].name, after.items[0].name);
    assert.match(await genie(`remove the ${after.items[0].name}`), /empty/);
    await genie('yes');
    assert.ok(!calls.includes('place_order'));
  } finally { await app.close(); }
});
