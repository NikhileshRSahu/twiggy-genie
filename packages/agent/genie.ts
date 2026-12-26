// Genie talks to Twiggy only through an MCP client. Ordering is decided by code, never by the model.
export type Want = { dish?: string; cuisine?: string; restaurant?: string; quantity?: number; budget?: number;
  max_eta_minutes?: number; min_spice?: number; exclude_allergens: string[]; vague?: boolean };
export type Call = (name: string, args?: object) => Promise<{ ok: boolean; data: any; error: string }>;

const DISHES: [RegExp, string][] = [[/prawn curry/, 'Prawn Curry'], [/paneer biryani/, 'Paneer Biryani'],
  [/chicken biryani/, 'Chicken Biryani'], [/egg fried rice/, 'Egg Fried Rice'], [/paneer/, 'Paneer'],
  [/dessert|sweet/, 'Gulab|Rasmalai|Brownie|Custard|Chikki']];
const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };

export function parseRules(text: string): Want {
  const t = text.toLowerCase();
  const n = t.match(/(?:for|make it|order) (\d+|one|two|three|four|five)\b/)?.[1];
  const w: Want = {
    dish: DISHES.find(([re]) => re.test(t))?.[1], cuisine: /chinese/.test(t) ? 'Chinese' : undefined,
    restaurant: text.match(/from ([A-Z][\w ]*?\d+)/)?.[1], quantity: n ? NUM[n] ?? Number(n) : undefined,
    budget: Number(t.match(/(?:under|below|within) (?:₹|rs\.? ?)?(\d+)(?! *min)/)?.[1]) || undefined,
    max_eta_minutes: Number(t.match(/(\d+) *min/)?.[1]) || undefined, min_spice: /spicy/.test(t) ? 3 : undefined,
    exclude_allergens: ['peanut', 'dairy', 'soy', 'egg', 'gluten', 'shellfish', 'tree nut'].filter((a) =>
      new RegExp(`(no|without|allergic to) ${a}|${a}[- ]free`).test(t)) };
  w.vague = !w.dish && !w.cuisine && !w.restaurant && !/food|lunch|dinner|breakfast|spicy/.test(t);
  return w;
}

