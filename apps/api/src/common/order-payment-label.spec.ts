import { orderPaymentLabel as label } from '../../../../packages/ui-mobile/src/words';

describe('how an order was paid, in one line', () => {
  it.each([
    ['cancelled', 'online', 'refunded', 'Refunded'],
    ['refunded', 'online', 'paid', 'Refunded'],
    ['cancelled', 'online', 'paid', 'Paid online'],
    ['cancelled', 'online', 'pending', 'Not paid'],
    ['placed', 'online', 'pending', 'Awaiting payment'],
    ['packed', 'online', 'paid', 'Paid online'],
    ['placed', 'cod', 'pending', 'Cash on delivery'],
  ])('%s, %s, %s: %s', (status, paymentMethod, paymentStatus, text) => {
    expect(label({ status, paymentMethod, paymentStatus })).toBe(text);
  });
});
