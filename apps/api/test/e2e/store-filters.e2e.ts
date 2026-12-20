// The store's filters (pet, size, category, combos, bestsellers) and its search. Against the real local stack.
import { PARTNERS, api, login, preflight, sql } from './helpers';

let token = '';
const list = async (q: string) => (await api(token, 'GET', `/store/products?pageSize=50&${q}`)).b;
beforeAll(async () => {
  await preflight();
  token = await login(PARTNERS.ritika.email, PARTNERS.ritika.password);
});

it('offers only choices that have products, with counts that match the list', async () => {
  const f = (await api(token, 'GET', '/store/filters')).b;
  expect(f.pets.map((p: any) => p.key)).toEqual(['dog', 'cat']);
  expect(f.sizes.length).toBeGreaterThan(2);
  expect(f.combos.count).toBeGreaterThan(0);
  for (const p of f.pets) expect((await list(`tag=${p.key}`)).total).toBe(p.count);
  for (const s of f.sizes) expect((await list(`size=${s.key}`)).total).toBe(s.count);
  expect((await list('combo=1')).total).toBe(f.combos.count);
  expect((await api(null, 'GET', '/store/filters')).s).toBe(401);
});

it('filters by size in stock, not mixing Large with X-Large', async () => {
  const large = await list('size=l');
  expect(large.data.every((p: any) => p.variants.some((v: any) => v.stockQty > 0 && /^large( \/|$)/i.test(v.name)))).toBe(true);
  const sqlLarge = Number(sql(`select count(distinct p.id) from products p join product_variants v on v.product_id=p.id where p.is_active and v.stock_qty>0 and v.name ~* '^large( /|$)'`));
  expect(large.total).toBe(sqlLarge);
  const all = (await list('')).total;
  expect((await list('size=huge')).total).toBe(all); // unknown size is ignored
});

it('combos are sets, not "adjustable settings" or a category of their own', async () => {
  const c = await list('combo=1');
  expect(c.data.every((p: any) => /\b(combo|set|kit|bundle|hamper)\b|pack of /i.test(p.name))).toBe(true);
});

it('combines filters, and searches words in any order, plurals and category names', async () => {
  const cats = (await api(token, 'GET', '/store/categories')).b;
  const harness = cats.find((c: any) => /harness/i.test(c.name));
  const both = await list(`tag=cat&combo=1&categoryId=${harness.id}`);
  expect(both.total).toBeGreaterThan(0);
  expect(both.data.every((p: any) => p.categoryId === harness.id && /cat/i.test(p.name))).toBe(true);

  const a = await list('search=shampoo%20dog');
  expect(a.total).toBeGreaterThan(0);
  expect((await list('search=dog%20shampoo')).total).toBe(a.total);
  expect((await list('search=harnesses')).total).toBe((await list('search=harness')).total);
  expect((await list('search=zzzz')).total).toBe(0);
});

it('"bestsellers only" shows the same products as the shelf', async () => {
  const shelf = (await api(token, 'GET', '/store/bestsellers?limit=24')).b.data.map((p: any) => p.id).sort();
  expect((await list('best=1')).data.map((p: any) => p.id).sort()).toEqual(shelf);
});
