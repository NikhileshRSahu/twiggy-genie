import { openDb } from '../../packages/database/db.ts';
import { tick } from './simulator.ts';

if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL');
const interval = Number(process.env.SIMULATOR_INTERVAL_MS) || 30_000;
const store = await openDb(process.env.DATABASE_URL);
let running = true;
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { running = false; });
console.log(`Simulator: one step every ${interval} ms`);
while (running) {
  await tick(store, interval).catch((e) => console.error('simulator', e.message));
  await new Promise((done) => setTimeout(done, Math.min(interval, 1000)));
}
await store.close();
