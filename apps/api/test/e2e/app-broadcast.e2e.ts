// App broadcasts from the website panel: customers and partners separately, filters, opt-out, no double sending.
import { randomUUID } from 'node:crypto';
import { APP_CUSTOMER, PARTNERS, api, login, otpLogin, preflight, signedApi, sql, userId, waitFor, wp, wpRest } from './helpers';

const PANEL = 'connector/panel/broadcasts';
const owner = { by: 'Test Owner', role: 'admin' };
const MARK = 'E2E broadcast';
let custId = '', cust = '', ritika = '', ritikaId = '', hadPrefs = '', savedTemplates = '';

const count = (id: string) => Number(sql(`select count(*) from notifications where type='broadcast' and data->>'broadcastId'='${id}'`));
const got = (id: string, user: string) => Number(sql(`select count(*) from notifications where user_id='${user}' and data->>'broadcastId'='${id}'`));
const send = (body: Record<string, unknown>) => signedApi('POST', `${PANEL}/send`, { body: { title: MARK, body: 'Hello', ...owner, ...body } });
const clean = () => { sql(`delete from notifications where title='${MARK}'`); sql(`delete from app_broadcasts where title='${MARK}'`); };

beforeAll(async () => {
  await preflight();
  clean();
  cust = await otpLogin(APP_CUSTOMER);
  custId = userId(APP_CUSTOMER);
  ritika = await login(PARTNERS.ritika.email, PARTNERS.ritika.password);
  ritikaId = sql(`select id from users where email='${PARTNERS.ritika.email}'`);
  hadPrefs = sql(`select tips from notification_preferences where user_id='${custId}'`);
  sql(`update notification_preferences set tips=true where user_id='${custId}'`);
  savedTemplates = wp(`echo base64_encode(wp_json_encode(get_option('wt_app_templates', array())));`).trim();
});
afterAll(() => {
  clean();
  if (hadPrefs) sql(`update notification_preferences set tips=${hadPrefs === 't' || hadPrefs === 'true'} where user_id='${custId}'`);
  else sql(`delete from notification_preferences where user_id='${custId}'`);
  const list = JSON.parse(Buffer.from(savedTemplates, 'base64').toString() || '[]');
  if (Array.isArray(list)) wp(`update_option('wt_app_templates', json_decode(base64_decode('${savedTemplates}'), true), false);`);
});

it('customers get a customer message, partners do not', async () => {
  const id = randomUUID();
  const before = await signedApi('GET', PANEL, { query: { audience: 'customers' } });
  expect(before.s).toBe(200);
  const r = await send({ id, audience: 'customers' });
  expect(r.s).toBe(200);
  expect(r.b).toMatchObject({ recipients: before.b.people, repeated: false });
  expect(count(id)).toBe(before.b.people);
  expect(got(id, custId)).toBe(1);
  expect(got(id, ritikaId)).toBe(0);
  const inbox = await api(cust, 'GET', '/notifications');
  expect(inbox.b.some((n: any) => n.title === MARK && n.type === 'broadcast')).toBe(true);
  expect(await waitFor(() => sql(`select status from app_broadcasts where id='${id}'`) === 'sent', 10000, 300)).toBe(true);
  const after = await signedApi('GET', PANEL, { query: { audience: 'customers' } });
  expect(after.b.history.find((h: any) => h.id === id)).toMatchObject({ audience: 'customers', sentBy: 'Test Owner', status: 'sent' });
});

it('partners get a partner message, by type and city, and only approved ones', async () => {
  const all = randomUUID();
  expect((await send({ id: all, audience: 'partners' })).s).toBe(200);
  expect(count(all)).toBe(Number(sql(`select count(*) from partner_profiles p join users u on u.id=p.user_id where p.status='approved' and u.is_active and u.role='partner'`)));
  expect(got(all, ritikaId)).toBe(1);
  expect(got(all, custId)).toBe(0);
  expect((await api(ritika, 'GET', '/notifications')).b.some((n: any) => n.title === MARK)).toBe(true);

  const walkers = await signedApi('GET', PANEL, { query: { audience: 'partners', mode: 'walking', city: 'lucknow' } });
  expect(walkers.b.people).toBe(Number(sql(`select count(*) from partner_profiles p join users u on u.id=p.user_id where p.status='approved' and u.is_active and u.role='partner' and 'walking'=any(p.modes) and lower(p.city)='lucknow'`)));
});

