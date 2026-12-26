import Fastify from 'fastify';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { openDb } from '../../packages/database/db.ts';
import { registerAuth } from './auth.ts';
import { registerRest } from './rest.ts';
import { allergen, checkCart, checkConfirmation, createPreview } from '../../packages/domain/policy.ts';

// Filled from PostgreSQL at startup.
const R: any[] = [], D: any[] = [], rest = new Map<string, any>(), dish = new Map<string, any>();
const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'] as const;
const centre = (city: string) => { const g = R.filter((r) => r.city === city);
  return { lat: g.reduce((s, r) => s + r.lat, 0) / g.length, lng: g.reduce((s, r) => s + r.lng, 0) / g.length }; };
const Profile = z.object({ diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']), allergens: z.array(z.string()),
  city: z.enum(CITIES), budget: z.number().positive(),
  lat: z.number().min(6).max(37).optional(), lng: z.number().min(68).max(98).optional() });
const FLOW = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
const fail = (code: string): never => { throw new Error(code); };

export async function buildApp(o: { secret: string; databaseUrl: string; now?: () => Date }) {
  const now = o.now ?? (() => new Date()), hash = (t: string) => createHmac('sha256', o.secret).update(t).digest('hex');
  const store = await openDb(o.databaseUrl), hits = new Map<string, number>(), catalogue = await store.catalogue();
  R.splice(0, R.length, ...catalogue.R); D.splice(0, D.length, ...catalogue.D);
  for (const r of R) rest.set(r.id, r);
  for (const d of D) dish.set(d.id, d);
  const limited = (k: string) => { const key = `${k}:${Math.floor(now().getTime() / 60_000)}`; hits.set(key, (hits.get(key) ?? 0) + 1); return hits.get(key)! > 60; };
  const issue = async (userId: string, kind: string) => { const token = randomBytes(32).toString('base64url');
    await store.db.insert(store.tokens).values({ hash: hash(token), kind, userId, expiresAt: new Date(now().getTime() + 86_400_000) }); return token; };

  const limits = (u: any) => ({ diet: u.diet, budgetPaise: Math.min(u.budget, u.cart.budget ?? u.budget) * 100,
    allergens: [...new Set<string>([...u.allergens, ...u.cart.allergens])], maxEta: u.cart.maxEta });
  const check = (u: any, lines: any[], rid: string, l = limits(u)) => checkCart(lines, rest.get(rid), u.lat == null ? centre(u.city) : { lat: u.lat, lng: u.lng }, l, now());
  const lines = (u: any) => [...u.cart.items].map(([id, qty]) => ({ dish: dish.get(id), qty }));
  const eligible = (u: any, d: any, l: any) => rest.get(d.restaurant_id).city === u.city && !check(u, [{ dish: d, qty: 1 }], d.restaurant_id, l).errors.length;
  const view = (u: any) => ({ restaurant_id: u.cart.rid ?? null, version: u.cart.version,
    items: lines(u).map(({ dish: d, qty }) => ({ dish_id: d.id, name: d.name, quantity: qty, unit_price: d.price })),
    total: lines(u).reduce((s, x) => s + x.dish.price * x.qty, 0) });
  const snapshot = (u: any) => ({ userId: u.id, cartId: u.id, version: u.cart.version, address: u.address ?? u.city,
    items: lines(u).map((x) => ({ dishId: x.dish.id, qty: x.qty, pricePaise: x.dish.price * 100 })) });
  const orderOut = (x: any) => ({ order_id: x.id, status: x.status, total: x.total, events: x.events });
  const move = (x: any, status: string) => { x.status = status; x.events.push({ status, at: now().toISOString() }); };
  const emptyCart = () => ({ items: new Map<string, number>(), allergens: [] as string[], version: 0 } as any);

  const filters = { max_price: z.number().positive().optional(), veg: z.boolean().optional(),
    min_spice: z.number().int().min(0).max(5).optional(),
    exclude_allergens: z.array(z.string()).optional(), max_eta_minutes: z.number().positive().optional() };
  const matches = (u: any, a: any) => { const l = limits(u);
    l.allergens = [...l.allergens, ...(a.exclude_allergens ?? []).map(allergen)];
    l.maxEta = a.max_eta_minutes ?? l.maxEta;
    return D.filter((d) => d.price <= (a.max_price ?? Infinity) && d.spice_level >= (a.min_spice ?? 0)
      && (a.veg === undefined || (a.veg ? d.veg_type === 'veg' : d.veg_type !== 'veg')) && eligible(u, d, l))
      .map((d) => ({ dish_id: d.id, restaurant_id: d.restaurant_id, name: d.name, price: d.price, spice_level: d.spice_level,
        rating: d.rating, allergens: d.allergens, eta_minutes: check(u, [{ dish: d, qty: 1 }], d.restaurant_id, l).eta })); };

  const item = z.object({ dish_id: z.string(), restaurant_id: z.string(), name: z.string(), price: z.number(),
    spice_level: z.number(), rating: z.number(), allergens: z.array(z.string()), eta_minutes: z.number() });
  const cartOut = { restaurant_id: z.string().nullable(), version: z.number(), total: z.number(),
    items: z.array(z.object({ dish_id: z.string(), name: z.string(), quantity: z.number(), unit_price: z.number() })) };
  const orderShape = { order_id: z.string(), status: z.string(), total: z.number(),
    events: z.array(z.object({ status: z.string(), at: z.string() })) };

  function mcp(u: any) {
    const orders = new Map<string, any>();
    const own = (_: any, id: string) => orders.get(id) ?? fail('ORDER_NOT_FOUND');
    const s = new McpServer({ name: 'twiggy', version: '0.1.0' }), ops: Record<string, any> = {};
    const op = (name: string, schema: any, run: (a: any) => any) => { ops[name] = { schema, run: (a: any) => store.withUser(u, orders, () => run(a)) }; };
    const tool = (name: string, description: string, inputSchema: any, outputSchema: any, run: (a: any) => any) => {
      op(name, inputSchema, run);
      s.registerTool(name, { description, inputSchema, outputSchema }, async (a: any) => {
        try { const out: any = await ops[name].run(a); return { content: [{ type: 'text' as const, text: JSON.stringify(out) }], structuredContent: out }; }
        catch (e: any) { return { isError: true, content: [{ type: 'text' as const, text: e.message }] }; }
      });
    };

    tool('search_restaurants', 'Restaurants in your city with at least one dish you can eat now. Prices in rupees.',
      { ...filters, cuisine: z.string().optional(), min_rating: z.number().optional() },
      { restaurants: z.array(z.object({ restaurant_id: z.string(), name: z.string(), cuisine: z.string(), rating: z.number(), eta_minutes: z.number() })) },
      (a) => { const found = matches(u, a); return { restaurants: R.flatMap((r) => {
        const m = found.filter((d) => d.restaurant_id === r.id);
        return !m.length || (a.cuisine && r.cuisine.toLowerCase() !== a.cuisine.toLowerCase()) || r.rating < (a.min_rating ?? 0) ? []
          : [{ restaurant_id: r.id, name: r.name, cuisine: r.cuisine, rating: r.rating, eta_minutes: Math.min(...m.map((d) => d.eta_minutes)) }];
      }).sort((x, y) => y.rating - x.rating).slice(0, 20) }; });
    tool('get_menu', 'Dishes from one restaurant that satisfy your diet, allergies and budget.',
      { restaurant_id: z.string(), ...filters }, { dishes: z.array(item) },
      (a) => ({ dishes: matches(u, a).filter((d) => d.restaurant_id === a.restaurant_id) }));
    tool('add_to_cart', 'Add a dish, or with mode "set" change its quantity (0 removes). Pass any limits the user stated.',
      { dish_id: z.string(), quantity: z.number().int().min(0).max(50), mode: z.enum(['add', 'set']).optional(),
        replace_cart: z.boolean().optional(), budget: z.number().positive().optional(), ...filters }, cartOut,
      (a) => { const d = dish.get(a.dish_id) ?? fail('DISH_NOT_FOUND');
        if (rest.get(d.restaurant_id).city !== u.city) fail('OUTSIDE_DELIVERY_CITY');
        const c = a.replace_cart ? { ...emptyCart(), allergens: u.cart.allergens } : { ...u.cart, items: new Map(u.cart.items) };
        if (c.rid && c.rid !== d.restaurant_id && c.items.size) fail('CART_HAS_OTHER_RESTAURANT');
        const qty = a.mode === 'set' ? a.quantity : (c.items.get(d.id) ?? 0) + a.quantity;
        qty ? c.items.set(d.id, qty) : c.items.delete(d.id);
        Object.assign(c, { rid: d.restaurant_id, version: u.cart.version + 1, budget: a.budget ?? c.budget,
          maxEta: a.max_eta_minutes ?? c.maxEta, allergens: [...c.allergens, ...(a.exclude_allergens ?? []).map(allergen)] });
        const next = { ...u, cart: c }, errors = qty && c.items.size ? check(next, lines(next), c.rid).errors : [];
        if (errors.length) fail(errors.join(','));
        u.cart = c; return view(u); });
    tool('view_cart', 'Current cart.', {}, cartOut, () => view(u));
    tool('preview_order', 'Preview the cart. Show it to the user and wait for a clear yes before place_order.', {},
      { ...cartOut, eta_minutes: z.number(), delivery_to: z.string(), confirmation_id: z.string(), expires_at: z.string(), needs_high_value_approval: z.boolean() },
      () => { if (!u.cart.items.size) fail('EMPTY_CART');
        const r = check(u, lines(u), u.cart.rid); if (r.errors.length) fail(r.errors.join(','));
        const p = createPreview(snapshot(u), r.totalPaise, now()); u.preview = p.record;
        return { ...view(u), eta_minutes: r.eta, delivery_to: u.address ?? `${u.city} city centre (test address)`, confirmation_id: p.token,
          expires_at: new Date(p.record.expiresAt).toISOString(), needs_high_value_approval: r.totalPaise > 200_000 }; });
    tool('place_order', 'Place the previewed order, only after the user said yes. Above Rs 2000 ask again, then set approve_high_value.',
      { confirmation_id: z.string(), approve_high_value: z.boolean().optional() }, orderShape,
      (a) => { if (!u.preview) fail('INVALID_CONFIRMATION');
        const err = checkConfirmation(u.preview, a.confirmation_id, snapshot(u), u.account, now(), a.approve_high_value);
        if (err) fail(err);
        const r = check(u, lines(u), u.cart.rid); if (r.errors.length) fail(r.errors.join(','));
        u.preview.used = true; // no await between check and write, so one process cannot place twice
        const x = { id: randomUUID(), userId: u.id, previewHash: u.preview.tokenHash, items: view(u).items, total: r.totalPaise / 100, status: '', events: [] };
        move(x, 'PLACED'); orders.set(x.id, x); u.cart = { ...emptyCart(), allergens: u.cart.allergens, version: u.cart.version + 1 }; return orderOut(x); });
    tool('track_order', 'Status of your order.', { order_id: z.string() }, orderShape, (a) => orderOut(own(u, a.order_id)));
    tool('cancel_order', 'Cancel while PLACED or ACCEPTED.', { order_id: z.string() }, orderShape,
      (a) => { const x = own(u, a.order_id); if (!['PLACED', 'ACCEPTED'].includes(x.status)) fail('CANNOT_CANCEL');
        move(x, 'CANCELLED'); return orderOut(x); });
    op('clear_cart', {}, () => { u.cart = { ...emptyCart(), allergens: u.cart.allergens, version: u.cart.version + 1 }; return view(u); });
    op('list_orders', {}, () => ({ orders: [...orders.values()].map(orderOut) }));
    return { server: s, ops };
  }

  const app = Fastify();
  app.post('/api/eval/token', async (req, reply) => {
    if (limited(`eval:${req.ip}`)) return reply.code(429).send({ error: 'RATE_LIMITED' });
    let profile: any;
    try { profile = Profile.parse(req.body); profile.allergens = profile.allergens.map(allergen); }
    catch { return reply.code(400).send({ error: 'INVALID_PROFILE' }); }
    const [u] = await store.db.insert(store.users).values({ ...profile, budget: Math.floor(profile.budget), account: 'EVALUATION' }).returning();
    return { token: await issue(u.id, 'mcp') };
  });
  registerAuth(app, { store, Profile, allergen, issue, hash, now, limited });
  app.route({ method: ['GET', 'POST', 'DELETE'], url: '/mcp', handler: async (req, reply) => {
    const u: any = await store.userByToken(hash(req.headers.authorization?.match(/^Bearer (.+)$/)?.[1] ?? ''), 'mcp', now());
    if (!u) return reply.code(401).header('WWW-Authenticate', 'Bearer').send({ error: 'UNAUTHORIZED' });
    if (req.method !== 'POST') return reply.code(405).send();
    const { server } = mcp(u), transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    reply.hijack(); reply.raw.on('close', () => { void transport.close(); void server.close(); });
    await server.connect(transport); await transport.handleRequest(req.raw, reply.raw, req.body);
  } });
  const cookie = (req: any) => /(?:^|; )session=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1];
  app.decorate('userIdFor', async (header: string) =>
    (await store.userByToken(hash(header.replace(/^Bearer /, '')), 'mcp', now()))?.id);
  registerRest(app, async (req: any) => { const bearer = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    return store.userByToken(hash(bearer ?? cookie(req) ?? ''), bearer ? 'mcp' : 'session', now()); }, (u) => mcp(u).ops);
  app.addHook('onClose', async () => store.close());
  return app;
}
