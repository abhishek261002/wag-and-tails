// Login code limits and "Delete my account", against the real local stack. Start the API with NODE_ENV unset and
// WITHOUT AUTH_LIMITS=off for the limit tests (they are skipped when the limits are switched off).
import { api, preflight, signedApi, sleep, sql, wpJson, wp } from './helpers';

const stamp = String(Date.now()).slice(-6);
const PHONE = `+919${'7'}${stamp}11`;
const PHONE2 = `+919${'7'}${stamp}22`;
const ten = PHONE.slice(3);
let tok = '';
let id = '';
/** The limit tests need an API with the limits on; full runs switch them off (AUTH_LIMITS=off, E2E_LIMITS_OFF=1). */
const limited = process.env.E2E_LIMITS_OFF ? it.skip : it;

async function signUp(phone: string) {
  const req = await api(null, 'POST', '/auth/otp/request', { phone });
  const r = await api(null, 'POST', '/auth/register', {
    phone, otp: req.b.otp, name: 'Delete Me', city: 'Lucknow', email: `del${phone.slice(-6)}@test.in`,
    pets: [{ name: 'Bruno', species: 'dog', breed: 'Beagle', sex: 'male', ageYears: 3, ageMonths: 0 }],
  });
  if (r.s !== 201) throw new Error(JSON.stringify(r.b));
  return { tok: r.b.tokens.accessToken as string, refresh: r.b.tokens.refreshToken as string, id: r.b.user.id as string };
}

beforeAll(preflight);
afterAll(() => {
  for (const p of [PHONE, PHONE2]) {
    const u = sql(`select id from users where phone='${p}'`);
    if (u) { sql(`delete from audit_logs where user_id='${u}'`); sql(`delete from users where id='${u}'`); }
    sql(`delete from otp_tokens where phone='${p}'`);
  }
  if (id) { sql(`delete from bookings where customer_id='${id}'`); sql(`delete from audit_logs where user_id='${id}'`); sql(`delete from users where id='${id}'`); }
});

limited('a code stops working after 5 wrong tries, even when they all arrive at once', async () => {
  const right = (await api(null, 'POST', '/auth/otp/request', { phone: PHONE2 })).b.otp as string;
  const wrong = right === '111111' ? '222222' : '111111';
  const tries = await Promise.all(Array.from({ length: 12 }, () => api(null, 'POST', '/auth/otp/verify', { phone: PHONE2, otp: wrong })));
  expect(tries.filter((r) => r.s === 401)).toHaveLength(5);
  expect(tries.filter((r) => r.s === 429)).toHaveLength(7);
  const late = await api(null, 'POST', '/auth/otp/verify', { phone: PHONE2, otp: right });
  expect(late.s).toBe(429);
  expect(late.b.message).toMatch(/ask for a new code/i);
  // A new code works, and checking a right code twice does not use up tries.
  const next = (await api(null, 'POST', '/auth/otp/request', { phone: PHONE2 })).b.otp;
  for (let i = 0; i < 6; i++) expect((await api(null, 'POST', '/auth/otp/verify', { phone: PHONE2, otp: next })).s).toBe(200);
});

limited('one number can ask for 6 codes in 15 minutes', async () => {
  let blocked = 0;
  for (let i = 0; i < 6; i++) if ((await api(null, 'POST', '/auth/otp/request', { phone: PHONE2 })).s === 429) blocked++;
  expect(blocked).toBe(2); // two were sent in the test above
});

it('a used refresh token works for one more minute, never after signing out', async () => {
  sql(`delete from otp_tokens where phone='${PHONE2}'`); // the test before this one used up the number's codes
  const me = await signUp(PHONE2);
  const refresh = (t: string) => api(null, 'POST', '/auth/refresh', { refreshToken: t });
  const one = await refresh(me.refresh);
  expect(one.s).toBe(200);
  // The answer was lost on the way: the app asks again with the old one.
  const again = await refresh(me.refresh);
  expect(again.s).toBe(200);
  sql(`update refresh_tokens set rotated_at = rotated_at - interval '2 minutes' where token='${me.refresh}'`);
  expect((await refresh(me.refresh)).s).toBe(401);
  // Signing out closes it at once, including the token exchanged a moment before.
  const last = await refresh(again.b.tokens.refreshToken);
  expect(last.s).toBe(200);
  await api(last.b.tokens.accessToken, 'POST', '/auth/logout', { refreshToken: last.b.tokens.refreshToken });
  expect((await refresh(last.b.tokens.refreshToken)).s).toBe(401);
  expect((await refresh(again.b.tokens.refreshToken)).s).toBe(401);
});

