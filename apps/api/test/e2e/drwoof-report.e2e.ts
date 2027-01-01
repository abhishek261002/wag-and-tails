// "Report this answer" in Dr. Woof: one ticket per answer, only for the customer's own answers. LOCAL ONLY.
import { api, otpLogin, sql } from './helpers';

const A = '+919000077011', B = '+919000077012';
const mine = `(select id from users where phone in ('${A}','${B}') and role='customer')`;
const wipe = () => sql(`delete from support_tickets where user_id in ${mine}; delete from ai_chat_sessions where customer_id in ${mine};`);

describe('Dr. Woof: report an answer', () => {
  let a: string, b: string, answer: string, question: string;
  beforeAll(async () => {
    sql(`insert into users(phone,role,updated_at) values('${A}','customer',now()),('${B}','customer',now()) on conflict (phone,role) do nothing`);
    a = await otpLogin(A); b = await otpLogin(B); wipe();
    const r = await api(a, 'POST', '/ai/dr-woof', { message: 'my dog ate chocolate' });
    answer = r.b.message.id;
    question = sql(`select id from ai_chat_messages where session_id='${r.b.sessionId}' and role='user'`);
  }, 30000);
  afterAll(wipe);
  const report = (t: string | null, id: string, reason: unknown) => api(t, 'POST', `/ai/dr-woof/messages/${id}/report`, { reason });
  const count = () => sql(`select count(*) from support_tickets where user_id in ${mine}`);

  it('refuses a wrong reason, someone else, the question itself and a signed-out person', async () => {
    expect((await report(a, answer, 'x')).s).toBe(400);
    expect((await report(a, answer, { a: 1 })).s).toBe(400);
    expect((await report(b, answer, 'Could harm my pet')).s).toBe(404);
    expect((await report(a, question, 'Could harm my pet')).s).toBe(404);
    expect((await report(a, 'nope', 'Could harm my pet')).s).toBe(400);
    expect((await report(null, answer, 'Could harm my pet')).s).toBe(401);
    expect(count()).toBe('0');
  });
  it('gives the team the question, the answer and the reason, once', async () => {
    expect((await report(a, answer, 'Could harm my pet')).b).toEqual({ reported: true });
    expect((await report(a, answer, 'Something else')).b).toEqual({ reported: true });
    expect(count()).toBe('1');
    const t = sql(`select subject||' | '||description from support_tickets where user_id in ${mine}`);
    expect(t).toContain('Could harm my pet'); expect(t).toContain('my dog ate chocolate'); expect(t).toContain('This sounds urgent');
  });
});