// Unverified: not run against the live API. Rule-found allergens and limits are never dropped.
export async function parseGemini(text: string): Promise<Want> {
  const rules = parseRules(text);
  let res: Response | undefined;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${process.env.MODEL_NAME}:generateContent`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GOOGLE_API_KEY! },
        body: JSON.stringify({ contents: [{ parts: [{ text: `Extract a food request as JSON with optional keys dish, cuisine, restaurant. Request: ${JSON.stringify(text)}` }] }],
          generationConfig: { responseMimeType: 'application/json' } }) });
      if (res.ok || ![429, 503].includes(res.status) || attempt === 3) break;
    } catch (e) {
      if (attempt === 3) throw e;
    }
    const delay = res?.status === 429 ? 65_000 : 1_000 * 2 ** attempt;
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
  if (!res?.ok) throw new Error(`MODEL_ERROR ${res?.status ?? 'NETWORK'}`);
  const m = JSON.parse(((await res.json()) as any).candidates[0].content.parts[0].text);
  const modelDish = typeof m.dish === 'string' ? m.dish.replace(/[^\w -]/g, '').trim() : undefined;
  const genericDish = /^(?:a |an |the )?(?:veg(?:etarian)?|vegan|jain|non[- ]?veg|food|meal|dish|lunch|dinner|breakfast|something|anything)(?: (?:veg(?:etarian)?|vegan|jain|non[- ]?veg|food|meal|dish|lunch|dinner|breakfast|something|anything|spicy))?$/i;
  const dish = rules.dish ?? (modelDish && !genericDish.test(modelDish) ? modelDish : undefined);
  return { ...rules, dish, vague: rules.vague && !dish };
}

export type Memory = { avoid: string[]; held?: string; lastOrder?: string;
  pending?: { id: string; large: boolean; asked: boolean }; choice?: { old: any; version: number; options: any[] } };

export function createGenie(call: Call, parse: (t: string) => Want | Promise<Want> = parseRules, m: Memory = { avoid: [] }) {
  const preview = async () => {
    const p = await call('preview_order');
    if (!p.ok) return `I couldn't prepare the order (${p.error}).`;
    m.pending = { id: p.data.confirmation_id, large: p.data.needs_high_value_approval, asked: false };
    return `Preview: ${p.data.items.map((i: any) => `${i.quantity} x ${i.name} at ₹${i.unit_price}`).join(', ')}. ` +
      `Total ₹${p.data.total}, about ${p.data.eta_minutes} min, to ${p.data.delivery_to}. Reply "yes" to order.`;
  };
  const summary = (c: any) => c.items.length
    ? `Your cart: ${c.items.map((i: any) => `${i.quantity} x ${i.name}`).join(', ')}. Total ₹${c.total}.` : 'Your cart is empty.';
  return async function turn(text: string, mayReplace = false): Promise<string> {
    const said = text.trim().toLowerCase();
    for (const a of parseRules(text).exclude_allergens) if (!m.avoid.includes(a)) m.avoid.push(a);
    const waiting = m.held; m.held = undefined;
    if (waiting && /^yes[.!]?$/.test(said)) return turn(waiting, true);
    if (waiting && /^no[.!]?$/.test(said)) return 'Okay, your cart is unchanged.';
    if (m.pending && /^(yes|confirm|yes, place (the )?order)[.!]?$/.test(said)) {
      if (m.pending.large && !m.pending.asked) { m.pending.asked = true; return 'This is above ₹2,000. Reply "yes" again to approve.'; }
      const r = await call('place_order', { confirmation_id: m.pending.id, approve_high_value: m.pending.large });
      if (r.error === 'APPROVAL_REQUIRED') { m.pending.asked = false; return 'Press Confirm order to approve it. I cannot approve it for you.'; }
      m.pending = undefined;
      if (r.ok) m.lastOrder = r.data.order_id;
      return r.ok ? `Order placed: ${r.data.order_id} (${r.data.status}).` : `Order not placed (${r.error}).`;
    }
    m.pending = undefined; // any other message withdraws the earlier preview
    const order = /^(track|cancel)( my| the)?( order)?[.!?]?$/.exec(said)?.[1];
    if (order) {
      if (!m.lastOrder) return 'I have no order from this chat.';
      const r = await call(`${order}_order`, { order_id: m.lastOrder });
      return r.ok ? `Order status: ${r.data.status}.` : `I couldn't ${order} it (${r.error}).`;
    }
    const current = async () => (await call('view_cart')).data;
    const set = (dish_id: string, quantity: number) => call('add_to_cart', { dish_id, quantity, mode: 'set', exclude_allergens: [...m.avoid] });

    const offered = m.choice; m.choice = undefined;
    if (offered && /^[123]$/.test(said)) {
      const next = offered.options[Number(said) - 1];
      if (!next) return 'That number is not on the list. Ask me to swap again.';
      if ((await current()).version !== offered.version) return 'Your cart changed. Ask me to swap again.';
      await set(offered.old.dish_id, 0);
      const added = await set(next.dish_id, offered.old.quantity);
      if (added.ok) return preview();
      const back = await set(offered.old.dish_id, offered.old.quantity);
      return `I couldn't swap it (${added.error}). ${back.ok ? 'Your original dish is still in the cart.' : summary(await current())}`;
    }
    if (/^(show|view|what'?s in)( me)?( my| the)? cart[.!?]?$/.test(said)) return summary(await current());

    const edit = /^(swap|replace|change|remove)(?: the)? (.+?)(?: (?:for|with) (.+?))?[.!?]?$/.exec(said);
    if (edit) {
      const [, verb, target, wanted = ''] = edit;
      const c = await current();
      const hits = c.items.filter((i: any) => i.name.toLowerCase().includes(target));
      if (hits.length !== 1) return `Which item do you mean? ${summary(c)}`;
      const old = hits[0];
      if (verb === 'remove') {
        const r = await set(old.dish_id, 0);
        return r.ok ? summary(r.data) : `I couldn't remove it (${r.error}).`;
      }
      const menu = await call('get_menu', { restaurant_id: c.restaurant_id, exclude_allergens: [...m.avoid] });
      if (!menu.ok) return `I couldn't load the menu (${menu.error}).`;
      const spice = menu.data.dishes.find((d: any) => d.dish_id === old.dish_id)?.spice_level;
      const less = /less spicy|milder|mild/.test(wanted);
      if (less && spice === undefined) return `I can't compare spice levels for ${old.name} right now.`;
      if (!less && !/something else|another/.test(wanted)) return 'Should the replacement be less spicy, or just something else?';
      const names = new Set<string>([old.name]);
      const options = menu.data.dishes.filter((d: any) => !less || d.spice_level < spice)
        .sort((a: any, b: any) => b.rating - a.rating)
        .filter((d: any) => !names.has(d.name) && names.add(d.name)).slice(0, 3);
      if (!options.length) return `There is no eligible replacement here. ${old.name} is still in your cart.`;
      m.choice = { old, version: c.version, options };
      return `Which one instead of ${old.name}? ${options.map((d: any, i: number) => `${i + 1}) ${d.name}, ₹${d.price}, spice ${d.spice_level}`).join('; ')}. Reply with a number.`;
    }
    const w = await parse(text);
    const cart = (await call('view_cart')).data;
    if (/^make it /.test(said) && w.quantity) {
      if (cart.items.length !== 1) return 'Which dish should I change the quantity of?';
      const r = await call('add_to_cart', { dish_id: cart.items[0].dish_id, quantity: w.quantity, mode: 'set', exclude_allergens: [...m.avoid] });
      return r.ok ? preview() : `I can't do that (${r.error}).`;
    }
    if (w.vague) return 'What would you like: a particular dish or cuisine, and any budget?';
    if (cart.items.length && !mayReplace) {
      m.held = text;
      return `This would replace your cart (${cart.items.map((i: any) => `${i.quantity} x ${i.name}`).join(', ')}). Replace it? Reply yes or no.`;
    }
    const limits = { exclude_allergens: [...new Set([...m.avoid, ...w.exclude_allergens])], max_eta_minutes: w.max_eta_minutes };
    const found = await call('search_restaurants', { ...limits, cuisine: w.cuisine, min_spice: w.min_spice, max_price: w.budget });
    if (!found.ok) return `I couldn't search (${found.error}).`;
    let places = found.data.restaurants;
    if (w.restaurant) {
      places = places.filter((r: any) => r.name.toLowerCase() === w.restaurant!.toLowerCase());
      if (!places.length) return `I can't find an eligible restaurant called "${w.restaurant}". Which restaurant did you mean?`;
    }
    const qty = w.quantity ?? 1;
    for (const r of places) {
      const menu = await call('get_menu', { ...limits, restaurant_id: r.restaurant_id, min_spice: w.min_spice, max_price: w.budget });
      const dishes = (menu.data?.dishes ?? []).filter((d: any) => !w.dish || new RegExp(w.dish, 'i').test(d.name))
        .sort((a: any, b: any) => b.rating - a.rating);
      for (const d of dishes) {
        const added = await call('add_to_cart', { ...limits, dish_id: d.dish_id, quantity: qty, budget: w.budget, replace_cart: true });
        if (added.ok) return preview();
        if (!/OVER_BUDGET/.test(added.error)) break;
      }
    }
    return 'No dish matches all your restrictions right now. I have not relaxed any of them; would you like a different dish?';
  };
}
