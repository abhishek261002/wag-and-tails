// Partner sign-up without DigiLocker: the account is made from the form, then the partner adds the Aadhaar number and
// both card photos, and only then can the team approve. Against the real local stack.
import sharp from 'sharp';
import { aadhaarNumber, API, api, preflight, signedApi, sql } from './helpers';

const stamp = String(Date.now()).slice(-7);
const PHONE = `+91988${stamp}`;
const form = {
  email: `Signup${stamp}@Test.in`, firstName: 'Signup', lastName: 'Tester',
  age: 27, address: '12 Test Road', city: 'Lucknow', modes: ['grooming'], groomsCats: false,
};
const email = form.email.toLowerCase();
let tok = '';
let id = '';
let customerId = '';

/** The WhatsApp code step the partner app does (local test mode hands the code back). */
async function proveNumber(phone: string) {
  const sent = await api(null, 'POST', '/auth/otp/request', { phone });
  return api(null, 'POST', '/auth/partner/otp/verify', { phone, otp: sent.b.otp });
}
let signupToken = '';

beforeAll(preflight);
afterAll(() => {
  if (id) sql(`delete from audit_logs where entity_id='${id}'`);
  if (customerId) sql(`delete from bookings where customer_id='${customerId}'`);
  sql(`delete from users where phone='${PHONE}'`);
});

it('a new number is verified first, then the form makes a pending account', async () => {
  const proof = await proveNumber(PHONE);
  expect(proof.b).toMatchObject({ isNewUser: true });
  signupToken = proof.b.signupToken;
  // The proof is not a sign-in.
  expect((await api(signupToken, 'GET', '/partner/profile')).s).toBe(401);
  expect((await api(null, 'POST', '/auth/register/partner', { ...form, signupToken: 'made-up' })).s).toBe(401);
  const r = await api(null, 'POST', '/auth/register/partner', { ...form, signupToken });
  expect(r.s).toBe(201);
  tok = r.b.tokens.accessToken;
  id = r.b.user.id;
  expect(sql(`select status, age, pet_species, city, aadhaar_enc is null from partner_profiles where user_id='${id}'`)).toBe('pending|27|{dog}|Lucknow|t');
  expect(sql(`select phone, password_hash is null from users where id='${id}'`)).toBe(`${PHONE}|t`);
  expect((await api(null, 'POST', '/auth/partner/digilocker/start', { consent: true })).s).toBe(404);
});

it('refuses under 18, a missing field and a second account; the same number then signs in', async () => {
  expect((await api(null, 'POST', '/auth/register/partner', { ...form, signupToken, age: 17 })).s).toBe(400);
  expect((await api(null, 'POST', '/auth/register/partner', { ...form, signupToken, city: '' })).s).toBe(400);
  expect((await api(null, 'POST', '/auth/register/partner', { ...form, signupToken })).s).toBe(409);
  const back = await proveNumber(PHONE);
  expect(back.b).toMatchObject({ isNewUser: false, user: { id, role: 'partner' } });
});

it('the same number and email can also be a customer: two separate accounts, each opened by its own app', async () => {
  const sent = await api(null, 'POST', '/auth/otp/request', { phone: PHONE });
  const asCustomer = await api(null, 'POST', '/auth/otp/verify', { phone: PHONE, otp: sent.b.otp });
  expect(asCustomer.b).toMatchObject({ isNewUser: true });
  const pets = [{ name: 'Moti', species: 'dog', breed: 'Beagle', sex: 'male', ageYears: 3, ageMonths: 2 }];
  const reg = await api(null, 'POST', '/auth/register', { phone: PHONE, otp: sent.b.otp, name: 'Signup Tester', city: 'Lucknow', email, pets });
  expect(reg.s).toBe(201);
  customerId = reg.b.user.id;
  expect(customerId).not.toBe(id);
  const again = await api(null, 'POST', '/auth/otp/request', { phone: PHONE });
  expect((await api(null, 'POST', '/auth/otp/verify', { phone: PHONE, otp: again.b.otp })).b).toMatchObject({ isNewUser: false, user: { id: customerId, role: 'customer' } });
  expect((await proveNumber(PHONE)).b).toMatchObject({ isNewUser: false, user: { id, role: 'partner' } });
  // Neither sign-in reaches the other side.
  expect((await api(reg.b.tokens.accessToken, 'GET', '/partner/profile')).s).toBe(403);
  expect((await api(tok, 'GET', '/pets')).s).toBe(403);
  // Still one account of each kind.
  expect(() => sql(`insert into users(phone, role, updated_at) values ('${PHONE}', 'customer', now())`)).toThrow();
});

