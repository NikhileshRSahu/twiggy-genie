import { buildApp } from './app.ts';
import { registerChat } from './chat.ts';
import { openDb } from '../../packages/database/db.ts';
const secret = process.env.TOKEN_HASH_SECRET;
if (!secret || secret.length < 32) throw new Error('Set TOKEN_HASH_SECRET (32+ characters)');
if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL');
const app = await buildApp({ secret, databaseUrl: process.env.DATABASE_URL });
await registerChat(app, process.env.DATABASE_URL);
app.post('/api/worker/run', async (req, reply) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return reply.code(401).send({ error: 'UNAUTHORIZED' });
  const store = await openDb(process.env.DATABASE_URL!);
  try {
    await store.advanceOrders(['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'],
      new Date(), Number(process.env.SIMULATOR_INTERVAL_MS ?? 30_000));
    return { ok: true };
  } finally {
    await store.close();
  }
});
const port = Number(process.env.PORT ?? 3001);
await app.listen({ port, host: '0.0.0.0' });
console.log(`MCP on http://localhost:${port}/mcp`);
