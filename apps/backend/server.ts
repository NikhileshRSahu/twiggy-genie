import { buildApp } from './app.ts';
import { registerChat } from './chat.ts';
const secret = process.env.TOKEN_HASH_SECRET;
if (!secret || secret.length < 32) throw new Error('Set TOKEN_HASH_SECRET (32+ characters)');
if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL');
const app = await buildApp({ secret, databaseUrl: process.env.DATABASE_URL });
await registerChat(app, process.env.DATABASE_URL);
await app.listen({ port: 3001, host: '0.0.0.0' });
console.log('MCP on http://localhost:3001/mcp');