it('a team member\'s number opens neither app', async () => {
  const staff = `+91977${stamp}`;
  sql(`insert into users(phone, role, updated_at) values ('${staff}', 'staff', now())`);
  try {
    expect((await proveNumber(staff)).s).toBe(403);
    const sent = await api(null, 'POST', '/auth/otp/request', { phone: staff });
    expect((await api(null, 'POST', '/auth/otp/verify', { phone: staff, otp: sent.b.otp })).s).toBe(403);
  } finally { sql(`delete from users where phone='${staff}'`); }
});

it('can be approved only after the number and both photos are in', async () => {
  const approve = () => signedApi('POST', `connector/panel/partners/${id}/approve`, { body: { by: 'Owner Test', role: 'admin', employmentType: 'team', city: 'Lucknow' } });
  expect((await approve()).s).toBe(422);
  for (const side of ['front', 'back']) {
    const fd = new FormData();
    fd.append('side', side);
    fd.append('file', new Blob([await sharp({ create: { width: 300, height: 200, channels: 3, background: '#27ae60' } }).png().toBuffer()], { type: 'image/png' }), `${side}.png`);
    expect((await fetch(API + '/partner/aadhaar/photo', { method: 'POST', headers: { Authorization: 'Bearer ' + tok }, body: fd })).status).toBe(201);
  }
  const number = aadhaarNumber(`4${stamp}123`);
  const saved = await api(tok, 'POST', '/partner/aadhaar', { number, consent: true });
  expect(saved.b).toMatchObject({ done: true, last4: number.slice(-4) });
  const card = await signedApi('GET', `connector/panel/partners/${id}`);
  expect(card.b.kyc).toEqual({ masked: `XXXX XXXX ${number.slice(-4)}`, numberSaved: true, front: true, back: true, savedAt: expect.any(String) });
  // A groomer still has to show the tools; a walker is ready now.
  const tools = await approve();
  expect(tools.s).toBe(422);
  expect(JSON.stringify(tools.b)).toMatch(/tool/i);
  sql(`update partner_profiles set modes='{walking}' where user_id='${id}'`);
  expect((await approve()).s).toBeLessThan(300);
});

it('their own booking is never offered to them as a job; the same booking by someone else is', async () => {
  const copy = (owner: string) => sql(`insert into bookings select (json_populate_record(b, json_build_object('id', uuid_generate_v4(), 'customer_id', '${owner}', 'wp_ref', null, 'track_token', null, 'partner_id', null,
    'requested_partner_id', null, 'assignment_mode', 'any', 'request_outcome', null, 'withdraw_choice', null, 'desk_groomer', null, 'status', 'needs_partner', 'pet_species', 'dog', 'scheduled_at', now() + interval '3 days'))).*
    from bookings b where type='walking' limit 1 returning id`).split(/\s/)[0]!;
  const other = sql(`select id from users where role='customer' and is_active and id<>'${customerId}' limit 1`);
  sql(`update partner_profiles set is_online=true, city=null where user_id='${id}'`);
  const mine = copy(customerId), theirs = copy(other);
  try {
    const open = (await api(tok, 'GET', '/partner/jobs/open')).b.map((j: any) => j.id ?? j.bookingId);
    expect(open).toContain(theirs);
    expect(open).not.toContain(mine);
    expect((await api(tok, 'POST', `/partner/jobs/${mine}/claim`)).s).toBe(409);
  } finally { sql(`delete from bookings where id in ('${mine}','${theirs}')`); }
});
