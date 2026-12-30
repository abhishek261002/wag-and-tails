import { addressText } from './address-text';

describe('addressText', () => {
  it.each([
    ['all parts', { line1: 'QA Flat 12', line2: 'Shahnajaf Road, Hazratganj', city: 'Lucknow', pincode: '226001' }, 'QA Flat 12, Shahnajaf Road, Hazratganj, Lucknow 226001'],
    ['a website address with the city typed in', { line1: 'Test booking, Gomti Nagar, Lucknow', line2: null, city: 'Lucknow', pincode: '226010' }, 'Test booking, Gomti Nagar, Lucknow 226010'],
    ['everything on one line', { line1: '12 Hazratganj, Lucknow 226001', city: 'Lucknow', pincode: '226001' }, '12 Hazratganj, Lucknow 226001'],
    ['a street named after another city', { line1: '5 Lucknow Road', city: 'Kanpur', pincode: '208001' }, '5 Lucknow Road, Kanpur 208001'],
    ['no pincode', { line1: 'Flat 1,', line2: '', city: 'Pune' }, 'Flat 1, Pune'],
  ])('%s', (_n, a, want) => expect(addressText(a)).toBe(want));
});
