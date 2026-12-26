import { readFileSync } from 'node:fs';
import { restaurants, dishes } from './schema.ts';

const load = (f: string) => JSON.parse(readFileSync(new URL(`../../dataset/original/${f}.json`, import.meta.url), 'utf8'));

// Idempotent: existing rows are left alone; accounts and orders are never touched.
export async function seedCatalogue(db: any) {
  const d = load('dishes').map(({ price, ...x }: any) => ({ ...x, price_paise: price * 100,
    allergen_status: x.allergens.length ? 'DECLARED' : 'UNKNOWN' }));
  await db.transaction(async (tx: any) => {
    await tx.insert(restaurants).values(load('restaurants')).onConflictDoNothing();
    for (let i = 0; i < d.length; i += 500) await tx.insert(dishes).values(d.slice(i, i + 500)).onConflictDoNothing();
  });
}
export async function readCatalogue(db: any) {
  const R = await db.select().from(restaurants).orderBy(restaurants.id);
  const D = (await db.select().from(dishes).orderBy(dishes.id)).map((x: any) => ({ ...x, price: x.price_paise / 100 }));
  return { R, D };
}
