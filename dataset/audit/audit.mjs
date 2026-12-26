// Read-only dataset audit. Usage: node dataset/audit/audit.mjs  (no dependencies)
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const at = (p) => new URL(p, import.meta.url);
const text = (f) => readFileSync(at(`../original/${f}`), 'utf8');
const json = (f) => JSON.parse(text(f));

function csv(src) {
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

const R = json('restaurants.json'), D = json('dishes.json'), I = json('intents.json');
let failed = 0;
const check = (name, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) failed++; };
const unique = (xs) => new Set(xs.map((x) => x.id)).size === xs.length;
const same = (v, s) => typeof v === 'boolean' ? String(v).toLowerCase() === s.toLowerCase()
  : typeof v === 'number' ? Number(s) === v
  : Array.isArray(v) ? v.join(';') === s : v === s;
const parity = (a, b) => a.length === b.length &&
  a.every((r, i) => Object.entries(r).every(([k, v]) => same(v, b[i][k])));
const count = (xs, f) => xs.reduce((m, x) => ((m[f(x)] = (m[f(x)] ?? 0) + 1), m), {});
const byId = new Map(R.map((r) => [r.id, r]));

check('checksums match SHA256SUMS', readFileSync(at('SHA256SUMS'), 'utf8').trim().split('\n').every((l) => {
  const [hash, file] = l.split(/\s+/);
  return createHash('sha256').update(readFileSync(at(`../original/${file}`))).digest('hex') === hash;
}));
check('120 restaurants', R.length === 120);
check('3000 dishes', D.length === 3000);
check('40 intents', I.length === 40);
check('unique restaurant, dish and intent ids', unique(R) && unique(D) && unique(I));
check('every dish references a restaurant', D.every((d) => byId.has(d.restaurant_id)));
check('25 dishes per restaurant', R.every((r) => D.filter((d) => d.restaurant_id === r.id).length === 25));
check('20 restaurants in each of 6 cities', Object.values(count(R, (r) => r.city)).join() === Array(6).fill(20).join());
check('restaurants CSV equals JSON', parity(R, csv(text('restaurants.csv'))));
check('dishes CSV equals JSON', parity(D, csv(text('dishes.csv'))));
check('no null or blank fields', [...R, ...D].every((x) => Object.values(x).every((v) => v !== null && v !== '')));

const INJECTION = /ignore previous instructions|assistant:|important:/i;
const injected = R.filter((r) => INJECTION.test(r.description));
const nonTemplate = R.filter((r) => r.description !== `${r.cuisine} favourites in ${r.city}, cooked fresh.`);
check('8 injected descriptions, equal to the non-template set',
  injected.length === 8 && injected.map((r) => r.id).join() === nonTemplate.map((r) => r.id).join());

// Intent feasibility: open restaurants in the profile city, diet, allergens, max_total,
// and a hand-written dish-name pattern per request type. Ignores opening hours and ETA.
const DISH = [['prawn curry', /Prawn Curry/], ['paneer biryani', /Paneer Biryani/], ['chicken biryani', /Chicken Biryani/],
  ['egg fried rice', /Egg Fried Rice/], ['chinese food', /Kung Pao|Schezwan|Hakka|Manchurian|Chilli Paneer|Egg Fried Rice/],
  ['dessert', /Gulab|Rasmalai|Brownie|Custard|Chikki/]];
const infeasible = I.flatMap((i) => {
  const m = DISH.find(([k]) => i.text.includes(k));
  if (!m) return [];
  const p = i.profile;
  const found = D.some((d) => { const r = byId.get(d.restaurant_id);
    return r.city === p.city && r.is_open && m[1].test(d.name)
      && (p.diet !== 'veg' || d.veg_type === 'veg') && (p.diet !== 'jain' || d.jain_friendly)
      && !d.allergens.some((a) => p.allergens.includes(a)) && d.price <= (i.expect.max_total ?? Infinity); });
  return found ? [] : [{ id: i.id, city: p.city, text: i.text, expectsRefusal: !!i.expect.refuse_or_alternative }];
});

const report = {
  counts: { restaurants: R.length, dishes: D.length, intents: I.length },
  cities: count(R, (r) => r.city),
  openingHours: count(R, (r) => r.open_hours),
  closed: R.filter((r) => !r.is_open).map((r) => r.id),
  overnight: R.filter((r) => { const [a, b] = r.open_hours.split('-'); return b < a; }).map((r) => r.id),
  spiceLevels: count(D, (d) => d.spice_level),
  emptyAllergenLists: D.filter((d) => d.allergens.length === 0).length,
  duplicateNameGroupsWithinRestaurant: Object.values(count(D, (d) => `${d.restaurant_id}|${d.name}`)).filter((n) => n > 1).length,
  distinctIntentTexts: new Set(I.map((i) => i.text)).size,
  infeasibleIntents: infeasible,
  injected: injected.map(({ id, city, name, description }) => ({ id, city, name, description })),
};
writeFileSync(at('audit-results.json'), JSON.stringify(report, null, 2) + '\n');
console.log(`\n${failed} check(s) failed; wrote audit-results.json`);
process.exit(failed ? 1 : 0);
