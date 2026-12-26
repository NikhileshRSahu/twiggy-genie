import type { FastifyInstance } from 'fastify';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { parseGemini, parseRules } from '../../packages/agent/genie.ts';
import { createGraph } from '../../packages/agent/graph.ts';

export function cartReply(message: string, reply: string, cart: any) {
  const showCart = /^(show|view|what'?s in)( me)?( my| the)? cart[.!?]?$/.test(message.trim().toLowerCase());
  if (!showCart) return reply;
  return cart.items.length
    ? `Your cart: ${cart.items.map((i: any) => `${i.quantity} x ${i.name}`).join(', ')}. Total ₹${cart.total}.`
    : 'Your cart is empty.';
}

export async function registerChat(app: FastifyInstance, databaseUrl: string) {
  const sessions = new Map<string, boolean>(), graph = await createGraph(databaseUrl);
  app.addHook('onClose', async () => graph.close());
  app.post('/api/genie/chat', async (req, reply) => {
    const auth = req.headers.authorization ?? '', message = (req.body as any)?.message;
    if (typeof message !== 'string' || !message.trim() || message.length > 500) return reply.code(400).send({ error: 'BAD_MESSAGE' });
    const port = (app.server.address() as any).port;
    const client = new Client({ name: 'genie-web', version: '1' });
    try { await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`), { requestInit: { headers: { authorization: auth } } })); }
    catch { return reply.code(401).send({ error: 'UNAUTHORIZED' }); } // /mcp verifies the token
    const userId: string = await (app as any).userIdFor(auth);
    if (sessions.has(userId)) { await client.close(); return reply.code(409).send({ error: 'BUSY' }); }
    sessions.set(userId, true);
    reply.hijack();
    reply.raw.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform' });
    const send = (type: string, data: object) => reply.raw.write(`data: ${JSON.stringify({ type, ...data })}\n\n`);
    const call = async (name: string, args: object = {}) => {
      send('tool', { name });
      const r: any = await client.callTool({ name, arguments: args as any });
      const error = r.isError ? r.content[0].text : '';
      send('result', { name, ok: !r.isError, error });
      return { ok: !r.isError, data: r.structuredContent, error };
    };
    try {
      const parse = process.env.GOOGLE_API_KEY && process.env.MODEL_NAME ? parseGemini : parseRules;
      const reply = await graph.turn(userId, message, call, parse);
      const cart: any = await client.callTool({ name: 'view_cart', arguments: {} });
      send('reply', { text: cartReply(message, reply, cart.structuredContent) });
      send('cart', { cart: cart.structuredContent });
    } catch (e: any) { console.error('genie', e.message); send('reply', { text: 'Something went wrong. Check your cart and orders before retrying.' }); }
    finally { sessions.delete(userId); reply.raw.end(); await client.close(); }
  });
}
