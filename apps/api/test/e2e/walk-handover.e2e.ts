// Walks passed between walkers: one walker gives a walk back and a second walker takes it; a walk the customer reserved for one walker.
import { APP_CUSTOMER, PARTNERS, api, cleanupAuditBookings, login, otpLogin, preflight, resetWorld, sql, userId } from './helpers';

const KARAN = { email: 'karan.joshi@wagpartner.in', phone: '+919900004444', password: 'Partner@123' };
let cust = '', aman = '', karan = '', amanId = '', karanId = '', custId = '', petId = '', addrId = '';

type Open = { bookingId: string; type: string; isDirectRequest?: boolean };
const open = async (token: string) => (await api(token, 'GET', '/partner/jobs/open')).b as Open[];
const openIds = async (token: string) => (await open(token)).map((j) => j.bookingId);
const status = (id: string) => sql(`select status from bookings where id='${id}'`);
const partnerOf = (id: string) => sql(`select coalesce(partner_id::text,'') from bookings where id='${id}'`);
const pushTitles = (id: string) => sql(`select string_agg(title, ' | ' order by created_at) from notifications where user_id='${custId}' and created_at > now() - interval '5 minutes' and data::text like '%${id}%'`);

// A walk booked for later (days ahead, so giving it back is allowed), announced to walkers.
async function laterWalk(extra: Record<string, unknown> = {}) {
  const at = new Date(Date.now() + 4 * 86_400_000).toISOString();
  const r = await api(cust, 'POST', '/bookings/walking', { petId, durationMinutes: 30, scheduleNow: false, scheduledAt: at, addressId: addrId, paymentMethod: 'cash_after_service', ...extra });
  if (r.s !== 201) throw new Error(`walk refused: ${r.s} ${JSON.stringify(r.b)}`);
  const id = r.b.id as string;
  sql(`update bookings set status='searching_partner' where id='${id}' and status in ('confirmed','pending_payment')`); // announced on the next run; do it now
  return id;
}

beforeAll(async () => {
  await preflight();
  resetWorld();
  // Karan is the second walker: put him in Lucknow, online, near the customer, with no dues.
  sql(`update partner_profiles set city='Lucknow', is_online=true, status='approved', current_lat=26.8467, current_lng=80.9462 where user_id=(select id from users where phone='${KARAN.phone}')`);
  sql(`update partner_profiles set current_lat=26.8467, current_lng=80.9462 where user_id=(select id from users where phone='${PARTNERS.aman.phone}')`);
  aman = await login(PARTNERS.aman.email, PARTNERS.aman.password);
  karan = await login(KARAN.email, KARAN.password);
  amanId = userId(PARTNERS.aman.phone);
  karanId = userId(KARAN.phone);
  cust = await otpLogin(APP_CUSTOMER);
  custId = userId(APP_CUSTOMER);
  petId = sql(`select id from pets where customer_id='${custId}' and species='dog' and is_active limit 1`);
  addrId = sql(`select id from addresses where user_id='${custId}' and city='Lucknow' and pincode ~ '^[0-9]{6}$' limit 1`);
});
afterAll(() => {
  try {
    cleanupAuditBookings();
    sql(`update bookings set status='cancelled' where type='walking' and status in ('searching_partner','needs_partner','accepted','confirmed') and customer_id='${custId}'`);
    sql(`update partner_profiles set is_online=false where user_id='${karanId}'`);
  } catch { /* best effort */ }
});

describe('a walker gives a walk back and a second walker takes it', () => {
  it('both walkers are offered the walk; the first accepts', async () => {
    const id = await laterWalk();
    expect(await openIds(aman)).toContain(id);
    expect(await openIds(karan)).toContain(id);
    const take = await api(aman, 'POST', `/walking/${id}/accept`);
    expect(take.s).toBeLessThan(300);
    expect(partnerOf(id)).toBe(amanId);
    expect(await openIds(karan)).not.toContain(id); // gone from the other walker's list
    // keep for the next test
    (global as any).__walk = id;
  });

  it('the second walker cannot take a walk that is already taken', async () => {
    const id = (global as any).__walk as string;
    const r = await api(karan, 'POST', `/walking/${id}/accept`);
    expect(r.s).toBeGreaterThanOrEqual(400);
    expect(partnerOf(id)).toBe(amanId);
  });

  it('the first walker gives it back: the customer is told, and the walk is open again', async () => {
    const id = (global as any).__walk as string;
    const info = await api(aman, 'GET', `/partner/jobs/${id}/problem-info`);
    expect(info.s).toBe(200);
    const rel = await api(aman, 'POST', `/partner/jobs/${id}/release`, { reason: 'vehicle_breakdown' });
    expect(rel.s).toBe(200);
    expect(rel.b.released).toBe(true);
    expect(partnerOf(id)).toBe('');
    expect(['needs_partner', 'searching_partner']).toContain(status(id));
    expect(pushTitles(id)).toMatch(/another walker/i);
  });

  it('the second walker now sees the walk and takes it; the customer is told', async () => {
    const id = (global as any).__walk as string;
    expect(await openIds(karan)).toContain(id);
    const take = await api(karan, 'POST', `/walking/${id}/accept`);
    expect(take.s).toBeLessThan(300);
    expect(partnerOf(id)).toBe(karanId);
    expect(['accepted', 'partner_assigned', 'confirmed']).toContain(status(id));
    const detail = await api(cust, 'GET', `/bookings/${id}`);
    expect(detail.s).toBe(200);
    expect(JSON.stringify(detail.b.partner ?? {})).toMatch(/Karan/i);
    expect(pushTitles(id)).toMatch(/walker/i);
  });

  it('the walker who gave it back cannot take it again from the old screen', async () => {
    const id = (global as any).__walk as string;
    const r = await api(aman, 'POST', `/walking/${id}/accept`);
    expect(r.s).toBeGreaterThanOrEqual(400);
    expect(partnerOf(id)).toBe(karanId);
  });
});

describe('a walk the customer reserved for one walker', () => {
  it('only that walker is offered it, marked as a direct request; the other never sees it', async () => {
    // "Walk now" for a chosen walker: the request goes to him alone and its answer window opens at once.
    const r = await api(cust, 'POST', '/bookings/walking', { petId, durationMinutes: 30, scheduleNow: true, addressId: addrId, paymentMethod: 'cash_after_service', assignmentMode: 'specific', requestedPartnerId: karanId });
    expect(r.s).toBe(201);
    const id = r.b.id as string;
    expect((await api(cust, 'POST', `/walking/${id}/search-partners`)).s).toBeLessThan(300); // what the app does next
    const mine = (await open(karan)).find((j) => j.bookingId === id);
    expect(mine).toBeTruthy();
    expect(mine!.isDirectRequest).toBe(true);
    expect(await openIds(aman)).not.toContain(id);
    (global as any).__direct = id;
  });

  it('the other walker cannot take it either', async () => {
    const id = (global as any).__direct as string;
    const r = await api(aman, 'POST', `/walking/${id}/accept`);
    expect(r.s).toBeGreaterThanOrEqual(400);
    expect(partnerOf(id)).toBe('');
  });

  it('the chosen walker accepts', async () => {
    const id = (global as any).__direct as string;
    const r = await api(karan, 'POST', `/walking/${id}/accept`);
    expect(r.s).toBeLessThan(300);
    expect(partnerOf(id)).toBe(karanId);
  });
});
