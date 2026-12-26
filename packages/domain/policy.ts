import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';
export type Dish = { id: string; restaurant_id: string; veg_type: string; jain_friendly: boolean;
  allergens: string[]; price: number; prep_minutes: number };
export type Restaurant = { id: string; city: string; is_open: boolean; open_hours: string; lat: number; lng: number };
export type Limits = { diet: Diet; allergens: string[]; budgetPaise?: number; maxEta?: number };

const KNOWN = ['dairy', 'gluten', 'soy', 'peanut', 'tree_nut', 'egg', 'shellfish'];
const SYNONYMS: Record<string, string> = { groundnut: 'peanut', peanuts: 'peanut', milk: 'dairy', soya: 'soy',
  wheat: 'gluten', eggs: 'egg', 'tree nut': 'tree_nut', 'tree nuts': 'tree_nut', prawn: 'shellfish' };
export function allergen(raw: string): string {
  const s = raw.trim().toLowerCase(), a = SYNONYMS[s] ?? s;
  if (!KNOWN.includes(a)) throw new Error('UNKNOWN_ALLERGEN'); // fail closed
  return a;
}
const DIETS: Record<Diet, (d: Dish) => boolean> = {
  veg: (d) => d.veg_type === 'veg', jain: (d) => d.veg_type === 'veg' && d.jain_friendly,
  eggetarian: (d) => d.veg_type === 'veg' || d.veg_type === 'egg', nonveg: () => true };

export function isOpen(r: Restaurant, now: Date): boolean {
  const t = (now.getUTCHours() * 60 + now.getUTCMinutes() + 330) % 1440; // Asia/Kolkata, no DST
  const [a, b] = r.open_hours.split('-').map((x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3)));
  return r.is_open && (a < b ? t >= a && t < b : t >= a || t < b);
}
export function etaMinutes(r: Restaurant, to: { lat: number; lng: number }, prep: number): number {
  const rad = Math.PI / 180, h = Math.sin((to.lat - r.lat) * rad / 2) ** 2 +
    Math.cos(r.lat * rad) * Math.cos(to.lat * rad) * Math.sin((to.lng - r.lng) * rad / 2) ** 2;
  return Math.ceil(prep + 2 * 6371 * Math.asin(Math.sqrt(h)) * 1.25 / 20 * 60);
}

export type Line = { dish: Dish; qty: number };
export function checkCart(lines: Line[], r: Restaurant, to: { lat: number; lng: number }, l: Limits, now: Date) {
  const errors = new Set<string>(), banned = l.allergens.map(allergen);
  if (!lines.length) errors.add('EMPTY_CART');
  if (!isOpen(r, now)) errors.add('RESTAURANT_CLOSED');
  let totalPaise = 0, prep = 0;
  for (const { dish: d, qty } of lines) {
    if (d.restaurant_id !== r.id) errors.add('MIXED_RESTAURANTS');
    if (!Number.isInteger(qty) || qty < 1) errors.add('BAD_QUANTITY');
    if (!DIETS[l.diet]?.(d)) errors.add('DIET_VIOLATION');
    if (banned.length && !d.allergens.length) errors.add('ALLERGENS_UNKNOWN');
    if (d.allergens.some((a) => banned.includes(a))) errors.add('ALLERGEN_VIOLATION');
    totalPaise += d.price * 100 * qty; prep = Math.max(prep, d.prep_minutes);
  }
  const eta = etaMinutes(r, to, prep);
  if (l.budgetPaise !== undefined && totalPaise > l.budgetPaise) errors.add('OVER_BUDGET');
  if (l.maxEta !== undefined && eta > l.maxEta) errors.add('ETA_EXCEEDED');
  return { errors: [...errors], totalPaise, eta };
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
export type Cart = { userId: string; cartId: string; version: number; address: string;
  items: { dishId: string; qty: number; pricePaise: number }[] };
export function createPreview(cart: Cart, totalPaise: number, now: Date) {
  const token = randomBytes(32).toString('base64url');
  return { token, record: { userId: cart.userId, tokenHash: sha(token), snapshotHash: sha(JSON.stringify(cart)),
    totalPaise, expiresAt: now.getTime() + 5 * 60_000, used: false,
    approved: false, highValueApproved: false } }; // approvals: set only by a session-authenticated UI route
}
export function checkConfirmation(p: ReturnType<typeof createPreview>['record'], token: string, cart: Cart,
  account: 'REGISTERED' | 'EVALUATION', now: Date, evalHighValueAck = false): string | null {
  if (!token || !timingSafeEqual(Buffer.from(sha(token)), Buffer.from(p.tokenHash))) return 'INVALID_CONFIRMATION';
  if (p.userId !== cart.userId) return 'INVALID_CONFIRMATION';
  if (p.used) return 'CONFIRMATION_USED';
  if (now.getTime() >= p.expiresAt) return 'CONFIRMATION_EXPIRED';
  if (sha(JSON.stringify(cart)) !== p.snapshotHash) return 'CART_CHANGED';
  const evaluation = account === 'EVALUATION';
  if (!evaluation && !p.approved) return 'APPROVAL_REQUIRED';
  if (p.totalPaise > 200_000 && !(evaluation ? evalHighValueAck : p.highValueApproved)) return 'HIGH_VALUE_APPROVAL_REQUIRED';
  return null;
}
