import { pgTable, uuid, text, integer, jsonb, timestamp, index, boolean, doublePrecision, check } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(), account: text('account').notNull(), // REGISTERED | EVALUATION
  email: text('email').unique(), passwordHash: text('password_hash'), address: text('address'),
  diet: text('diet').notNull(), allergens: text('allergens').array().notNull(), city: text('city').notNull(),
  budget: integer('budget').notNull(), lat: doublePrecision('lat'), lng: doublePrecision('lng'), state: jsonb('state') }); // cart and pending preview
export const tokens = pgTable('access_tokens', {
  hash: text('hash').primaryKey(), kind: text('kind').notNull(), // mcp | session
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull() });
export const orders = pgTable('orders', {
  id: uuid('id').primaryKey(), userId: uuid('user_id').notNull().references(() => users.id),
  previewHash: text('preview_hash').notNull().unique(), total: integer('total').notNull(),
  items: jsonb('items').notNull(), status: text('status').notNull(),
  changedAt: timestamp('changed_at', { withTimezone: true }).notNull().defaultNow(), events: jsonb('events').notNull() },
  (t) => [index('orders_user').on(t.userId), index('orders_status').on(t.status)]);

// Source ids are the primary keys: the graders and MCP tools use them directly.
export const restaurants = pgTable('restaurants', {
  id: text('id').primaryKey(), name: text('name').notNull(), city: text('city').notNull(), cuisine: text('cuisine').notNull(),
  description: text('description').notNull(), lat: doublePrecision('lat').notNull(), lng: doublePrecision('lng').notNull(),
  rating: doublePrecision('rating').notNull(), open_hours: text('open_hours').notNull(), is_open: boolean('is_open').notNull(),
  price_band: integer('price_band').notNull() }, (t) => [index('restaurants_city').on(t.city)]);
export const dishes = pgTable('dishes', {
  id: text('id').primaryKey(), restaurant_id: text('restaurant_id').notNull().references(() => restaurants.id),
  name: text('name').notNull(), veg_type: text('veg_type').notNull(), jain_friendly: boolean('jain_friendly').notNull(),
  spice_level: integer('spice_level').notNull(), allergens: text('allergens').array().notNull(),
  allergen_status: text('allergen_status').notNull(), price_paise: integer('price_paise').notNull(),
  prep_minutes: integer('prep_minutes').notNull(), rating: doublePrecision('rating').notNull() },
  (t) => [index('dishes_restaurant').on(t.restaurant_id), check('price_positive', sql`${t.price_paise} > 0`),
    check('spice_range', sql`${t.spice_level} between 0 and 5`)]);
