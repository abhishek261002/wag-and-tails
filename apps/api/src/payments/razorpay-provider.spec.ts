import { createServer, type Server } from 'http';
import { createHmac } from 'crypto';
import type { AddressInfo } from 'net';
import { RazorpayPaymentProvider } from './payment-provider.js';

// A small stand-in for Razorpay's Orders and Refunds API, following its documented rules, so the real provider code
// (login header, amounts in paise, errors) runs end to end without real keys. It is our reading of the rules, not Razorpay.
const KEY = 'rzp_test_fake', SECRET = 'fake_secret';
const calls: { path: string; body: any; auth: string }[] = [];
let server: Server;
let base = '';
const paid: Record<string, number> = { pay_ok: 120000 }; // paise captured per payment

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const body = raw ? JSON.parse(raw) : {};
      calls.push({ path: req.url ?? '', body, auth: String(req.headers.authorization ?? '') });
      const send = (s: number, o: unknown) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (req.headers.authorization !== 'Basic ' + Buffer.from(`${KEY}:${SECRET}`).toString('base64')) return send(401, { error: { description: 'Authentication failed' } });
      if (req.url === '/orders') {
        if (!Number.isInteger(body.amount) || body.amount < 100) return send(400, { error: { description: 'Order amount less than minimum amount allowed' } });
        return send(200, { id: 'order_FAKE1', amount: body.amount, currency: body.currency, receipt: body.receipt });
      }
      const m = /^\/payments\/([^/]+)\/refund$/.exec(req.url ?? '');
      if (m) {
        const cap = paid[m[1]!];
        if (cap === undefined) return send(400, { error: { description: 'The id provided does not exist' } });
        if (!Number.isInteger(body.amount) || body.amount > cap) return send(400, { error: { description: 'The refund amount provided is greater than amount captured' } });
        paid[m[1]!] = cap - body.amount;
        return send(200, { id: 'rfnd_FAKE1', payment_id: m[1], amount: body.amount, status: 'processed' });
      }
      send(404, { error: { description: 'Not found' } });
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));
beforeEach(() => { calls.length = 0; paid['pay_ok'] = 120000; });

describe('Razorpay provider against a stand-in for Razorpay', () => {
  const p = () => new RazorpayPaymentProvider(KEY, SECRET, base);

  it('creates an order in paise, with the key and secret as the login', async () => {
    const o = await p().createOrder(1199.5, 'INR', 'booking-123');
    expect(o.orderId).toBe('order_FAKE1');
    expect(calls[0]!.body).toEqual({ amount: 119950, currency: 'INR', receipt: 'booking-123' });
  });

  it('refunds part of a payment, in paise, and a second refund cannot go past what is left', async () => {
    const r = await p().initiateRefund('pay_ok', 900);
    expect(r.refundId).toBe('rfnd_FAKE1');
    expect(calls[0]!.path).toBe('/payments/pay_ok/refund');
    expect(calls[0]!.body).toEqual({ amount: 90000 });
    await expect(p().initiateRefund('pay_ok', 400)).rejects.toThrow('Payment provider error');
  });

  it('turns a refused refund into a clear error and an unknown payment into an error', async () => {
    await expect(p().initiateRefund('pay_missing', 100)).rejects.toThrow('Payment provider error');
  });

  it('wrong keys are refused', async () => {
    await expect(new RazorpayPaymentProvider(KEY, 'wrong', base).createOrder(500, 'INR', 'x')).rejects.toThrow('Payment provider error');
  });

  it('checks the payment signature the way Razorpay documents it', async () => {
    const sig = createHmac('sha256', SECRET).update('order_FAKE1|pay_ok').digest('hex');
    expect(await p().verifyPayment('pay_ok', 'order_FAKE1', sig)).toBe(true);
    expect(await p().verifyPayment('pay_ok', 'order_FAKE1', sig.replace(/.$/, '0'))).toBe(false);
    expect(await p().verifyPayment('pay_other', 'order_FAKE1', sig)).toBe(false);
    expect(await p().verifyPayment('', 'order_FAKE1', sig)).toBe(false);
  });
});
