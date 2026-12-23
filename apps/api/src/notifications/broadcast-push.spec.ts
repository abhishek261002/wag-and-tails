import { NotificationsService } from './notifications.service';

/** Broadcast pushes against a stand-in for Expo's push service: batches of 100, mixed apps, dead devices. */
describe('NotificationsService.pushToUsers', () => {
  const realFetch = global.fetch;
  const realProvider = process.env['PUSH_PROVIDER'];
  afterEach(() => { global.fetch = realFetch; if (realProvider === undefined) delete process.env['PUSH_PROVIDER']; else process.env['PUSH_PROVIDER'] = realProvider; });

  const tokens = (n: number, tag = 'a') => Array.from({ length: n }, (_, i) => ({ id: `${tag}${i}`, token: `ExponentPushToken[${tag}${i}]` }));
  const setup = (rows: { id: string; token: string }[], reply: (to: string[], call: number) => { status?: number; body: unknown }) => {
    process.env['PUSH_PROVIDER'] = 'expo';
    const deleted: string[] = [];
    const prisma = { pushToken: { findMany: async () => rows, deleteMany: async ({ where }: any) => { deleted.push(...where.id.in); } } };
    const calls: any[][] = [];
    global.fetch = (async (_url: string, init: any) => {
      const messages = JSON.parse(init.body);
      calls.push(messages);
      const r = reply(messages.map((m: any) => m.to), calls.length);
      return { ok: (r.status ?? 200) < 300, status: r.status ?? 200, json: async () => r.body };
    }) as never;
    return { service: new NotificationsService(prisma as any), calls, deleted };
  };
  const ok = (to: string[]) => ({ body: { data: to.map(() => ({ status: 'ok' })) } });
  const msg = { title: 'Hi', body: 'All', data: { type: 'broadcast' } };

  it('sends at most 100 devices per request and counts the accepted ones', async () => {
    const { service, calls } = setup(tokens(250), ok);
    expect(await service.pushToUsers(['u'], msg)).toBe(250);
    expect(calls.map((c) => c.length)).toEqual([100, 100, 50]);
    expect(calls[0]![0]).toMatchObject({ title: 'Hi', data: { type: 'broadcast' }, channelId: 'default' });
  });

  it('splits a batch that mixes the customer app and the partner app', async () => {
    const a = tokens(2, 'c'), b = tokens(3, 'p');
    const { service, calls } = setup([...a, ...b], (to, n) => n === 1
      ? { status: 400, body: { errors: [{ code: 'PUSH_TOO_MANY_EXPERIENCE_IDS', details: { '@x/customer': a.map((t) => t.token), '@x/partner': b.map((t) => t.token) } }] } }
      : ok(to));
    expect(await service.pushToUsers(['u'], msg)).toBe(5);
    expect(calls.map((c) => c.length)).toEqual([5, 2, 3]);
  });

  it('a failed batch does not stop the next one', async () => {
    const { service } = setup(tokens(150), (to, n) => { if (n === 1) throw new Error('network'); return ok(to); });
    expect(await service.pushToUsers(['u'], msg)).toBe(50);
  });

  it('forgets devices that removed the app', async () => {
    const { service, deleted } = setup(tokens(2), () => ({ body: { data: [{ status: 'ok' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }] } }));
    expect(await service.pushToUsers(['u'], msg)).toBe(1);
    expect(deleted).toEqual(['a1']);
  });
});
