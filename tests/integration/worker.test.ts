import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { openDb } from '../../packages/database/db.ts';
import { orders } from '../../packages/database/schema.ts';
import { tick } from '../../apps/worker/simulator.ts';

test('worker advances due orders one step, never cancelled ones, even when run twice at once', async () => {
  const store = await openDb(process.env.DATABASE_URL!);
  const [u] = await store.db.insert(store.users).values({ account: 'EVALUATION', diet: 'veg', allergens: [], city: 'Pune', budget: 500 }).returning();
  const make = async (status: string) => { const id = randomUUID();
    await store.db.insert(orders).values({ id, userId: u.id, previewHash: id, total: 1, items: [], status, events: [] }); return id; };
  const live = await make('PLACED'), cancelled = await make('CANCELLED');
  const get = async (id: string) => (await store.db.select().from(orders).where(eq(orders.id, id)))[0];
  try {
    await tick(store, 60_000);
    assert.equal((await get(live)).status, 'PLACED'); // not due yet
    const later = new Date(Date.now() + 61_000);
    await Promise.all([tick(store, 60_000, later), tick(store, 60_000, later)]);
    assert.equal((await get(live)).status, 'ACCEPTED');
    for (let i = 2; i <= 6; i++) await tick(store, 60_000, new Date(Date.now() + i * 62_000));
    assert.equal((await get(live)).status, 'DELIVERED');
    assert.equal((await get(cancelled)).status, 'CANCELLED');
  } finally { await store.close(); }
});
