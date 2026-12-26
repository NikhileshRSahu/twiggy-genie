import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { and, eq, inArray, lte } from 'drizzle-orm';
import { fileURLToPath } from 'node:url';
import { seedCatalogue, readCatalogue } from './seed.ts';
import { users, tokens, orders } from './schema.ts';

export async function openDb(url: string) {
  const db = drizzle(url);
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('./migrations', import.meta.url)) });
  await seedCatalogue(db);
  const toOrder = (o: any) => ({ ...o });
  return {
    db,
    catalogue: () => readCatalogue(db),
    // One transaction per operation. The user row lock serializes that user's requests.
    async withUser<T>(u: any, mine: Map<string, any>, fn: () => T): Promise<T> {
      return db.transaction(async (tx) => {
        const [row] = await tx.select().from(users).where(eq(users.id, u.id)).for('update');
        const s: any = row.state ?? {};
        Object.assign(u, row, { preview: s.preview, cart: { allergens: [], version: 0, ...s.cart, items: new Map(s.cart?.items ?? []) } });
        mine.clear();
        for (const o of await tx.select().from(orders).where(eq(orders.userId, u.id)).for('update')) mine.set(o.id, toOrder(o));
        const out = fn();
        for (const o of mine.values()) await tx.insert(orders).values(o)
          .onConflictDoUpdate({ target: orders.id, set: { status: o.status, events: o.events } });
        await tx.update(users).set({ state: { preview: u.preview, cart: { ...u.cart, items: [...u.cart.items] } } }).where(eq(users.id, u.id));
        return out;
      });
    },
    async userByToken(hash: string, kind: string, now: Date) {
      const [r] = await db.select().from(tokens).innerJoin(users, eq(users.id, tokens.userId)).where(eq(tokens.hash, hash));
      return r && r.access_tokens.kind === kind && r.access_tokens.expiresAt > now ? r.users : undefined;
    },
    async advanceOrders(flow: string[], now: Date, intervalMs: number) {
      await db.transaction(async (tx) => {
        const rows = await tx.select().from(orders).where(and(inArray(orders.status, flow.slice(0, -1)), lte(orders.changedAt, new Date(now.getTime() - intervalMs)))).for('update', { skipLocked: true });
        for (const o of rows) { const status = flow[flow.indexOf(o.status) + 1];
          await tx.update(orders).set({ status, changedAt: now, events: [...(o.events as any[]), { status, at: now.toISOString() }] }).where(eq(orders.id, o.id)); }
      });
    },
    close: () => (db as any).$client.end(),
    users, tokens,
  };
}