it('deleting is refused without the word, for partners, and while a booking is open', async () => {
  const me = await signUp(PHONE);
  tok = me.tok; id = me.id;
  expect((await api(null, 'GET', '/users/me/deletion')).s).toBe(401);
  expect((await api(tok, 'GET', '/users/me/deletion')).b).toEqual({ bookings: 0, orders: 0, canDelete: true });
  expect((await api(tok, 'POST', '/users/me/deletion', {})).s).toBe(400);

  const pet = sql(`select id from pets where customer_id='${id}'`);
  const addr = sql(`insert into addresses(user_id, line1, city, state, pincode, lat, lng, updated_at) values ('${id}', '9 Secret Lane', 'Lucknow', 'UP', '226001', 26.8, 80.9, now()) returning id`).split('\n')[0]!;
  sql(`insert into bookings(type, status, customer_id, pet_id, pet_name, pet_breed, pet_size, address_id, address_line, notes, total, updated_at) values ('grooming','confirmed','${id}','${pet}','Bruno','Beagle','medium','${addr}','9 Secret Lane','gate code 42',999,now())`);
  const busy = await api(tok, 'POST', '/users/me/deletion', { confirm: 'DELETE' });
  expect(busy.s).toBe(409);
  expect(busy.b.message).toMatch(/a booking in progress/);
  // The website's button gets the same answer.
  expect((await signedApi('POST', 'connector/customer/delete', { body: { phone: ten } })).s).toBe(409);
  expect((await api(tok, 'POST', '/connector/customer/delete', { phone: ten })).s).toBe(401);
  sql(`update bookings set status='completed' where customer_id='${id}'`);
});

it('deletes the person everywhere, keeps the money record, and frees the number', async () => {
  wp(`wt_profile_save( '${ten}', array( 'name' => 'Delete Me', 'address' => '9 Secret Lane', 'pincode' => '226001', 'city' => 'lucknow' ), 'self' ); wt_points_add( '${ten}', 120, 'Test', '' );`);
  expect((await api(tok, 'POST', '/users/me/deletion', { confirm: 'DELETE' })).b).toEqual({ deleted: true });

  // Every open sign-in is dead at once.
  expect((await api(tok, 'GET', '/users/me')).s).toBe(401);
  const row = sql(`select row_to_json(t)::text from (select u.phone, u.email, u.is_active, p.first_name, p.last_name from users u join user_profiles p on p.user_id=u.id where u.id='${id}') t`);
  expect(JSON.parse(row)).toEqual({ phone: `deleted:${id}`, email: null, is_active: false, first_name: 'Deleted', last_name: 'customer' });
  expect(sql(`select name from pets where customer_id='${id}'`)).toBe('Deleted pet');
  expect(sql(`select line1, lat from addresses where user_id='${id}'`)).toBe('Deleted|0');
  expect(sql(`select count(*) from refresh_tokens where user_id='${id}'`)).toBe('0');
  expect(sql(`select status, total, notes is null from bookings where customer_id='${id}'`)).toBe('completed|999.00|t');

  // The website is told within a few seconds.
  let left: any = null;
  for (let i = 0; i < 12; i++) {
    left = wpJson(`array( 'p' => wt_profile_get( '${ten}' ), 'pts' => wt_points_balance( '${ten}' ) )`);
    if (!left.p) break;
    await sleep(1000);
  }
  expect(left).toEqual({ p: null, pts: 0 });

  // The same number can start again as a new customer.
  sql(`delete from otp_tokens where phone='${PHONE}'`);
  const again = await signUp(PHONE);
  expect(again.id).not.toBe(id);
  // And delete from the website's side.
  expect((await signedApi('POST', 'connector/customer/delete', { body: { phone: ten } })).b).toEqual({ deleted: true });
  expect((await api(again.tok, 'GET', '/users/me')).s).toBe(401);
  sql(`delete from audit_logs where user_id='${again.id}'`); sql(`delete from users where id='${again.id}'`);
  expect((await signedApi('POST', 'connector/customer/delete', { body: { phone: ten } })).b).toEqual({ deleted: true });
});
