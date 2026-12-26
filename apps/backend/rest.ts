import { z } from 'zod';

const NUMBERS = ['max_price', 'min_spice', 'min_rating', 'max_eta_minutes'];
const BOOLEANS = ['veg'];
const query = (q: any) => Object.fromEntries(Object.entries(q).map(([k, v]: any) =>
  [k, NUMBERS.includes(k) ? Number(v) : BOOLEANS.includes(k) ? String(v).toLowerCase() === 'true'
    : k === 'exclude_allergens' ? String(v).split(',') : v]));

// REST is a thin adapter over the same operations the MCP tools run.
export function registerRest(app: any, auth: (req: any) => Promise<any>, ops: (u: any) => Record<string, any>) {
  const route = (method: string, url: string, op: string, input: (req: any) => any = () => ({}), pick: (out: any, req: any) => any = (o) => o) =>
    app.route({ method, url, handler: async (req: any, reply: any) => {
      const u = await auth(req);
      if (!u) return reply.code(401).send({ error: 'UNAUTHORIZED' });
      const { schema, run } = ops(u)[op];
      try {
        const args = z.object(schema).strict().parse(input(req));
        const out = pick(await run(args), req);
        return out ?? reply.code(404).send({ error: 'NOT_FOUND' });
      } catch (e: any) {
        if (e instanceof z.ZodError) return reply.code(400).send({ error: 'INVALID_INPUT' });
        if (!/^[A-Z_]+(,[A-Z_]+)*$/.test(e.message)) throw e;
        return reply.code(e.message.endsWith('NOT_FOUND') ? 404 : 409).send({ error: e.message });
      }
    } });
  const id = (req: any) => ({ order_id: req.params.id });
  route('GET', '/api/restaurants', 'search_restaurants', (r) => query(r.query));
  route('GET', '/api/restaurants/:id', 'search_restaurants', () => ({}), (o, r) => o.restaurants.find((x: any) => x.restaurant_id === r.params.id));
  route('GET', '/api/restaurants/:id/menu', 'get_menu', (r) => ({ ...query(r.query), restaurant_id: r.params.id }));
  route('GET', '/api/cart', 'view_cart');
  route('POST', '/api/cart/items', 'add_to_cart', (r) => r.body);
  route('PATCH', '/api/cart/items/:id', 'add_to_cart', (r) => ({ dish_id: r.params.id, quantity: r.body?.quantity, mode: 'set' }));
  route('DELETE', '/api/cart/items/:id', 'add_to_cart', (r) => ({ dish_id: r.params.id, quantity: 0, mode: 'set' }));
  route('POST', '/api/cart/clear', 'clear_cart');
  route('POST', '/api/orders/preview', 'preview_order');
  route('POST', '/api/orders/place', 'place_order', (r) => r.body);
  route('GET', '/api/orders', 'list_orders');
  route('GET', '/api/orders/:id', 'track_order', id);
  route('POST', '/api/orders/:id/cancel', 'cancel_order', id);
}
