import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../../apps/backend/app.ts';
import { registerChat } from '../../apps/backend/chat.ts';

test('chat memory survives a restart: pending order is confirmed afterwards', async () => {
  const opts = { secret: 'k'.repeat(32), databaseUrl: process.env.DATABASE_URL!, now: () => new Date('2026-12-25T06:30:00Z') };
  const start = async () => { const app = await buildApp(opts); await registerChat(app, opts.databaseUrl); return { app, url: await app.listen({ port: 0 }) }; };
  let s = await start();
  const { token } = await (await fetch(`${s.url}/api/eval/token`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ diet: 'nonveg', allergens: [], city: 'Mumbai', budget: 2000 }) })).json() as any;
  const say = async (message: string) => (await fetch(`${s.url}/api/genie/chat`, { method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ message }) })).text();
  try {
    assert.match(await say('chicken biryani for two'), /Preview: 2 x/);
    await s.app.close(); s = await start();
    assert.match(await say('yes'), /Order placed/);
    assert.match(await say('track my order'), /Order status: PLACED/);
  } finally { await s.app.close(); }
});
