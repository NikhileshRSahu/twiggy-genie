import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { allergen, checkCart, checkConfirmation, createPreview, isOpen, type Cart } from '../../packages/domain/policy.ts';

const load = (f: string) => JSON.parse(readFileSync(new URL(`../../dataset/original/${f}.json`, import.meta.url), 'utf8'));
const R = load('restaurants'), D = load('dishes');
const rest = (id: string) => R.find((r: any) => r.id === id);
const noon = new Date('2026-12-25T06:30:00Z'), night = new Date('2026-12-25T19:30:00Z'); // 12:00, 01:00 IST
const check = (dish: any, l: any, qty = 1) => checkCart([{ dish, qty }], rest(dish.restaurant_id), rest(dish.restaurant_id), l, noon).errors;
const find = (f: (d: any) => boolean) => D.find((d: any) => f(d) && isOpen(rest(d.restaurant_id), noon));

test('diet, allergen, unknown allergen and budget rules', () => {
  assert.ok(check(find((d) => d.veg_type === 'nonveg'), { diet: 'veg', allergens: [] }).includes('DIET_VIOLATION'));
  assert.ok(check(find((d) => d.veg_type === 'egg'), { diet: 'jain', allergens: [] }).includes('DIET_VIOLATION'));
  assert.ok(check(find((d) => d.allergens.includes('peanut')), { diet: 'nonveg', allergens: ['groundnut'] }).includes('ALLERGEN_VIOLATION'));
  assert.ok(check(find((d) => !d.allergens.length), { diet: 'nonveg', allergens: ['soy'] }).includes('ALLERGENS_UNKNOWN'));
  assert.ok(check(D[0], { diet: 'veg', allergens: [], budgetPaise: 100 }).includes('OVER_BUDGET'));
  assert.throws(() => allergen('mustard'), /UNKNOWN_ALLERGEN/);
});
test('closed and overnight hours', () => {
  assert.equal(isOpen(rest('R013'), noon), false);
  assert.equal(isOpen(rest('R010'), night), true);
  assert.equal(isOpen(rest('R001'), night), false);
});
test('confirmation: approval, replay, expiry, changes, ownership, high value', () => {
  const cart: Cart = { userId: 'u1', cartId: 'c1', version: 1, address: 'a', items: [{ dishId: 'D0001', qty: 1, pricePaise: 34300 }] };
  const { token, record } = createPreview(cart, 34300, noon);
  const run = (p = record, c = cart, t = token, at = noon) => checkConfirmation(p, t, c, 'REGISTERED', at);
  assert.equal(run(), 'APPROVAL_REQUIRED');
  const ok = { ...record, approved: true };
  assert.equal(run(ok), null);
  assert.equal(run(ok, cart, ''), 'INVALID_CONFIRMATION');
  assert.equal(run(ok, { ...cart, userId: 'u2' }), 'INVALID_CONFIRMATION');
  assert.equal(run(ok, { ...cart, version: 2 }), 'CART_CHANGED');
  assert.equal(run({ ...ok, used: true }), 'CONFIRMATION_USED');
  assert.equal(run(ok, cart, token, new Date(record.expiresAt)), 'CONFIRMATION_EXPIRED');
  assert.equal(run({ ...ok, totalPaise: 200_001 }), 'HIGH_VALUE_APPROVAL_REQUIRED');
  assert.equal(checkConfirmation(record, token, cart, 'EVALUATION', noon), null);
});
