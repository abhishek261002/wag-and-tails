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

/** The WhatsApp code step the partner app does (local test mode hands the code back). */
async function proveNumber(phone: string) {
  const sent = await api(null, 'POST', '/auth/otp/request', { phone });
  return api(null, 'POST', '/auth/partner/otp/verify', { phone, otp: sent.b.otp });
}
let signupToken = '';

beforeAll(preflight);
afterAll(() => {
  if (id) sql(`delete from audit_logs where entity_id='${id}'`);
  sql(`delete from users where email='${email}'`);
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
  // The customer app does not let a partner in.
  const sent = await api(null, 'POST', '/auth/otp/request', { phone: PHONE });
  const asCustomer = await api(null, 'POST', '/auth/otp/verify', { phone: PHONE, otp: sent.b.otp });
  expect(asCustomer.s).toBe(403);
  expect(asCustomer.b.message).toMatch(/Partner app/);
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