it('sending the same message twice, even at the same moment, reaches people once', async () => {
  const id = randomUUID();
  const rs = await Promise.all([send({ id, audience: 'partners' }), send({ id, audience: 'partners' }), send({ id, audience: 'partners' })]);
  expect(rs.every((r) => r.s === 200)).toBe(true);
  expect(rs.filter((r) => r.b.repeated === false)).toHaveLength(1);
  expect(got(id, ritikaId)).toBe(1);
});

it('offers skip customers who switched them off; important notices still reach them', async () => {
  expect((await api(cust, 'PUT', '/notifications/preferences', { tips: false })).s).toBeLessThan(300);
  const offer = randomUUID(), notice = randomUUID();
  await send({ id: offer, audience: 'customers' });
  await send({ id: notice, audience: 'customers', important: '1' });
  expect(got(offer, custId)).toBe(0);
  expect(got(notice, custId)).toBe(1);
  await api(cust, 'PUT', '/notifications/preferences', { tips: true });
});

it('refuses staff, unsigned calls, empty or long text, and unknown choices', async () => {
  const id = randomUUID();
  expect((await send({ id, audience: 'partners', role: 'staff' })).s).toBe(403);
  expect((await signedApi('POST', `${PANEL}/send`, { body: { id, audience: 'partners', title: MARK, body: 'x', ...owner }, sig: 'bad' })).s).toBeGreaterThanOrEqual(401);
  expect((await send({ id, audience: 'everyone' })).s).toBe(400);
  expect((await send({ id, audience: 'partners', body: ' ' })).s).toBe(400);
  expect((await send({ id, audience: 'partners', body: 'x'.repeat(241) })).s).toBe(400);
  expect((await send({ id: 'nope', audience: 'partners' })).s).toBe(400);
  expect((await send({ id, audience: 'partners', city: 'Nowhere' })).s).toBe(400);
  expect(count(id)).toBe(0);
});

it('a test goes to one account only, and must match the chosen app', async () => {
  const phone = APP_CUSTOMER.slice(3);
  const ok = await signedApi('POST', `${PANEL}/test`, { body: { audience: 'customers', phone, title: MARK, body: 'Just a test', ...owner } });
  expect(ok.s).toBe(200);
  expect(Number(sql(`select count(*) from notifications where title='${MARK}' and body='Just a test'`))).toBe(1);
  expect((await signedApi('POST', `${PANEL}/test`, { body: { audience: 'partners', phone, title: MARK, body: 'x', ...owner } })).s).toBe(400);
});

it('works through the website panel for the owner, with saved templates, and not for visitors', async () => {
  expect(wpRest(null, 'GET', '/wt/v1/panel/broadcasts').s).toBeGreaterThanOrEqual(401);
  const admin = wp(`echo get_users(array('role'=>'administrator','number'=>1))[0]->user_login;`).trim();
  const saved = wpRest(admin, 'POST', '/wt/v1/panel/broadcasts/save-template', { audience: 'partners', title: MARK, body: 'Saved text' });
  expect(saved.s).toBe(200);
  const t = saved.d.templates.find((x: any) => x.title === MARK);
  expect(t).toMatchObject({ audience: 'partners', body: 'Saved text' });
  const id = randomUUID();
  const sent = wpRest(admin, 'POST', '/wt/v1/panel/broadcasts/send', { id, audience: 'partners', title: MARK, body: 'From the panel' });
  expect(sent.s).toBe(200);
  expect(got(id, ritikaId)).toBe(1);
  const del = wpRest(admin, 'POST', '/wt/v1/panel/broadcasts/delete-template', { templateId: t.id });
  expect(del.d.templates.some((x: any) => x.id === t.id)).toBe(false);
});
