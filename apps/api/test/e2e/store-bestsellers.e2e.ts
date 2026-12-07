// The store's Bestsellers shelf: products the admin ticked "Bestseller in app" come first; with none ticked, the
// top sellers stand in; a product that never sold is never one. Against the real local stack.
import { PARTNERS, api, login, preflight, sql } from './helpers';

let token = '';
beforeAll(async () => {
  await preflight();
  token = await login(PARTNERS.ritika.email, PARTNERS.ritika.password);
});
afterAll(() => { sql(`update products set is_bestseller=false, sales_count=0`); });

const ids = () => sql(`select string_agg(id::text, ',') from (select id from products where is_active order by name limit 3) t`).split(',');

it('shows the ticked products, then the top sellers when none is ticked', async () => {
  const [a, b, c] = ids();
  sql(`update products set is_bestseller=false, sales_count=0`);

  // Nothing ticked, nothing sold: no shelf (the app hides the section).
  const none = await api(token, 'GET', '/store/bestsellers');
  expect(none.s).toBe(200);
  expect(none.b.data).toHaveLength(0);

  // Nothing ticked, two sold: the better seller first.
  sql(`update products set sales_count=5 where id='${a}'; update products set sales_count=9 where id='${b}'`);
  const sold = await api(token, 'GET', '/store/bestsellers');
  expect(sold.b.source).toBe('sales');
  expect(sold.b.data.map((p: any) => p.id)).toEqual([b, a]);

  // One ticked (and never sold): only the ticked one, whatever sold.
  sql(`update products set is_bestseller=true where id='${c}'`);
  const picked = await api(token, 'GET', '/store/bestsellers');
  expect(picked.b.source).toBe('chosen');
  expect(picked.b.data.map((p: any) => p.id)).toEqual([c]);
  expect(picked.b.data[0].isBestseller).toBe(true);

  // The product list carries the flag, and lists the ticked product first.
  const list = await api(token, 'GET', '/store/products?pageSize=5');
  expect(list.b.data[0].id).toBe(c);
  expect(list.b.data.every((p: any) => 'isBestseller' in p)).toBe(true);

  // The limit is honoured, and a stranger is refused.
  sql(`update products set is_bestseller=true where id in ('${a}','${b}')`);
  expect((await api(token, 'GET', '/store/bestsellers?limit=2')).b.data).toHaveLength(2);
  expect((await api(null, 'GET', '/store/bestsellers')).s).toBe(401);
});

it('lists products for a dog or a cat, or by id (the "For Simba" and "Order again" shelves)', async () => {
  const dog = (await api(token, 'GET', '/store/products?tag=dog&pageSize=50')).b;
  expect(dog.total).toBeGreaterThan(0);
  expect(dog.data.every((p: any) => p.tags.includes('dog') || (p.tags.length === 0 && /(^| )dog|pupp/i.test(p.name)))).toBe(true);
  const dogs = Number(sql(`select count(*) from products where is_active and ('dog' = any(tags) or (cardinality(tags) = 0 and (name ilike 'dog%' or name ilike '% dog%' or name ilike '%puppy%' or name ilike '%puppies%')))`));
  // A cat product is not offered for a dog just because both words appear nowhere.
  const cat = (await api(token, 'GET', '/store/products?tag=cat&pageSize=50')).b;
  expect(cat.data.every((p: any) => p.tags.includes('cat') || / cat|^cat|kitten/i.test(p.name))).toBe(true);
  expect(dog.total).toBe(dogs);
  // Anything other than dog or cat is ignored rather than matching nothing.
  const all = (await api(token, 'GET', '/store/products')).b.total;
  expect((await api(token, 'GET', '/store/products?tag=fish')).b.total).toBe(all);

  const [a, b] = ids();
  const two = (await api(token, 'GET', `/store/products?ids=${a},${b},not-an-id`)).b;
  expect(two.data.map((p: any) => p.id).sort()).toEqual([a, b].sort());
  // Page size is capped, so one request cannot pull the whole catalogue.
  expect((await api(token, 'GET', '/store/products?pageSize=5000')).b.data.length).toBeLessThanOrEqual(50);
});
