import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { eq } from 'drizzle-orm';
import { z } from 'zod';

const kdf = promisify(scrypt) as (p: string, s: Buffer, n: number) => Promise<Buffer>;
const hashPassword = async (p: string) => { const salt = randomBytes(16); return `${salt.toString('hex')}:${(await kdf(p, salt, 64)).toString('hex')}`; };
const verify = async (p: string, stored: string) => { const [s, h] = stored.split(':');
  return timingSafeEqual(await kdf(p, Buffer.from(s, 'hex'), 64), Buffer.from(h, 'hex')); };

export function registerAuth(app: any, o: { store: any; Profile: any; allergen: (a: string) => string; issue: Function; hash: (t: string) => string; now: () => Date; limited: (k: string) => boolean }) {
  const { db, users, tokens } = o.store;
  const Login = z.object({ email: z.string().email().max(200), password: z.string().min(8).max(100) });
  const profile = (body: any) => { const p = o.Profile.extend({ address: z.string().min(5).max(300) }).parse(body);
    if ((p.lat === undefined) !== (p.lng === undefined)) throw new Error('BOTH_COORDINATES');
    return { ...p, lat: p.lat ?? null, lng: p.lng ?? null, budget: Math.floor(p.budget), allergens: p.allergens.map(o.allergen) }; };
  const session = async (reply: any, userId: string) => {
    const t = await o.issue(userId, 'session');
    reply.header('set-cookie', `session=${t}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=86400${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
    return { ok: true };
  };
  const cookie = (req: any) => /(?:^|; )session=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1] ?? '';
  const who = async (req: any, reply: any) => (await o.store.userByToken(o.hash(cookie(req)), 'session', o.now())) ?? void reply.code(401).send({ error: 'UNAUTHORIZED' });
  const bad = (reply: any) => reply.code(400).send({ error: 'INVALID_INPUT' });

  app.post('/api/auth/signup', async (req: any, reply: any) => {
    if (o.limited(`signup:${req.ip}`)) return reply.code(429).send({ error: 'RATE_LIMITED' });
    let l, p; try { l = Login.parse(req.body); p = profile(req.body); } catch { return bad(reply); }
    const [u] = await db.insert(users).values({ ...p, account: 'REGISTERED', email: l.email.toLowerCase(), passwordHash: await hashPassword(l.password) })
      .onConflictDoNothing().returning();
    return u ? session(reply, u.id) : reply.code(409).send({ error: 'EMAIL_TAKEN' });
  });
  app.post('/api/auth/login', async (req: any, reply: any) => {
    if (o.limited(`login:${req.ip}`)) return reply.code(429).send({ error: 'RATE_LIMITED' });
    const l = Login.safeParse(req.body); if (!l.success) return bad(reply);
    const [u] = await db.select().from(users).where(eq(users.email, l.data.email.toLowerCase()));
    return u && await verify(l.data.password, u.passwordHash) ? session(reply, u.id) : reply.code(401).send({ error: 'BAD_CREDENTIALS' });
  });
  app.post('/api/auth/logout', async (req: any) => { await db.delete(tokens).where(eq(tokens.hash, o.hash(cookie(req)))); return { ok: true }; });
  app.get('/api/profile', async (req: any, reply: any) => { const u = await who(req, reply); if (!u) return reply;
    const { email, address, diet, allergens, city, budget, lat, lng } = u; return { email, address, diet, allergens, city, budget, lat, lng }; });
  app.put('/api/profile', async (req: any, reply: any) => { const u = await who(req, reply); if (!u) return reply;
    let p; try { p = profile(req.body); } catch { return bad(reply); }
    await db.update(users).set({ ...p, state: null }).where(eq(users.id, u.id)); return { ok: true }; }); // drops cart and preview
  app.post('/api/auth/mcp-token', async (req: any, reply: any) => { const u = await who(req, reply); if (!u) return reply;
    return { token: await o.issue(u.id, 'mcp') }; });
  // Human approval: needs the browser session cookie, which MCP clients and the model never hold.
  app.get('/api/orders/pending', async (req: any, reply: any) => { const u = await who(req, reply); if (!u) return reply;
    const p = u.state?.preview; return p && !p.used ? { id: p.snapshotHash, total: p.totalPaise / 100, items: u.state.cart.items, address: u.address } : { id: null }; });
  app.post('/api/orders/approve', async (req: any, reply: any) => { const u = await who(req, reply); if (!u) return reply;
    const ctx: any = { id: u.id };
    const ok = await o.store.withUser(ctx, new Map(), () => { const p = ctx.preview;
      if (!p || p.used || p.snapshotHash !== req.body?.id || p.expiresAt <= o.now().getTime()) return false;
      if (p.approved) p.highValueApproved = true; // a second, separate call
      p.approved = true; return true; });
    return ok ? { ok: true } : reply.code(409).send({ error: 'NOTHING_TO_APPROVE' });
  });
}
